import dotenv from "dotenv";
dotenv.config();

console.log("🔍 Checking environment...");
console.log("GROQ_API_KEY found:", !!process.env.GROQ_API_KEY);
console.log("JWT_SECRET found:", !!process.env.JWT_SECRET);
console.log("NINJA_API_KEY found:", !!process.env.NINJA_API_KEY);

/* ---------------------------
   🔧 Imports & Setup
--------------------------- */
import Groq from "groq-sdk";
import express from "express";
import http from "http";
import { Server } from "socket.io";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import fetch from "node-fetch";
import fs from "fs";
import multer from "multer";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse"); // ✅ fixed import for ESM

/* ---------------------------
   ⚙️ Initialization
--------------------------- */
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_DIR = path.join(__dirname, "../client");
const UPLOAD_DIR = path.join(__dirname, "../uploads");
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const JWT_SECRET = process.env.JWT_SECRET || "changeme-secret123";
let groq = null;
try {
  groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
} catch (e) {
  console.warn("⚠️ Groq SDK init failed — will fallback:", e?.message);
}

/* ---------------------------
   📦 Middleware & App Setup
--------------------------- */
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(cors());
app.use(express.json());
app.use(express.static(CLIENT_DIR));
app.use("/uploads", express.static(UPLOAD_DIR));

/* ---------------------------
   💾 File Uploads (Multer)
--------------------------- */
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const safeName = `${Date.now()}-${file.originalname.replace(/\s+/g, "_")}`;
    cb(null, safeName);
  },
});
const upload = multer({ storage });

/* ---------------------------
   🧠 Local AI Fallback
--------------------------- */
function buildLocalAiReply(prompt) {
  const p = (prompt || "").toLowerCase();
  if (!p) return "Please enter a topic to explain!";
  if (p.includes("gravity")) return "Gravity is the force that attracts objects toward each other — it keeps you on Earth!";
  if (p.includes("pomodoro")) return "Pomodoro: focus 25 minutes, break 5 minutes. Repeat 4 times for one streak!";
  return "I'm your study buddy. You're doing great — ask me anything and we'll learn it together.";
}


function cleanModelJson(raw = "") {
  const text = String(raw || "").trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const payload = fenced ? fenced[1] : text;
  return payload.trim();
}

function extractYoutubeVideoId(input = "") {
  const value = String(input || "").trim();
  if (!value) return null;
  try {
    const u = new URL(value);
    if (u.hostname.includes("youtu.be")) return u.pathname.replace("/", "").slice(0, 11);
    if (u.searchParams.get("v")) return u.searchParams.get("v").slice(0, 11);
    const parts = u.pathname.split("/").filter(Boolean);
    const idx = parts.findIndex((x) => ["embed", "shorts", "live"].includes(x));
    if (idx >= 0 && parts[idx + 1]) return parts[idx + 1].slice(0, 11);
  } catch {
    return null;
  }
  return null;
}

async function fetchYoutubeTitle(videoId) {
  try {
    const oembed = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
    if (!oembed.ok) return null;
    const data = await oembed.json();
    return data?.title || null;
  } catch {
    return null;
  }
}

function extractJsonObjectFromHtml(html = "", marker = "ytInitialPlayerResponse") {
  const startMarkerIndex = html.indexOf(marker);
  if (startMarkerIndex < 0) return null;

  const firstBrace = html.indexOf("{", startMarkerIndex);
  if (firstBrace < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = firstBrace; i < html.length; i += 1) {
    const ch = html[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === "{") depth += 1;
    if (ch === "}") {
      depth -= 1;
      if (depth === 0) return html.slice(firstBrace, i + 1);
    }
  }

  return null;
}

function decodeHtmlEntities(text = "") {
  return String(text || "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function transcriptFromJson3(captionJson = {}) {
  return (captionJson?.events || [])
    .flatMap((ev) => ev?.segs || [])
    .map((seg) => seg?.utf8 || "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function transcriptFromXml(xmlText = "") {
  const segments = [...String(xmlText || "").matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)]
    .map((m) => decodeHtmlEntities(m[1]))
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return segments.join(" ").replace(/\s+/g, " ").trim();
}


function transcriptFromUnknownJsonShape(data) {
  if (!data) return "";

  if (typeof data === "string") return data.trim();

  if (Array.isArray(data)) {
    return data
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") return item.text || item.utf8 || item.caption || "";
        return "";
      })
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }

  if (typeof data === "object") {
    const direct = [data.transcript, data.text, data.caption, data.content]
      .filter((v) => typeof v === "string" && v.trim())
      .map((v) => v.trim());
    if (direct.length) return direct.join(" ").replace(/\s+/g, " ").trim();

    const listCandidates = [
      data.segments,
      data.items,
      data.subtitles,
      data.captions,
      data.events,
      data.transcript,
      data.data,
      data.results,
    ].filter(Array.isArray);

    for (const arr of listCandidates) {
      const t = transcriptFromUnknownJsonShape(arr);
      if (t) return t;
    }
  }

  return "";
}

async function fetchYoutubeTranscriptFromProxy(videoId) {
  const raw = process.env.YT_TRANSCRIPT_PROXY_URLS || process.env.YT_TRANSCRIPT_PROXY_URL || "";
  const templates = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!templates.length) {
    throw new Error("No proxy configured (set YT_TRANSCRIPT_PROXY_URLS). ");
  }

  const errors = [];

  for (const template of templates) {
    const url = template
      .replaceAll("{videoId}", encodeURIComponent(videoId))
      .replaceAll("{id}", encodeURIComponent(videoId));

    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0",
          "Accept-Language": "en-US,en;q=0.9",
          Accept: "application/json, text/plain, */*",
        },
      });

      if (!res.ok) {
        errors.push(`${url} -> HTTP ${res.status}`);
        continue;
      }

      const body = await res.text();
      const trimmed = body.trim();
      if (!trimmed) {
        errors.push(`${url} -> empty response`);
        continue;
      }

      let transcript = "";
      if (trimmed.startsWith("<")) {
        transcript = transcriptFromXml(trimmed);
      } else {
        try {
          const json = JSON.parse(trimmed);
          transcript = transcriptFromUnknownJsonShape(json);
        } catch {
          transcript = trimmed;
        }
      }

      if (transcript) return transcript;
      errors.push(`${url} -> transcript parse returned empty`);
    } catch (e) {
      errors.push(`${url} -> ${e?.message || e}`);
    }
  }

  throw new Error(errors.join(" ; "));
}

async function fetchCaptionTrack(baseUrl) {
  const userAgent = "Mozilla/5.0";
  const jsonUrl = `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}fmt=json3`;

  try {
    const jsonRes = await fetch(jsonUrl, { headers: { "User-Agent": userAgent } });
    if (jsonRes.ok) {
      const data = await jsonRes.json();
      const transcript = transcriptFromJson3(data);
      if (transcript) return transcript;
    }
  } catch {
    // fallback to XML below
  }

  const xmlRes = await fetch(baseUrl, { headers: { "User-Agent": userAgent } });
  if (!xmlRes.ok) throw new Error("Could not fetch captions.");
  const xmlText = await xmlRes.text();
  const transcript = transcriptFromXml(xmlText);
  if (!transcript) throw new Error("Caption track was empty.");
  return transcript;
}

async function fetchYoutubeTranscriptFromWatchPage(videoId) {
  const watchUrls = [
    `https://www.youtube.com/watch?v=${videoId}&hl=en`,
    `https://www.youtube.com/watch?v=${videoId}`,
    `https://m.youtube.com/watch?v=${videoId}&hl=en`,
    `https://www.youtube-nocookie.com/embed/${videoId}`,
  ];

  let playerData = null;

  for (const watchUrl of watchUrls) {
    let watchRes;
    try {
      watchRes = await fetch(watchUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0",
          "Accept-Language": "en-US,en;q=0.9",
          Cookie: "CONSENT=YES+cb",
        },
      });
    } catch {
      continue;
    }

    if (!watchRes.ok) continue;
    const html = await watchRes.text();

    const playerJson =
      extractJsonObjectFromHtml(html, "ytInitialPlayerResponse") ||
      extractJsonObjectFromHtml(html, "var ytInitialPlayerResponse") ||
      extractJsonObjectFromHtml(html, "window[\"ytInitialPlayerResponse\"]");

    if (!playerJson) continue;

    try {
      playerData = JSON.parse(playerJson);
      if (playerData) break;
    } catch {
      // continue next watch URL variant
    }
  }

  if (!playerData) throw new Error("No player metadata found.");

  const tracks = playerData?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
  if (!tracks.length) throw new Error("No captions available for this lecture.");

  const manualTracks = tracks.filter((t) => t?.kind !== "asr");
  const englishTrack = tracks.find((t) => String(t.languageCode || "").toLowerCase().startsWith("en"));
  const selectedTrack =
    manualTracks.find((t) => String(t.languageCode || "").toLowerCase().startsWith("en")) ||
    englishTrack ||
    manualTracks[0] ||
    tracks[0];

  if (!selectedTrack?.baseUrl) throw new Error("Caption track URL missing.");
  return fetchCaptionTrack(selectedTrack.baseUrl);
}

async function fetchYoutubeTranscriptFromTimedText(videoId) {
  const candidateUrls = [
    `https://www.youtube.com/api/timedtext?v=${videoId}&lang=en`,
    `https://www.youtube.com/api/timedtext?v=${videoId}&lang=en-US`,
    `https://www.youtube.com/api/timedtext?v=${videoId}&kind=asr&lang=en`,
  ];

  for (const url of candidateUrls) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });
      if (!res.ok) continue;
      const xmlText = await res.text();
      const transcript = transcriptFromXml(xmlText);
      if (transcript) return transcript;
    } catch {
      // continue
    }
  }

  throw new Error("Direct timedtext endpoint unavailable.");
}

async function fetchYoutubeTranscript(videoId) {
  const errors = [];

  try {
    const transcript = await fetchYoutubeTranscriptFromWatchPage(videoId);
    if (transcript) return transcript;
    errors.push("watch-page parser returned empty transcript");
  } catch (e) {
    errors.push(`watch-page parser failed: ${e?.message || e}`);
  }

  try {
    const transcript = await fetchYoutubeTranscriptFromTimedText(videoId);
    if (transcript) return transcript;
    errors.push("timedtext endpoint returned empty transcript");
  } catch (e) {
    errors.push(`timedtext endpoint failed: ${e?.message || e}`);
  }

  try {
    const transcript = await fetchYoutubeTranscriptFromProxy(videoId);
    if (transcript) return transcript;
    errors.push("proxy transcript endpoint returned empty transcript");
  } catch (e) {
    errors.push(`proxy transcript endpoint failed: ${e?.message || e}`);
  }

  throw new Error(errors.join(" | "));
}


function buildLocalLecturePack({ title, transcript }) {
  const cleanText = String(transcript || "").replace(/\s+/g, " ").trim();
  const sentences = cleanText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const summary = sentences.slice(0, 4).join(" ") || `Lecture summary for ${title || "this video"}.`;
  const notePoints = sentences.slice(0, 8).map((s) => `• ${s}`);
  const topics = extractTopics(cleanText).slice(0, 6);
  const flashcards = (topics.length ? topics : ["core idea", "main concept", "example", "application"]).map((topic, i) => ({
    question: `What is the key idea of ${topic}?`,
    answer: `In this lecture, ${topic} is discussed as an important concept. Review the notes and examples for this topic.`,
  }));

  const quiz = topics.slice(0, 4).map((topic, i) => ({
    question: `Which topic is explicitly covered in this lecture?`,
    options: [topic, "Unrelated celebrity news", "Random cooking recipe", "Sports scores only"],
    answerIndex: 0,
    explanation: `${topic} appears in the lecture transcript and notes.`,
  }));

  while (quiz.length < 4) {
    quiz.push({
      question: "What should you do after watching this lecture?",
      options: ["Review summary + flashcards", "Ignore all notes", "Memorize without understanding", "Skip practice"],
      answerIndex: 0,
      explanation: "Active recall and review improve retention.",
    });
  }

  const root = title || "Lecture";
  const mindMapMarkdown = [
    `- ${root}`,
    ...topics.slice(0, 5).map((topic) => `  - ${topic}`),
    "  - examples",
    "  - revision plan",
  ].join("\n");

  return {
    summary,
    notes: notePoints,
    flashcards,
    quiz,
    mindMapMarkdown,
  };
}

const STOPWORDS = new Set([
  "about",
  "and",
  "after",
  "again",
  "below",
  "being",
  "could",
  "every",
  "first",
  "from",
  "have",
  "into",
  "just",
  "more",
  "only",
  "other",
  "some",
  "than",
  "that",
  "their",
  "there",
  "these",
  "they",
  "this",
  "topic",
  "today",
  "study",
  "lecture",
  "we",
  "what",
  "when",
  "where",
  "which",
  "while",
  "with",
  "your",
]);

const studyBuddyProfiles = {};

const learningMemoryByUser = new Map();
const groupInsightsByRoom = new Map();
const knowledgeBase = [];

const ADAPTIVE_QUESTION_BANK = {
  recursion: {
    easy: [
      { question: "What is recursion in one line?", options: ["Repeating loops only", "Function calling itself", "Sorting method"], answerIndex: 1, explanation: "Recursion is when a function solves a problem by calling itself on smaller input." },
    ],
    medium: [
      { question: "Which condition stops infinite recursion?", options: ["Loop", "Base case", "Queue"], answerIndex: 1, explanation: "A base case is required to stop recursive calls." },
    ],
    hard: [
      { question: "What is time complexity of naive Fibonacci recursion?", options: ["O(n)", "O(log n)", "O(2^n)"], answerIndex: 2, explanation: "Naive recursion recomputes subproblems causing exponential growth." },
    ],
  },
  graphs: {
    easy: [
      { question: "BFS uses which data structure?", options: ["Stack", "Queue", "Heap"], answerIndex: 1, explanation: "BFS explores level-by-level, which is queue behavior." },
    ],
    medium: [
      { question: "DFS is commonly implemented with?", options: ["Recursion/Stack", "Queue", "HashMap only"], answerIndex: 0, explanation: "DFS naturally uses recursion or an explicit stack." },
    ],
    hard: [
      { question: "Dijkstra works correctly only with?", options: ["Negative edges", "Non-negative edges", "Any edges"], answerIndex: 1, explanation: "Negative edges break Dijkstra assumptions." },
    ],
  },
  arrays: {
    easy: [
      { question: "What is array access time by index?", options: ["O(1)", "O(log n)", "O(n)"], answerIndex: 0, explanation: "Arrays provide constant-time random access." },
    ],
    medium: [
      { question: "Two-pointer approach usually requires?", options: ["Sorted input or direction strategy", "Tree only", "Graph only"], answerIndex: 0, explanation: "Two pointers rely on movement logic, often with sorted arrays." },
    ],
    hard: [
      { question: "Kadane algorithm solves?", options: ["Maximum subarray sum", "Longest path", "Shortest path"], answerIndex: 0, explanation: "Kadane finds best contiguous subarray sum." },
    ],
  },
};

function getMemory(user) {
  const key = String(user || "guest").toLowerCase();
  if (!learningMemoryByUser.has(key)) {
    learningMemoryByUser.set(key, {
      user,
      weakTopics: [],
      strongTopics: [],
      learningStyle: "balanced",
      confusionNotes: [],
      quizStats: {},
      updatedAt: Date.now(),
    });
  }
  return learningMemoryByUser.get(key);
}

function inferTopic(text = "") {
  const tokens = extractTopics(text);
  return tokens[0] || "general";
}

function normalizeTopic(topic = "") {
  const t = String(topic || "general").toLowerCase();
  if (t.includes("graph")) return "graphs";
  if (t.includes("recurs")) return "recursion";
  if (t.includes("array") || t.includes("sort")) return "arrays";
  return t;
}

function addKnowledgeEntry(entry) {
  knowledgeBase.push({ id: `${Date.now()}-${Math.random().toString(16).slice(2)}`, ts: Date.now(), ...entry });
  if (knowledgeBase.length > 2000) knowledgeBase.splice(0, knowledgeBase.length - 2000);
}

function registerTopicStrength(memory, topic, level) {
  const t = normalizeTopic(topic);
  memory.weakTopics = memory.weakTopics.filter((x) => x !== t);
  memory.strongTopics = memory.strongTopics.filter((x) => x !== t);
  if (level === "weak") memory.weakTopics.push(t);
  if (level === "strong") memory.strongTopics.push(t);
  memory.updatedAt = Date.now();
}

function updateQuizPerformance(user, topic, isCorrect) {
  const memory = getMemory(user);
  const t = normalizeTopic(topic);
  if (!memory.quizStats[t]) memory.quizStats[t] = { attempted: 0, correct: 0 };
  memory.quizStats[t].attempted += 1;
  memory.quizStats[t].correct += isCorrect ? 1 : 0;
  const acc = memory.quizStats[t].correct / memory.quizStats[t].attempted;
  if (acc < 0.5) registerTopicStrength(memory, t, "weak");
  if (acc > 0.8 && memory.quizStats[t].attempted >= 3) registerTopicStrength(memory, t, "strong");
  return { topic: t, accuracy: Number((acc * 100).toFixed(1)) };
}

function chooseDifficulty(memory, topic) {
  const t = normalizeTopic(topic);
  const stats = memory.quizStats[t];
  if (!stats || stats.attempted < 2) return "easy";
  const acc = stats.correct / stats.attempted;
  if (acc > 0.8) return "hard";
  if (acc < 0.5) return "easy";
  return "medium";
}

function computeExamReadiness(memory) {
  const statList = Object.values(memory.quizStats || {});
  const totalAttempted = statList.reduce((a, s) => a + s.attempted, 0);
  if (!totalAttempted) return 50;
  const totalCorrect = statList.reduce((a, s) => a + s.correct, 0);
  const base = (totalCorrect / totalAttempted) * 100;
  const weakPenalty = Math.min(memory.weakTopics.length * 6, 24);
  return Math.max(10, Math.min(98, Math.round(base - weakPenalty + 12)));
}

function buildStudyRecommendation(user) {
  const memory = getMemory(user);
  const next = [];
  if (memory.weakTopics.length) next.push(...memory.weakTopics.slice(0, 3));
  if (!next.length) next.push("trees", "dynamic programming");
  return {
    user,
    readinessScore: computeExamReadiness(memory),
    strongTopics: memory.strongTopics,
    weakTopics: memory.weakTopics,
    nextRecommended: next,
  };
}

function detectConfusion(text = "") {
  const t = text.toLowerCase();
  return ["confused", "don't know", "dont know", "not sure", "when to use", "stuck", "hard to understand"].some((k) => t.includes(k));
}

function extractDiscussionPoints(messages = []) {
  const points = [];
  messages.slice(-20).forEach((m) => {
    const msg = String(m?.message || "").trim();
    if (!msg) return;
    if (msg.length <= 140 && /(is|are|means|requires|complexity|because|works)/i.test(msg)) {
      points.push(msg);
    }
  });
  return points.slice(-5);
}

function refreshGroupInsight(room, messages = []) {
  const points = extractDiscussionPoints(messages);
  const topic = inferTopic(points.join(" ") || room || "general");
  const insight = {
    room,
    topic,
    keyPoints: points,
    summary: points.length
      ? `Topic: ${topic}. Key learnings captured from discussion.`
      : "No strong discussion points captured yet.",
    updatedAt: Date.now(),
  };
  groupInsightsByRoom.set(room, insight);
  if (points.length) {
    addKnowledgeEntry({
      type: "group-discussion",
      room,
      topic,
      content: insight.summary + " " + points.join(" | "),
      keyPoints: points,
    });
  }
  return insight;
}


function extractTopics(text = "") {
  const matches = text.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) || [];
  return matches.filter((w) => !STOPWORDS.has(w));
}

function updateStudyBuddyProfile(userKey, prompt) {
  if (!studyBuddyProfiles[userKey]) {
    studyBuddyProfiles[userKey] = { topics: {}, promptCount: 0 };
  }

  const profile = studyBuddyProfiles[userKey];
  profile.promptCount += 1;
  extractTopics(prompt).forEach((topic) => {
    profile.topics[topic] = (profile.topics[topic] || 0) + 1;
  });

  const rankedTopics = Object.entries(profile.topics).sort((a, b) => b[1] - a[1]);
  const [topTopic, topCount] = rankedTopics[0] || [];

  return {
    promptCount: profile.promptCount,
    topTopic,
    topCount: topCount || 0,
    frequentTopics: rankedTopics.slice(0, 3).map(([topic]) => topic),
  };
}

async function generateBuddyQuestion(topic) {
  if (!topic) return null;
  if (groq) {
    try {
      const completion = await groq.chat.completions.create({
        model: "llama-3.3-70b-versatile",
        messages: [
          {
            role: "system",
            content:
              "You are a study buddy. Generate exactly one short, motivating quiz-style question on the given topic. Return only the question.",
          },
          { role: "user", content: topic },
        ],
      });
      const text = completion?.choices?.[0]?.message?.content?.trim();
      if (text) return text;
    } catch (err) {
      console.warn("Question generation fallback:", err?.message || err);
    }
  }

  return `Quick check-in: In your own words, what is the core idea behind ${topic}?`;
}

/* ---------------------------
   🤖 AI Chat Endpoint
--------------------------- */
app.post("/api/ai", async (req, res) => {
  const { prompt, user, room } = req.body || {};
  if (!prompt) return res.status(400).json({ reply: "No prompt provided." });

  const username = user || "guest";
  const userKey = user ? `${user}::${room || "solo"}` : "guest::solo";
  const profile = updateStudyBuddyProfile(userKey, prompt);
  const memory = getMemory(username);
  const topic = normalizeTopic(inferTopic(prompt));
  const confusion = detectConfusion(prompt);

  const shouldAskQuestion =
    Boolean(profile.topTopic) && profile.topCount >= 2 && profile.promptCount % 3 === 0;

  try {
    let buddyQuestion = null;
    if (shouldAskQuestion) {
      buddyQuestion = await generateBuddyQuestion(profile.topTopic);
    }

    if (groq) {
      const topicNudge = profile.frequentTopics.length
        ? `The learner often studies: ${profile.frequentTopics.join(", ")}.`
        : "";
      const memoryNudge = `Weak topics: ${memory.weakTopics.join(", ") || "none"}. Strong topics: ${memory.strongTopics.join(", ") || "none"}. Preferred style: ${memory.learningStyle}.`;
      const confusionNudge = confusion
        ? "User is explicitly confused. Start with beginner explanation and when-to-use guidance, then one concrete example."
        : "";
      const completion = await groq.chat.completions.create({
        model: "llama-3.3-70b-versatile",
        messages: [
          {
            role: "system",
            content:
              "You are a friendly study buddy and personal tutor. Explain clearly with examples, celebrate effort, and keep the tone warm and motivating. End with one short encouragement sentence. " +
              topicNudge +
              " " +
              memoryNudge +
              " " +
              confusionNudge,
          },
          { role: "user", content: prompt },
        ],
      });
      const text = completion?.choices?.[0]?.message?.content?.trim();
      if (text) {
        if (confusion) memory.confusionNotes = [...memory.confusionNotes.slice(-4), { topic, note: prompt, ts: Date.now() }];
        addKnowledgeEntry({ type: "ai-explanation", user: username, room, topic, content: text });
        return res.json({ reply: text, question: buddyQuestion, memory: { weakTopics: memory.weakTopics, strongTopics: memory.strongTopics, learningStyle: memory.learningStyle } });
      }
    }

    const confusionAddon = confusion
      ? " This is a common confusion. Use recursion when a problem breaks into similar subproblems (trees, DFS, divide-and-conquer)."
      : "";
    const fallbackReply = `${buildLocalAiReply(prompt)}${confusionAddon} Keep the momentum going — you've got this!`;
    addKnowledgeEntry({ type: "ai-explanation", user: username, room, topic, content: fallbackReply });
    res.json({ reply: fallbackReply, question: shouldAskQuestion ? await generateBuddyQuestion(profile.topTopic) : null, memory: { weakTopics: memory.weakTopics, strongTopics: memory.strongTopics, learningStyle: memory.learningStyle } });
  } catch (err) {
    console.error("❌ AI error:", err?.message || err);
    const fallback = buildLocalAiReply(prompt);
    addKnowledgeEntry({ type: "ai-explanation", user: username, room, topic, content: fallback });
    res.json({ reply: fallback, question: shouldAskQuestion ? await generateBuddyQuestion(profile.topTopic) : null, memory: { weakTopics: memory.weakTopics, strongTopics: memory.strongTopics, learningStyle: memory.learningStyle } });
  }
});

/* ---------------------------
   🧩 QUIZ GAME (single declaration)
--------------------------- */
const QUIZ = [
  { question: "What is 2 + 2?", options: ["3", "4", "5"], answerIndex: 1, hint: "Basic math" },
  { question: "Which organ controls memory?", options: ["Heart", "Brain", "Liver"], answerIndex: 1, hint: "Think neurons" },
  { question: "What algorithm finds shortest paths?", options: ["DFS", "Dijkstra", "QuickSort"], answerIndex: 1, hint: "Greedy approach" },
];

/* ---------------------------
   🧾 Summarize PDFs or Notes
--------------------------- */
app.post("/api/summarize", async (req, res) => {
  try {
    const { text, file } = req.body || {};

    // 📝 Notes summarization
    if (text) {
      const prompt = `Summarize this study note clearly in under 150 words:\n\n${text}`;
      if (groq) {
        const completion = await groq.chat.completions.create({
          model: "llama-3.3-70b-versatile",
          messages: [
            { role: "system", content: "You summarize and simplify academic material clearly." },
            { role: "user", content: prompt },
          ],
        });
        const summary = completion?.choices?.[0]?.message?.content?.trim() || "No summary generated.";
        return res.json({ summary });
      }
      return res.json({ summary: buildLocalAiReply(text) });
    }

    // 📘 PDF summarization
    if (file) {
      const filePath = path.join(UPLOAD_DIR, file);
      if (!fs.existsSync(filePath)) return res.status(404).json({ summary: "File not found." });

      const pdfData = await pdfParse(fs.readFileSync(filePath));
      const shortText = pdfData.text.slice(0, 3000); // keep small for tokens
      const prompt = `Summarize this PDF into clear study notes (under 150 words):\n\n${shortText}`;

      if (groq) {
        const completion = await groq.chat.completions.create({
          model: "llama-3.3-70b-versatile",
          messages: [
            { role: "system", content: "You write concise, clear summaries of study material." },
            { role: "user", content: prompt },
          ],
        });
        const summary = completion?.choices?.[0]?.message?.content?.trim() || "No summary generated.";
        return res.json({ summary });
      }
      return res.json({ summary: buildLocalAiReply(shortText) });
    }

    res.status(400).json({ summary: "No input provided." });
  } catch (err) {
    console.error("❌ Summarize error:", err);
    res.status(500).json({ summary: "AI summarization failed." });
  }
});

/* ---------------------------
   🎥 YouTube Lecture Analyzer
--------------------------- */
app.post("/api/youtube-lecture-pack", async (req, res) => {
  try {
    const { url, transcript: transcriptFromClient = "", user = "guest", room } = req.body || {};
    if (!url) return res.status(400).json({ error: "YouTube URL is required." });

    const videoId = extractYoutubeVideoId(url);
    if (!videoId) return res.status(400).json({ error: "Invalid YouTube URL." });

    const title = (await fetchYoutubeTitle(videoId)) || `YouTube Lecture (${videoId})`;
    let transcript = String(transcriptFromClient || "").trim();
    let transcriptSource = "user";

    if (!transcript) {
      transcript = await fetchYoutubeTranscript(videoId);
      transcriptSource = "youtube-captions";
    }

    const clippedTranscript = transcript.slice(0, 16000);
    let pack = buildLocalLecturePack({ title, transcript: clippedTranscript });
    let source = "local-fallback";

    if (groq) {
      try {
        const completion = await groq.chat.completions.create({
          model: "llama-3.3-70b-versatile",
          messages: [
            {
              role: "system",
              content:
                "You are an expert learning coach. Convert a lecture transcript into strict JSON with this schema: {summary:string, notes:string[], flashcards:[{question:string,answer:string}], quiz:[{question:string,options:string[4],answerIndex:number,explanation:string}], mindMapMarkdown:string}. Keep all output educational and concise.",
            },
            {
              role: "user",
              content: `Title: ${title}

Transcript:
${clippedTranscript}`,
            },
          ],
        });

        const modelText = completion?.choices?.[0]?.message?.content || "";
        const parsed = JSON.parse(cleanModelJson(modelText));
        if (parsed?.summary && parsed?.notes && parsed?.flashcards && parsed?.quiz && parsed?.mindMapMarkdown) {
          pack = {
            summary: String(parsed.summary),
            notes: Array.isArray(parsed.notes) ? parsed.notes.map((n) => String(n)).slice(0, 12) : pack.notes,
            flashcards: Array.isArray(parsed.flashcards)
              ? parsed.flashcards.slice(0, 12).map((f) => ({ question: String(f.question || ""), answer: String(f.answer || "") }))
              : pack.flashcards,
            quiz: Array.isArray(parsed.quiz)
              ? parsed.quiz.slice(0, 8).map((q) => ({
                  question: String(q.question || ""),
                  options: Array.isArray(q.options) ? q.options.slice(0, 4).map((o) => String(o)) : ["Option A", "Option B", "Option C", "Option D"],
                  answerIndex: Number.isInteger(q.answerIndex) ? q.answerIndex : 0,
                  explanation: String(q.explanation || ""),
                }))
              : pack.quiz,
            mindMapMarkdown: String(parsed.mindMapMarkdown || pack.mindMapMarkdown),
          };
          source = "groq";
        }
      } catch (e) {
        console.warn("YouTube lecture AI fallback:", e?.message || e);
      }
    }

    addKnowledgeEntry({
      type: "youtube-lecture-pack",
      user,
      room,
      topic: inferTopic(`${title} ${pack.summary}`),
      content: `${title}
${pack.summary}`,
    });

    return res.json({
      url,
      videoId,
      title,
      transcriptSource,
      transcriptWordCount: transcript.split(/\s+/).filter(Boolean).length,
      transcriptPreview: transcript.slice(0, 400),
      source,
      ...pack,
    });
  } catch (err) {
    console.error("❌ YouTube lecture analyzer failed:", err?.message || err);
    return res.status(500).json({
      error:
        "Could not analyze this YouTube lecture automatically. You can still paste transcript manually.",
      detail: err?.message || "unknown_error",
      tip:
        "Optional: set YT_TRANSCRIPT_PROXY_URLS in .env with one or more URLs (comma-separated) using {videoId} placeholder.",
    });
  }
});

/* ---------------------------
   📁 File Upload Endpoints
--------------------------- */
app.post("/api/upload", upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });
  const url = `/uploads/${req.file.filename}`;
  console.log("📤 File uploaded:", req.file.filename);
  res.json({ message: "✅ File uploaded successfully", url });
});

app.get("/api/uploads", (req, res) => {
  try {
    const files = fs.readdirSync(UPLOAD_DIR).map((f) => ({ name: f, url: `/uploads/${f}` }));
    res.json(files);
  } catch (e) {
    console.error("Upload list failed:", e);
    res.json([]);
  }
});

/* ---------------------------
   🔐 Auth (Firebase with in-memory fallback)
--------------------------- */
const localUsers = new Map();

function withTimeout(promise, label, ms = 1500) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
    ),
  ]);
}

async function safeGetFirebase() {
  try {
    const mod = await import("./firebase.js");
    return mod;
  } catch (e) {
    console.warn("⚠️ Could not import ./firebase.js:", e?.message || e);
    return null;
  }
}

function getLocalUser(username) {
  return localUsers.get(String(username || "").toLowerCase()) || null;
}

function setLocalUser(username, passwordHash) {
  localUsers.set(String(username || "").toLowerCase(), { username, password: passwordHash });
}

async function findUser(username) {
  const fb = await safeGetFirebase();
  if (fb?.getUserByUsername) {
    try {
      const user = await withTimeout(fb.getUserByUsername(username), "Firebase lookup");
      if (user) return user;
    } catch (e) {
      console.warn("⚠️ Firebase lookup failed, using local fallback:", e?.message || e);
    }
  }
  return getLocalUser(username);
}

async function saveUser(username, passwordHash) {
  const fb = await safeGetFirebase();
  if (fb?.db?.collection) {
    try {
      await withTimeout(fb.db.collection("users").add({ username, password: passwordHash }), "Firebase save");
      return "firebase";
    } catch (e) {
      console.warn("⚠️ Firebase save failed, storing locally:", e?.message || e);
    }
  }
  setLocalUser(username, passwordHash);
  return "memory";
}

app.post("/api/register", async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: "Missing credentials" });

  try {
    const existing = await findUser(username);
    if (existing) return res.status(400).json({ error: "User exists" });

    const hash = await bcrypt.hash(password, 10);
    const storage = await saveUser(username, hash);
    const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: "2h" });
    res.json({ username, token, storage });
  } catch (e) {
    console.error("Register error:", e);
    res.status(500).json({ error: "Registration failed." });
  }
});

app.post("/api/login", async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: "Missing credentials" });

  try {
    const user = await findUser(username);
    if (!user) return res.status(400).json({ error: "User not found" });

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(400).json({ error: "Wrong password" });

    const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: "2h" });
    res.json({ username, token });
  } catch (e) {
    console.error("Login error:", e);
    res.status(500).json({ error: "Login failed." });
  }
});


app.get("/api/profile", requireAuth, (req, res) => {
  const username = req.authUser;
  const profile =
    userProfiles.get(username) || {
      username,
      fullName: "",
      mobile: "",
      location: "",
      profilePic: "",
      bio: "",
    };

  res.json({ profile });
});

app.post("/api/profile", requireAuth, (req, res) => {
  const username = req.authUser;
  const body = req.body || {};
  const profile = {
    username,
    fullName: String(body.fullName || "").slice(0, 80),
    mobile: String(body.mobile || "").slice(0, 30),
    location: String(body.location || "").slice(0, 80),
    profilePic: String(body.profilePic || "").slice(0, 300),
    bio: String(body.bio || "").slice(0, 400),
  };

  userProfiles.set(username, profile);
  res.json({ message: "Profile saved", profile });
});



/* ---------------------------
   🧠 AI Learning Memory + Adaptive Engine + Knowledge Base
--------------------------- */
app.get("/api/learning-memory", requireAuth, (req, res) => {
  const memory = getMemory(req.authUser);
  res.json({ memory });
});

app.post("/api/learning-memory", requireAuth, (req, res) => {
  const memory = getMemory(req.authUser);
  const { weakTopics, strongTopics, learningStyle } = req.body || {};
  if (Array.isArray(weakTopics)) memory.weakTopics = weakTopics.map((x) => normalizeTopic(x)).slice(0, 12);
  if (Array.isArray(strongTopics)) memory.strongTopics = strongTopics.map((x) => normalizeTopic(x)).slice(0, 12);
  if (learningStyle) memory.learningStyle = String(learningStyle).slice(0, 40);
  memory.updatedAt = Date.now();
  res.json({ memory });
});

app.post("/api/learning-style", requireAuth, (req, res) => {
  const memory = getMemory(req.authUser);
  memory.learningStyle = String(req.body?.learningStyle || "balanced").slice(0, 40);
  memory.updatedAt = Date.now();
  res.json({ memory });
});

app.post("/api/quiz-result", requireAuth, (req, res) => {
  const { topic = "general", correct = false } = req.body || {};
  const perf = updateQuizPerformance(req.authUser, topic, Boolean(correct));
  const recommendation = buildStudyRecommendation(req.authUser);
  addKnowledgeEntry({
    type: "quiz-result",
    user: req.authUser,
    topic: normalizeTopic(topic),
    content: `Quiz result on ${topic}: ${correct ? "correct" : "incorrect"}`,
  });
  res.json({ performance: perf, recommendation });
});

app.get("/api/adaptive-quiz", requireAuth, (req, res) => {
  const topic = normalizeTopic(String(req.query.topic || "recursion"));
  const memory = getMemory(req.authUser);
  const difficulty = chooseDifficulty(memory, topic);
  const bank = ADAPTIVE_QUESTION_BANK[topic] || ADAPTIVE_QUESTION_BANK.recursion;
  const questions = bank[difficulty] || bank.easy;
  const question = questions[Math.floor(Math.random() * questions.length)];
  res.json({ topic, difficulty, question });
});

app.get("/api/study-recommendation", requireAuth, (req, res) => {
  const rec = buildStudyRecommendation(req.authUser);
  res.json(rec);
});

app.post("/api/group-insights", requireAuth, (req, res) => {
  const room = String(req.body?.room || "");
  if (!room) return res.status(400).json({ error: "Room is required" });
  const rm = rooms[room] || { messages: [] };
  const insight = refreshGroupInsight(room, rm.messages || []);
  res.json({ insight });
});

app.get("/api/group-insights/:room", requireAuth, (req, res) => {
  const room = req.params.room;
  const rm = rooms[room] || { messages: [] };
  const insight = groupInsightsByRoom.get(room) || refreshGroupInsight(room, rm.messages || []);
  res.json({ insight });
});

app.get("/api/knowledge-base/search", requireAuth, (req, res) => {
  const q = String(req.query.q || "").trim().toLowerCase();
  if (!q) return res.json({ results: [] });
  const results = knowledgeBase
    .filter((e) => String(e.content || "").toLowerCase().includes(q) || String(e.topic || "").toLowerCase().includes(q))
    .slice(-25)
    .reverse();
  res.json({ results });
});

/* ---------------------------
   🌐 Serve Frontend
--------------------------- */
app.get("*", (req, res) => {
  res.sendFile(path.join(CLIENT_DIR, "index.html"));
});

/* ---------------------------
   ⚡ Socket.io Logic
   - All socket handlers must be inside io.on('connection')
--------------------------- */
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error("No token"));
  try {
    const user = jwt.verify(token, JWT_SECRET);
    socket.username = user.username;
    next();
  } catch {
    next(new Error("Invalid token"));
  }
});


const userProfiles = new Map();

function getBearerToken(req) {
  const hdr = req.headers.authorization || "";
  if (!hdr.startsWith("Bearer ")) return null;
  return hdr.slice(7);
}

function requireAuth(req, res, next) {
  const token = getBearerToken(req);
  if (!token) return res.status(401).json({ error: "Missing token" });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.authUser = payload.username;
    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
}

const rooms = {};

io.on("connection", (socket) => {
  console.log("🟢 Connected:", socket.username);

  const ensureRoom = (room) => {
    if (!rooms[room])
      rooms[room] = { users: [], peerIds: {}, tasks: [], messages: [], scores: {}, timer: null, quizIndex: -1, quizActive: false, whiteboardStrokes: [], sharedNotes: { text: "", rev: 0 } };
    return rooms[room];
  };

  socket.on("joinRoom", ({ room }, ack) => {
    socket.join(room);
    const rm = ensureRoom(room);
    if (!rm.users.includes(socket.username)) rm.users.push(socket.username);
    rm.peerIds[socket.username] = socket.id;
    io.to(room).emit("roomState", rm);
    if (typeof ack === "function") ack({ ok: true, room });
  });

  socket.on("leaveRoom", ({ room }) => {
    const rm = rooms[room];
    if (!rm) return;
    rm.users = rm.users.filter((u) => u !== socket.username);
    delete rm.peerIds[socket.username];
    io.to(room).emit("updateUsers", rm.users);
    io.to(room).emit("roomState", rm);
    if (typeof ack === "function") ack({ ok: true, room });
  });

  socket.on("chatMessage", ({ room, message }) => {
    const rm = ensureRoom(room);
    const msg = { user: socket.username, message, createdAt: Date.now() };
    rm.messages.push(msg);
    refreshGroupInsight(room, rm.messages);
    addKnowledgeEntry({ type: "group-chat", room, user: socket.username, topic: inferTopic(message), content: message });
    io.to(room).emit("chatMessage", msg);
  });

  socket.on("addTask", ({ room, text }) => {
    const rm = ensureRoom(room);
    rm.tasks.push({ text, done: false });
    io.to(room).emit("updateTasks", rm.tasks);
  });

  socket.on("toggleTask", ({ room, idx }) => {
    const rm = ensureRoom(room);
    if (!rm.tasks[idx]) return;
    rm.tasks[idx].done = !rm.tasks[idx].done;
    io.to(room).emit("updateTasks", rm.tasks);
  });

  socket.on("whiteboardDraw", ({ room, stroke }) => {
    const rm = ensureRoom(room);
    if (!stroke) return;
    rm.whiteboardStrokes.push(stroke);
    if (rm.whiteboardStrokes.length > 2000) rm.whiteboardStrokes = rm.whiteboardStrokes.slice(-2000);
    socket.to(room).emit("whiteboardDraw", { stroke });
  });

  socket.on("whiteboardClear", ({ room }) => {
    const rm = ensureRoom(room);
    rm.whiteboardStrokes = [];
    io.to(room).emit("whiteboardClear");
  });

  socket.on("screenShareOffer", ({ room, targetId, offer }) => {
    if (!room || !offer) return;
    if (targetId === "__broadcast__") {
      socket.to(room).emit("screenShareOffer", { fromId: socket.id, fromUser: socket.username, offer, room });
      return;
    }
    if (!targetId) return;
    io.to(targetId).emit("screenShareOffer", { fromId: socket.id, fromUser: socket.username, offer, room });
  });

  socket.on("screenShareAnswer", ({ room, targetId, answer }) => {
    if (!room || !targetId || !answer) return;
    io.to(targetId).emit("screenShareAnswer", { fromId: socket.id, answer, room });
  });

  socket.on("screenShareIceCandidate", ({ room, targetId, candidate }) => {
    if (!room || !targetId || !candidate) return;
    io.to(targetId).emit("screenShareIceCandidate", { fromId: socket.id, candidate, room });
  });

  socket.on("screenShareStarted", ({ room }) => {
    if (!room) return;
    socket.to(room).emit("screenShareStarted", { fromId: socket.id, fromUser: socket.username });
  });

  socket.on("screenShareStopped", ({ room }) => {
    if (!room) return;
    socket.to(room).emit("screenShareStopped", { fromId: socket.id });
  });


  socket.on("sharedNotesSync", ({ room }) => {
    const rm = ensureRoom(room);
    io.to(socket.id).emit("sharedNotesState", rm.sharedNotes || { text: "", rev: 0 });
  });

  socket.on("sharedNotesOperation", ({ room, baseRev, op }, ack) => {
    const rm = ensureRoom(room);
    rm.sharedNotes = rm.sharedNotes || { text: "", rev: 0 };
    const notes = rm.sharedNotes;

    if (!op || typeof op.start !== "number" || typeof op.deleteCount !== "number" || typeof op.insertText !== "string") {
      if (typeof ack === "function") ack({ ok: false, reason: "invalid_operation", state: notes });
      return;
    }

    if (baseRev !== notes.rev) {
      io.to(socket.id).emit("sharedNotesState", notes);
      if (typeof ack === "function") ack({ ok: false, reason: "revision_mismatch", state: notes });
      return;
    }

    const start = Math.max(0, Math.min(op.start, notes.text.length));
    const del = Math.max(0, Math.min(op.deleteCount, notes.text.length - start));
    const nextText = notes.text.slice(0, start) + op.insertText + notes.text.slice(start + del);

    notes.text = nextText;
    notes.rev += 1;

    io.to(socket.id).emit("sharedNotesState", notes);
    socket.to(room).emit("sharedNotesState", notes);
    if (typeof ack === "function") ack({ ok: true, rev: notes.rev });
  });

  socket.on("startTimer", ({ room, durationSec }) => {
    const rm = ensureRoom(room);
    if (rm.timer?.timeout) clearTimeout(rm.timer.timeout);
    const endTime = Date.now() + durationSec * 1000;
    rm.timer = {
      active: true,
      endTime,
      timeout: setTimeout(() => {
        rm.timer = null;
        io.to(room).emit("updateTimer", null);
      }, durationSec * 1000),
    };
    io.to(room).emit("updateTimer", { endTime });
  });

  socket.on("stopTimer", ({ room }) => {
    const rm = ensureRoom(room);
    if (rm.timer?.timeout) clearTimeout(rm.timer.timeout);
    rm.timer = null;
    io.to(room).emit("updateTimer", null);
  });

  // Knowledge Bite (now inside connection handler, uses socket)
  socket.on("getKnowledgeBite", async ({ room }) => {
    try {
      const resp = await fetch("https://api.api-ninjas.com/v1/quotes?category=success", {
        headers: { "X-Api-Key": process.env.NINJA_API_KEY || "" },
      });

      let quote = "Keep learning — knowledge is power!";
      if (resp.ok) {
        const data = await resp.json();
        quote = data?.[0]?.quote || quote;
      }

      console.log("🧠 Knowledge Bite sent:", quote.slice(0, 60));
      io.to(room).emit("knowledgeBite", { text: quote, user: socket.username });
    } catch (err) {
      console.error("❌ Knowledge Bite error:", err?.message || err);
      io.to(room).emit("knowledgeBite", {
        text: "Stay curious — every day is a learning day!",
        user: "System",
      });
    }
  });

  // QUIZ handlers (single source of truth - QUIZ declared above)
  socket.on("startQuiz", ({ room }) => {
    const rm = ensureRoom(room);
    rm.quizIndex = 0;
    rm.scores = rm.scores || {};
    rm.quizActive = true;
    console.log(`🎮 Quiz started by ${socket.username} in ${room}`);
    io.to(room).emit("quizStarted", { question: QUIZ[0] });
  });

  socket.on("submitAnswer", ({ room, answerIndex }) => {
    const rm = ensureRoom(room);
    if (!rm.quizActive) return;

    const idx = rm.quizIndex;
    const q = QUIZ[idx];
    if (!q) return;

    const correct = answerIndex === q.answerIndex;
    updateQuizPerformance(socket.username, "general-quiz", correct);
    if (correct) {
      rm.scores[socket.username] = (rm.scores[socket.username] || 0) + 1;
      io.to(room).emit("quizFeedback", { user: socket.username, correct: true });
    } else {
      io.to(socket.id).emit("quizFeedback", { user: socket.username, correct: false, hint: q.hint });
    }

    if (idx + 1 < QUIZ.length) {
      rm.quizIndex++;
      io.to(room).emit("quizNext", { question: QUIZ[rm.quizIndex] });
    } else {
      rm.quizActive = false;
      io.to(room).emit("quizEnded", rm.scores);
    }
  });

  socket.on("disconnect", () => {
    Object.keys(rooms).forEach((room) => {
      const rm = rooms[room];
      if (!rm) return;
      rm.users = rm.users.filter((u) => u !== socket.username);
      delete rm.peerIds[socket.username];
      io.to(room).emit("updateUsers", rm.users);
      io.to(room).emit("roomState", rm);
    });
  });
});

/* ---------------------------
   🚀 Start Server
--------------------------- */
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`✅ Server running at http://localhost:${PORT}`));

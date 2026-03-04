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
function localAiRespond(prompt) {
  const p = (prompt || "").toLowerCase();
  if (!p) return "Please enter a topic to explain!";
  if (p.includes("gravity")) return "Gravity is the force that attracts objects toward each other — it keeps you on Earth!";
  if (p.includes("pomodoro")) return "Pomodoro: focus 25 minutes, break 5 minutes. Repeat 4 times for one streak!";
  return "I'm your study assistant — ask me about any concept or definition.";
}

/* ---------------------------
   🤖 AI Chat Endpoint
--------------------------- */
app.post("/api/ai", async (req, res) => {
  const { prompt } = req.body || {};
  if (!prompt) return res.status(400).json({ reply: "No prompt provided." });

  try {
    if (groq) {
      const completion = await groq.chat.completions.create({
        model: "llama-3.3-70b-versatile",
        messages: [
          { role: "system", content: "You are a helpful study bot explaining simply with examples." },
          { role: "user", content: prompt },
        ],
      });
      const text = completion?.choices?.[0]?.message?.content?.trim();
      if (text) return res.json({ reply: text });
    }
    res.json({ reply: localAiRespond(prompt) });
  } catch (err) {
    console.error("❌ AI error:", err?.message || err);
    res.json({ reply: localAiRespond(prompt) });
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
      return res.json({ summary: localAiRespond(text) });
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
      return res.json({ summary: localAiRespond(shortText) });
    }

    res.status(400).json({ summary: "No input provided." });
  } catch (err) {
    console.error("❌ Summarize error:", err);
    res.status(500).json({ summary: "AI summarization failed." });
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
   🔐 Auth (lazy-load Firebase helper)
   - We lazy-import ./firebase.js at runtime so the server can start without
     immediately trying to resolve Firestore DNS. If you migrated to Supabase,
     replace firebase.js with an equivalent that exports getUserByUsername and db.
--------------------------- */
async function safeGetFirebase() {
  try {
    const mod = await import("./firebase.js");
    return mod;
  } catch (e) {
    console.warn("⚠️ Could not import ./firebase.js:", e?.message || e);
    return null;
  }
}

app.post("/api/register", async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: "Missing credentials" });

  const fb = await safeGetFirebase();
  if (!fb || !fb.getUserByUsername || !fb.db) {
    return res.status(500).json({ error: "User storage not available. Check firebase/supabase setup." });
  }

  try {
    const existing = await fb.getUserByUsername(username);
    if (existing) return res.status(400).json({ error: "User exists" });

    const hash = await bcrypt.hash(password, 10);
    await fb.db.collection("users").add({ username, password: hash });
    const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: "2h" });
    res.json({ username, token });
  } catch (e) {
    console.error("Register error:", e);
    res.status(500).json({ error: "Registration failed." });
  }
});

app.post("/api/login", async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: "Missing credentials" });

  const fb = await safeGetFirebase();
  if (!fb || !fb.getUserByUsername) {
    return res.status(500).json({ error: "User storage not available. Check firebase/supabase setup." });
  }

  try {
    const user = await fb.getUserByUsername(username);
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

const rooms = {};

io.on("connection", (socket) => {
  console.log("🟢 Connected:", socket.username);

  const ensureRoom = (room) => {
    if (!rooms[room])
      rooms[room] = { users: [], tasks: [], messages: [], scores: {}, timer: null, quizIndex: -1, quizActive: false };
    return rooms[room];
  };

  socket.on("joinRoom", ({ room }) => {
    socket.join(room);
    const rm = ensureRoom(room);
    if (!rm.users.includes(socket.username)) rm.users.push(socket.username);
    io.to(room).emit("roomState", rm);
  });

  socket.on("leaveRoom", ({ room }) => {
    const rm = rooms[room];
    if (!rm) return;
    rm.users = rm.users.filter((u) => u !== socket.username);
    io.to(room).emit("updateUsers", rm.users);
  });

  socket.on("chatMessage", ({ room, message }) => {
    const rm = ensureRoom(room);
    const msg = { user: socket.username, message, createdAt: Date.now() };
    rm.messages.push(msg);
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
      io.to(room).emit("updateUsers", rm.users);
    });
  });
});

/* ---------------------------
   🚀 Start Server
--------------------------- */
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`✅ Server running at http://localhost:${PORT}`));

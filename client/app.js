let socket = null;
let token = null;
let me = null;
let currentRoom = null;
let localTimerInterval = null;
let roomPeerIds = {};
let sharedNotesRev = 0;
let sharedNotesText = "";
let sharedNotesApplyingRemote = false;
let sharedNotesAckTimer = null;
let sharedNotesRoomReady = false;

/* ---------- AUTH ELEMENTS ---------- */
const authSection = document.getElementById("auth-section");
const chatSection = document.getElementById("chat-section");
const tasksSection = document.getElementById("tasks-section");
const timerSection = document.getElementById("timer-section");
const quizSection = document.getElementById("quiz-section");
const materialsSection = document.getElementById("materials-section");
const knowledgeSection = document.getElementById("knowledge-section");
const whiteboardSection = document.getElementById("whiteboard-section");

const authMsg = document.getElementById("auth-msg");
const btnLogin = document.getElementById("btn-login");
const btnRegister = document.getElementById("btn-register");
const btnLogout = document.getElementById("btn-logout");
const authUsername = document.getElementById("auth-username");
const authPassword = document.getElementById("auth-password");
const meUsernameSpan = document.getElementById("me-username");

/* ---------- ROOM / USERS ---------- */
const roomInput = document.getElementById("room");
const joinBtn = document.getElementById("join-btn");
const leaveBtn = document.getElementById("leave-btn");
const usersList = document.getElementById("users-list");

/* ---------- CHAT ---------- */
const chatBox = document.getElementById("chat");
const chatInput = document.getElementById("chat-input");
const sendChatBtn = document.getElementById("send-chat");

/* ---------- TASKS ---------- */
const taskInput = document.getElementById("task-input");
const addTaskBtn = document.getElementById("add-task");
const tasksList = document.getElementById("tasks-list");

/* ---------- TIMER ---------- */
const timerDisplay = document.getElementById("timer-display");
const startTimerBtn = document.getElementById("start-timer");
const stopTimerBtn = document.getElementById("stop-timer");
const timerSelect = document.getElementById("timer-length");

/* ---------- KNOWLEDGE BITE ---------- */
const kbBtn = document.getElementById("kb-btn");
const kbBox = document.getElementById("kb-box");

/* ---------- QUIZ ---------- */
const startQuizBtn = document.getElementById("start-quiz");
const quizQuestionDiv = document.getElementById("quiz-question");
const quizOptionsDiv = document.getElementById("quiz-options");
const quizFeedbackDiv = document.getElementById("quiz-feedback");
const scoresList = document.getElementById("scores-list");


/* ---------- PROFILE ---------- */
const profileFullName = document.getElementById("profile-fullname");
const profileMobile = document.getElementById("profile-mobile");
const profileLocation = document.getElementById("profile-location");
const profilePic = document.getElementById("profile-pic");
const profileBio = document.getElementById("profile-bio");
const profilePreview = document.getElementById("profile-preview");
const profileMsg = document.getElementById("profile-msg");
const saveProfileBtn = document.getElementById("save-profile");

/* ---------- WHITEBOARD ---------- */
const whiteboardCanvas = document.getElementById("whiteboard-canvas");
const wbColorInput = document.getElementById("wb-color");
const wbSizeInput = document.getElementById("wb-size");
const wbClearBtn = document.getElementById("wb-clear");
const wbCtx = whiteboardCanvas?.getContext("2d");
let isDrawing = false;
let lastPoint = null;

/* ---------- SCREEN SHARE ---------- */
const startScreenShareBtn = document.getElementById("start-screen-share");
const stopScreenShareBtn = document.getElementById("stop-screen-share");
const screenShareVideo = document.getElementById("screen-share-video");
const screenShareStatus = document.getElementById("screen-share-status");
let screenStream = null;
const peerConnections = new Map();
const remoteStreams = new Map();
let activeViewerId = null;


/* ---------- SHARED NOTES ---------- */
const sharedNotesEditor = document.getElementById("shared-notes-editor");
const sharedNotesStatus = document.getElementById("shared-notes-status");


/* ---------- AI INTELLIGENCE ---------- */
const learningStyleSelect = document.getElementById("learning-style-select");
const saveLearningStyleBtn = document.getElementById("save-learning-style");
const loadMemoryBtn = document.getElementById("load-memory");
const loadRecommendationBtn = document.getElementById("load-recommendation");
const loadGroupInsightBtn = document.getElementById("load-group-insight");
const knowledgeSearchInput = document.getElementById("knowledge-search-input");
const searchKnowledgeBtn = document.getElementById("search-knowledge");
const intelResults = document.getElementById("intel-results");

/* ---------- YOUTUBE LECTURE AI ---------- */
const ytLectureUrlInput = document.getElementById("yt-lecture-url");
const ytLectureTranscriptInput = document.getElementById("yt-lecture-transcript");
const analyzeYtLectureBtn = document.getElementById("analyze-yt-lecture");
const copyYtPackBtn = document.getElementById("copy-yt-pack");
const youtubeAiOutput = document.getElementById("youtube-ai-output");

/* ---------- UPLOAD ---------- */
const uploadForm = document.getElementById("upload-form");
const fileInput = document.getElementById("file-input");
const materialsList = document.getElementById("materials-list");


async function parseApiJson(res, fallbackMessage) {
  const raw = await res.text();
  try {
    return JSON.parse(raw);
  } catch {
    const snippet = raw.slice(0, 120).replace(/\s+/g, " ").trim();
    throw new Error(
      fallbackMessage ||
        `Server returned non-JSON response${snippet ? `: ${snippet}` : "."}`
    );
  }
}

/* ======================================
   AUTH
====================================== */
btnLogin.addEventListener("click", async () => {
  const username = authUsername.value.trim();
  const password = authPassword.value.trim();
  if (!username || !password) return (authMsg.innerText = "Enter credentials.");

  authMsg.innerText = "Logging in...";
  try {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const j = await parseApiJson(res, "Login API returned invalid response.");
    if (!res.ok) throw new Error(j.error);
    token = j.token;
    me = j.username;
    localStorage.setItem("study_token", token);
    localStorage.setItem("study_user", me);
    onAuthSuccess();
  } catch (err) {
    authMsg.innerText = err.message;
  }
});

btnRegister.addEventListener("click", async () => {
  const username = authUsername.value.trim();
  const password = authPassword.value.trim();
  if (!username || !password) return (authMsg.innerText = "Enter credentials.");

  authMsg.innerText = "Registering...";
  try {
    const res = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const j = await parseApiJson(res, "Register API returned invalid response.");
    if (!res.ok) throw new Error(j.error);
    token = j.token;
    me = j.username;
    localStorage.setItem("study_token", token);
    localStorage.setItem("study_user", me);
    onAuthSuccess();
  } catch (err) {
    authMsg.innerText = `${err.message}. If user already exists, click Login.`;
  }
});

btnLogout.addEventListener("click", () => {
  token = null;
  me = null;
  currentRoom = null;
  socket?.disconnect();
  socket = null;
  localStorage.clear();
  showSection("auth-section");
  btnLogout.classList.add("hidden");
  meUsernameSpan.innerText = "";
  roomPeerIds = {};
  sharedNotesRoomReady = false;
  stopScreenShare();
  applySharedNotesState({ text: "", rev: 0 });
  setProfileForm({});
});

/* ======================================
   AUTH SUCCESS → INIT SOCKET
====================================== */
function onAuthSuccess() {
  authMsg.innerText = "";
  meUsernameSpan.innerText = me;
  btnLogout.classList.remove("hidden");
  showSection("chat-section");

  socket = io({ auth: { token } });

  socket.on("roomState", (state) => {
    renderUsers(state.users || []);
    renderTasks(state.tasks || []);
    chatBox.innerHTML = "";
    (state.messages || []).forEach(addChatMessage);
    renderWhiteboard(state.whiteboardStrokes || []);
    roomPeerIds = state.peerIds || {};
    if (currentRoom && (state.users || []).includes(me)) {
      sharedNotesRoomReady = true;
      socket.emit("sharedNotesSync", { room: currentRoom });
    }
  });

  socket.on("updateUsers", renderUsers);
  socket.on("updateTasks", renderTasks);
  socket.on("chatMessage", addChatMessage);
  socket.on("whiteboardDraw", ({ stroke }) => drawStroke(stroke));
  socket.on("whiteboardClear", clearWhiteboardLocal);
  socket.on("screenShareOffer", handleScreenShareOffer);
  socket.on("screenShareAnswer", handleScreenShareAnswer);
  socket.on("screenShareIceCandidate", handleScreenShareCandidate);
  socket.on("screenShareStopped", handleScreenShareStopped);
  socket.on("sharedNotesState", applySharedNotesState);

  loadProfile();
}

/* ======================================
   ROOM
====================================== */
joinBtn.addEventListener("click", () => {
  const room = roomInput.value.trim();
  if (!room) return alert("Enter room name");
  if (!socket || !socket.connected) {
    updateSharedNotesStatus("Please login first, then join a room.");
    return;
  }
  currentRoom = room;
  sharedNotesRoomReady = false;
  updateSharedNotesStatus(`Joining room "${room}"...`);

  let joinAcked = false;
  socket.emit("joinRoom", { room }, (ack) => {
    joinAcked = true;
    if (!ack?.ok) {
      updateSharedNotesStatus("Failed to join room.");
      return;
    }
    sharedNotesRoomReady = true;
    updateSharedNotesStatus("Room connected. Syncing notes...");
    socket.emit("sharedNotesSync", { room });
  });

  setTimeout(() => {
    if (!joinAcked && currentRoom === room) {
      updateSharedNotesStatus("Room join taking longer than expected...");
    }
  }, 2000);
});

leaveBtn.addEventListener("click", () => {
  if (!currentRoom) return;
  socket.emit("leaveRoom", { room: currentRoom });
  currentRoom = null;
  usersList.innerHTML = "";
  chatBox.innerHTML = "";
  clearWhiteboardLocal();
  roomPeerIds = {};
  sharedNotesRoomReady = false;
  stopScreenShare();
  applySharedNotesState({ text: "", rev: 0 });
});

/* ======================================
   CHAT
====================================== */
sendChatBtn.addEventListener("click", async () => {
  const msg = chatInput.value.trim();
  if (!msg || !currentRoom) return;

  if (msg.startsWith("/ai ")) {
    const prompt = msg.slice(4);
    addChatMessage({ user: me, message: prompt });

    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, user: me, room: currentRoom }),
      });
      const j = await parseApiJson(res, "AI API returned invalid response.");
      addChatMessage({ user: "🤖 Study Buddy", message: j.reply });
      if (j.question) {
        addChatMessage({ user: "🧠 Quick Check", message: j.question });
      }
    } catch {
      addChatMessage({ user: "🤖 AI", message: "❌ AI unavailable." });
    }

    chatInput.value = "";
    return;
  }

  socket.emit("chatMessage", { room: currentRoom, message: msg });
  chatInput.value = "";
});

function addChatMessage(m) {
  const p = document.createElement("p");
  p.innerHTML = `<b>${escapeHtml(m.user)}:</b> ${escapeHtml(m.message)}`;
  chatBox.appendChild(p);
  chatBox.scrollTop = chatBox.scrollHeight;
}

/* ======================================
   TASKS
====================================== */
addTaskBtn.addEventListener("click", () => {
  const text = taskInput.value.trim();
  if (!text || !currentRoom) return;
  socket.emit("addTask", { room: currentRoom, text });
  taskInput.value = "";
});

tasksList.addEventListener("click", (e) => {
  const li = e.target.closest("li");
  if (!li) return;
  socket.emit("toggleTask", { room: currentRoom, idx: li.dataset.idx });
});

function renderTasks(tasks = []) {
  tasksList.innerHTML = tasks
    .map(
      (t, i) =>
        `<li data-idx="${i}" style="cursor:pointer">${t.done ? "✔ " : ""}${escapeHtml(
          t.text
        )}</li>`
    )
    .join("");
}

/* ======================================
   USERS
====================================== */
function renderUsers(users = []) {
  usersList.innerHTML = users.map((u) => `<li>${escapeHtml(u)}</li>`).join("");
}

/* ======================================
   KNOWLEDGE BITE
====================================== */
kbBtn.addEventListener("click", async () => {
  const res = await fetch("/api/knowledge-bite");
  const j = await parseApiJson(res, "Knowledge bite API returned invalid response.");
  kbBox.textContent = j.bite;
  kbBox.classList.add("show");
  setTimeout(() => kbBox.classList.remove("show"), 3500);
});

/* ======================================
   TIMER (POMODORO)
====================================== */
startTimerBtn.addEventListener("click", () => {
  const dur = Number(timerSelect.value);
  startLocalTimer(Date.now() + dur * 1000);
});

stopTimerBtn.addEventListener("click", () => {
  clearInterval(localTimerInterval);
  timerDisplay.textContent = "Stopped.";
});

function startLocalTimer(end) {
  clearInterval(localTimerInterval);
  const tick = () => {
    const left = Math.max(0, Math.floor((end - Date.now()) / 1000));
    const m = String(Math.floor(left / 60)).padStart(2, "0");
    const s = String(left % 60).padStart(2, "0");
    timerDisplay.textContent = `${m}:${s}`;
    if (left <= 0) {
      clearInterval(localTimerInterval);
      timerDisplay.textContent = "✅ Session Complete!";
    }
  };
  tick();
  localTimerInterval = setInterval(tick, 1000);
}

/* ======================================
   QUIZ
====================================== */
startQuizBtn.addEventListener("click", () => {
  socket.emit("startQuiz", { room: currentRoom });
});

function showQuizQuestion(q) {
  quizQuestionDiv.textContent = q.question;
  quizOptionsDiv.innerHTML = "";
  q.options.forEach((opt, i) => {
    const btn = document.createElement("button");
    btn.textContent = opt;
    btn.onclick = () =>
      socket.emit("submitAnswer", { room: currentRoom, answerIndex: i });
    quizOptionsDiv.appendChild(btn);
  });
}

function updateScores(scores = {}) {
  scoresList.innerHTML = Object.entries(scores)
    .map(([u, sc]) => `<li>${u}: ${sc}</li>`)
    .join("");
}


/* ======================================
   WHITEBOARD
====================================== */
if (whiteboardCanvas && wbCtx) {
  wbCtx.lineCap = "round";
  wbCtx.lineJoin = "round";

  const getPoint = (evt) => {
    const rect = whiteboardCanvas.getBoundingClientRect();
    return {
      x: ((evt.clientX - rect.left) * whiteboardCanvas.width) / rect.width,
      y: ((evt.clientY - rect.top) * whiteboardCanvas.height) / rect.height,
    };
  };

  const start = (evt) => {
    if (!currentRoom) return;
    isDrawing = true;
    lastPoint = getPoint(evt);
  };

  const move = (evt) => {
    if (!isDrawing || !lastPoint || !currentRoom) return;
    const point = getPoint(evt);
    const stroke = {
      from: lastPoint,
      to: point,
      color: wbColorInput.value,
      size: Number(wbSizeInput.value),
    };
    drawStroke(stroke);
    socket?.emit("whiteboardDraw", { room: currentRoom, stroke });
    lastPoint = point;
  };

  const stop = () => {
    isDrawing = false;
    lastPoint = null;
  };

  whiteboardCanvas.addEventListener("pointerdown", start);
  whiteboardCanvas.addEventListener("pointermove", move);
  whiteboardCanvas.addEventListener("pointerup", stop);
  whiteboardCanvas.addEventListener("pointerleave", stop);

  wbClearBtn?.addEventListener("click", () => {
    if (!currentRoom) return;
    socket?.emit("whiteboardClear", { room: currentRoom });
  });
}

function drawStroke(stroke) {
  if (!wbCtx || !stroke?.from || !stroke?.to) return;
  wbCtx.strokeStyle = stroke.color || "#1f2937";
  wbCtx.lineWidth = Number(stroke.size) || 3;
  wbCtx.beginPath();
  wbCtx.moveTo(stroke.from.x, stroke.from.y);
  wbCtx.lineTo(stroke.to.x, stroke.to.y);
  wbCtx.stroke();
}

function clearWhiteboardLocal() {
  if (!wbCtx || !whiteboardCanvas) return;
  wbCtx.clearRect(0, 0, whiteboardCanvas.width, whiteboardCanvas.height);
}

function renderWhiteboard(strokes = []) {
  clearWhiteboardLocal();
  strokes.forEach(drawStroke);
}



/* ======================================
   SHARED NOTES (operation-based collaborative editing)
====================================== */
function updateSharedNotesStatus(text) {
  if (sharedNotesStatus) sharedNotesStatus.textContent = text;
}

function applySharedNotesState(state = { text: "", rev: 0 }) {
  if (sharedNotesAckTimer) clearTimeout(sharedNotesAckTimer);
  sharedNotesApplyingRemote = true;
  sharedNotesText = state.text || "";
  sharedNotesRev = Number(state.rev) || 0;
  if (sharedNotesEditor) sharedNotesEditor.value = sharedNotesText;
  updateSharedNotesStatus(`Synced • revision ${sharedNotesRev}`);
  sharedNotesApplyingRemote = false;
}

function buildTextOperation(prevText, nextText) {
  if (prevText === nextText) return null;

  let start = 0;
  while (
    start < prevText.length &&
    start < nextText.length &&
    prevText[start] === nextText[start]
  ) {
    start += 1;
  }

  let prevEnd = prevText.length - 1;
  let nextEnd = nextText.length - 1;
  while (prevEnd >= start && nextEnd >= start && prevText[prevEnd] === nextText[nextEnd]) {
    prevEnd -= 1;
    nextEnd -= 1;
  }

  const deleteCount = prevEnd >= start ? prevEnd - start + 1 : 0;
  const insertText = nextEnd >= start ? nextText.slice(start, nextEnd + 1) : "";

  return { start, deleteCount, insertText };
}

sharedNotesEditor?.addEventListener("input", () => {
  if (sharedNotesApplyingRemote) return;
  if (!socket || !socket.connected || !currentRoom) {
    updateSharedNotesStatus("Please login and join a room to enable real-time notes.");
    return;
  }
  if (!sharedNotesRoomReady) {
    updateSharedNotesStatus("Waiting for room connection before syncing notes...");
    return;
  }

  const nextText = sharedNotesEditor.value;
  const op = buildTextOperation(sharedNotesText, nextText);
  if (!op) return;

  updateSharedNotesStatus("Syncing changes...");

  if (sharedNotesAckTimer) clearTimeout(sharedNotesAckTimer);
  sharedNotesAckTimer = setTimeout(() => {
    updateSharedNotesStatus("Sync delay detected. Reconnecting state...");
    socket.emit("sharedNotesSync", { room: currentRoom });
  }, 2000);

  socket.emit(
    "sharedNotesOperation",
    {
      room: currentRoom,
      baseRev: sharedNotesRev,
      op,
    },
    (ack) => {
      if (sharedNotesAckTimer) clearTimeout(sharedNotesAckTimer);
      if (!ack?.ok) {
        if (ack?.state) applySharedNotesState(ack.state);
        updateSharedNotesStatus("Re-synced after conflict.");
        return;
      }
      updateSharedNotesStatus(`Synced • revision ${ack.rev}`);
    }
  );
});

/* ======================================
   SCREEN SHARE (WebRTC + Socket.io signaling)
====================================== */
const rtcConfig = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

function updateScreenStatus(text) {
  if (screenShareStatus) screenShareStatus.textContent = text;
}

function getOrCreatePeer(targetId) {
  if (peerConnections.has(targetId)) return peerConnections.get(targetId);
  const pc = new RTCPeerConnection(rtcConfig);
  peerConnections.set(targetId, pc);

  pc.onicecandidate = (evt) => {
    if (!evt.candidate || !currentRoom) return;
    socket?.emit("screenShareIceCandidate", {
      room: currentRoom,
      targetId,
      candidate: evt.candidate,
    });
  };

  pc.ontrack = (evt) => {
    remoteStreams.set(targetId, evt.streams[0]);
    if (screenShareVideo && (!screenShareVideo.srcObject || activeViewerId === targetId)) {
      activeViewerId = targetId;
      screenShareVideo.srcObject = evt.streams[0];
      updateScreenStatus("Viewing shared screen from your room.");
    }
  };

  return pc;
}

async function createOfferForViewer(targetId) {
  if (!screenStream) return;
  const pc = getOrCreatePeer(targetId);
  if (!pc.getSenders().length) {
    screenStream.getTracks().forEach((track) => pc.addTrack(track, screenStream));
  }
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  socket?.emit("screenShareOffer", { room: currentRoom, targetId, offer });
}

async function startScreenShare() {
  if (!currentRoom) return updateScreenStatus("Join a room first to start screen sharing.");
  try {
    screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    if (screenShareVideo) screenShareVideo.srcObject = screenStream;
    updateScreenStatus("You are sharing your screen now.");

    for (const [username, sid] of Object.entries(roomPeerIds || {})) {
      if (!sid || username === me || sid === socket.id) continue;
      await createOfferForViewer(sid);
    }

    screenStream.getVideoTracks()[0].onended = () => stopScreenShare();
  } catch {
    updateScreenStatus("Screen share denied/unavailable. Please allow browser permission.");
  }
}

function stopScreenShare() {
  if (screenStream) {
    screenStream.getTracks().forEach((track) => track.stop());
    screenStream = null;
  }

  for (const pc of peerConnections.values()) pc.close();
  peerConnections.clear();
  remoteStreams.clear();
  activeViewerId = null;

  if (currentRoom) socket?.emit("screenShareStopped", { room: currentRoom });
  if (screenShareVideo) screenShareVideo.srcObject = null;
  updateScreenStatus("Join a room and click Start Sharing to present coding, diagrams, or slides.");
}

async function handleScreenShareOffer({ fromId, offer, room }) {
  if (room !== currentRoom || !fromId || !offer) return;
  const pc = getOrCreatePeer(fromId);
  await pc.setRemoteDescription(new RTCSessionDescription(offer));
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  socket?.emit("screenShareAnswer", { room: currentRoom, targetId: fromId, answer });
}

async function handleScreenShareAnswer({ fromId, answer, room }) {
  if (room !== currentRoom || !fromId || !answer) return;
  const pc = peerConnections.get(fromId);
  if (!pc) return;
  await pc.setRemoteDescription(new RTCSessionDescription(answer));
}

async function handleScreenShareCandidate({ fromId, candidate, room }) {
  if (room !== currentRoom || !fromId || !candidate) return;
  const pc = getOrCreatePeer(fromId);
  try {
    await pc.addIceCandidate(new RTCIceCandidate(candidate));
  } catch {}
}

function handleScreenShareStopped({ fromId, room }) {
  if (room !== currentRoom) return;
  const pc = peerConnections.get(fromId);
  if (pc) pc.close();
  peerConnections.delete(fromId);
  remoteStreams.delete(fromId);
  if (activeViewerId === fromId) {
    activeViewerId = null;
    if (screenShareVideo) screenShareVideo.srcObject = null;
    updateScreenStatus("Screen share ended.");
  }
}

startScreenShareBtn?.addEventListener("click", startScreenShare);
stopScreenShareBtn?.addEventListener("click", stopScreenShare);

/* ======================================
   FILE UPLOAD (PDFs)
====================================== */
if (uploadForm) {
  uploadForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = fileInput.files[0];
    if (!file) return alert("Please choose a file first.");

    const formData = new FormData();
    formData.append("file", file);

    const res = await fetch("/api/upload", { method: "POST", body: formData });
    const j = await parseApiJson(res, "Upload API returned invalid response.");
    alert(j.message);
    loadMaterials();
  });
}

async function loadMaterials() {
  const res = await fetch("/api/uploads");
  const files = await parseApiJson(res, "Uploads API returned invalid response.");
  materialsList.innerHTML = files
    .map((f) => `<a href="${f.url}" target="_blank">${f.name}</a>`)
    .join("");
}


/* ======================================
   PROFILE
====================================== */
function setProfileForm(profile = {}) {
  if (profileFullName) profileFullName.value = profile.fullName || "";
  if (profileMobile) profileMobile.value = profile.mobile || "";
  if (profileLocation) profileLocation.value = profile.location || "";
  if (profilePic) profilePic.value = profile.profilePic || "";
  if (profileBio) profileBio.value = profile.bio || "";
  updateProfilePreview();
}

function updateProfilePreview() {
  if (!profilePreview || !profilePic) return;
  const src = profilePic.value.trim() || "https://via.placeholder.com/120?text=Profile";
  profilePreview.src = src;
}

profilePic?.addEventListener("input", updateProfilePreview);

async function loadProfile() {
  if (!token) return;
  try {
    const res = await fetch("/api/profile", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const j = await parseApiJson(res, "Profile API returned HTML instead of JSON. Make sure backend is running with npm start.");
    if (!res.ok) throw new Error(j.error || "Failed to load profile");
    setProfileForm(j.profile || {});
  } catch (e) {
    if (profileMsg) profileMsg.textContent = e.message;
  }
}

saveProfileBtn?.addEventListener("click", async () => {
  if (!token) {
    if (profileMsg) profileMsg.textContent = "Please login first.";
    return;
  }

  const payload = {
    fullName: profileFullName?.value.trim() || "",
    mobile: profileMobile?.value.trim() || "",
    location: profileLocation?.value.trim() || "",
    profilePic: profilePic?.value.trim() || "",
    bio: profileBio?.value.trim() || "",
  };

  try {
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const j = await parseApiJson(res, "Profile save failed: server returned HTML/non-JSON response.");
    if (!res.ok) throw new Error(j.error || "Failed to save profile");
    setProfileForm(j.profile || payload);
    if (profileMsg) profileMsg.textContent = "✅ Profile saved.";
  } catch (e) {
    if (profileMsg) profileMsg.textContent = e.message;
  }
});


/* ======================================
   AI INTELLIGENCE PANEL
====================================== */
function setIntelResults(text) {
  if (intelResults) intelResults.textContent = text;
}

async function authorizedGet(url) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiJson(res, `Invalid response from ${url}`);
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

async function authorizedPost(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body || {}),
  });
  const data = await parseApiJson(res, `Invalid response from ${url}`);
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

saveLearningStyleBtn?.addEventListener("click", async () => {
  if (!token) return setIntelResults("Please login first.");
  try {
    const learningStyle = learningStyleSelect?.value || "balanced";
    const data = await authorizedPost("/api/learning-style", { learningStyle });
    setIntelResults(`Saved learning style: ${data.memory.learningStyle}`);
  } catch (e) {
    setIntelResults(e.message);
  }
});

loadMemoryBtn?.addEventListener("click", async () => {
  if (!token) return setIntelResults("Please login first.");
  try {
    const data = await authorizedGet("/api/learning-memory");
    if (learningStyleSelect) learningStyleSelect.value = data.memory.learningStyle || "balanced";
    setIntelResults(
      `Learning Memory for ${data.memory.user || me}
Weak: ${(data.memory.weakTopics || []).join(", ") || "none"}
Strong: ${(data.memory.strongTopics || []).join(", ") || "none"}
Style: ${data.memory.learningStyle}`
    );
  } catch (e) {
    setIntelResults(e.message);
  }
});

loadRecommendationBtn?.addEventListener("click", async () => {
  if (!token) return setIntelResults("Please login first.");
  try {
    const data = await authorizedGet("/api/study-recommendation");
    setIntelResults(
      `Exam Readiness: ${data.readinessScore}%
Next Recommended: ${(data.nextRecommended || []).join(", ")}
Weak Topics: ${(data.weakTopics || []).join(", ") || "none"}`
    );
  } catch (e) {
    setIntelResults(e.message);
  }
});

loadGroupInsightBtn?.addEventListener("click", async () => {
  if (!token) return setIntelResults("Please login first.");
  if (!currentRoom) return setIntelResults("Join a room first to generate group insights.");
  try {
    const data = await authorizedPost("/api/group-insights", { room: currentRoom });
    setIntelResults(
      `${data.insight.summary}
Topic: ${data.insight.topic}
Key Points:
- ${(data.insight.keyPoints || []).join("\n- ") || "none"}`
    );
  } catch (e) {
    setIntelResults(e.message);
  }
});

searchKnowledgeBtn?.addEventListener("click", async () => {
  if (!token) return setIntelResults("Please login first.");
  const q = knowledgeSearchInput?.value.trim();
  if (!q) return setIntelResults("Enter a keyword to search knowledge base.");
  try {
    const data = await authorizedGet(`/api/knowledge-base/search?q=${encodeURIComponent(q)}`);
    if (!data.results?.length) return setIntelResults("No knowledge found yet for this keyword.");
    const lines = data.results.slice(0, 8).map((r, i) => `${i + 1}. [${r.type}] ${r.topic}: ${String(r.content).slice(0, 110)}`);
    setIntelResults(lines.join("\n"));
  } catch (e) {
    setIntelResults(e.message);
  }
});

/* ======================================
   SAFE TEXT
====================================== */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/* ======================================
   AUTO LOGIN
====================================== */
window.addEventListener("DOMContentLoaded", () => {
  const savedToken = localStorage.getItem("study_token");
  const savedUser = localStorage.getItem("study_user");
  if (savedToken && savedUser) {
    token = savedToken;
    me = savedUser;
    onAuthSuccess();
  }
});


/* ======================================
   YOUTUBE LECTURE AI PACK
====================================== */
function renderYoutubePack(data) {
  const flashcards = (data.flashcards || [])
    .slice(0, 8)
    .map((f, i) => `${i + 1}. Q: ${f.question}\n   A: ${f.answer}`)
    .join("\n");

  const quiz = (data.quiz || [])
    .slice(0, 6)
    .map((q, i) => {
      const opts = (q.options || [])
        .map((opt, idx) => `   ${String.fromCharCode(65 + idx)}. ${opt}`)
        .join("\n");
      return `${i + 1}) ${q.question}\n${opts}\n   ✅ Answer: ${String.fromCharCode(65 + (q.answerIndex || 0))} (${q.explanation || ""})`;
    })
    .join("\n\n");

  return `🎥 ${data.title || "Lecture"}\nSource: ${data.source} | Transcript: ${data.transcriptSource} (${data.transcriptWordCount} words)\n\n📌 SUMMARY\n${data.summary || ""}\n\n📝 NOTES\n${(data.notes || []).map((n) => `- ${n}`).join("\n")}\n\n🧠 FLASHCARDS\n${flashcards || "No flashcards generated."}\n\n❓ QUIZ\n${quiz || "No quiz generated."}\n\n🗺 MIND MAP\n${data.mindMapMarkdown || "No mind map generated."}`;
}

analyzeYtLectureBtn?.addEventListener("click", async () => {
  const url = ytLectureUrlInput?.value.trim();
  const transcript = ytLectureTranscriptInput?.value.trim() || "";

  if (!url) {
    if (youtubeAiOutput) youtubeAiOutput.textContent = "Please paste a YouTube lecture URL first.";
    return;
  }

  if (youtubeAiOutput) youtubeAiOutput.textContent = "Analyzing lecture... This may take a few seconds.";

  try {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch("/api/youtube-lecture-pack", {
      method: "POST",
      headers,
      body: JSON.stringify({ url, transcript, user: me || "guest", room: currentRoom || "" }),
    });

    const data = await parseApiJson(res, "Lecture analyzer returned invalid response.");
    if (!res.ok) {
      const detail = data?.detail ? ` (${data.detail})` : "";
      const tip = data?.tip ? `
${data.tip}` : "";
      throw new Error((data.error || "Lecture analysis failed.") + detail + tip);
    }

    const rendered = renderYoutubePack(data);
    if (youtubeAiOutput) youtubeAiOutput.textContent = rendered;
  } catch (err) {
    if (youtubeAiOutput) youtubeAiOutput.textContent = `❌ ${err.message}`;
  }
});

copyYtPackBtn?.addEventListener("click", async () => {
  const text = youtubeAiOutput?.textContent || "";
  if (!text.trim()) return;
  try {
    await navigator.clipboard.writeText(text);
    if (youtubeAiOutput) youtubeAiOutput.textContent = `${text}\n\n✅ Copied to clipboard.`;
  } catch {
    if (youtubeAiOutput) youtubeAiOutput.textContent = `${text}\n\n⚠️ Could not access clipboard in this browser.`;
  }
});

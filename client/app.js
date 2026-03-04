let socket = null;
let token = null;
let me = null;
let currentRoom = null;
let localTimerInterval = null;

/* ---------- AUTH ELEMENTS ---------- */
const authSection = document.getElementById("auth-section");
const chatSection = document.getElementById("chat-section");
const tasksSection = document.getElementById("tasks-section");
const timerSection = document.getElementById("timer-section");
const quizSection = document.getElementById("quiz-section");
const materialsSection = document.getElementById("materials-section");
const knowledgeSection = document.getElementById("knowledge-section");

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

/* ---------- UPLOAD ---------- */
const uploadForm = document.getElementById("upload-form");
const fileInput = document.getElementById("file-input");
const materialsList = document.getElementById("materials-list");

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
    const j = await res.json();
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
    const j = await res.json();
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
  });

  socket.on("updateUsers", renderUsers);
  socket.on("updateTasks", renderTasks);
  socket.on("chatMessage", addChatMessage);
}

/* ======================================
   ROOM
====================================== */
joinBtn.addEventListener("click", () => {
  const room = roomInput.value.trim();
  if (!room) return alert("Enter room name");
  currentRoom = room;
  socket.emit("joinRoom", { room });
});

leaveBtn.addEventListener("click", () => {
  if (!currentRoom) return;
  socket.emit("leaveRoom", { room: currentRoom });
  currentRoom = null;
  usersList.innerHTML = "";
  chatBox.innerHTML = "";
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
        body: JSON.stringify({ prompt }),
      });
      const j = await res.json();
      addChatMessage({ user: "🤖 AI", message: j.reply });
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
  const j = await res.json();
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
    const j = await res.json();
    alert(j.message);
    loadMaterials();
  });
}

async function loadMaterials() {
  const res = await fetch("/api/uploads");
  const files = await res.json();
  materialsList.innerHTML = files
    .map((f) => `<a href="${f.url}" target="_blank">${f.name}</a>`)
    .join("");
}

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

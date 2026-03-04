const socket = io();
let currentUser = "";
let currentRoom = "";

async function register() {
  const username = document.getElementById("username").value;
  const password = document.getElementById("password").value;

  const res = await fetch("/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password })
  });

  const data = await res.json();
  alert(data.error || "Registered successfully!");
}

async function login() {
  const username = document.getElementById("username").value;
  const password = document.getElementById("password").value;

  const res = await fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password })
  });

  const data = await res.json();
  if (data.success) {
    currentUser = data.username;
    document.getElementById("userDisplay").innerText = currentUser;
    document.getElementById("auth").style.display = "none";
    document.getElementById("app").style.display = "block";
  } else {
    alert(data.error);
  }
}

function joinRoom() {
  currentRoom = document.getElementById("room").value;
  socket.emit("joinRoom", currentRoom);
}

function sendMessage() {
  const msg = document.getElementById("chatInput").value;
  if (msg && currentRoom) {
    socket.emit("chatMessage", { room: currentRoom, message: msg, user: currentUser });
    document.getElementById("chatInput").value = "";
  }
}

socket.on("chatMessage", (msg) => {
  const chatBox = document.getElementById("chatBox");
  chatBox.innerHTML += `<div>${msg}</div>`;
  chatBox.scrollTop = chatBox.scrollHeight;
});

async function getKnowledgeBite() {
  const res = await fetch("/api/knowledge-bite");
  const data = await res.json();
  document.getElementById("knowledge").innerText = data.bite;
}

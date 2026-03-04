// Draggable panels
const draggables = document.querySelectorAll(".panel");
draggables.forEach(panel => {
  let offsetX = 0, offsetY = 0, isDown = false;

  panel.addEventListener("mousedown", e => {
    isDown = true;
    offsetX = e.clientX - panel.offsetLeft;
    offsetY = e.clientY - panel.offsetTop;
    panel.style.position = "absolute";
    panel.style.zIndex = 1000;
  });

  document.addEventListener("mouseup", () => { isDown = false; });
  document.addEventListener("mousemove", e => {
    if (!isDown) return;
    panel.style.left = `${e.clientX - offsetX}px`;
    panel.style.top = `${e.clientY - offsetY}px`;
  });
});

// Sidebar toggle
const sidebar = document.getElementById("sidebar");
document.getElementById("toggle-sidebar").onclick = () => {
  sidebar.classList.toggle("collapsed");
};

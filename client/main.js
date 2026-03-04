document.addEventListener("DOMContentLoaded", () => {
  const knowledgeBtn = document.getElementById("knowledge-btn");
  const knowledgeBox = document.getElementById("knowledge-box");

  if (knowledgeBtn) {
    knowledgeBtn.addEventListener("click", async () => {
      knowledgeBox.textContent = "Fetching a cool fact...";
      try {
        const res = await fetch("/api/knowledge");
        const data = await res.json();
        knowledgeBox.textContent = data.fact;
      } catch {
        knowledgeBox.textContent = "Could not load fact right now 😅";
      }
    });
  }
});

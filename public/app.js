// ---------- Code rain background ----------
(() => {
  const canvas = document.getElementById("code-rain");
  const ctx = canvas.getContext("2d");
  const glyphs = "01{}[]()<>=;:/*+-&|!?$#constletfnifelsereturnclassdefimport".split("");
  const fontSize = 15;
  let columns = [];

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const count = Math.ceil(canvas.width / fontSize);
    columns = Array.from({ length: count }, () => Math.random() * -50);
  }

  function draw() {
    ctx.fillStyle = "rgba(6, 26, 58, 0.12)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = `${fontSize}px "JetBrains Mono", monospace`;
    columns.forEach((y, i) => {
      const ch = glyphs[Math.floor(Math.random() * glyphs.length)];
      ctx.fillStyle = Math.random() > 0.96 ? "#ffffff" : "#4d9bff";
      ctx.fillText(ch, i * fontSize, y * fontSize);
      columns[i] = y * fontSize > canvas.height && Math.random() > 0.975 ? 0 : y + 1;
    });
  }

  resize();
  window.addEventListener("resize", resize);
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    setInterval(draw, 60);
  }
})();

// ---------- Chat ----------
const messagesEl = document.getElementById("messages");
const welcomeEl = document.getElementById("welcome");
const form = document.getElementById("chat-form");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send");
const resetBtn = document.getElementById("reset");

let history = []; // [{ role: "user" | "assistant", content: string }]
let busy = false;


function addMessage(role, text = "") {
  welcomeEl.style.display = "none";
  const wrap = document.createElement("div");
  wrap.className = `msg ${role === "user" ? "user" : "bot"}`;
  wrap.innerHTML = `<div class="avatar">${role === "user" ? "You" : "&lt;/&gt;"}</div><div class="bubble"></div>`;
  const bubble = wrap.querySelector(".bubble");
  if (role === "user") bubble.textContent = text;
  else bubble.innerHTML = '<div class="typing"><span></span><span></span><span></span></div>';
  messagesEl.appendChild(wrap);
  scrollDown();
  return { wrap, bubble };
}

function scrollDown() {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function setBusy(state) {
  busy = state;
  sendBtn.disabled = state;
}

async function sendMessage(text) {
  text = text.trim();
  if (!text || busy) return;
  setBusy(true);

  addMessage("user", text);
  history.push({ role: "user", content: text });
  const { wrap, bubble } = addMessage("bot");
  let reply = "";

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history }),
    });
    if (!res.ok || !res.body) throw new Error("Request failed");

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let failed = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop();
      for (const evt of events) {
        const type = evt.match(/^event: (.*)$/m)?.[1];
        const data = evt.match(/^data: (.*)$/m)?.[1];
        if (!type || !data) continue;
        const payload = JSON.parse(data);
        if (type === "delta") {
          reply += payload.text;
          bubble.innerHTML = renderMarkdown(reply);
          scrollDown();
        } else if (type === "error") {
          failed = payload.message;
        }
      }
    }

    if (failed) throw new Error(failed);
    if (!reply) throw new Error("Empty reply");
    history.push({ role: "assistant", content: reply });
  } catch (err) {
    wrap.classList.add("error");
    bubble.textContent = err.message && err.message !== "Request failed" && err.message !== "Empty reply"
      ? err.message
      : "Sorry, I couldn't get a response. Please try again.";
    history.pop(); // drop the unanswered user turn so the conversation stays valid
  } finally {
    setBusy(false);
    input.focus();
  }
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = input.value;
  input.value = "";
  input.style.height = "auto";
  sendMessage(text);
});

input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    form.requestSubmit();
  }
});

input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
});

document.querySelectorAll(".chip").forEach((chip) =>
  chip.addEventListener("click", () => sendMessage(chip.textContent))
);

resetBtn.addEventListener("click", () => {
  if (busy) return;
  history = [];
  messagesEl.querySelectorAll(".msg").forEach((m) => m.remove());
  welcomeEl.style.display = "";
  input.focus();
});

// Renders the portfolio from profile.json and runs the chat widget.

// ---------- Theme ----------
const themeToggle = document.getElementById("theme-toggle");
const themeColor = document.querySelector('meta[name="theme-color"]');
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const next = theme === "dark" ? "light" : "dark";
  themeToggle.setAttribute("aria-label", `Switch to ${next} theme`);
  themeToggle.title = `Switch to ${next} theme`;
  themeColor.content = theme === "dark" ? "#08122f" : "#ffffff";
}
applyTheme(document.documentElement.dataset.theme || "light");

themeToggle.addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem("theme", theme); // remember the visitor's choice
  applyTheme(theme);
});
// Follow the system setting until the visitor picks a theme themselves
systemDark.addEventListener("change", (e) => {
  if (!localStorage.getItem("theme")) applyTheme(e.matches ? "dark" : "light");
});

// ---------- Mobile menu ----------
const topbar = document.querySelector(".topbar");
const menuToggle = document.getElementById("menu-toggle");
const siteNav = document.getElementById("site-nav");

function setMenu(open, { focusFirst = false, focusButton = false } = {}) {
  topbar.classList.toggle("is-open", open);
  document.documentElement.classList.toggle("menu-open", open);
  menuToggle.setAttribute("aria-expanded", String(open));
  menuToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  if (open && focusFirst) siteNav.querySelector("a:not([hidden])")?.focus();
  else if (!open && focusButton) menuToggle.focus();
}
menuToggle.addEventListener("click", (e) => {
  // e.detail is 0 when the button was pressed from the keyboard
  setMenu(menuToggle.getAttribute("aria-expanded") !== "true", { focusFirst: e.detail === 0 });
});
siteNav.addEventListener("click", (e) => {
  if (e.target.closest("a")) setMenu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && topbar.classList.contains("is-open")) setMenu(false, { focusButton: true });
});
document.addEventListener("click", (e) => {
  if (topbar.classList.contains("is-open") && !topbar.contains(e.target)) setMenu(false);
});
// Close it if the window grows past the phone layout
window.matchMedia("(min-width: 861px)").addEventListener("change", (e) => {
  if (e.matches) setMenu(false);
});

// ---------- Small DOM helpers ----------
function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "text") node.textContent = value;
    else if (key === "class") node.className = value;
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) if (child) node.append(child);
  return node;
}

function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "ic");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

function iconLink(href, iconName, label) {
  const external = /^https?:/.test(href);
  return el(
    "a",
    { class: "icon-link", href, "aria-label": label, title: label, target: external ? "_blank" : null, rel: external ? "noopener noreferrer" : null },
    icon(iconName)
  );
}

// A picture that opens full size in the viewer
function viewButton(src, alt, caption, className, focus) {
  const img = el("img", { src, alt, loading: "lazy", decoding: "async" });
  if (focus) img.style.objectPosition = focus;
  const btn = el("button", { type: "button", class: ["view", className].filter(Boolean).join(" "), "aria-label": `View larger: ${alt}` }, img);
  btn.addEventListener("click", () => openViewer(src, alt, caption));
  return btn;
}

const viewer = document.getElementById("viewer");
const viewerImg = document.getElementById("viewer-img");
const viewerCaption = document.getElementById("viewer-caption");
function openViewer(src, alt, caption) {
  viewerImg.src = src;
  viewerImg.alt = alt;
  viewerCaption.textContent = caption || "";
  viewer.showModal();
}
document.getElementById("viewer-close").addEventListener("click", () => viewer.close());
viewer.addEventListener("click", (e) => {
  if (e.target === viewer) viewer.close(); // click outside the picture
});

// ---------- Portfolio ----------
// Where the assistant lives. GitHub Pages can't run the server, so there the
// chat is hidden unless profile.json names a hosted chat server ("chatApi").
let CHAT_API = location.hostname.endsWith("github.io") ? "" : "/api/chat";

function renderProfile(p) {
  if (p.chatApi) CHAT_API = p.chatApi;
  document.documentElement.classList.toggle("no-chat", !CHAT_API);

  document.querySelectorAll("[data-field]").forEach((node) => {
    const value = p[node.dataset.field];
    if (value) node.textContent = value;
  });

  const portrait = document.getElementById("portrait");
  if (p.photo) portrait.src = p.photo;
  else portrait.closest("figure").remove();

  document.getElementById("about-text").replaceChildren(...(p.about || []).map((text) => el("p", { text })));

  document.getElementById("facts").replaceChildren(
    ...(p.facts || []).map((f) => el("li", {}, [icon(f.icon), el("span", { text: f.text })]))
  );

  document.getElementById("project-list").replaceChildren(
    ...(p.projects || []).map((proj) => {
      const links = [];
      const needsChat = proj.live && proj.live.includes("chat.html");
      if (proj.live && (!needsChat || CHAT_API)) links.push(iconLink(proj.live, "external", `Open ${proj.name}`));
      if (proj.repo) links.push(iconLink(proj.repo, "github", `${proj.name} on GitHub`));
      return el("li", { class: "project" }, [
        el("span", { class: "project-year", text: proj.year }),
        el("div", {}, [
          el("h3", { text: proj.name }),
          el("p", { text: proj.description }),
          el("ul", { class: "stack", "aria-label": "Built with" }, (proj.stack || []).map((s) => el("li", { text: s }))),
          proj.image ? viewButton(proj.image, `Screenshot of ${proj.name}`, proj.name, "project-shot") : null,
          proj.images && proj.images.length
            ? el("div", { class: "project-gallery" }, proj.images.map((im) => viewButton(im.src, im.caption, `${proj.name}: ${im.caption}`, "project-thumb")))
            : null,
        ]),
        el("div", { class: "project-links" }, links),
      ]);
    })
  );

  document.getElementById("cert-list").replaceChildren(
    ...(p.achievements || []).map((a) =>
      el("li", { class: "cert" }, [
        a.image ? viewButton(a.image, `${a.title} certificate`, `${a.title}, ${a.issuer}`, "cert-thumb") : el("span"),
        el("div", {}, [
          el("h3", { text: a.title }),
          el("p", { class: "cert-issuer", text: a.issuer }),
          el("p", { class: "cert-date", text: a.date }),
          a.detail ? el("p", { class: "cert-detail", text: a.detail }) : null,
        ]),
      ])
    )
  );

  document.getElementById("gallery").replaceChildren(
    ...(p.events || []).map((e) =>
      el("figure", { class: e.wide ? "shot wide" : "shot" }, [
        viewButton(e.image, e.caption || e.title, e.caption || e.title, null, e.focus),
        el("figcaption", {}, [el("strong", { text: e.title }), el("span", { text: e.caption && e.caption !== e.title ? ` ${e.caption}` : "" })]),
      ])
    )
  );

  document.getElementById("skill-groups").replaceChildren(
    ...(p.skills || []).map((g) =>
      el("div", {}, [el("h3", { text: g.group }), el("ul", {}, g.items.map((s) => el("li", { text: s })))])
    )
  );

  document.getElementById("timeline").replaceChildren(
    ...(p.journey || []).map((j) =>
      el("li", {}, [
        el("span", { class: "t-date", text: j.date }),
        el("div", { class: "t-body" }, [
          el("h3", { text: j.title }),
          el("p", { class: "t-place", text: j.place }),
          j.detail ? el("p", { text: j.detail }) : null,
        ]),
      ])
    )
  );

  const email = document.getElementById("email-link");
  email.textContent = p.email;
  email.href = `mailto:${p.email}`;

  // Hide sections that have no content yet
  const hide = (id, empty) => {
    if (!empty) return;
    document.getElementById(id).hidden = true;
    document.querySelector(`a[href="#${id}"]`)?.setAttribute("hidden", "");
  };
  hide("about", !(p.about || []).length && !(p.facts || []).length);
  hide("projects", !(p.projects || []).length);
  hide("skills", !(p.skills || []).length);
  hide("achievements", !(p.achievements || []).length);
  hide("events", !(p.events || []).length);
  hide("experience", !(p.journey || []).length);

  const socials = [];
  const add = (href, iconName, label) =>
    href &&
    socials.push(
      el("li", {}, el("a", { href, target: /^https?:/.test(href) ? "_blank" : null, rel: /^https?:/.test(href) ? "noopener noreferrer" : null }, [icon(iconName), el("span", { text: label })]))
    );
  add(p.links?.github, "github", "GitHub");
  add(p.links?.linkedin, "linkedin", "LinkedIn");
  add(p.links?.resume, "file", "Resume");
  if (p.phone) {
    socials.push(el("li", {}, el("a", { href: `tel:${p.phone.replace(/[^\d+]/g, "")}` }, [icon("phone"), el("span", { text: p.phone })])));
  }
  add(p.email && `mailto:${p.email}`, "mail", "Email");
  document.getElementById("socials").replaceChildren(...socials);
}

document.getElementById("year").textContent = new Date().getFullYear();

fetch("profile.json")
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
  .then(renderProfile)
  .catch((err) => console.error("Could not load profile.json", err));

// ---------- Chat widget ----------
const launcher = document.getElementById("chat-launcher");
const panel = document.getElementById("chat-panel");
const log = document.getElementById("chat-log");
const empty = document.getElementById("chat-empty");
const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const chatSend = document.getElementById("chat-send");

let history = []; // [{ role: "user" | "assistant", content }]
let busy = false;
let lastFocus = null;

function openChat() {
  if (!panel.hidden) return chatInput.focus();
  lastFocus = document.activeElement;
  panel.hidden = false;
  launcher.setAttribute("aria-expanded", "true");
  chatInput.focus();
}

function closeChat() {
  panel.hidden = true;
  launcher.setAttribute("aria-expanded", "false");
  (lastFocus && document.contains(lastFocus) ? lastFocus : launcher).focus();
}

function addBubble(role, text) {
  empty.hidden = true;
  const bubble = el("div", { class: `bubble ${role}` });
  if (role === "user") bubble.textContent = text;
  else bubble.innerHTML = '<span class="typing" aria-label="Typing"><span></span><span></span><span></span></span>';
  log.append(bubble);
  log.scrollTop = log.scrollHeight;
  return bubble;
}

async function ask(question) {
  question = question.trim();
  if (!question || busy) return;
  openChat();
  busy = true;
  chatSend.disabled = true;

  addBubble("user", question);
  history.push({ role: "user", content: question });
  const bubble = addBubble("bot");
  let reply = "";

  try {
    const res = await fetch(CHAT_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history }),
    });
    if (!res.ok || !res.body) throw new Error("The assistant is unavailable. Try again in a moment.");

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let failure = null;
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
          log.scrollTop = log.scrollHeight;
        } else if (type === "error") {
          failure = payload.message;
        }
      }
    }
    if (failure) throw new Error(failure);
    if (!reply) throw new Error("The assistant returned an empty answer. Ask again.");
    history.push({ role: "assistant", content: reply });
  } catch (err) {
    bubble.classList.add("error");
    bubble.textContent =
      err instanceof TypeError ? "Can't reach the assistant. Check your connection and try again." : err.message;
    history.pop(); // drop the unanswered question so the conversation stays valid
  } finally {
    busy = false;
    chatSend.disabled = false;
    chatInput.focus();
  }
}

launcher.addEventListener("click", openChat);
document.querySelectorAll("[data-open-chat]").forEach((b) => b.addEventListener("click", openChat));
document.getElementById("chat-close").addEventListener("click", closeChat);
document.getElementById("chat-reset").addEventListener("click", () => {
  if (busy) return;
  history = [];
  log.querySelectorAll(".bubble").forEach((b) => b.remove());
  empty.hidden = false;
  chatInput.focus();
});
panel.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeChat();
});

chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = chatInput.value;
  chatInput.value = "";
  chatInput.style.height = "auto";
  ask(q);
});
chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    chatForm.requestSubmit();
  }
});
chatInput.addEventListener("input", () => {
  chatInput.style.height = "auto";
  chatInput.style.height = `${Math.min(chatInput.scrollHeight, 120)}px`;
});

// Hero ask bar and example questions open the widget with the question
const askForm = document.getElementById("ask-form");
const askInput = document.getElementById("ask-input");
askForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = askInput.value;
  askInput.value = "";
  if (q.trim()) ask(q);
  else openChat();
});
document.querySelectorAll("[data-ask]").forEach((b) => b.addEventListener("click", () => ask(b.textContent)));

import { GoogleGenAI, ApiError } from "@google/genai";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
// Models are tried in order; if one is overloaded or slow, the next one answers.
// Override with GEMINI_MODEL in .env (a comma-separated list also works).
const MODELS = (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.8-flash")
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);
const FIRST_CHUNK_TIMEOUT_MS = 15000;
const MAX_HISTORY = 20; // messages kept per request (10 exchanges)
const MAX_MESSAGE_CHARS = 2000;

if (!process.env.GEMINI_API_KEY) {
  console.error("Missing GEMINI_API_KEY. Copy .env.example to .env and add your key.");
  process.exit(1);
}

// The assistant knows what the portfolio shows (public/profile.json) plus the
// extra notes in knowledge.md. Both are loaded at startup: restart after editing.
const profilePath = path.join(here, "public", "profile.json");
const profile = fs.existsSync(profilePath) ? fs.readFileSync(profilePath, "utf8") : "{}";
const knowledge = fs.readFileSync(path.join(here, "knowledge.md"), "utf8");

const SYSTEM_PROMPT = `You are "Hizar's Assistant", a friendly AI assistant on the personal website of Hizar Hayat.
Your job is to help visitors learn about Hizar Hayat and the Software Excellence Society (SES).

How to answer:
- Base every answer about Hizar Hayat or the Software Excellence Society on the portfolio data and knowledge base below. Any field whose text contains [EDIT] or [FILL IN] is an unfilled placeholder: treat that whole field as unknown, and never repeat or infer anything from its wording (for example an email containing [EDIT] means there is no email yet). If the answer isn't there, say you don't have that information yet and suggest contacting Hizar directly (use the contact details in the knowledge base if present). Never invent facts, dates, numbers, links or achievements.
- You may also answer general software engineering and programming questions, since that is what Hizar and SES are about. Keep those answers accurate and practical, with short code examples when useful.
- For requests unrelated to Hizar, SES, or software and technology, politely steer the visitor back to those topics.
- Keep replies concise and conversational: usually 2 to 6 sentences, or a short list. Use Markdown (bold, lists, code blocks) when it helps readability.
- Speak about Hizar in the third person ("Hizar is..."), warmly and professionally. Use the pronouns given in the knowledge base; if none are given, use "they/them" or the name.
- Only mention contact details, websites or links that appear in the knowledge base.

<portfolio_data>
${profile}
</portfolio_data>

<knowledge_base>
${knowledge}
</knowledge_base>`;

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const app = express();

app.use(express.json({ limit: "100kb" }));

// Let one other site (e.g. the GitHub Pages copy of the portfolio) use the chat API.
// Set ALLOWED_ORIGIN=https://hizar-devs.github.io when this server is hosted.
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN;
if (ALLOWED_ORIGIN) {
  app.use("/api", (req, res, next) => {
    if (req.headers.origin === ALLOWED_ORIGIN) {
      res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
      res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      res.setHeader("Vary", "Origin");
    }
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });
}
app.use(express.static(path.join(here, "public")));

// Keep only well-formed text turns, starting with a user turn, and convert to
// Gemini's format ({ role: "user" | "model", parts: [{ text }] }).
function toGeminiContents(raw) {
  if (!Array.isArray(raw)) return null;
  const cleaned = raw
    .filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim() !== ""
    )
    .slice(-MAX_HISTORY);
  while (cleaned.length && cleaned[0].role !== "user") cleaned.shift();
  if (!cleaned.length || cleaned.at(-1).role !== "user") return null;
  if (cleaned.at(-1).content.length > MAX_MESSAGE_CHARS) return null;
  return cleaned.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content.slice(0, 8000) }],
  }));
}

app.post("/api/chat", async (req, res) => {
  const contents = toGeminiContents(req.body?.messages);
  if (!contents) {
    return res.status(400).json({ error: "Invalid message." });
  }

  // Server-Sent Events so the reply appears word by word.
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  const send = (event, data) =>
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  let clientGone = false;
  let current = null; // AbortController of the attempt in flight
  res.on("close", () => {
    if (!res.writableEnded) {
      clientGone = true;
      current?.abort();
    }
  });

  try {
    let gotText = false;
    let lastErr = null;

    for (const model of MODELS) {
      if (clientGone) return;
      current = new AbortController();
      let timedOut = false;
      // Give up on this model if it hasn't started answering in time.
      const timer = setTimeout(() => {
        timedOut = true;
        current.abort();
      }, FIRST_CHUNK_TIMEOUT_MS);

      try {
        const stream = await ai.models.generateContentStream({
          model,
          contents,
          config: {
            systemInstruction: SYSTEM_PROMPT,
            maxOutputTokens: 4096,
            abortSignal: current.signal,
          },
        });
        for await (const chunk of stream) {
          clearTimeout(timer);
          const text = chunk.text;
          if (text) {
            gotText = true;
            send("delta", { text });
          }
        }
        clearTimeout(timer);
        lastErr = null;
        break; // success
      } catch (err) {
        clearTimeout(timer);
        if (clientGone) return; // visitor closed the tab
        lastErr = err;
        // Once text has been sent we can't switch models mid-answer.
        const retryable =
          timedOut || (err instanceof ApiError && [429, 500, 503, 404].includes(err.status));
        if (gotText || !retryable) break;
        console.warn(`${model} unavailable (${timedOut ? "timeout" : err.status}), trying next model...`);
      }
    }

    if (lastErr) throw lastErr;
    if (!gotText) {
      send("delta", {
        text: "Sorry, I can't help with that one. Feel free to ask me about Hizar or the Software Excellence Society!",
      });
    }
    send("done", {});
  } catch (err) {
    if (clientGone) return;
    console.error("Gemini API error:", err);
    let message = "Something went wrong. Please try again.";
    if (err instanceof ApiError) {
      if (err.status === 429) {
        message = "I'm getting a lot of questions right now. Please try again in a moment.";
      } else if (err.status === 400 || err.status === 401 || err.status === 403) {
        message = "The assistant isn't configured correctly (check the API key and model).";
      } else if (err.status >= 500) {
        message = "The AI service is having trouble right now. Please try again shortly.";
      }
    }
    send("error", { message });
  } finally {
    res.end();
  }
});

app.listen(PORT, () => {
  console.log(`Hizar's Assistant running at http://localhost:${PORT} (models: ${MODELS.join(" -> ")})`);
});

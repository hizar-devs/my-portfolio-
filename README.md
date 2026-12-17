# Hizar Hayat: portfolio and assistant

Portfolio website for Hizar Hayat, software engineering student, with a
built-in AI assistant (Google Gemini) that answers visitors' questions about
Hizar and the Software Excellence Society.

- `/`: the portfolio, with the assistant as a chat panel
- `/chat.html`: the assistant as a full-page chat

## Setup

1. Install Node.js 22 or newer.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Get a Gemini API key at https://aistudio.google.com/apikey, then copy
   `.env.example` to `.env` and paste the key in:
   ```
   GEMINI_API_KEY=your-key
   ```
4. **Fill in your details** (replace every `[EDIT]` / `[FILL IN]`):
   - [public/profile.json](public/profile.json): everything the portfolio shows
     (intro, about, projects, skills, education, email, GitHub, LinkedIn, resume).
     Leave a link as `""` to hide it.
   - [knowledge.md](knowledge.md): extra things only the assistant knows, such
     as the Software Excellence Society and common questions.

   The assistant reads both files and won't make anything up.
5. Start the server:
   ```bash
   npm start
   ```
   Then open http://localhost:3000

## Project structure

```
server.js          Express server; streams Gemini replies to the browser
knowledge.md       Extra notes for the assistant (SES, FAQ)
public/
  profile.json     Your portfolio content (shown on the site and read by the assistant)
  index.html       Portfolio page and chat panel
  site.css         Portfolio styles (blueprint theme)
  site.js          Renders profile.json and runs the chat panel
  chat.html        Full-page chat (style.css, app.js)
  md.js            Shared Markdown renderer for chat replies
```

## Configuration (.env)

| Variable         | Default            | Purpose                  |
|------------------|--------------------|--------------------------|
| `GEMINI_API_KEY` | (required)         | Your Gemini API key      |
| `GEMINI_MODEL`   | `gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.8-flash` | Models to try, in order (falls back if one is busy) |
| `PORT`           | `3000`             | Server port              |

The API key stays on the server and is never sent to the browser. Don't commit
`.env`; it is already listed in `.gitignore`.

## GitHub Pages

Every push to `main` publishes `public/` to
https://hizar-devs.github.io/my-portfolio-/ (see `.github/workflows/pages.yml`).

Pages only serves static files, so it can't run `server.js`. On the Pages copy
the assistant is hidden. To turn it on there:

1. Host this server somewhere that runs Node.js (for example Render), with
   `GEMINI_API_KEY` and `ALLOWED_ORIGIN=https://hizar-devs.github.io` set.
2. In `public/profile.json`, set `"chatApi"` to that server's address plus
   `/api/chat`, for example `"https://your-app.onrender.com/api/chat"`.

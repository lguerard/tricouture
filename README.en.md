# 🪡 Tricouture

*[Français](README.md) · English*

A **self-hosted** web app to manage **sewing, knitting and crochet** patterns,
your materials stash, your projects (with a Kanban board), and much more — all
boosted by **local AI** (GPU) and backed by an **Android app**.

The interface is in French.

> Designed to run at home, without the cloud: your patterns and your data stay
> on your server.

---

## Contents

1. [Overview](#overview)
2. [Features](#features)
3. [Screenshots](#screenshots)
4. [Architecture](#architecture)
5. [Requirements](#requirements)
6. [Quick start](#quick-start)
7. [Configuration](#configuration)
8. [Local AI (GPU)](#local-ai-gpu)
9. [Multi-user and sharing](#multi-user-and-sharing)
10. [Android app](#android-app)
11. [Exposing it on the Internet](#exposing-it-on-the-internet)
12. [Development](#development)
13. [Versions and releases](#versions-and-releases)
14. [Roadmap](#roadmap)
15. [License](#license)

---

## Overview

Tricouture gathers everything someone who sews, knits or crochets needs:

- a **pattern library** (PDFs/images) with full-text search;
- an **inventory** of yarn, fabric, notions and tools;
- **project tracking** (Kanban, row counter, due-date prediction);
- a **motivation layer** (yearly statistics, goals, achievements);
- an **embroidered patch workshop**: any image, or plain text (font and threads of your choice), becomes a `.pes` file for the Brother Skitch PP1 (through the Artspira app), and each patch is stored in a library, where you can also import your own `.pes` files;
- a local **AI assistant**: a conversation that knows your patterns, stash and projects, and can do for you anything you do in the app (create, edit, organize, share…), plus pattern translation and generation.

---

## Features

### Patterns

- Upload **PDF and image** files, with a built-in viewer.
- **French full-text search** in PDF content, and **by tag** (clickable tags,
  combinable with text search).
- Rich metadata: discipline, type, difficulty, gauge, yardage, tags —
  **editable at any time** after the pattern is created.
- **AI-detected pieces** from the pattern's content (Back, Front,
  Sleeve...), editable by hand — used as a per-project checklist.
- **AI assistant** on every pattern (questions, size recalculations, matching yarn from the stash).
- **Sharing** between accounts (see the [dedicated section](#multi-user-and-sharing)).

### Stash

- Yarn (brand, colourway, dye lot, fibre, yardage, photo), fabric, notions, tools.
- **Label scan**: photo → pre-filled record (OCR).
- Tracking of tools in use by a project.

### Projects

- A project can be **started straight from a pattern** ("Start a project"
  button, including from a shared pattern).
- Drag-and-drop **Kanban board** (Idea → In progress → Blocked → Done),
  available on the web and in the Android app (same interface).
- **Row counter** (buttons + hands-free **voice command**).
- **Pattern piece checklist** (one tick per piece, per project — two makes
  of the same pattern each have their own progress).
- **Materials used**: yarn and fabric consumed are declared from the project
  page and **automatically deducted from the stash** (and credited back if
  cancelled), so the inventory stays reliable.
- **Due-date prediction** based on actual speed.
- Tracking of time, cost and **savings** vs ready-to-wear.
- Progress and result **photos** (several at once, with captions), also
  visible to the people the project is shared with.

### Motivation

- **"My year in stitches"**: metres, hours, projects, savings.
- **Calendar** of due dates (ideal for gifts).
- **Goals / challenges** with progress.
- **Steam/Xbox-style achievements**: bronze→platinum tiers, points, unlocking.
- **Gallery of makes**: every finished project appears there automatically,
  illustrated by its most recent photo.
- **QR storage bins**, recipient profiles.

### Inspiration

- **Mood boards**: images, links and notes per dream project; the
  **dominant colours** of each image are extracted automatically (click a
  swatch = hex copied) to pick threads and fabrics.

### Local AI (on the GPU)

- **Translation** of patterns EN/JP/DE → FR (knitting/crochet glossary).
- **Assistant** (💬 button on every page, in French): it searches and reads
  your patterns, stash and projects (row counters included), does gauge and
  yardage calculations, and **acts for you when you ask**: create, edit,
  delete or share a pattern or project, write or translate a pattern and
  save it, import a pattern from a link, find covers, track pieces and yarn
  used, manage the stash, storage, goals, recipients, mood boards and
  patches. A deletion always asks for your confirmation. Live answers, same
  Ollama model as everything else; see
  [docs/SELF-HOSTING.md §6.4](docs/SELF-HOSTING.md#64-lassistant-chat) (in French).
- **Pattern generation**.
- **Reading yarn ball labels** (photo → brand, composition, yardage…),
  **voice transcription** (hands-free counter).
- **Search by meaning** (Ctrl K): "warm sweater for winter" finds a pattern
  called "Aran". The *My account* page indexes patterns and yarns created
  while the AI was unavailable.

---

## Screenshots

> The images are not versioned in the repository yet. They are generated
> with [`scripts/capture-screenshots.mjs`](scripts/capture-screenshots.mjs)
> (see [docs/screenshots](docs/screenshots/README.md)): run it after
> `docker compose up`, then commit the PNGs it produces and restore the table
> kept as a comment in the French README.

---

## Architecture

```text
┌─────────────┐     ┌────────────────────┐
│  Browser    │     │   Android app       │
│   / PWA     │     │   (Kotlin/Compose)  │
└──────┬──────┘     └─────────┬──────────┘
       │  HTTPS                │  HTTPS (Bearer)
       └───────────┬──────────┘
                   ▼
        ┌────────────────────┐   ┌──────────────────┐
        │  app (SvelteKit)   │──▶│ db (Postgres +   │
        │  UI + API + auth   │   │     pgvector)    │
        └─────────┬──────────┘   └──────────────────┘
                  │ (optional, GPU)
          ┌───────┴───────┐
          ▼               ▼
 ┌─────────────────┐  ┌──────────┐
 │ ollama          │  │ whisper  │
 │ (LLM + images)  │  │ (STT)    │
 └─────────────────┘  └──────────┘
```

- **Frontend + backend**: SvelteKit (adapter-node), a single codebase, reused
  by the Android app.
- **Database**: PostgreSQL 16 + `pgvector` (relational + semantic search).
- **ORM**: Drizzle (migrations applied at startup).
- **AI**: Docker sidecars enabled on demand (see below).

---

## Requirements

| Item | Needed for |
| --- | --- |
| Docker Engine + Compose v2 | everything |
| Git | getting the code |
| NVIDIA driver + nvidia-container-toolkit | AI (optional) |

The core works **without a GPU**. The GPU is only required for AI.

---

## Quick start

```bash
git clone git@github.com:lguerard/tricouture.git
cd tricouture
cp .env.example .env
# edit .env: Postgres password + AUTH_SECRET (openssl rand -hex 32)
docker compose up -d --build
```

Open <http://localhost:3000> then create your account on `/register`
(the **first account created becomes administrator**). The password can then
be changed from *My account*, and reset through a link generated by an
administrator — see [Passwords](#passwords).

> Database migrations are applied automatically at startup.

---

## Configuration

Main variables of the `.env` file:

| Variable | Description |
| --- | --- |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | database credentials |
| `DATABASE_URL` | connection URL (host = `db`) |
| `ORIGIN` | actual public URL (must match the browser's) |
| `AUTH_SECRET` | session secret (`openssl rand -hex 32`) |
| `OLLAMA_URL` | LLM URL (empty = AI cleanly disabled) |
| `OLLAMA_CHAT_MODEL` / `OLLAMA_EMBED_MODEL` | models used (multimodal chat: also reads labels) |
| `OLLAMA_NUM_CTX` | context (tokens) of each request, 8192; the same for every app sharing one Ollama |
| `COMPOSE_PROFILES` | `local-ollama` to start the Ollama from the GPU override (empty if an Ollama already exists) |
| `WHISPER_URL` / `WHISPER_MODEL` | voice AI sidecar and its model |
| `CLOUDFLARE_TUNNEL_TOKEN` | exposure through Cloudflare (optional) |

---

## Local AI (GPU)

Start the app with the AI services:

```bash
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d --build
```

This adds `ollama` (LLM, `local-ollama` profile — or an existing Ollama
through `OLLAMA_URL`; it also reads label photos) and `whisper` (voice). The
models are downloaded on first start. Details (NVIDIA toolkit, VRAM, models)
in the [self-hosting guide](docs/SELF-HOSTING.md#6-activer-lia-locale-gpu--optionnel) (in French).

---

## Multi-user and sharing

Tricouture is **multi-user** by design:

- every resource (pattern, yarn, project, achievement…) carries an `owner_id`;
- every query filters by the logged-in user: **nobody sees anyone else's
  data by default**;
- authentication accepts a **cookie** (web) or a **Bearer token** (mobile).

**Sharing patterns:** a pattern's owner can switch it to **"Shared"** from
its page. Other accounts then see it under *Patterns → Shared with me*, can
open it and **view/download its files** (the media route allows reading the
files of a shared pattern). **Deleting** it and **changing its sharing** stay
reserved to the owner.

### Passwords

**Changing your password:** *My account* in the menu. You must enter the
current password. **Other devices are logged out**; the browser used for the
change stays logged in.

**Forgotten password.** Tricouture sends no e-mail (no SMTP on a self-hosted
server): resetting goes through a **single-use link**, valid for 24 h.

1. An administrator opens *Users* → **Reset link** next to the account,
   copies the link shown and passes it on through whatever channel they
   like. It is not shown again afterwards.
2. The person opens the link, chooses a new password, and all of their
   current sessions are invalidated.

**If nobody has administrator access any more**, unlocking is done from the
server:

```bash
# list the accounts
docker compose exec app node scripts/reset-password.js

# generate a single-use reset link
docker compose exec app node scripts/reset-password.js you@example.com

# or set the password directly
docker compose exec app node scripts/reset-password.js you@example.com 'new-password'
```

Only the **SHA-256 hash** of the token is stored in the database: a database
backup contains no usable link. A password change, through the interface or
the script, cancels the pending links for that account.

> Status: logic validated by type checking and compilation. An end-to-end
> test needs a running instance (Postgres) — see
> [Development](#development).

---

## Advent calendar

The ✨ *Calendrier de l'Avent* (Advent calendar) tab lets you prepare 24 doors
for another account: a clue to find the hidden yarn, the code hidden with it,
the pattern and the yarn of the day (copied into their library and stash when
the door opens). Everything is set up in the *Atelier du lutin* (the elf's
workshop, `/avent/atelier`).

To fill the 24 days at once from a JSON file (format described at the top of
the script):

```bash
# dry run: shows what would be done and what is wrong, writes nothing
docker compose exec -T app node scripts/advent-fill.js her@example.com < calendrier.json
# fill
docker compose exec -T app node scripts/advent-fill.js her@example.com --apply < calendrier.json
```

Patterns are found by their title in the elf's library; doors already opened
are never modified.

To check that everything is ready (1 December settings, code and clue of each
door, pattern files present on disk, yarn), without changing anything:

```bash
docker compose exec -T app node scripts/advent-check.js her@example.com
```

## Android app

The app is a **native application** (Kotlin, Jetpack Compose, `android/`
folder) that talks to your server. It is built by **GitHub Actions**, with no
Android SDK to install locally.

**No server address is built into the app** (the repository and the APK are
public): it asks for it at login, with the e-mail and password, and
remembers it.

- **Test build**: every change to `android/` runs the *Android native*
  workflow. Its `tricouture-native-debug` artifact installs next to the
  published app, under the name "Tricouture (test)".
- **Published build**: every [release](#versions-and-releases) attaches the
  signed APK `tricouture-native.apk` (identifier `app.tricouture.native`).
  Install it on the phone, allowing unknown sources.

Reminders (project due dates, Advent calendar doors) are scheduled by the app
itself on the phone, from what the server sends it.

The icon (app and website) is the 🪡 emoji from [Noto Emoji](https://github.com/googlefonts/noto-emoji)
(Google, Apache 2.0 license): `android/app/src/main/res/mipmap-*` and
`app/static/` (`favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`).

---

## Exposing it on the Internet

Full step-by-step guide: **[docs/SELF-HOSTING.md](docs/SELF-HOSTING.md)** (in French).

- **Cloudflare Tunnel** (recommended) — no port to open, automatic HTTPS.
- **Tailscale** — encrypted private access (family).
- **Caddy** — reverse proxy + Let's Encrypt.

### Subdomain or subpath?

The simplest is a **subdomain** (e.g. `tricouture.example.com`): no extra
configuration, works directly with the Cloudflare tunnel.

Hosting under a **subpath** (e.g. `example.com/tricouture`) requires setting
`paths.base` in SvelteKit and rebuilding. If you want this option, open a
request: it means adapting the internal links.

### Setting the public URL

Two independent places use the URL:

1. **Server (Docker)** — the `ORIGIN` variable in `.env`. It must match
   exactly the URL seen by the browser (otherwise cookies/forms are rejected).
   See [Configurer l'URL côté Docker](docs/SELF-HOSTING.md#configurer-lurl-publique-docker) (in French).
2. **Android app** — **the app asks for the URL at login** (it is
   remembered). No URL is hard-coded, neither in the repository nor in the APK.

---

## Development

```bash
# Database only, through Docker
docker compose up -d db

cd app
npm install
export DATABASE_URL=postgres://tricouture:change-me-please@localhost:5432/tricouture
npm run db:migrate     # applies the migrations
npm run dev            # http://localhost:5173

npm run check          # type checking (svelte-check)
npm test               # unit tests (vitest)
npm run build          # production build
```

Contribution conventions: see the commit format in `AGENTS.md`
(conventional commits, work on `dev`, merge into `main`).

---

## Versions and releases

Every **push to `main`** triggers the *Release* workflow:

1. [git-cliff](https://git-cliff.org) computes the version and the changelog
   from the conventional commits (`cliff.toml`);
2. the **Android APK** is rebuilt;
3. a **GitHub Release** is published (tag, notes, APK attached).

---

## Roadmap

- ✅ Core (patterns, stash, projects, Kanban)
- ✅ Motivation (stats, goals, achievements, calendar)
- ✅ Text AI (translation, assistant with tools, generation)
- ✅ Vision/voice AI (label reading, voice counter)
- ✅ Native Android app (Kotlin/Compose) + release CI
- ✅ Colourway preview (recolouring the photo in the browser)
- ✅ Semantic search (indexing + "close in meaning" results)
- ✅ Mood boards (automatic colour palette), project photos, gallery
- ✅ Embroidered patches: image or text → .pes file for the Brother Skitch PP1 (Artspira), computed in the browser, with a library of every patch created or imported (.pes made elsewhere)
- ⏳ Native plugins (barcode, push)

---

## License

[MIT](LICENSE). The icon keeps its own license (Noto Emoji, Apache 2.0, see
[Android app](#android-app)).

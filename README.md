# LUDO — Full-Stack Multiplayer Gaming Platform

A complete, production-ready web platform for **LUDO** built with **React**, **TypeScript**, **Tailwind CSS**, **Express**, **Socket.IO**, **Drizzle ORM**, and **PostgreSQL** (Cloud SQL), with **Firebase Authentication** (Google Sign-In) plus secure email/password and guest accounts.

## Architecture Overview

- **Pure Shared Game Engine (`src/game/`)**
  - `board.ts` — Exact 15×15 coordinate mapping, 52-cell outer loop, 4 color home columns, 4 home yards, symmetric safe squares (`[0, 8, 13, 21, 26, 34, 39, 47]`), and team pairings.
  - `rules.ts` — Authoritative state machine covering exit on `6`, legal move calculation, captures, safe square immunity, configurable stacking (`allow` / `same_color_shield` / `block`), three consecutive `6`s penalty, exact finish roll, bonus rolls on `6`/capture/home, 2v2 Team mode assist, Quick LUDO, forfeit resolution, and ELO rating computation (`K = 32`).
  - `ai.ts` — Four distinct strategic bot tiers (`easy`, `medium`, `hard`, `expert`) using capture value, threat probabilities, safe/block defense, race lead weighting, and lookahead heuristics.
- **Authoritative Backend (`server.ts` & `src/server/`)**
  - Express + HTTP + Socket.IO running on port `3000`.
  - Cryptographically secure server dice RNG (`crypto.randomInt(1, 7)`).
  - Real matchmaking queue (no bots disguised as humans, no self-matching).
  - Private & public rooms with unique 6-character codes, shareable invite links (`/?room=CODE`), optional password protection, host controls (ready check, rule locking on start, kick, add/remove bots, transfer host, close room), spectator mode, and room-scoped chat/reactions.
  - Server-side turn timers and reconnection grace period handling.
  - Complete PostgreSQL persistence (`src/db/schema.ts`, 23 normalized tables).
- **Bilingual RTL/LTR Frontend (`src/components/`)**
  - Default Arabic (`RTL`) with instant switch to English (`LTR`), Light & Dark themes, procedural Web Audio API sound effects, cosmetic skins (strictly cosmetic — zero gameplay advantage), Friends, Tournaments (knockout brackets), Leaderboards (Global/Weekly/Monthly), Achievements, Daily Challenges, Profile, and Settings.

## ELO Rating Formula

Completed online matches with ≥ 2 human players update rating via standard ELO (`K = 32`):
- Expected score `E = 1 / (1 + 10^((avgOpponentRating - playerRating) / 400))`
- Actual score `S`: `1.0` for 1st place (or winning team), `0.0` for last place (or losing team), linear interpolation for middle ranks in 3–4 player free-for-all.
- Local, AI, and canceled matches never alter online ELO.

## Running Unit Tests

```bash
npx tsx --test src/game/rules.test.ts src/game/ai.test.ts
```

## Scripts

- `npm run dev` — Starts unified Express + Socket.IO + Vite dev server on port 3000.
- `npm run build` — Builds the client bundle to `dist/`.
- `npm run start` — Starts the production server.
- `npm run lint` — Type-checks the project with `tsc --noEmit`.

## Deployment

### 1. Full Online Multiplayer (Server + PostgreSQL)
GitHub Pages only serves static HTML/CSS/JS and cannot run the Express/Socket.IO server or PostgreSQL database. To host online multiplayer, accounts, friends, tournaments, and leaderboards:
- Use **Publish** in AI Studio, or deploy `npm run start` to a Node.js host (e.g. Render, Railway, Cloud Run, Fly.io) with your PostgreSQL environment variables (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`).

### 2. Static Website via GitHub Pages (Offline Local & VS AI Modes)
This repo includes `.github/workflows/deploy-pages.yml`. In your GitHub repository:
1. Open **Settings → Pages**.
2. Set **Source** to **GitHub Actions**.
3. Push to `main` (or run the workflow manually from the **Actions** tab).

The static GitHub Pages build runs **Local Pass-and-Play (2–4 players)**, **VS AI (4 difficulties)**, custom rules, bilingual AR/EN RTL/LTR UI, themes, and sound effects with zero server required.


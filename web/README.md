# DAU Secure Call — Web App

Next.js frontend and API routes for **DAU Secure Call** (Dhirubhai Ambani University, formerly DA-IICT).

## Branding

- **Logo**: `public/dau.png` (displayed in the home header, pre-join screen, in-call header, and browser tab icon).
- **Theme**: DAU navy (`#1d2b78` / `#e8edf8`) defined in `src/app/globals.css`.

## Containerization (`web/Dockerfile`)

`web/Dockerfile` builds a multi-stage `node:24-alpine` image using Next.js `output: "standalone"` (`next.config.ts`), copying `.next/standalone`, `.next/static`, and `public/` (including `dau.png`) into the runtime image on port `3000`.

From the project root, run the full stack (`livekit` + `web`):

```bash
docker compose up -d --build
```

## Local Development (without Docker for `web`)

1. Start LiveKit from `infra/`:
   ```bash
   cd ../infra && docker compose up -d
   ```
2. Copy `.env.example` to `.env.local`, install dependencies, and start the dev server:
   ```bash
   cp .env.example .env.local
   npm install
   npm run dev
   ```
3. Open [http://localhost:3000](http://localhost:3000).

## Useful Scripts

- `npm run lint` — run ESLint
- `npm run build` — verify TypeScript and Next.js production build

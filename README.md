# StampVlog

StampVlog is a local web demo for turning photos or short video moments into collectible travel-stamp visuals. The current main app lives at the repository root and uses a Vite frontend plus a small Node server for upload processing and AI-provider calls.

## Project Structure

```text
.
├─ src/                  Frontend source
├─ server/               Node API and media-processing modules
├─ public/assets/        Stamp artwork, overlays, and demo assets
├─ config/               Prompt and style catalog data
├─ docs/                 Product notes, demo copy, plans, and prompt docs
├─ legacy/               Earlier prototypes kept for reference
└─ archives/             Local package backups, ignored by Git
```

## Run Locally

1. Install dependencies:

```powershell
npm install
```

2. Copy the example environment file and fill in your own keys:

```powershell
Copy-Item .env.example .env.local
```

3. Build the frontend:

```powershell
npm run build
```

4. Start the local server:

```powershell
npm start
```

Then open:

```text
http://localhost:3000
```

## Development

Use `npm run build` followed by `npm start` for the full local experience, because the Node server serves the built frontend and the API from the same origin. `npm run dev` is still available for frontend-only Vite iteration.

## Environment

Secrets should stay in `.env.local`, which is ignored by Git. Use `.env.example` as the shared template.

Important variables:

- `DASHSCOPE_API_KEY`: enables DashScope analysis and image generation.
- `TOAPIS_API_KEY` or `SEEDANCE_API_KEY`: enables Seedance-style video generation.
- `SEEDANCE_PUBLIC_BASE_URL`: optional public URL for provider-side media fetches.
- `PORT`: API server port, defaults to `3000`.

If API keys are missing, parts of the demo still fall back to local behavior so the interface remains usable.

## Notes For Future Work

- Main product and prompt planning is in `docs/`.
- Earlier root-level and frontend-only prototypes are preserved under `legacy/`.
- Dependency folders, build output, runtime uploads, local secrets, and large archive backups are intentionally excluded from GitHub.

# TaskForge Frontend

React + TypeScript + Vite + Tailwind CSS + Lucide + Recharts dashboard for the Night Shift Hackathon.

## Install and run

```bash
npm install
cp .env.example .env
npm run dev
```

Open the local URL printed by Vite. Production: `npm run build`, then `npm run preview`. Validation: `npm run lint` and `npm test`.

## Environment

- `VITE_DEMO_MODE=true`: default, uses deterministic fixtures in `src/demo.ts`.
- `VITE_API_BASE_URL`: backend origin, without credentials.
- `VITE_API_CONTRACT_CONFIRMED=true`: **only set after** reviewing `docs/api-contract.md` and replacing the provisional mapping in `src/api.ts`.

## Backend integration

The original repository and `docs/api-contract.md` were not supplied. **No live endpoint is claimed as implemented.** `src/api.ts` contains a deliberately gated provisional GET `/api/dashboard/snapshot` adapter. This path is **not a confirmed contract**. Coordinate the actual routes and response mapping with the backend developer before enabling live mode. `src/types.ts` documents the desired UI data shape. Required capabilities include run summary/duration, agents/handoffs, issues/history, workflow/retries, SonarQube metrics, checkpoints/recovery, logs, report, and capability discovery. Start/stop/resume actions are disabled pending confirmed backend endpoints. Live export is limited to locally loaded JSON when the backend advertises export capability; dedicated server export endpoints are not integrated.

## Demo and evidence integrity

The UI clearly labels deterministic sample data, including all sample timestamps, duration, quality metrics and interruption events. They are **not actual hackathon evidence**. Switching to live mode does not silently fall back to samples. Missing values display as Unavailable. Live API errors offer retry and demo mode.

## Known limitations

- Repository/branch and API contract were unavailable, so this is a standalone frontend starter rather than an in-place change.
- Backend integration requires contract alignment and authentication/CORS design.
- No actual six-hour run, Tirion, Omega, SonarQube, checkpoint or recovery evidence is included.
- Run mutation controls are intentionally disabled until supported and authenticated.
- JSON exports are client-side and only enabled when capability flags allow.

## Development tools

AI-assisted code generation was used for this frontend. GitHub Copilot is an AI development tool in the intended workflow, but its use was **not verified in this environment** and is therefore not claimed as actually used.

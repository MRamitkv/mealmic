# MealMic web-ui

React 19 + TypeScript + Vite single-page app for MealMic. It is served by nginx on Cloud Run.

To run the whole project locally, see "Run locally" in the main [README](../README.md). For this app alone:

```powershell
npm install
npm run dev       # http://localhost:5173; needs auth-service on 8081 and app-service on 8080
npm test          # Vitest + Testing Library
npm run lint      # oxlint
npm run build     # type-check and production build into dist/
```

Main parts:
- `src/pages/`: one component per screen.
- `src/components/`: charts, the editable items table and the voice controls.
- `src/api.ts`: adds the token and retries requests when a service is down.
- `src/useSpeech.ts`: voice input that keeps listening until Stop or Send.

API addresses come from `.env.development` (local) and `.env.production` (Cloud Run).

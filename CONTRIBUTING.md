# Contributing to Frameby

Start with [Run locally](README.md#run-locally). You can fork a starter board, browse the studio, and run the checks without credentials for any paid provider.

## Check a change

```sh
npm ci
npm run typecheck
npm run lint
npm run test:harness
npm run build
npx playwright install chromium
npm run test:e2e
```

The harness and browser tests use temporary PostgreSQL schemas and media directories. Set `DATABASE_URL` to a test database where the current user can create schemas. Browser tests run the same standalone server as the Docker image. Install FFmpeg with the `libx264` encoder to run the MP4 browser test.

## Find the code

- The dashboard and editor live in `components/project-dashboard.tsx` and `components/storyboard-studio.tsx`. Commands enter through the editor controller. React owns the command and export dialogs.
- `lib/storyboard/render-planner.ts` decides which references, modes, and model capabilities apply. The render runner persists receipts and lands the results. Transport adapters live under `lib/storyboard/providers/`.
- `lib/storyboard/media-store.ts` maps media IDs to local blobs. Preserve the route format and the legacy read path when changing storage or backups.
- `lib/storyboard/animatic-browser.ts` collects source media and samples HTML compositions. `lib/storyboard/animatic-ffmpeg.ts` encodes the MP4.
- `scripts/verify-harness.ts` covers the planner, persistence, and route contracts. Browser coverage lives in `tests/e2e/`.

Use a focused pull request with the user-visible behavior, how to reproduce it, and the checks you ran. Include a short screenshot or recording for layout and interaction changes when it helps someone review the change. Keep real API keys and personal project media out of fixtures and screenshots.

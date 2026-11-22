# Frameby

Frameby is a storyboard studio for directing keyframes and variants, reusing approved visual references, and turning a storyboard into a playable animatic. It uses Next.js App Router, Zustand, TanStack Query, shadcn/ui, and Better Auth.

## Run locally

Use Node.js 24.15 or later.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. The sample board and local editing work without an account. Workspaces save in this browser’s IndexedDB. To move a board from the standalone HTML app, export a Frameby JSON project there, then use **Switch project → Import project** in the new app.

## Accounts and backups

Copy `.env.example` to `.env.local`, set `BETTER_AUTH_SECRET` to the output of `openssl rand -base64 32`, and set `BETTER_AUTH_URL` to the URL you use to open the app. Restart the server, then open **Workspace account** to register or sign in.

**Back up workspace** saves projects and the reference library to your account. **Restore** replaces the workspace in this browser after confirmation. Account backups are explicit and limited to 32 MB. Local edits still save automatically. The server initializes SQLite on first account use. Set `FRAMEBY_DB_PATH` to place the database on a persistent writable volume when deploying.

## AI generation

Open **OpenRouter settings** and enter an API key to use it for the current tab. Model defaults come from the `OPENROUTER_*_MODEL` environment variables. Settings can override the defaults for this browser.

To use a server key, set `OPENROUTER_API_KEY` in `.env.local`, sign in, then copy your account ID from **Workspace account → Account ID for server API access** into `OPENROUTER_OWNER_ID`. Restart the server. Only that account can use the server key. A key entered in the browser overrides it for that tab.

Compatible renderers can receive actual reference images. Text-only renderers receive a generated shot brief. Video generation requires a configured video model. OpenRouter model availability and billing depend on your account.

The studio keeps browser WebMCP support for reading the active board and selecting a node when the browser exposes the API.

## Checks

```sh
npm run lint
npm run build
```

# Frameby

Frameby is a storyboard studio for directing keyframes and variants, reusing approved visual references, and turning a storyboard into a playable animatic. It uses Next.js App Router, Zustand, TanStack Query, shadcn/ui, and Better Auth.

**Documentation:** open `/docs` in a running Frameby instance, or read the [MDX pages](app/docs) in this repository. The docs include annotated screenshots and explain every panel, model setting, export, and account option.

![Frameby studio with the Aura S1 storyboard, reference graph, inspector, and timeline](docs/frameby-studio.jpg)

## Run locally

You can start the app and PostgreSQL together with one command.

```sh
docker compose up --build --wait
```

Open http://localhost:3000 for the landing page and choose **Open studio**. The studio itself lives at `/projects`. Docker Compose keeps PostgreSQL and media in separate named volumes. Add optional settings through a Compose `.env` file or pass `--env-file .env.local`.

For development, use Node.js 24.15 or later. Start PostgreSQL on its own with Docker Compose or supply an existing database.

```sh
cp .env.example .env.local
docker compose up -d --wait postgres
```

For the Compose service, set `DATABASE_URL=postgresql://frameby:frameby@127.0.0.1:5433/frameby` in `.env.local`. The service binds to localhost and persists data in a named volume. For an existing database, set its connection URL and skip the Compose command. Frameby creates its tables on first use. After setting the database URL, start the app.

```sh
npm ci
npm run dev
```

### First export

1. Open http://localhost:3000, choose **Open studio**, and fork **Aura S1 · Product Launch** from the starter templates. The template includes its own images, so no model key is needed.
2. Open the timeline. Choose a keyframe group or **All groups**. To change the cut, select a timeline shot and use the earlier or later buttons. Use **Frame options → Move to group** to transfer a shot and its variants.
3. Open **Export & deliver**, verify the group, shot count and duration, and select **Interactive HTML slideshow**. Open the downloaded file to review the cut.

Use **Import JSON** on the dashboard to import a Frameby storyboard into a folder. The editor also supports import from the project switcher.

`/api/health` reports PostgreSQL readiness. For local MP4 export, install FFmpeg and ffprobe with `libx264` support. The Docker image includes them.

## Accounts and backups

Set `BETTER_AUTH_SECRET` in `.env.local` to the output of `openssl rand -base64 32` and set `BETTER_AUTH_URL` to the URL you use to open the app. Restart, then use **Workspace account** to register or sign in.

**Back up workspace** saves projects, folders, reference library, stored media, and shared studio settings to your account in PostgreSQL. **Restore** replaces the shared studio workspace after confirmation. Account backups have a 32 MB limit. Back up PostgreSQL and the media directory together for full recovery, including render receipts. Frameby stores new binary assets in `.frameby/media` (`FRAMEBY_MEDIA_DIR` overrides this) and migrates legacy assets when it reads them. Browser video requests support byte ranges for seeking.

Frameby is a single shared workspace for trusted users. Account sign-in scopes account backups. Set `FRAMEBY_WORKSPACE_LOCK=1` to require a Better Auth session for the editor and its APIs. Create your first account with a username, email, and password before setting `DISABLE_SIGNUP=1`. Accounts can sign in with their username or email. Existing accounts can continue signing in with email. If `FRAMEBY_ADMIN_PASSWORD` is already set, it now enables the session lock without using the password. For remote review, serve Frameby over HTTPS through your own reverse proxy. Review links have their own tokens and can be revoked. The MCP endpoint uses its separate bearer tokens.

## AI generation

Open **Studio & Provider Settings → Connection** to enter an API key for the current tab and save the shared OpenAI-compatible base URL. Model defaults come from the `AI_*_MODEL` environment variables; the legacy `OPENROUTER_*_MODEL` variables still work. The key stays in memory across dashboard and project navigation in the current tab and clears when the page is reloaded. Model overrides are shared studio settings stored in PostgreSQL.

To use the OpenRouter server key, set `OPENROUTER_API_KEY` in `.env.local`, sign in, then copy your account ID from **Workspace account → Account ID for server API access** into `OPENROUTER_OWNER_ID`. For another compatible endpoint, set `AI_API_KEY` and `AI_BASE_URL`; the key is used only when the saved base URL matches the environment base URL. Restart the server after changing environment values. Only the authorized owner account can use a server key. A key entered in the browser overrides it for that tab.

Compatible renderers can receive actual reference images. Text-only renderers receive a generated shot brief. Video generation requires a configured video model. Provider model availability and billing depend on your account.

The studio keeps browser WebMCP support for reading the active board and selecting a node when the browser exposes the API.

### OpenAI-compatible endpoints

Set `AI_BASE_URL` to the API root, such as `http://localhost:11434/v1` for Ollama, `http://localhost:8000/v1` for vLLM, or `https://api.openai.com/v1` for OpenAI. Use `https://openrouter.ai/api/v1` for OpenRouter. Set `AI_API_KEY` if your compatible server requires authentication, and configure `AI_TEXT_MODEL`, `AI_DECIDER_MODEL`, and `AI_SPEECH_MODEL` as needed. An account matching `FRAMEBY_AI_OWNER_ID` (or `OPENROUTER_OWNER_ID`) can save a shared override under **Studio & Provider Settings → Connection**. Clear the field there to use the environment default.

Compare Takes and Compare Cut require a vision model with JSON-mode chat support. Speech requires an endpoint that implements `/audio/speech` and a voice supported by that endpoint. Use an image or video adapter for rendering when using a compatible text endpoint.

### Local and BYOK providers

Add a provider in **Settings → Adapters**, save, then select its model in the image, video, or speech settings. Hosted providers read their tokens on the server. For alternate tokens, set **API key environment variable** to a variable with the same name prefix, such as `FAL_KEY_STUDIO`. In Docker, pass any alternate variables into the app container.

| Provider | Models or workflow | Configuration |
| --- | --- | --- |
| ComfyUI | Local image and video API workflows | Set the base URL and paste the API-format workflow JSON |
| Fal | FLUX Kontext with one image reference, Kling 2.1 Pro video | `FAL_KEY` |
| Replicate | FLUX 1.1 Pro with an optional composition reference | `REPLICATE_API_TOKEN` |
| ElevenLabs | `elevenlabs/eleven_multilingual_v2` and other ElevenLabs speech models | `ELEVENLABS_API_KEY` and a voice ID in the shot inspector |
| Custom | Server-registered `RenderProviderAdapter` implementation | Register it by ID during server initialization |

For ComfyUI running alongside a native Frameby process, a typical URL is `http://127.0.0.1:8188`. From the app container, use a reachable network address such as `http://host.docker.internal:8188`. Export your workflow in **API format** and replace node inputs with the tokens below. A whole-field numeric token stays a number.

- `{{PROMPT}}`, `{{SEED}}`, `{{WIDTH}}`, `{{HEIGHT}}`, `{{DURATION}}`
- `{{REF_1}}`, `{{REF_2}}`, and so on for planned reference images
- `{{FIRST_FRAME}}` and `{{LAST_FRAME}}` for video frame inputs
- `{{MASK}}` for a planned reference titled **Mask**
- `{{DEPTH}}` and `{{NORMAL}}` for captured pre-vis passes or planned references titled **Depth** and **Normal**

Import ComfyUI reference files into Frameby before rendering so it can upload them to the workflow's image loaders. Choose a save node that writes a PNG, JPEG, WebP, MP4, WebM, or MOV result. Image and video jobs use provider job IDs and can resume polling after reload. Synchronous ElevenLabs requests return the audio directly. See the [ComfyUI routes](https://docs.comfy.org/development/comfyui-server/comms_routes), [Fal queue API](https://fal.ai/docs/documentation/model-apis/inference/queue), [Replicate HTTP API](https://replicate.com/docs/reference/http), and [ElevenLabs speech API](https://elevenlabs.io/docs/api-reference/text-to-speech/convert).

### Studio workflows

- **Start from text** with **Import script**, or save a project or group as a custom template. Shift-select shots for bulk edits. Use `Ctrl+K` or `⌘K` to find commands.
- **Direct a cut** with Shot Transitions, Music, waveform previews, beat markers, trim handles, and theater playback. Export H.264 MP4 or a browser recording, shot lists, PDF boards, or an OTIO/FCPXML bundle. Unzip editorial exports before importing. If your editor does not resolve relative media paths, relink to the included `media` folder. HTML compositions enter editorial exports as stills.
- **Check continuity** with the Reference Impact Lens, turnaround views, and group-wide cut sweeps. Fork a group as an alternate cut and compare it side by side. Use the batch queue for missing shots, missing voiceovers, and stale downstream references. Render receipts include model comparisons and a spend ledger.
- **Build and review shots** with the 3D pre-vis stage, shared sets and per-shot camera bookmarks, depth/normal exports, the HTML motion composer, artwork layers, and custom generation skills. Share a read-only client review for pinned comments and approvals. The **MCP & Agents** inbox shows candidate takes and changes to the open board.

## MCP server

Frameby exposes a Streamable HTTP endpoint at `/api/mcp`. External agents can use their own generation tools and save the results in Frameby without configuring AI models for that workflow.

Generate a random token with `openssl rand -hex 32` and set it as `FRAMEBY_MCP_WRITE_TOKEN` in `.env.local`. For a separate read-only connection, generate a different token and set `FRAMEBY_MCP_TOKEN`. Restart Frameby. In your MCP client, set the transport to Streamable HTTP, the URL to `http://localhost:3000/api/mcp`, and the header to `Authorization: Bearer <token>`. Use HTTPS for remote deployments. These tokens grant access to the shared workspace. Rotate a token and restart Frameby to revoke it.

- `list_templates` and `list_projects` help the agent find a board.
- `get_storyboard` returns the project revision, shot IDs, prompts, voiceover, timeline, and graph links.
- `get_reference_image` returns an embedded still or its HTTPS URL. The agent can read bundled artwork and stored media by node ID. Use `list_library_assets` to search saved references and `edit_reference` to update links, policies, and still approvals.
- `save_shot` is available with the write token. It saves shot text, static or CSS-animated HTML, and stills, video, or speech at direct HTTPS media URLs. Set `variant: true` to create an alternate with the target's reference links. Existing approved media stays pinned for playback until you change its approval in the editor.

- `attach_media` attaches base64 stills, clips, or audio over MCP. Use the project revision and media MIME type.
- `list_folders`, `create_folder`, `create_project`, and `move_project` manage the dashboard and fork templates.
- `get_workspace`, `update_workspace_settings`, and `save_workspace` manage studio defaults, the reference library, and full project contents including plot, nodes, timeline, and links. Set `includeContent: true` to export a snapshot. Pass both returned revisions when importing or saving a snapshot. Use `replaceProjects` only when omitted projects should be deleted.
- `edit_keyframe_group` creates, renames, recolors or removes groups. Use `place_shot` to move a shot with its descendants or reorder it within a group. Pass the revision from `get_storyboard`.
- `get_group_render_scope` lists a group's ordered shots and duration. Pass its `groupId` and each desired `nodeId` to `plan_render` and `submit_render` to scope those calls to the group.
- `get_account`, `get_account_backup`, `save_account_backup`, and `sign_out_account` use the Better Auth session cookie supplied by the MCP client in its HTTP `Cookie` header. Sign in or create an account through Frameby's existing account flow. Account credentials stay outside tool inputs.
- `get_openrouter_config`, `read_openrouter`, and `generate_openrouter` cover configured defaults, key status, model discovery, text and HTML generation, image generation, video submission and retrieval, speech, and routing decisions through the configured OpenAI-compatible endpoint. To bring your own OpenRouter key, set the HTTP header `X-Frameby-OpenRouter-Key` in the trusted client's configuration. For a compatible endpoint, use `X-Frameby-AI-Key` with the matching `X-Frameby-AI-Base`. The configured server key is available only with the authorized owner session. Provider requests through MCP use non-streaming responses, with binary audio or video up to 16 MiB returned as a base64 resource. Provider billing still applies to provider calls.

The MCP bearer token controls shared studio permissions. A Better Auth session is a separate credential for account-scoped operations. Use separate read and write tokens and supply secrets as HTTP headers through the client's credential configuration.

For local files, an agent with shell or HTTP access can upload the original binary (up to 16 MiB) to the same endpoint using `PUT`. The response returns the updated project revision. Use the current revision for every write, and read the storyboard again if a write reports a conflict.

```sh
curl --fail-with-body --request PUT \
  --header "Authorization: Bearer $FRAMEBY_MCP_WRITE_TOKEN" \
  --header "Content-Type: video/mp4" \
  --data-binary @clip.mp4 \
  --url-query "projectId=$PROJECT_ID" \
  --url-query "nodeId=$SHOT_ID" \
  --url-query "revision=$PROJECT_REVISION" \
  --url-query "kind=video" \
  http://localhost:3000/api/mcp
```

Use `kind=image` for a still or `kind=speech` for voiceover audio with the corresponding Content-Type. The editor can display agent updates as they arrive. When an external write conflicts with an unsaved local edit, the tab preserves the local edit and offers a sync or draft export.

## Checks

```sh
npm run typecheck
npm run lint
npm run test:harness
npm run build
npx playwright install chromium
npm run test:e2e
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for test database setup and a map of the editor code.

## License

Frameby is released under the [PolyForm Noncommercial License 1.0.0](LICENSE). You may use it for personal and other noncommercial purposes. Commercial use requires a separate written license from the copyright holder. The [license guide](/docs/license) explains the terms in plain language.

### Media maintenance

From the repository, run `npx -y tsx --env-file=.env.local scripts/prune-media.ts` to list unreferenced assets older than seven days. Add `--apply` to remove their database rows and unregistered disk blobs. The command retains media referenced by projects, templates, library entries, render receipts, and account backups.

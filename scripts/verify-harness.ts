import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function main() {
  const schemaName = `frameby_harness_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const baseDbUrl = process.env.DATABASE_URL || "postgresql://postgres@127.0.0.1:5432/frameby";
  const adminPool = new Pool({ connectionString: baseDbUrl });
  await adminPool.query(`CREATE SCHEMA ${schemaName}`);

  const sep = baseDbUrl.includes("?") ? "&" : "?";
  process.env.DATABASE_URL = `${baseDbUrl}${sep}options=-c%20search_path%3D${schemaName}`;
  const mediaDirectory = await mkdtemp(join(tmpdir(), "frameby-harness-media-"));
  process.env.FRAMEBY_MEDIA_DIR = mediaDirectory;
  process.env.FRAMEBY_MOCK_PROVIDER = "1";
  process.env.FRAMEBY_MCP_WRITE_TOKEN = "frameby_test_write_token_0123456789abcdef0123456789";

  // Dynamic imports AFTER setting isolated DATABASE_URL & mock env
  const { ensureStudioSchema, getPgPool } = await import("../lib/db");
  const { newProject } = await import("../lib/storyboard/templates");
  const {
    buildBatchCostSummary,
    buildRenderPlan,
    computeMediaVersion,
    getStaleDownstreamNodes,
    MOCK_IMAGE_REF_MODEL,
    MOCK_SPEECH_MODEL,
    MOCK_TEXT_MODEL,
    MOCK_VIDEO_FRAMES_MODEL,
  } = await import("../lib/storyboard/render-planner");
  const {
    cancelRenderRun,
    exportRenderReceiptBundle,
    planProjectRender,
    pollRenderRun,
    prepareRenderPrompt,
    rerunOrForkRenderRun,
    submitRenderRun,
  } = await import("../lib/storyboard/render-runner");
  const mcpRoute = await import("../app/api/mcp/route");
  const rendersRoute = await import("../app/api/renders/route");
  const mediaRoute = await import("../app/api/media/[assetId]/route");

  const results: string[] = [];
  const pass = (name: string) => {
    results.push(`PASS: ${name}`);
    console.log(`✓ ${name}`);
  };

  try {
    const pool = await ensureStudioSchema();

    async function saveProjectToDb(project: ReturnType<typeof newProject>) {
      await pool.query(
        `INSERT INTO studio_projects (id, name, plot, nodes, sequence, edges, sort_order)
         VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, 0)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name, plot = EXCLUDED.plot, nodes = EXCLUDED.nodes,
           sequence = EXCLUDED.sequence, edges = EXCLUDED.edges, updated_at = clock_timestamp()`,
        [
          project.id,
          project.name,
          JSON.stringify(project.plot ?? {}),
          JSON.stringify(project.nodes),
          JSON.stringify(project.sequence),
          JSON.stringify(project.edges),
        ],
      );
    }

    // ------------------------------------------------------------------
    // 1. AURA S1 (Product template): 7/10 + 8/10 ship criteria
    // ------------------------------------------------------------------
    const aura = newProject("Aura S1 Fixture", "product");
    await saveProjectToDb(aura);
    const auraHero = aura.nodes.find((n) => n.id === aura.sequence[0])!;
    const auraProductEdge = aura.edges.find((e) => e.to === auraHero.id && e.role === "Product")!;
    assert.ok(auraProductEdge, "Aura S1 hero shot must have a Product edge");

    // 7/10 Ship Criterion: default text-only Recraft clearly states Product still goes to text model
    const auraPlanDefault = buildRenderPlan({
      project: aura,
      node: auraHero,
      models: {
        image: "recraft/recraft-v4.1-flash-v2:free",
        text: MOCK_TEXT_MODEL,
      },
      mockMode: true,
    });
    assert.equal(auraPlanDefault.blocked, false);
    assert.equal(
      auraPlanDefault.rendererInputs.summaryMessage,
      "Product still goes to the text model. The image model receives the description.",
    );
    const productItemDefault = auraPlanDefault.rendererInputs.items.find((i) => i.role === "Product")!;
    assert.equal(productItemDefault.disposition, "text_only");
    pass("7/10 Aura S1 default text-only Recraft explains Product still goes to text model");

    // 8/10 Ship Criterion: Require approved Aura S1 product still -> blocks text-only image run with actionable fixes
    auraProductEdge.policy = "required";
    await saveProjectToDb(aura);
    const auraPlanBlocked = await planProjectRender({
      projectId: aura.id,
      nodeId: auraHero.id,
      models: { image: "recraft/recraft-v4.1-flash-v2:free", text: MOCK_TEXT_MODEL },
      mockMode: true,
    });
    assert.equal(auraPlanBlocked.plan.blocked, true, "Required Product still on text-only model must block");
    const blockConflict = auraPlanBlocked.plan.conflicts.find((c) => c.severity === "error")!;
    assert.ok(blockConflict.actions.some((a) => a.kind === "switch_model"), "Conflict must offer switch_model fix");
    assert.ok(blockConflict.actions.some((a) => a.kind === "relax_policy"), "Conflict must offer relax_policy fix");

    const blockedSubmit = await submitRenderRun({
      projectId: aura.id,
      nodeId: auraHero.id,
      models: { image: "recraft/recraft-v4.1-flash-v2:free", text: MOCK_TEXT_MODEL },
      idempotencyKey: `aura_blocked_${randomUUID()}`,
      mockMode: true,
    });
    assert.equal(blockedSubmit.run.status, "blocked");
    assert.equal(blockedSubmit.run.receipt.confirmed.providerCharged, false);
    pass("8/10 Aura S1 required Product still blocks text-only submit with actionable fixes & zero provider charge");

    // Switching to reference-capable model updates preview AND submits exact still in payload
    const preparedAura = await prepareRenderPrompt({
      projectId: aura.id,
      nodeId: auraHero.id,
      models: { image: MOCK_IMAGE_REF_MODEL, text: MOCK_TEXT_MODEL },
      mockMode: true,
    });
    assert.equal(preparedAura.prepared.stale, false);
    assert.ok(preparedAura.prepared.prompt.includes("Prepared brief"));

    const auraRefSubmit = await submitRenderRun({
      projectId: aura.id,
      nodeId: auraHero.id,
      models: { image: MOCK_IMAGE_REF_MODEL, text: MOCK_TEXT_MODEL },
      idempotencyKey: `aura_ref_${randomUUID()}`,
      mockMode: true,
    });
    assert.equal(auraRefSubmit.run.status, "succeeded");
    assert.equal(auraRefSubmit.run.receipt.sent.prompt, preparedAura.prepared.prompt, "Submit must reuse exact prepared prompt");
    const submittedRefs = auraRefSubmit.run.requestPayload.input_references as Array<{ image_url: { url: string } }>;
    assert.ok(Array.isArray(submittedRefs) && submittedRefs.length >= 1, "Submitted payload must include Product still");
    assert.ok(
      auraRefSubmit.run.receipt.sent.attachments.some((a) => a.role === "Product" && a.assetId),
      "Receipt must pin Product attachment assetId",
    );
    // Verify media asset endpoint serves the stored output cleanly
    assert.ok(auraRefSubmit.run.resultAssetId, "Result must be persisted in studio_media_assets");
    const mediaRes = await mediaRoute.GET(new Request("http://localhost/api/media/" + auraRefSubmit.run.resultAssetId), {
      params: Promise.resolve({ assetId: auraRefSubmit.run.resultAssetId! }),
    });
    assert.equal(mediaRes.status, 200);
    pass("7/10+8/10 Aura S1 reference-capable model attaches Product still, reuses exact prepared prompt, persists receipt & media");

    const legacyBytes = Buffer.from("legacy media fixture");
    const legacyHash = createHash("sha256").update(legacyBytes).digest("hex");
    const legacyId = "asset_" + legacyHash.slice(0, 24);
    await pool.query("INSERT INTO studio_media_assets (id, sha256, mime_type, byte_size, data_url) VALUES ($1, $2, 'video/mp4', $3, $4)",
      [legacyId, legacyHash, legacyBytes.length, "data:video/mp4;base64," + legacyBytes.toString("base64")]);
    const legacyRequest = (headers?: HeadersInit) => new Request("http://localhost/api/media/" + legacyId, { headers });
    const legacyRouteParams = { params: Promise.resolve({ assetId: legacyId }) };
    const partial = await mediaRoute.GET(legacyRequest({ Range: "bytes=2-7" }), legacyRouteParams);
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get("Content-Range"), "bytes 2-7/" + legacyBytes.length);
    assert.deepEqual(Buffer.from(await partial.arrayBuffer()), legacyBytes.subarray(2, 8));
    assert.equal((await pool.query("SELECT data_url FROM studio_media_assets WHERE id = $1", [legacyId])).rows[0].data_url, null);
    const suffix = await mediaRoute.GET(legacyRequest({ Range: "bytes=-4" }), legacyRouteParams);
    assert.deepEqual(Buffer.from(await suffix.arrayBuffer()), legacyBytes.subarray(-4));
    const invalid = await mediaRoute.GET(legacyRequest({ Range: "bytes=9999-" }), legacyRouteParams);
    assert.equal(invalid.status, 416);
    const head = await mediaRoute.HEAD(legacyRequest(), legacyRouteParams);
    assert.equal(head.headers.get("Accept-Ranges"), "bytes");
    assert.equal(head.headers.get("Content-Length"), String(legacyBytes.length));
    assert.equal((await mediaRoute.GET(legacyRequest({ "If-None-Match": '"' + legacyHash + '"' }), legacyRouteParams)).status, 304);
    pass("Legacy media migrates to disk, and HTTP supports byte ranges, HEAD, and ETags");


    // Stale prepared prompt detection when shot prompt changes
    auraHero.prompt += " Add warm morning sunlight.";
    const staleCheck = buildRenderPlan({
      project: aura,
      node: auraHero,
      models: { image: MOCK_IMAGE_REF_MODEL, text: MOCK_TEXT_MODEL },
      preparedPrompt: preparedAura.prepared,
      mockMode: true,
    });
    assert.equal(staleCheck.preparedPrompt?.stale, true, "Editing shot must mark prepared prompt stale");
    pass("7/10 Staleness detection flags prepared prompt when shot changes");

    // Image edit transparency: markup shows marked_image_instructions (not true mask)
    auraHero.markupBase = "/storyboard/templates/product/shot-1.webp";
    auraHero.markupMedia = "/storyboard/templates/product/shot-2.webp";
    auraHero.marks = [{ type: "box", points: [[0.2, 0.2], [0.6, 0.6]], note: "Brighten rim light" }];
    const markupPlan = buildRenderPlan({
      project: aura,
      node: auraHero,
      models: { image: MOCK_IMAGE_REF_MODEL, text: MOCK_TEXT_MODEL },
      mockMode: true,
    });
    assert.equal(markupPlan.rendererInputs.editMode, "marked_image_instructions");
    assert.ok(markupPlan.rendererInputs.editModeNote?.includes("not a binary alpha mask"));
    pass("8/10 Image edit plan explicitly discloses marked-up image + instructions vs true mask");

    // ------------------------------------------------------------------
    // 2. KIRA (Character template): distinct Identity/Background, approval staleness, Rerun & Fork
    // ------------------------------------------------------------------
    const kira = newProject("Kira Continuity Fixture", "character");
    await saveProjectToDb(kira);
    const kiraShot1 = kira.nodes.find((n) => n.id === kira.sequence[0])!;
    const kiraIdentity = kira.nodes.find((n) => n.referenceRole === "Identity")!;
    const kiraBg = kira.nodes.find((n) => n.referenceRole === "Background")!;
    assert.ok(kiraIdentity && kiraBg);

    const kiraRun1 = await submitRenderRun({
      projectId: kira.id,
      nodeId: kiraShot1.id,
      models: { image: MOCK_IMAGE_REF_MODEL, text: MOCK_TEXT_MODEL },
      idempotencyKey: `kira_run1_${randomUUID()}`,
      seed: 42,
      mockMode: true,
    });
    assert.equal(kiraRun1.run.status, "succeeded");
    assert.ok(kiraRun1.run.receipt.sent.attachments.some((a) => a.role === "Identity"));
    assert.ok(kiraRun1.run.receipt.sent.attachments.some((a) => a.role === "Background"));
    const originalIdentityVersion = kiraRun1.run.plan.assetVersions[kiraIdentity.id];

    // Reload Kira from DB so shot1 has sourceAssetVersions, then update Identity approved still
    const { rows: [kiraDb] } = await pool.query("SELECT nodes, edges FROM studio_projects WHERE id = $1", [kira.id]);
    kira.nodes = kiraDb.nodes;
    kira.edges = kiraDb.edges;
    const liveIdentity = kira.nodes.find((n) => n.id === kiraIdentity.id)!;
    liveIdentity.approvedMedia = "/storyboard/templates/character/variant-1.webp";
    liveIdentity.approvedMediaVersion = computeMediaVersion(liveIdentity.approvedMedia);
    await saveProjectToDb(kira);

    const staleNodes = getStaleDownstreamNodes(kira, liveIdentity.id);
    assert.ok(staleNodes.some((n) => n.id === kiraShot1.id), "Updating Kira approval must mark downstream shot stale");

    // Rerun saved inputs preserves original pinned version even after live approval changed!
    const kiraRerun = await rerunOrForkRenderRun({
      parentRunId: kiraRun1.run.id,
      idempotencyKey: `kira_rerun_${randomUUID()}`,
      mockMode: true,
    });
    assert.equal(kiraRerun.run.status, "succeeded");
    assert.equal(kiraRerun.run.parentRunId, kiraRun1.run.id);
    assert.equal(kiraRerun.run.receipt.sent.seed, 42);
    assert.equal(
      kiraRerun.run.receipt.sent.attachments.find((a) => a.role === "Identity")?.assetVersion,
      originalIdentityVersion,
      "Rerun saved inputs must use original pinned Identity asset version",
    );

    // Fork run edits one field (seed) and records diff in receipt
    const kiraFork = await rerunOrForkRenderRun({
      parentRunId: kiraRun1.run.id,
      idempotencyKey: `kira_fork_${randomUUID()}`,
      edits: { seed: 99 },
      mockMode: true,
    });
    assert.equal(kiraFork.run.status, "succeeded");
    assert.ok(kiraFork.run.forkDiff?.changes.some((c) => c.field === "seed" && c.before === 42 && c.after === 99));
    pass("8/10+9/10 Kira distinct roles, downstream staleness, Rerun pinned version, and Fork diff");

    // ------------------------------------------------------------------
    // 3. THE HOLLOW SIGNAL (Cinematic template): video slots, restart recovery, mid-render edit safety
    // ------------------------------------------------------------------
    const hollow = newProject("Hollow Signal Fixture", "cinematic");
    const vidShot = hollow.nodes.find((n) => n.id === hollow.sequence[1])!;
    const firstFrameNode = hollow.nodes.find((n) => n.id === hollow.sequence[0])!;
    const lastFrameNode = hollow.nodes.find((n) => n.id === hollow.sequence[2])!;
    vidShot.format = "video";
    vidShot.videoMode = "Automatic";
    vidShot.approvedClip = "/storyboard/shot-2.webp";
    hollow.edges = [
      ...hollow.edges.filter((e) => e.to !== vidShot.id),
      { from: firstFrameNode.id, to: vidShot.id, role: "First frame" },
      { from: lastFrameNode.id, to: vidShot.id, role: "Last frame" },
    ];
    await saveProjectToDb(hollow);

    const videoPlan = buildRenderPlan({
      project: hollow,
      node: vidShot,
      models: { video: MOCK_VIDEO_FRAMES_MODEL, text: MOCK_TEXT_MODEL },
      mockMode: true,
    });
    assert.equal(videoPlan.blocked, false);
    assert.equal(videoPlan.rendererInputs.effectiveVideoStrategy, "frames");
    assert.ok(videoPlan.rendererInputs.items.some((i) => i.slot === "first_frame" && i.sourceNodeId === firstFrameNode.id));
    assert.ok(videoPlan.rendererInputs.items.some((i) => i.slot === "last_frame" && i.sourceNodeId === lastFrameNode.id));

    // Ambiguity check: competing First frame links must block
    const ambiguousHollow = structuredClone(hollow);
    ambiguousHollow.edges.push({ from: lastFrameNode.id, to: vidShot.id, role: "First frame" });
    const ambigPlan = buildRenderPlan({
      project: ambiguousHollow,
      node: ambiguousHollow.nodes.find((n) => n.id === vidShot.id)!,
      models: { video: MOCK_VIDEO_FRAMES_MODEL, text: MOCK_TEXT_MODEL },
      mockMode: true,
    });
    assert.equal(ambigPlan.blocked, true, "Competing First frame links must block");
    assert.ok(ambigPlan.conflicts.some((c) => c.code === "ambiguous_first_frame"));

    // Start async video job
    const vidSubmit = await submitRenderRun({
      projectId: hollow.id,
      nodeId: vidShot.id,
      mode: "video",
      models: { video: MOCK_VIDEO_FRAMES_MODEL, text: MOCK_TEXT_MODEL },
      idempotencyKey: `hollow_vid_${randomUUID()}`,
      mockMode: true,
      mockBehavior: "delayed_video",
    });
    assert.equal(vidSubmit.run.status, "running");
    assert.ok(vidSubmit.run.providerJobId, "Video run must persist provider_job_id immediately");

    // Simulate user editing the shot WHILE the video job is running!
    vidShot.prompt = "EDITED MID-RENDER: Slow dolly push with emerald beacon flare.";
    await saveProjectToDb(hollow);

    // Poll #1 (still processing) -> Poll #2 (recovers & completes after simulated restart!)
    const poll1 = await pollRenderRun(vidSubmit.run.id);
    assert.equal(poll1.run.status, "running");
    const poll2 = await pollRenderRun(vidSubmit.run.id);
    assert.equal(poll2.run.status, "succeeded");
    assert.equal(poll2.run.providerJobId, vidSubmit.run.providerJobId, "Recovery must reuse saved provider_job_id");
    assert.equal(poll2.run.landedAsCandidate, true, "Render finishing after shot edit must land as candidate take");
    assert.notEqual(poll2.run.resultNodeId, vidShot.id);

    // Verify edited shot & pinned approvedClip were NOT clobbered
    const { rows: [hollowAfter] } = await pool.query("SELECT nodes FROM studio_projects WHERE id = $1", [hollow.id]);
    const liveVidShot = (hollowAfter.nodes as typeof hollow.nodes).find((n) => n.id === vidShot.id)!;
    assert.equal(liveVidShot.prompt, "EDITED MID-RENDER: Slow dolly push with emerald beacon flare.");
    assert.equal(liveVidShot.approvedClip, "/storyboard/shot-2.webp");
    pass("9/10 Hollow Signal video job recovers across restart without resubmission & mid-render edit lands safely as candidate");

    // Failure case: timeout_before_id -> submission_status_unknown + cancel distinction
    const unknownTimeout = await submitRenderRun({
      projectId: hollow.id,
      nodeId: vidShot.id,
      mode: "video",
      models: { video: MOCK_VIDEO_FRAMES_MODEL, text: MOCK_TEXT_MODEL },
      idempotencyKey: `hollow_timeout_${randomUUID()}`,
      mockMode: true,
      mockBehavior: "timeout_before_id",
    });
    assert.equal(unknownTimeout.run.status, "submission_status_unknown");

    const cancelTarget = await submitRenderRun({
      projectId: hollow.id,
      nodeId: vidShot.id,
      mode: "video",
      models: { video: MOCK_VIDEO_FRAMES_MODEL, text: MOCK_TEXT_MODEL },
      idempotencyKey: `hollow_cancel_${randomUUID()}`,
      mockMode: true,
      mockBehavior: "delayed_video",
    });
    const cancelled = await cancelRenderRun(cancelTarget.run.id);
    assert.equal(cancelled.status, "cancel_requested");
    assert.equal(cancelled.receipt.confirmed.rawStatus, "provider_cancellation_requested");
    pass("9/10 Timeout before provider ID marks submission_status_unknown & remote cancel marks cancel_requested");

    // ------------------------------------------------------------------
    // 4. 9:16 VIRAL HOOK AD (Social template): speech overrun, idempotency race, batch budget
    // ------------------------------------------------------------------
    const social = newProject("Social 9:16 Fixture", "social");
    await saveProjectToDb(social);
    const hookA = social.nodes.find((n) => n.id === social.sequence[0])!;
    assert.equal(hookA.ratio, "9:16");

    // Speech overrun test
    hookA.speechText = "Stop scrolling right now and see how this pocket device replaces your entire rig in three seconds flat.";
    hookA.seconds = 2;
    await saveProjectToDb(social);
    const speechOverrunRun = await submitRenderRun({
      projectId: social.id,
      nodeId: hookA.id,
      mode: "speech",
      models: { speech: MOCK_SPEECH_MODEL, text: MOCK_TEXT_MODEL },
      idempotencyKey: `social_speech_${randomUUID()}`,
      mockMode: true,
      mockBehavior: "overrun_audio",
    });
    assert.equal(speechOverrunRun.run.status, "succeeded");
    const { rows: [socialAfterSpeech] } = await pool.query("SELECT nodes FROM studio_projects WHERE id = $1", [social.id]);
    const liveHookA = (socialAfterSpeech.nodes as typeof social.nodes).find((n) => n.id === hookA.id)!;
    assert.ok((liveHookA.audioDuration ?? 0) > liveHookA.seconds, "Measured WAV audioDuration must exceed shot.seconds");
    const overrunPlan = buildRenderPlan({
      project: { ...social, nodes: socialAfterSpeech.nodes },
      node: liveHookA,
      models: { speech: MOCK_SPEECH_MODEL, image: MOCK_IMAGE_REF_MODEL, text: MOCK_TEXT_MODEL },
      mockMode: true,
    });
    assert.ok(overrunPlan.output.speechDurationOverrun, "Planner must flag speech duration overrun");
    pass("8/10 Social 9:16 speech overrun detected from real WAV duration");

    // Concurrent idempotency race (5 parallel submissions with identical key -> 1 run, 4 deduplicated)
    const raceKey = `social_race_${randomUUID()}`;
    const raceResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        submitRenderRun({
          projectId: social.id,
          nodeId: hookA.id,
          mode: "image",
          models: { image: MOCK_IMAGE_REF_MODEL, text: MOCK_TEXT_MODEL },
          idempotencyKey: raceKey,
          mockMode: true,
        }),
      ),
    );
    const uniqueIds = new Set(raceResults.map((r) => r.run.id));
    assert.equal(uniqueIds.size, 1, "5 concurrent requests with same idempotencyKey must collapse to 1 run");
    assert.equal(raceResults.filter((r) => r.deduplicated).length, 4);

    // Batch budget enforcement
    const budgetBlockedRun = await submitRenderRun({
      projectId: social.id,
      nodeId: hookA.id,
      mode: "image",
      models: { image: MOCK_IMAGE_REF_MODEL, text: MOCK_TEXT_MODEL },
      idempotencyKey: `social_budget_${randomUUID()}`,
      batchBudgetUsd: 0.005, // MOCK_IMAGE_REF_MODEL costs 0.02
      mockMode: true,
    });
    assert.equal(budgetBlockedRun.run.status, "blocked");
    assert.equal(budgetBlockedRun.run.receipt.confirmed.providerCharged, false);
    const batchSummary = buildBatchCostSummary([overrunPlan, overrunPlan, overrunPlan], 0.01);
    assert.equal(batchSummary.exceedsBudget, true);
    pass("9/10 Idempotency prevents duplicate paid submissions under 5x concurrency & batch budget blocks overrun");

    // ------------------------------------------------------------------
    // 5. NOVA OS (Explainer template): HTML motion token binding verification
    // ------------------------------------------------------------------
    const nova = newProject("Nova OS Fixture", "explainer");
    await saveProjectToDb(nova);
    const novaOpener = nova.nodes.find((n) => n.format === "html")!;
    const validHtmlPlan = buildRenderPlan({
      project: nova,
      node: novaOpener,
      models: { text: MOCK_TEXT_MODEL },
      mockMode: true,
    });
    assert.equal(validHtmlPlan.output.htmlBindings?.valid, true);
    assert.ok(validHtmlPlan.output.htmlBindings?.resolved.length);

    // Broken token detection
    const brokenNova = structuredClone(nova);
    const brokenOpener = brokenNova.nodes.find((n) => n.id === novaOpener.id)!;
    brokenOpener.html += '<img src="{{KEYFRAME_99}}">';
    const brokenHtmlPlan = buildRenderPlan({
      project: brokenNova,
      node: brokenOpener,
      models: { text: MOCK_TEXT_MODEL },
      mockMode: true,
    });
    assert.equal(brokenHtmlPlan.output.htmlBindings?.valid, false);
    assert.ok(brokenHtmlPlan.output.htmlBindings?.missing.includes("{{KEYFRAME_99}}"));

    const htmlRun = await submitRenderRun({
      projectId: nova.id,
      nodeId: novaOpener.id,
      mode: "html-motion",
      models: { text: MOCK_TEXT_MODEL },
      idempotencyKey: `nova_html_${randomUUID()}`,
      mockMode: true,
    });
    assert.equal(htmlRun.run.status, "succeeded");
    assert.ok(htmlRun.run.resultHtml?.includes("@keyframes"));
    assert.ok(htmlRun.run.resultHtml?.includes("{{KEYFRAME_1}}"));
    pass("8/10+10/10 Nova OS HTML motion validates {{KEYFRAME_N}} bindings & flags unresolved tokens");

    // ------------------------------------------------------------------
    // 6. FIRST-CLASS MCP <-> EDITOR PARITY & EXTERNAL TAKE PROVENANCE
    // ------------------------------------------------------------------
    async function callMcpTool(name: string, args: Record<string, unknown>) {
      const req = new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${process.env.FRAMEBY_MCP_WRITE_TOKEN}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        }),
      });
      const res = await mcpRoute.POST(req);
      assert.equal(res.status, 200, `MCP call ${name} returned ${res.status}`);
      const payload = (await res.json()) as { result?: { structuredContent?: Record<string, unknown>; isError?: boolean; content: { type: string }[] } };
      return payload.result!;
    }

    const mcpPlan = await callMcpTool("plan_render", {
      projectId: aura.id,
      nodeId: auraHero.id,
      models: { image: MOCK_IMAGE_REF_MODEL, text: MOCK_TEXT_MODEL },
      mockMode: true,
    });
    assert.ok(!mcpPlan.isError);
    assert.equal((mcpPlan.structuredContent?.plan as { blocked: boolean }).blocked, false);

    const mcpSubmit = await callMcpTool("submit_render", {
      projectId: aura.id,
      nodeId: auraHero.id,
      models: { image: MOCK_IMAGE_REF_MODEL, text: MOCK_TEXT_MODEL },
      idempotencyKey: `mcp_parity_${randomUUID()}`,
      mockMode: true,
    });
    assert.ok(!mcpSubmit.isError);
    const mcpRunId = (mcpSubmit.structuredContent?.run as { id: string }).id;
    assert.ok(mcpRunId);

    // Editor HTTP endpoint sees the EXACT same run ID and receipt!
    const editorListRes = await rendersRoute.GET(new Request(`http://localhost:3000/api/renders?projectId=${aura.id}`));
    const editorList = (await editorListRes.json()) as { runs: { id: string }[] };
    assert.ok(editorList.runs.some((r) => r.id === mcpRunId), "Browser editor API must see MCP-created run ID");

    // External take with declared provenance
    const mcpExt = await callMcpTool("attach_external_take", {
      projectId: aura.id,
      nodeId: auraHero.id,
      kind: "image",
      dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2isAAAAASUVORK5CYII=",
      asCandidate: false,
      provenance: { actor: "codex-agent", tool: "custom-renderer", model: "flux-local", notes: "Rendered externally" },
    });
    assert.ok(!mcpExt.isError, JSON.stringify(mcpExt.structuredContent));
    const extRun = mcpExt.structuredContent?.run as { id: string; provenance: { kind: string; verified: boolean } };
    assert.equal(extRun.provenance.kind, "agent_supplied");
    assert.equal(extRun.provenance.verified, false);
    assert.equal(mcpExt.structuredContent?.landedAsCandidate, false);
    const still = await callMcpTool("get_reference_image", { projectId: aura.id, nodeId: auraHero.id });
    assert.ok(!still.isError);
    assert.ok(still.content.some((item) => item.type === "image"));
    const blockedMedia = await callMcpTool("attach_external_take", {
      projectId: aura.id, nodeId: auraHero.id, kind: "image",
      dataUrl: "data:image/svg+xml;base64,PHN2Zy8+", provenance: { actor: "fixture" },
    });
    assert.ok(blockedMedia.isError);

    // Portable receipt export with pinned assets
    const bundle = await exportRenderReceiptBundle(mcpRunId, true);
    assert.equal(bundle.runId, mcpRunId);
    assert.ok(bundle.assets && Object.keys(bundle.assets).length >= 1, "Export with includeAssets=true must bundle pinned assets");
    pass("9/10+10/10 MCP <-> Editor parity (plan_render, submit_render, attach_external_take, portable receipt export)");

    // Group edits share the editor's layout logic and leave graph edges intact.
    const grouped = newProject("Group editing fixture");
    const first = grouped.nodes[0];
    const { makeNode } = await import("../lib/storyboard/sample");
    const second = makeNode({ title: "Second", x: 337, y: 15 });
    const variant = makeNode({ kind: "variant", parent: first.id, x: 15, y: 250 });
    const nested = makeNode({ kind: "variant", parent: variant.id, x: 40, y: 490 });
    grouped.nodes.push(second, variant, nested);
    grouped.sequence.push(second.id);
    grouped.edges.push({ from: second.id, to: nested.id, role: "Continuity" });
    await saveProjectToDb(grouped);
    const board = await callMcpTool("get_storyboard", { projectId: grouped.id });
    const source = (board.structuredContent?.groups as { id: string }[])[0].id;
    let revision = board.structuredContent?.revision;
    const editGroup = async (edit: Record<string, unknown>) => {
      const edited = await callMcpTool("edit_keyframe_group", { projectId: grouped.id, revision, edit });
      assert.equal(Boolean(edited.isError), false, JSON.stringify(edited.structuredContent));
      revision = edited.structuredContent?.revision;
      return edited.structuredContent?.groupId as string;
    };
    const destination = await editGroup({ operation: "create", name: "Second act", accent: "#7dd3fc" });
    const staleEdit = await callMcpTool("edit_keyframe_group", {
      projectId: grouped.id, revision: board.structuredContent?.revision, edit: { operation: "update", groupId: destination, name: "Stale" },
    });
    assert.ok(staleEdit.isError);
    await editGroup({ operation: "place_shot", nodeId: first.id, groupId: destination, position: 0 });
    const { rows: [moved] } = await pool.query("SELECT nodes, sequence, edges FROM studio_projects WHERE id = $1", [grouped.id]);
    const [movedFirst, , movedVariant, movedNested] = moved.nodes;
    assert.equal(movedFirst.groupId, destination);
    assert.equal(movedVariant.groupId, destination);
    assert.equal(movedNested.groupId, destination);
    assert.equal(movedVariant.x - movedFirst.x, variant.x - first.x);
    assert.equal(movedNested.y - movedFirst.y, nested.y - first.y);
    assert.deepEqual(moved.edges, grouped.edges);
    const groupScope = await callMcpTool("get_group_render_scope", { projectId: grouped.id, groupId: destination });
    assert.equal(groupScope.structuredContent?.shotCount, 1);
    assert.equal(groupScope.structuredContent?.seconds, first.seconds);
    const wrongGroup = await callMcpTool("plan_render", { projectId: grouped.id, groupId: destination, nodeId: second.id, mockMode: true });
    assert.ok(wrongGroup.isError);
    const rightGroup = await callMcpTool("plan_render", { projectId: grouped.id, groupId: destination, nodeId: first.id, mockMode: true });
    assert.equal(Boolean(rightGroup.isError), false);
    const wrongSubmission = await callMcpTool("submit_render", { projectId: grouped.id, groupId: destination, nodeId: second.id, mockMode: true });
    assert.ok(wrongSubmission.isError);
    const rightSubmission = await callMcpTool("submit_render", {
      projectId: grouped.id, groupId: destination, nodeId: first.id,
      models: { image: MOCK_IMAGE_REF_MODEL, text: MOCK_TEXT_MODEL }, mockMode: true,
    });
    assert.equal(Boolean(rightSubmission.isError), false);
    const afterRender = await callMcpTool("get_storyboard", { projectId: grouped.id });
    revision = afterRender.structuredContent?.revision;
    await editGroup({ operation: "place_shot", nodeId: second.id, groupId: destination, position: 0 });
    await editGroup({ operation: "place_shot", nodeId: first.id, groupId: destination, position: 0 });
    const reordered = await callMcpTool("get_group_render_scope", { projectId: grouped.id, groupId: destination });
    assert.deepEqual((reordered.structuredContent?.shots as { id: string }[]).map(({ id }) => id), [first.id, second.id]);
    await editGroup({ operation: "remove", groupId: destination, destinationGroupId: source });
    const finalBoard = await callMcpTool("get_storyboard", { projectId: grouped.id });
    assert.deepEqual((finalBoard.structuredContent?.groups as { id: string }[]).map(({ id }) => id), [source]);
    assert.deepEqual(finalBoard.structuredContent?.edges, grouped.edges);
    pass("Group moves, nested variants, cross-group wires, reorder, removal destination, and MCP render scoping");

    const projectsRoute = await import("../app/api/projects/route");
    const studioRoute = await import("../app/api/studio/route");
    const req = (path: string, method: string, body: unknown, headers: Record<string, string> = {}) => new Request("http://localhost:3000" + path, {
      method, headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
    });
    const makeFolder = async (name: string, folderId: string | null = null) => {
      const response = await projectsRoute.POST(req("/api/projects", "POST", { kind: "folder", name, folderId }));
      assert.equal(response.status, 201);
      return (await response.json()).id as string;
    };
    const folder = await makeFolder("Review folder");
    const child = await makeFolder("Nested folder", folder);
    const blockedMove = await projectsRoute.PATCH(req("/api/projects", "PATCH", { kind: "folder", action: "move", id: folder, folderId: child }));
    assert.equal(blockedMove.status, 400);
    const boardResponse = await projectsRoute.POST(req("/api/projects", "POST", { name: "Blank review board", folderId: child }));
    assert.equal(boardResponse.status, 201);
    const { id: blankId } = await boardResponse.json();
    const updated = await projectsRoute.PATCH(req("/api/projects", "PATCH", { action: "rename", id: blankId, name: "Renamed review board" }));
    assert.equal(updated.status, 200);
    const repeated = await projectsRoute.PATCH(req("/api/projects", "PATCH", { action: "duplicate", id: blankId }));
    assert.equal(repeated.status, 200);
    const { id: copyId } = await repeated.json();
    assert.notEqual(copyId, blankId);
    const removedFolder = await projectsRoute.DELETE(req("/api/projects", "DELETE", { id: child, action: "delete", kind: "folder" }));
    assert.equal(removedFolder.status, 200);
    const { projects: summaries } = await (await projectsRoute.GET()).json();
    const blankSummary = summaries.find((item: { id: string }) => item.id === blankId);
    assert.equal(blankSummary.name, "Renamed review board");
    assert.equal(blankSummary.folderId, folder);
    assert.equal(blankSummary.hasShots, false);
    assert.equal((await projectsRoute.DELETE(req("/api/projects", "DELETE", { id: copyId, action: "delete" }))).status, 200);
    const imported = await projectsRoute.POST(req("/api/projects", "POST", {
      name: "Imported review board", folderId: folder, imported: { name: "Legacy board", nodes: [{ id: "shot" }], sequence: ["shot"], edges: [] },
    }));
    assert.equal(imported.status, 201);
    pass("Dashboard folder cycle prevention, project rename/duplicate/delete, reparenting, blank filter and JSON import");

    const { makeScriptProject, parseScript, readScriptBreakdown } = await import("../lib/storyboard/script-import");
    const beats = [
      "## Setup",
      "1. Before dawn\nCamera: Wide\nVisual: A cyclist arrives at the trailhead.",
      "2. The climb\n- VO: Keep going.\nCamera: CU",
      "3. First summit\nVO: We left before the city woke and rode toward sunrise.",
      "## Finish",
      "4. The descent\nVisual: Wheels trace a tight bend.",
      "5. The river\nDuration: 2.5s\nCamera: Top-down",
      "6. End card\nVO: Make it yours.",
    ].join("\n\n");
    const scriptShots = parseScript(beats);
    assert.equal(scriptShots.length, 6);
    assert.deepEqual(scriptShots.map((shot) => shot.group), ["Setup", "Setup", "Setup", "Finish", "Finish", "Finish"]);
    assert.equal(scriptShots[1].camera, "Close-up");
    assert.equal(scriptShots[1].speechText, "Keep going.");
    assert.equal(scriptShots[2].speechText, "We left before the city woke and rode toward sunrise.");
    assert.ok(scriptShots[2].seconds > scriptShots[1].seconds);
    assert.equal(scriptShots[4].seconds, 2.5);

    const fountain = parseScript("Title: Night Ride\r\n\r\n# Opening\r\nINT. GARAGE - NIGHT\r\n\r\nMaya clips on a light.\r\n\r\nMAYA (V.O.)\r\n(quietly)\r\nOne more ride.\r\n\r\nCUT TO:\r\n\r\nEXT. ROAD - NIGHT\r\n\r\nThe road climbs into fog.");
    assert.equal(fountain.length, 2);
    assert.equal(fountain[0].speechText, "One more ride.");
    assert.match(fountain[0].prompt, /Maya clips on a light/);
    assert.doesNotMatch(fountain[0].prompt, /CUT TO|Title:/);
    assert.deepEqual(parseScript("- First step\n- Finish").map((shot) => shot.title), ["First step", "Finish"]);
    assert.equal(parseScript("A plain creative brief.")[0].prompt, "A plain creative brief.");
    assert.throws(() => parseScript("1. Shot\nVoiceover: " + "word ".repeat(1_200)), /too much text/);
    assert.throws(() => readScriptBreakdown('{"shots":[{"title":"Incomplete"}]}'), /incomplete breakdown/);
    const aiDraft = readScriptBreakdown("```json\n" + JSON.stringify({ shots: [{ title: "Read", group: "", prompt: "A reader on a porch.", camera: "OTS", speechText: "The room was quiet." }] }) + "\n```");
    assert.equal(aiDraft[0].camera, "Over the shoulder");
    assert.equal(aiDraft[0].seconds, 1.75);
    const scripted = makeScriptProject("Night Ride", scriptShots);
    const scriptResponse = await projectsRoute.POST(req("/api/projects", "POST", { name: scripted.name, folderId: folder, imported: scripted }));
    assert.equal(scriptResponse.status, 201);
    const { id: scriptId } = await scriptResponse.json();
    const { rows: [persistedScript] } = await pool.query(
      "SELECT sequence, nodes, groups, folder_id FROM studio_projects WHERE id = $1", [scriptId],
    );
    assert.equal(persistedScript.folder_id, folder);
    assert.deepEqual(persistedScript.groups.map((group: { name: string }) => group.name), ["Setup", "Finish"]);
    assert.deepEqual(persistedScript.sequence, persistedScript.nodes.map((node: { id: string }) => node.id));
    assert.ok(persistedScript.nodes.every((node: { kind: string; groupId: string }) => node.kind === "keyframe" && node.groupId));
    assert.equal(persistedScript.nodes[2].speechText, scriptShots[2].speechText);
    assert.equal(persistedScript.nodes[2].seconds, scriptShots[2].seconds);
    pass("Script import preserves six ordered beats, grouping, spoken text, camera and timing through project creation");

    const { buildShotList, serializeShotList } = await import("../lib/storyboard/shot-list");
    const act = structuredClone(scripted);
    act.timelineGroupId = act.groups![1].id;
    const firstInAct = act.nodes[3];
    firstInAct.title = 'A cut, with "quotes"';
    firstInAct.prompt = 'Follow the path\nKeep the | mark <visible>.';
    firstInAct.speechText = "=Keep it literal";
    firstInAct.approvedMedia = "/storyboard/shot-1.webp";
    act.nodes.push(makeNode({ id: "style-fixture", title: "Style board", kind: "reference" }));
    act.edges.push({ from: "style-fixture", to: firstInAct.id, role: "Style", selectedView: "Side" });
    const listRows = buildShotList(act, (shot) => String(act.sequence.indexOf(shot.id) + 1));
    assert.equal(listRows.length, 3);
    assert.deepEqual(listRows[0].cells.slice(0, 5), ["4", "Finish", firstInAct.title, "00:00.00", "00:03.00"]);
    assert.deepEqual(listRows[1].cells.slice(3, 6), ["00:03.00", "00:05.50", 2.5]);
    const costs = new Map([[firstInAct.id, 0.375]]);
    const csv = serializeShotList(act.name, listRows, costs, "csv");
    const markdown = serializeShotList(act.name, listRows, costs, "md");
    assert.ok(csv.includes('"A cut, with ""quotes"""'));
    assert.ok(csv.includes('"Follow the path\nKeep the | mark <visible>."'));
    assert.ok(csv.includes("'=Keep it literal"));
    assert.ok(csv.includes('"Style board (Style · Side)","Approved still","0.375"'));
    assert.ok(markdown.includes("Follow the path<br>Keep the \\| mark &lt;visible&gt;."));

    const recordedNode = persistedScript.sequence[0];
    await pool.query(`
      INSERT INTO studio_render_runs
        (id, project_id, node_id, shot_revision, mode, status, provider, reported_cost_usd, prompt_prep_cost_usd)
      VALUES
        ('shot-list-cost-1', $1, $2, 'fixture', 'image', 'succeeded', 'openrouter', 0.125, NULL),
        ('shot-list-cost-2', $1, $2, 'fixture', 'image', 'failed', 'openrouter', NULL, 0.25),
        ('shot-list-cost-3', $1, $2, 'fixture', 'image', 'succeeded', 'mock', 0.50, 0.25),
        ('shot-list-cost-4', 'unrelated', $2, 'fixture', 'image', 'succeeded', 'openrouter', 99, NULL)
    `, [scriptId, recordedNode]);
    const costResponse = await rendersRoute.GET(new Request(`http://localhost:3000/api/renders?projectId=${scriptId}&summary=shot-costs`));
    assert.equal(costResponse.status, 200);
    assert.deepEqual((await costResponse.json()).costs, [{ nodeId: recordedNode, cost: 0.375 }]);
    pass("Shot lists preserve group timing and multiline cells, and report project-scoped costs from render history");

    const one = await (await studioRoute.GET()).json();
    const senderOne = one.data.projects.find((item: { id: string }) => item.id === aura.id);
    const senderTwo = one.data.projects.find((item: { id: string }) => item.id === blankId);
    const patchProject = (project: typeof senderOne, name: string) => studioRoute.PUT(req("/api/studio", "PUT", {
      projects: [{ ...project, name }], assets: [],
      patch: { projectVersions: { [project.id]: one.projectVersions[project.id] }, assetVersions: {}, removedProjects: [], removedAssets: [], settingsChanged: false },
    }, { "X-Frameby-Mcp-Revision": one.mcpRevision, "X-Frameby-Snapshot-Revision": one.snapshotRevision }));
    const [firstSave, secondSave] = await Promise.all([patchProject(senderOne, "Tab one"), patchProject(senderTwo, "Tab two")]);
    assert.deepEqual([firstSave.status, secondSave.status], [200, 200], JSON.stringify(await Promise.all([firstSave.json(), secondSave.json()])));
    assert.equal((await patchProject(senderOne, "Stale tab")).status, 409);
    const fresh = await (await studioRoute.GET()).json();
    assert.equal(fresh.data.projects.find((item: { id: string }) => item.id === aura.id).name, "Tab one");
    assert.equal(fresh.data.projects.find((item: { id: string }) => item.id === blankId).name, "Tab two");
    pass("Disjoint two-tab saves both succeed and stale edits to the same project return a conflict");

    const oldOwner = process.env.OPENROUTER_OWNER_ID;
    const oldKey = process.env.OPENROUTER_API_KEY;
    try {
      process.env.OPENROUTER_API_KEY = "test-configured-key";
      delete process.env.OPENROUTER_OWNER_ID;
      const { resolveServerOpenRouterKey } = await import("../lib/storyboard/render-runner");
      assert.equal(await resolveServerOpenRouterKey(new Request("http://localhost:3000/api/renders")), undefined);
    } finally {
      if (oldOwner === undefined) delete process.env.OPENROUTER_OWNER_ID; else process.env.OPENROUTER_OWNER_ID = oldOwner;
      if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = oldKey;
    }
    assert.equal((await rendersRoute.POST(req("/api/renders", "POST", {}, { Origin: "https://example.invalid" }))).status, 403);
    pass("Render origin and server-key owner checks fail closed");

    const modeProject = fresh.data.projects.find((item: { id: string }) => item.id === aura.id);
    const sketchRun = await submitRenderRun({ projectId: modeProject.id, nodeId: auraHero.id, mode: "sketch", mockMode: true });
    assert.equal(sketchRun.run.status, "succeeded");
    assert.equal(sketchRun.landedPatch?.node.format, "sketch");
    assert.ok(sketchRun.landedPatch?.node.strokes?.length);
    const refineRun = await submitRenderRun({ projectId: modeProject.id, nodeId: auraHero.id, mode: "refine", mockMode: true });
    assert.equal(refineRun.run.status, "succeeded");
    assert.ok(refineRun.landedPatch?.node.prompt);
    pass("Server mock sketch and refine modes land editable strokes and revised prompts");

    // 107.1 Batch Render Queue: missing renders, missing voiceovers, stale cascades, and budget guard
    const batchRoute = await import("../app/api/renders/batch/route");
    const batchProjectId = "batch-queue-" + randomUUID().slice(0, 8);
    const batchGroupId = "grp-batch-main";
    const batchInitialPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const batchRef = makeNode({
      id: "batch-ref-hero",
      kind: "reference",
      referenceRole: "Identity",
      title: "Hero Identity",
      format: "image",
      media: batchInitialPng,
      approvedMedia: batchInitialPng,
      approvedMediaVersion: computeMediaVersion(batchInitialPng),
    });
    const batchShotA = makeNode({
      id: "batch-shot-a",
      kind: "keyframe",
      groupId: batchGroupId,
      title: "Shot A · Missing image + VO",
      format: "image",
      prompt: "Wide shot of the hero standing at dawn.",
      speechText: "Dawn breaks across the harbor.",
      seconds: 3,
    });
    const batchShotB = makeNode({
      id: "batch-shot-b",
      kind: "keyframe",
      groupId: batchGroupId,
      title: "Shot B · Downstream continuity",
      format: "image",
      prompt: "Close-up of the hero turning toward camera.",
      speechText: "She checks the beacon.",
      seconds: 3,
    });
    const batchShotBlocked = makeNode({
      id: "batch-shot-blocked",
      kind: "keyframe",
      groupId: batchGroupId,
      title: "Shot C · Empty prompt",
      format: "image",
      prompt: "",
      seconds: 2,
    });
    await pool.query(
      `INSERT INTO studio_projects (id, name, nodes, sequence, edges, groups, timeline_group_id)
       VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, $7)`,
      [
        batchProjectId,
        "Batch Queue Test",
        JSON.stringify([batchRef, batchShotA, batchShotB, batchShotBlocked]),
        JSON.stringify([batchShotA.id, batchShotB.id, batchShotBlocked.id]),
        JSON.stringify([
          { from: batchRef.id, to: batchShotA.id, role: "Identity", policy: "preferred" },
          { from: batchShotA.id, to: batchShotB.id, role: "Continuity", policy: "preferred" },
        ]),
        JSON.stringify([{ id: batchGroupId, name: "Act 1", accent: "#a88bfa", x: 0, y: 0 }]),
        batchGroupId,
      ],
    );

    const missingPlanRes = await batchRoute.POST(req("/api/renders/batch", "POST", {
      projectId: batchProjectId,
      intent: "missing-renders",
      scope: { groupId: batchGroupId },
      mockMode: true,
    }));
    assert.equal(missingPlanRes.status, 200);
    const missingPlan = await missingPlanRes.json();
    assert.equal(missingPlan.items.length, 3);
    assert.ok(missingPlan.items.find((i: { nodeId: string; blockedReason?: string }) => i.nodeId === batchShotBlocked.id)?.blockedReason);
    const planA = missingPlan.items.find((i: { nodeId: string }) => i.nodeId === batchShotA.id);
    const planB = missingPlan.items.find((i: { nodeId: string }) => i.nodeId === batchShotB.id);
    assert.ok(planA && !planA.blockedReason && typeof planA.estimatedUsd === "number");
    assert.ok(planB && !planB.blockedReason && typeof planB.estimatedUsd === "number");

    // Submit Shot A & Shot B under batchGuard so both land and record sourceAssetVersions
    const runBatchA = await rendersRoute.POST(req("/api/renders", "POST", {
      projectId: batchProjectId,
      groupId: batchGroupId,
      nodeId: batchShotA.id,
      mode: "image",
      mockMode: true,
      batchBudgetUsd: missingPlan.budgetUsd,
      batchGuard: { shotRevision: planA.shotRevision, budgetUsd: missingPlan.budgetUsd, maxEstimateUsd: planA.estimatedUsd },
    }));
    assert.equal(runBatchA.status, 200);
    // Re-preflight Shot B now that Shot A has rendered, and submit Shot B
    const planB2Res = await batchRoute.POST(req("/api/renders/batch", "POST", {
      projectId: batchProjectId,
      intent: "missing-renders",
      scope: { groupId: batchGroupId },
      nodeId: batchShotB.id,
      mockMode: true,
    }));
    assert.equal(planB2Res.status, 200);
    const planB2 = (await planB2Res.json()).items[0];
    const runBatchB = await rendersRoute.POST(req("/api/renders", "POST", {
      projectId: batchProjectId,
      groupId: batchGroupId,
      nodeId: batchShotB.id,
      mode: "image",
      mockMode: true,
      batchBudgetUsd: missingPlan.budgetUsd,
      batchGuard: { shotRevision: planB2.shotRevision, budgetUsd: missingPlan.budgetUsd, maxEstimateUsd: planB2.estimatedUsd },
    }));
    assert.equal(runBatchB.status, 200);

    // Missing voiceovers preflight picks up both spoken shots
    const voPlanRes = await batchRoute.POST(req("/api/renders/batch", "POST", {
      projectId: batchProjectId,
      intent: "missing-voiceovers",
      scope: { groupId: batchGroupId },
      mockMode: true,
    }));
    assert.equal(voPlanRes.status, 200);
    const voPlan = await voPlanRes.json();
    assert.deepEqual(voPlan.items.map((i: { nodeId: string }) => i.nodeId), [batchShotA.id, batchShotB.id]);

    // Update approved still on Hero Identity -> Shot A is directly stale, Shot B cascades with dependency [Shot A]
    const updatedRefMedia = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC";
    const { rows: [latestBatchProj] } = await pool.query("SELECT nodes FROM studio_projects WHERE id = $1", [batchProjectId]);
    const updatedNodes = latestBatchProj.nodes.map((n: { id: string }) =>
      n.id === batchRef.id ? { ...n, media: updatedRefMedia, approvedMedia: updatedRefMedia, approvedMediaVersion: computeMediaVersion(updatedRefMedia) } : n,
    );
    await pool.query("UPDATE studio_projects SET nodes = $2::jsonb WHERE id = $1", [batchProjectId, JSON.stringify(updatedNodes)]);

    const stalePlanRes = await batchRoute.POST(req("/api/renders/batch", "POST", {
      projectId: batchProjectId,
      intent: "stale",
      scope: { sourceId: batchRef.id },
      mockMode: true,
    }));
    assert.equal(stalePlanRes.status, 200);
    const stalePlan = await stalePlanRes.json();
    assert.deepEqual(stalePlan.items.map((i: { nodeId: string }) => i.nodeId), [batchShotA.id, batchShotB.id]);
    assert.deepEqual(stalePlan.items[1].dependencies, [batchShotA.id]);

    // Enforcing a tighter budget cap blocks stale submission cleanly with 409 submissionBlocked
    await pool.query(
      "INSERT INTO studio_settings (id, batch_budget_usd) VALUES ('default', 0.0001) ON CONFLICT (id) DO UPDATE SET batch_budget_usd = EXCLUDED.batch_budget_usd",
    );
    try {
      const staleItemA = stalePlan.items[0];
      const blockedChangedBudgetRes = await rendersRoute.POST(req("/api/renders", "POST", {
        projectId: batchProjectId,
        nodeId: batchShotA.id,
        mode: "image",
        mockMode: true,
        batchGuard: { shotRevision: staleItemA.shotRevision, budgetUsd: stalePlan.budgetUsd, maxEstimateUsd: staleItemA.estimatedUsd },
      }));
      assert.equal(blockedChangedBudgetRes.status, 409);
      assert.equal((await blockedChangedBudgetRes.json()).submissionBlocked, true);

      const blockedOverCapPlan = await (await batchRoute.POST(req("/api/renders/batch", "POST", {
        projectId: batchProjectId,
        intent: "stale",
        scope: { sourceId: batchRef.id },
        models: { image: MOCK_IMAGE_REF_MODEL },
        mockMode: true,
      }))).json();
      assert.equal(blockedOverCapPlan.budgetUsd, 0.0001);
      const blockedOverCapRes = await rendersRoute.POST(req("/api/renders", "POST", {
        projectId: batchProjectId,
        nodeId: batchShotA.id,
        mode: "image",
        models: { image: MOCK_IMAGE_REF_MODEL },
        mockMode: true,
        batchGuard: { shotRevision: blockedOverCapPlan.items[0].shotRevision, budgetUsd: 0.0001, maxEstimateUsd: 0.0001 },
      }));
      assert.equal(blockedOverCapRes.status, 409);
      assert.equal((await blockedOverCapRes.json()).submissionBlocked, true);
    } finally {
      await pool.query("UPDATE studio_settings SET batch_budget_usd = NULL WHERE id = 'default'");
    }

    // Rerender stale cascade (Shot A then re-preflighted Shot B) -> stale queue empties
    const staleResA = await rendersRoute.POST(req("/api/renders", "POST", {
      projectId: batchProjectId,
      nodeId: batchShotA.id,
      mode: "image",
      mockMode: true,
      batchGuard: { shotRevision: stalePlan.items[0].shotRevision, budgetUsd: stalePlan.budgetUsd, maxEstimateUsd: stalePlan.items[0].estimatedUsd },
    }));
    assert.equal(staleResA.status, 200);
    const staleReplanB = await (await batchRoute.POST(req("/api/renders/batch", "POST", {
      projectId: batchProjectId,
      intent: "stale",
      scope: { sourceId: batchRef.id },
      nodeId: batchShotB.id,
      mockMode: true,
    }))).json();
    const staleResB = await rendersRoute.POST(req("/api/renders", "POST", {
      projectId: batchProjectId,
      nodeId: batchShotB.id,
      mode: "image",
      mockMode: true,
      batchGuard: { shotRevision: staleReplanB.items[0].shotRevision, budgetUsd: staleReplanB.budgetUsd, maxEstimateUsd: staleReplanB.items[0].estimatedUsd },
    }));
    assert.equal(staleResB.status, 200);
    const staleAfter = await (await batchRoute.POST(req("/api/renders/batch", "POST", {
      projectId: batchProjectId,
      intent: "stale",
      scope: { sourceId: batchRef.id },
      mockMode: true,
    }))).json();
    assert.equal(staleAfter.items.length, 0);
    pass("Batch render queue preflights missing renders, voiceovers, transitive stale cascades, and enforces budget guards");

    process.env.BETTER_AUTH_URL = "http://localhost:3000";
    process.env.BETTER_AUTH_SECRET = randomUUID() + randomUUID();
    const { getAuthDatabase } = await import("../lib/auth");
    const accounts = await getAuthDatabase();
    assert.ok(accounts);
    const signup = await accounts.auth.handler(req("/api/auth/sign-up/email", "POST", {
      name: "Review fixture", email: "fixture@example.invalid", password: randomUUID(),
    }, { Origin: "http://localhost:3000" }));
    assert.equal(signup.status, 200);
    const cookie = signup.headers.getSetCookie().map((entry) => entry.split(";")[0]).join("; ");
    assert.ok(cookie);
    const workspaceRoute = await import("../app/api/workspace/route");
    const accountHeaders = { Cookie: cookie, Origin: "http://localhost:3000" };
    const backupResponse = await workspaceRoute.PUT(req("/api/workspace", "PUT", { revision: 0 }, accountHeaders));
    assert.equal(backupResponse.status, 200, JSON.stringify(await backupResponse.clone().json()));
    const workspaceUrl = "http://localhost:3000/api/workspace";
    const saved = await (await workspaceRoute.GET(new Request(workspaceUrl + "?restore=1", { headers: accountHeaders }))).json();
    assert.ok(saved.snapshot.mediaAssets.length > 0);
    assert.equal(saved.snapshot.folders.find((item: { id: string }) => item.id === folder).name, "Review folder");
    const copied = saved.snapshot.mediaAssets[0];
    await pool.query("DELETE FROM studio_media_assets WHERE id = $1", [copied.id]);
    const removed = await projectsRoute.DELETE(req("/api/projects", "DELETE", { id: blankId, action: "delete" }, accountHeaders));
    assert.equal(removed.status, 200);
    const restoreRequest = (version: typeof saved) => req("/api/workspace", "POST", {
      revision: version.revision, mcpRevision: version.mcpRevision, snapshotRevision: version.snapshotRevision,
    }, accountHeaders);
    assert.equal((await workspaceRoute.POST(restoreRequest(saved))).status, 409);
    const currentBackup = await (await workspaceRoute.GET(new Request(workspaceUrl, { headers: accountHeaders }))).json();
    const restored = await workspaceRoute.POST(restoreRequest(currentBackup));
    assert.equal(restored.status, 200, JSON.stringify(await restored.clone().json()));
    assert.equal((await pool.query("SELECT 1 FROM studio_media_assets WHERE id = $1", [copied.id])).rowCount, 1);
    assert.equal((await pool.query("SELECT folder_id FROM studio_projects WHERE id = $1", [blankId])).rows[0].folder_id, folder);
    pass("Authenticated backups restore stored media and project folders, with revision checks");

    // -------------------------------------------------------------------------
    // 106.2 + 108.3 + 108.4 + 110.2: Transitions, cameraMove, music bed ducking,
    // beat markers, shared 3D set + lens presets, and NodeLayer rotation/opacity/blendMode
    // -------------------------------------------------------------------------
    const { buildHtmlSlideshow } = await import("../lib/storyboard/exporters");
    const { normalizeProject } = await import("../lib/storyboard/project-normalization");
    const { lensToFov, LENS_PRESETS } = await import("../lib/storyboard/scene3d-stage");
    assert.equal(lensToFov(24), 73);
    assert.equal(lensToFov(85), 24);
    assert.equal(LENS_PRESETS.length, 4);

    const richBoard = newProject("Rich Features Fixture", "product");
    richBoard.musicTrack = { title: "Synth Bed", media: "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=", volume: 0.4, duckVolume: 0.1 };
    richBoard.beatMarkers = [1.5, 3.0, 4.75];
    richBoard.nodes[0].cameraMove = "Push in";
    richBoard.nodes[0].transition = { kind: "crossfade", duration: 0.5 };
    richBoard.nodes[0].layers = [{ title: "Brand Mark", media: "data:image/png;base64,iVBORw0KGgo=", x: 0.1, y: 0.1, width: 0.2, rotation: 15, opacity: 0.8, blendMode: "multiply" }];
    richBoard.nodes[0].useSharedSet = true;
    richBoard.nodes[0].scene3D = {
      camera: { yaw: 12, pitch: 10, distance: 8, fov: 24, lensMm: 85 },
      objects: [{ label: "Hero", shape: "person", x: 0, y: 0, z: 0, w: 0.85, h: 1.9, d: 0.6, color: "#d49a79", pose: { rotY: 30, armL: 45, armR: -20, lean: 5 } }],
    };
    const normalizedRich = normalizeProject(richBoard, { preserveIds: true });
    assert.equal(normalizedRich.musicTrack?.duckVolume, 0.1);
    assert.deepEqual(normalizedRich.beatMarkers, [1.5, 3, 4.75]);
    assert.equal(normalizedRich.nodes[0].cameraMove, "Push in");
    assert.equal(normalizedRich.nodes[0].transition?.kind, "crossfade");
    assert.equal(normalizedRich.nodes[0].layers?.[0].rotation, 15);
    assert.equal(normalizedRich.nodes[0].layers?.[0].opacity, 0.8);
    assert.equal(normalizedRich.nodes[0].layers?.[0].blendMode, "multiply");
    assert.equal(normalizedRich.nodes[0].scene3D?.camera.lensMm, 85);
    assert.equal(normalizedRich.nodes[0].scene3D?.objects[0].pose?.armL, 45);
    const slideshowHtml = buildHtmlSlideshow(
      [{ title: "Opening", camera: "Close-up", cameraMove: "Push in", transition: { kind: "crossfade", duration: 0.5 }, speechText: "Hello world", seconds: 3, image: "data:image/png;base64,iVBORw0KGgo=" }],
      { title: "Rich Slideshow", musicTrack: normalizedRich.musicTrack },
    );
    assert.ok(slideshowHtml.includes("updateDucking") && slideshowHtml.includes("trans-crossfade") && slideshowHtml.includes("mv-push-in"));
    pass("Transitions, camera movement, ducked music bed, beat markers, 3D lens/pose, and extended layers normalize & export cleanly");

    // -------------------------------------------------------------------------
    // 107.2: Custom templates save (keep refs, clear shot renders) & fork new project
    // -------------------------------------------------------------------------
    const templatesRoute = await import("../app/api/templates/route");
    const tmplSource = newProject("Brand Deck Source", "product");
    for (const node of tmplSource.nodes) {
      node.media = "data:image/png;base64,iVBORw0KGgo=";
      if (node.kind === "reference") node.approvedMedia = "data:image/png;base64,iVBORw0KGgo=";
    }
    const saveTmplRes = await templatesRoute.POST(req("/api/templates", "POST", {
      project: tmplSource,
      name: "Weekly Brand Template",
      keepReferences: true,
      keepPlot: true,
      clearShotRenders: true,
    }));
    assert.equal(saveTmplRes.status, 201);
    const savedTmpl = (await saveTmplRes.json()).template;
    assert.ok(savedTmpl.id);
    const listedTmpls = await (await templatesRoute.GET()).json();
    assert.ok(listedTmpls.templates.some((t: { id: string }) => t.id === savedTmpl.id));
    const forkedFromTmplRes = await projectsRoute.POST(req("/api/projects", "POST", {
      name: "Campaign From Custom Template",
      customTemplateId: savedTmpl.id,
      folderId: null,
    }));
    assert.equal(forkedFromTmplRes.status, 201);
    const forkedFromTmplId = (await forkedFromTmplRes.json()).id as string;
    const forkedRow = (await pool.query("SELECT nodes, edges FROM studio_projects WHERE id = $1", [forkedFromTmplId])).rows[0];
    const forkedRefs = forkedRow.nodes.filter((n: { kind: string }) => n.kind === "reference");
    const forkedShots = forkedRow.nodes.filter((n: { kind: string }) => n.kind === "keyframe");
    assert.ok(forkedRefs.length > 0 && forkedRefs.every((r: { approvedMedia?: string }) => Boolean(r.approvedMedia)), "References must stay intact");
    assert.ok(forkedShots.length > 0 && forkedShots.every((s: { media?: string }) => !s.media), "Shot renders must be cleared");
    assert.ok(forkedRow.edges.length > 0, "Wire roles must arrive intact");
    const delTmplRes = await templatesRoute.DELETE(req("/api/templates", "DELETE", { id: savedTmpl.id }));
    assert.equal(delTmplRes.status, 200);
    pass("Custom templates persist in Postgres, preserve references/wires while clearing shot renders, and fork into new projects");

    // -------------------------------------------------------------------------
    // 107.4: Shareable read-only client review links, frame-pinned comments, and 404 revoke
    // -------------------------------------------------------------------------
    const reviewsRoute = await import("../app/api/reviews/route");
    const reviewTokenRoute = await import("../app/api/reviews/[token]/route");
    const createShareRes = await reviewsRoute.POST(req("/api/reviews", "POST", {
      projectId: forkedFromTmplId,
      label: "Agency sign-off",
    }));
    assert.equal(createShareRes.status, 201);
    const shareToken = (await createShareRes.json()).share.token as string;
    const viewShareRes = await reviewTokenRoute.GET(new Request(`http://localhost:3000/api/reviews/${shareToken}`), {
      params: Promise.resolve({ token: shareToken }),
    });
    assert.equal(viewShareRes.status, 200);
    const viewPayload = await viewShareRes.json();
    assert.ok(viewPayload.shots.length > 0);
    const targetShotId = viewPayload.shots[0].id as string;
    const postCommentRes = await reviewTokenRoute.POST(
      req(`/api/reviews/${shareToken}`, "POST", {
        nodeId: targetShotId,
        authorName: "Client VP",
        body: "Brighten the hero logo on frame 1",
        pinX: 0.42,
        pinY: 0.28,
        status: "changes_requested",
      }),
      { params: Promise.resolve({ token: shareToken }) },
    );
    assert.equal(postCommentRes.status, 201);
    const commentId = (await postCommentRes.json()).comment.id as string;
    const editorComments = await (await reviewsRoute.GET(new Request(`http://localhost:3000/api/reviews?projectId=${forkedFromTmplId}`))).json();
    assert.equal(editorComments.comments.length, 1);
    assert.equal(editorComments.comments[0].pinX, 0.42);
    const reviewPath = "/api/reviews/" + shareToken;
    const reviewParams = { params: Promise.resolve({ token: shareToken }) };
    const invalidScope = await reviewTokenRoute.POST(req(reviewPath, "POST", { nodeId: "outside-review", body: "Invalid target." }), reviewParams);
    assert.equal(invalidScope.status, 404);
    for (let i = 0; i < 11; i++) {
      assert.equal((await reviewTokenRoute.POST(req(reviewPath, "POST", { nodeId: targetShotId, body: "Another note " + i }), reviewParams)).status, 201);
    }
    assert.equal((await reviewTokenRoute.POST(req(reviewPath, "POST", { nodeId: targetShotId, body: "Rate limit." }), reviewParams)).status, 429);
    const { reviewMediaUrls } = await import("../lib/api/review-media");
    const originalAdminPassword = process.env.FRAMEBY_ADMIN_PASSWORD;
    process.env.FRAMEBY_ADMIN_PASSWORD = "local-review-fixture";
    const signedUrl = reviewMediaUrls("/api/media/" + legacyId, shareToken);
    const signedResponse = await mediaRoute.GET(new Request("http://localhost" + signedUrl), legacyRouteParams);
    assert.equal(signedResponse.status, 200);
    assert.equal(signedResponse.headers.get("Cache-Control"), "private, no-store");
    await signedResponse.body?.cancel();
    if (originalAdminPassword === undefined) delete process.env.FRAMEBY_ADMIN_PASSWORD;
    else process.env.FRAMEBY_ADMIN_PASSWORD = originalAdminPassword;
    const resolveRes = await reviewsRoute.PATCH(req("/api/reviews", "PATCH", { action: "resolve_comment", commentId }));
    assert.equal(resolveRes.status, 200);
    const revokeRes = await reviewsRoute.PATCH(req("/api/reviews", "PATCH", { action: "revoke", token: shareToken }));
    assert.equal(revokeRes.status, 200);
    process.env.FRAMEBY_ADMIN_PASSWORD = "local-review-fixture";
    assert.equal((await mediaRoute.GET(new Request("http://localhost" + signedUrl), legacyRouteParams)).status, 404);
    if (originalAdminPassword === undefined) delete process.env.FRAMEBY_ADMIN_PASSWORD;
    else process.env.FRAMEBY_ADMIN_PASSWORD = originalAdminPassword;
    const revokedGet = await reviewTokenRoute.GET(new Request(`http://localhost:3000/api/reviews/${shareToken}`), {
      params: Promise.resolve({ token: shareToken }),
    });
    assert.equal(revokedGet.status, 404);
    pass("Client review links serve read-only cuts, accept pinned comments/sign-offs, and return 404 immediately on revoke");

    // -------------------------------------------------------------------------
    // 108.1 + 110.3: Realtime collab SSE, presence/soft locks, and MCP live sync
    // -------------------------------------------------------------------------
    const collabRoute = await import("../app/api/collab/route");
    const { subscribeProjectEvents } = await import("../lib/storyboard/realtime-bus");
    const observedEvents: string[] = [];
    const unsubscribe = subscribeProjectEvents(forkedFromTmplId, (ev) => observedEvents.push(ev.type));
    const presRes = await collabRoute.POST(req("/api/collab", "POST", {
      projectId: forkedFromTmplId,
      clientId: "director-1",
      name: "Maya",
      color: "#38bdf8",
      x: 120,
      y: 240,
      editingNodeId: targetShotId,
    }));
    assert.equal(presRes.status, 200);
    const presJson = await presRes.json();
    assert.equal(presJson.locks[targetShotId].name, "Maya");
    const syncRes = await collabRoute.GET(new Request(`http://localhost:3000/api/collab?mode=sync&projectId=${forkedFromTmplId}`));
    assert.equal(syncRes.status, 200);
    const syncJson = await syncRes.json();
    assert.equal(syncJson.project.id, forkedFromTmplId);
    assert.ok(observedEvents.includes("presence"));
    unsubscribe();
    pass("Realtime collab tracks presence cursors, node soft-locks, and project sync events");

    // -------------------------------------------------------------------------
    // 108.2: Exercise real adapter transports with local HTTP fixtures.
    const providersRoute = await import("../app/api/providers/route");
    const saveAdaptersRes = await providersRoute.PUT(req("/api/providers", "PUT", {
      adapters: [
        { id: "local_comfy", kind: "comfyui", name: "Local ComfyUI", baseUrl: "http://127.0.0.1:8188",
          workflowJson: {
            "1": { class_type: "CLIPTextEncode", inputs: { text: "{{PROMPT}}", size: "{{WIDTH}}", seed: "{{SEED}}" } },
            "2": { class_type: "LoadImage", inputs: { image: "{{REF_1}}" } },
          } },
        { id: "fal_main", kind: "fal" },
        { id: "replicate_main", kind: "replicate" },
        { id: "elevenlabs_main", kind: "elevenlabs" },
      ],
    }));
    assert.equal(saveAdaptersRes.status, 200);
    const adapterSaveJson = await saveAdaptersRes.json();
    assert.ok(adapterSaveJson.catalog.imageModels.some((m: { id: string; supported_parameters?: { input_references?: { max?: number } } }) =>
      m.id === "comfyui/flux-dev-controlnet" && m.supported_parameters?.input_references?.max === 4,
    ));
    const liveProviderFetch = globalThis.fetch;
    const providerSecrets = { FAL_KEY: process.env.FAL_KEY, REPLICATE_API_TOKEN: process.env.REPLICATE_API_TOKEN, ELEVENLABS_API_KEY: process.env.ELEVENLABS_API_KEY };
    Object.assign(process.env, { FAL_KEY: "fixture", REPLICATE_API_TOKEN: "fixture", ELEVENLABS_API_KEY: "fixture" });
    const providerCalls: string[] = [];
    const image = () => new Response(Uint8Array.of(137, 80, 78, 71), { headers: { "Content-Type": "image/png" } });
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      const call = (init?.method || "GET") + " " + url.host + url.pathname;
      providerCalls.push(call);
      switch (call) {
        case "POST 127.0.0.1:8188/upload/image":
          assert.ok((init?.body as FormData).get("image") instanceof File);
          return Response.json({ name: "reference.webp", subfolder: "frameby" });
        case "POST 127.0.0.1:8188/prompt": {
          const { prompt } = JSON.parse(String(init?.body));
          assert.equal(prompt["2"].inputs.image, "frameby/reference.webp");
          assert.equal(typeof prompt["1"].inputs.size, "number");
          if (providerCalls.filter((request) => request.endsWith("/prompt")).length === 1) assert.equal(prompt["1"].inputs.seed, 22);
          else assert.equal(typeof prompt["1"].inputs.seed, "number");
          assert.ok(prompt["1"].inputs.text.length > 0);
          return Response.json({ prompt_id: "comfy-test-job" });
        }
        case "GET 127.0.0.1:8188/history/comfy-test-job":
          return Response.json({ "comfy-test-job": { status: { completed: true }, outputs: { "3": { images: [{ filename: "output.png" }] } } } });
        case "GET 127.0.0.1:8188/view":
        case "GET v3.fal.media/output.png":
        case "GET fixture.replicate.delivery/output.png":
          return image();
        case "POST queue.fal.run/fal-ai/flux-pro/kontext":
          assert.equal(new Headers(init?.headers).get("Authorization"), "Key fixture");
          assert.ok(JSON.parse(String(init?.body)).image_url.startsWith("data:image/"));
          return Response.json({ request_id: "fal-test-job" });
        case "GET queue.fal.run/fal-ai/flux-pro/requests/fal-test-job/status":
          return Response.json({ status: "COMPLETED" });
        case "GET queue.fal.run/fal-ai/flux-pro/requests/fal-test-job":
          return Response.json({ images: [{ url: "https://v3.fal.media/output.png" }] });
        case "POST api.replicate.com/v1/models/black-forest-labs/flux-1.1-pro/predictions":
          assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer fixture");
          return Response.json({ id: "replicate-test-job", status: "starting" });
        case "GET api.replicate.com/v1/predictions/replicate-test-job":
          return Response.json({ status: "succeeded", output: "https://fixture.replicate.delivery/output.png" });
        case "POST api.replicate.com/v1/predictions/replicate-test-job/cancel":
          return Response.json({ status: "canceled" });
        case "POST api.elevenlabs.io/v1/text-to-speech/JBFqnCBsd6RMkjVDRZzb":
          assert.equal(new Headers(init?.headers).get("xi-api-key"), "fixture");
          assert.equal(JSON.parse(String(init?.body)).text, "A voiceover fixture.");
          return new Response(Uint8Array.of(73, 68, 51, 0), { headers: { "Content-Type": "audio/mpeg", "request-id": "tts-fixture" } });
        default:
          throw new Error("Unexpected provider fixture request: " + call);
      }
    };
    try {
      const fixture = newProject("Adapter Fixture");
      const { makeNode } = await import("../lib/storyboard/sample");
      const still = makeNode({ title: "Shot", prompt: "A test shot", speechText: "A voiceover fixture.", speechVoice: "JBFqnCBsd6RMkjVDRZzb" });
      const reference = makeNode({ title: "Product", kind: "reference", media: "/storyboard/shot-1.webp" });
      fixture.nodes = [still, reference];
      fixture.edges = [{ from: reference.id, to: still.id, role: "Product", policy: "required" }];
      fixture.sequence = [still.id];
      await saveProjectToDb(fixture);
      for (const [model, provider] of [["comfyui/flux-dev-controlnet", "local_comfy"], ["fal/flux-pro-kontext", "fal_main"], ["replicate/flux-1.1-pro", "replicate_main"]]) {
        const { run } = await submitRenderRun({ projectId: fixture.id, nodeId: still.id, mode: "image", models: { image: model }, seed: 22 });
        assert.equal(run.status, "running", run.errorMessage ?? undefined);
        assert.equal(run.receipt.sent.provider, provider);
        const finished = provider === "replicate_main" ? await cancelRenderRun(run.id) : (await pollRenderRun(run.id)).run;
        assert.equal(finished.status, provider === "replicate_main" ? "cancelled" : "succeeded");
        if (finished.status === "succeeded") assert.ok(finished.resultMediaUrl?.startsWith("/api/media/"));
      }
      const speech = await submitRenderRun({
        projectId: fixture.id, nodeId: still.id, mode: "speech", models: { speech: "elevenlabs/eleven_multilingual_v2" },
      });
      assert.equal(speech.run.status, "succeeded", speech.run.errorMessage ?? undefined);
      assert.equal(speech.run.receipt.confirmed.requestId, "tts-fixture");
      assert.equal(providerCalls.filter((call) => call.includes("/prompt")).length, 1);
      const { generateTurnaroundViews } = await import("../lib/storyboard/render-turnaround");
      for (const model of ["comfyui/flux-dev-controlnet", "fal/flux-pro-kontext", "replicate/flux-1.1-pro"]) {
        const generated = await generateTurnaroundViews({ projectId: fixture.id, nodeId: reference.id,
          angles: ["front"], model, mockMode: false });
        assert.equal(generated.views.length, 1);
        assert.ok(generated.views[0].media.startsWith("/api/media/"));
      }
      pass("Turnaround submits, polls, and saves output through ComfyUI, Fal, and Replicate adapter fixtures");
      delete process.env.FAL_KEY;
      const noCredential = await submitRenderRun({ projectId: fixture.id, nodeId: still.id, mode: "image", models: { image: "fal/flux-pro-kontext" } });
      assert.equal(noCredential.run.status, "failed");
      assert.match(noCredential.run.errorMessage ?? "", /FAL_KEY/);
    } finally {
      globalThis.fetch = liveProviderFetch;
      for (const [key, value] of Object.entries(providerSecrets)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
    pass("ComfyUI binds and uploads references, Fal persists output, Replicate cancels, and ElevenLabs produces audio without mock fallback");

    // -------------------------------------------------------------------------
    // 109.1: Turnaround Sheet generator populates assetViews & auto-matches shot angles
    // -------------------------------------------------------------------------
    const turnaroundRoute = await import("../app/api/renders/turnaround/route");
    const { suggestViewForShot } = await import("../lib/storyboard/turnaround");
    const refForTurnaround = forkedRefs[0];
    const taRes = await turnaroundRoute.POST(req("/api/renders/turnaround", "POST", {
      projectId: forkedFromTmplId,
      nodeId: refForTurnaround.id,
      angles: ["front", "three-quarter-left", "side-profile", "top-down"],
      mockMode: true,
    }));
    assert.equal(taRes.status, 200);
    const taJson = await taRes.json();
    assert.equal(taJson.views.length, 4);
    assert.equal(suggestViewForShot(taJson.views, "Top-down", "Overhead product layout"), "Top-down");
    assert.equal(suggestViewForShot(taJson.views, "Medium shot", "Clean side profile silhouette"), "Side Profile");
    pass("Turnaround generator populates multi-angle assetViews and auto-matches shot angles");

    // -------------------------------------------------------------------------
    // 109.2 + 109.3: Impact Lens, Whole-Group Cut Sweep, and Fork Group as 9:16 Alternate Cut
    // -------------------------------------------------------------------------
    const { computeReferenceImpact, runGroupCutSweep, forkGroupAsAlternateCut } = await import("../lib/storyboard/continuity");
    const kiraBoard = normalizeProject(newProject("Kira Audit", "character"), { preserveIds: true });
    const kiraAuditIdentity = kiraBoard.nodes.find((n) => n.kind === "reference" && n.referenceRole === "Identity")!;
    const impact = computeReferenceImpact(kiraBoard, kiraAuditIdentity.id);
    assert.ok(impact.totalCount >= 2, "Identity reference should feed multiple shots");
    const sweep = runGroupCutSweep(kiraBoard, kiraBoard.groups?.[0]?.id);
    assert.ok(sweep.length >= 1, "Cut sweep must evaluate adjacent timeline boundaries");

    const auraForkBoard = normalizeProject(newProject("Aura Fork", "product"), { preserveIds: true });
    const srcGroupId = auraForkBoard.groups![0].id;
    const { group: reelsGroup, clonedIds } = forkGroupAsAlternateCut(auraForkBoard, srcGroupId, {
      name: "9:16 Reels Cut",
      targetRatio: "9:16",
      enableCopySpace: true,
    });
    assert.equal(reelsGroup.name, "9:16 Reels Cut");
    assert.ok(clonedIds.length >= 2);
    for (const cid of clonedIds) {
      const cloned = auraForkBoard.nodes.find((n) => n.id === cid)!;
      assert.equal(cloned.ratio, "9:16");
      assert.ok(cloned.skills?.includes("copySpace"));
      assert.ok(auraForkBoard.edges.some((e) => e.to === cid && auraForkBoard.nodes.some((src) => src.id === e.from && src.kind === "reference")), "Shared reference wires must stay intact");
    }
    pass("Impact Lens, Whole-Group Cut Sweep, and Fork Group as 9:16 Alternate Cut preserve shared reference wires");

    // -------------------------------------------------------------------------
    // 109.4: Model A/B Matrix Fork (identical frozen input hashes) & Project Spend Ledger
    // -------------------------------------------------------------------------
    const matrixRoute = await import("../app/api/renders/matrix/route");
    const { buildProjectSpendLedger } = await import("../lib/storyboard/spend-ledger");
    const { MOCK_IMAGE_TEXT_MODEL } = await import("../lib/storyboard/render-planner");
    const { listRenderRuns, loadProjectAndSettings } = await import("../lib/storyboard/render-runner");
    const matrixRes = await matrixRoute.POST(req("/api/renders/matrix", "POST", {
      projectId: forkedFromTmplId,
      nodeId: targetShotId,
      mode: "image",
      models: [MOCK_IMAGE_TEXT_MODEL, MOCK_IMAGE_REF_MODEL],
      seed: 777,
      mockMode: true,
    }));
    assert.equal(matrixRes.status, 200);
    const matrixJson = await matrixRes.json();
    assert.equal(matrixJson.runs.length, 2);
    assert.equal(
      matrixJson.runs[0].frozenManifest.matrixInputHash,
      matrixJson.runs[1].frozenManifest.matrixInputHash,
      "Both matrix runs must record identical frozen input hashes",
    );
    const listedForLedger = await listRenderRuns({ projectId: forkedFromTmplId, limit: 50 });
    const latestForkedProj = (await loadProjectAndSettings(forkedFromTmplId)).project!;
    const ledger = buildProjectSpendLedger(latestForkedProj, listedForLedger.runs);
    assert.ok(ledger.totalRuns >= 2 && ledger.byMode.length >= 1 && ledger.byShot.length >= 1);
    pass("Model A/B Matrix Fork runs identical frozen manifests across models and Spend Ledger aggregates by group, shot, and mode");

    // -------------------------------------------------------------------------
    // 110.1: HTML Motion Preset Composer round-trip compilation with {{KEYFRAME_N}} & {{REF_N}}
    // -------------------------------------------------------------------------
    const { compileMotionPresetHtml, parseMotionPresetHtml } = await import("../lib/storyboard/html-motion-presets");
    const endCardHtml = compileMotionPresetHtml({
      preset: "end-card-cta",
      headline: "Aura S1 Launches Friday",
      eyebrow: "LIMITED EDITION",
      ctaText: "Pre-order now",
      accentColor: "#b4a2ff",
      direction: "push-in",
      primaryToken: "{{KEYFRAME_3}}",
      secondaryToken: "{{REF_1}}",
      duration: 4,
    });
    assert.ok(endCardHtml.includes("{{KEYFRAME_3}}") && endCardHtml.includes("{{REF_1}}"));
    const parsedBack = parseMotionPresetHtml(endCardHtml);
    assert.equal(parsedBack?.preset, "end-card-cta");
    assert.equal(parsedBack?.primaryToken, "{{KEYFRAME_3}}");
    assert.equal(parsedBack?.secondaryToken, "{{REF_1}}");
    pass("HTML Motion Preset Composer compiles & round-trips Visual Mode presets with live {{KEYFRAME_N}} and {{REF_N}} tokens");

    // -------------------------------------------------------------------------
    // 110.4: Custom Generation Skills appear in Render Plan previews & MCP plan_render
    // -------------------------------------------------------------------------
    const customSkillProject = newProject("Custom Skills Board", "product");
    customSkillProject.customSkills = [{
      id: "custom_anamorphic_flare",
      label: "Anamorphic flare",
      guidance: "Add subtle horizontal cyan anamorphic lens flare from practical highlights.",
      scope: "project",
    }];
    const [shot1, shot2] = customSkillProject.sequence.map((id) => customSkillProject.nodes.find((n) => n.id === id)!);
    shot2.skills = ["custom_anamorphic_flare"];
    const normSkillsProj = normalizeProject(customSkillProject, { preserveIds: true });
    assert.deepEqual(normSkillsProj.nodes.find((n) => n.id === shot2.id)?.skills, ["custom_anamorphic_flare"]);
    const planShot1 = buildRenderPlan({ project: normSkillsProj, node: normSkillsProj.nodes.find((n) => n.id === shot1.id)!, models: { image: MOCK_IMAGE_REF_MODEL, text: MOCK_TEXT_MODEL }, mockMode: true });
    const planShot2 = buildRenderPlan({ project: normSkillsProj, node: normSkillsProj.nodes.find((n) => n.id === shot2.id)!, models: { image: MOCK_IMAGE_REF_MODEL, text: MOCK_TEXT_MODEL }, mockMode: true });
    assert.ok(!planShot1.textModelInputs.promptPreview.includes("Anamorphic flare"));
    assert.ok(planShot2.textModelInputs.promptPreview.includes("Anamorphic flare"));
    pass("Custom Generation Skills persist across export/import and apply selectively in Render Plan previews");

    const authRoute = await import("../app/api/auth/[...all]/route");
    process.env.DISABLE_SIGNUP = "1";
    try {
      const denial = await authRoute.POST(req("/api/auth/sign-up/email", "POST", {
        username: "blocked_user", email: "blocked@example.test", password: "blocked-fixture-password", name: "Blocked",
      }));
      assert.equal(denial.status, 403);
    } finally {
      delete process.env.DISABLE_SIGNUP;
    }
    pass("DISABLE_SIGNUP blocks direct signup requests");

    const settingsRoute = await import("../app/api/ai-settings/route");
    const currentAccount = await accounts.auth.api.getSession({ headers: new Headers(accountHeaders) });
    assert.ok(currentAccount);
    const previousAIOwner = process.env.FRAMEBY_AI_OWNER_ID;
    process.env.FRAMEBY_AI_OWNER_ID = currentAccount.user.id;
    try {
      const change = (baseUrl: string, headers: Record<string, string> = accountHeaders) =>
        settingsRoute.PUT(req("/api/ai-settings", "PUT", { baseUrl }, headers));
      assert.equal((await change("http://localhost:11434", {})).status, 403);
      assert.equal((await change("https://user:password@example.test/v1")).status, 400);
      const savedBase = await change("http://localhost:11434");
      assert.equal(savedBase.status, 200);
      assert.equal((await savedBase.json()).baseUrl, "http://localhost:11434/v1");
      assert.equal((await change("")).status, 200);
    } finally {
      if (previousAIOwner === undefined) delete process.env.FRAMEBY_AI_OWNER_ID;
      else process.env.FRAMEBY_AI_OWNER_ID = previousAIOwner;
    }
    pass("Only the configured account can change the shared AI endpoint");

    const compatibleFetch = globalThis.fetch;
    const previousAIBase = process.env.AI_BASE_URL;
    const previousAIKey = process.env.AI_API_KEY;
    process.env.AI_BASE_URL = "http://127.0.0.1:11434/v1";
    process.env.AI_API_KEY = "compatible-fixture";
    const compatibleCalls: string[] = [];
    globalThis.fetch = async (url, init) => {
      const endpoint = String(url);
      assert.ok(endpoint.startsWith("http://127.0.0.1:11434/v1/"), endpoint);
      assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer compatible-fixture");
      compatibleCalls.push(endpoint);
      if (endpoint.endsWith("/chat/completions")) {
        const payload = JSON.parse(String(init?.body));
        assert.deepEqual(payload.response_format, { type: "json_object" });
        return Response.json({ choices: [{ message: { content: '{"answers":{"identity":{"score":4}}}' } }] });
      }
      return new Response(Uint8Array.of(73, 68, 51, 0), { headers: { "Content-Type": "audio/mpeg" } });
    };
    try {
      const { handleOpenRouter } = await import("../lib/api/openrouter");
      const text = await handleOpenRouter(req("/api/openrouter?path=/api/v1/chat/completions", "POST", {
        model: "fixture-vision", messages: [{ role: "user", content: "Evaluate the visual evidence and output JSON." }],
        response_format: { type: "json_object" },
      }, { Origin: "http://localhost:3000" }), "legacy-openrouter-key");
      assert.equal(text.status, 200);
      const speech = await handleOpenRouter(req("/api/openrouter?path=/api/v1/audio/speech", "POST", {
        model: "fixture-speech", voice: "alloy", input: "Voice fixture",
      }, { Origin: "http://localhost:3000" }));
      assert.equal(speech.headers.get("Content-Type"), "audio/mpeg");
      assert.equal((await handleOpenRouter(req("/api/openrouter?path=/api/alpha/decisions", "POST", {}))).status, 400);
      assert.equal(compatibleCalls.length, 2);
    } finally {
      globalThis.fetch = compatibleFetch;
      if (previousAIBase === undefined) delete process.env.AI_BASE_URL;
      else process.env.AI_BASE_URL = previousAIBase;
      if (previousAIKey === undefined) delete process.env.AI_API_KEY;
      else process.env.AI_API_KEY = previousAIKey;
    }
    pass("Compatible configured origin receives JSON-mode chat and speech without leaking the legacy provider key");

    console.log(`\nALL ${results.length} HARNESS VERIFICATION SUITES PASSED.`);
  } finally {
    await getPgPool().end().catch(() => {});
    await adminPool.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
    await adminPool.end();
    await rm(mediaDirectory, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error("HARNESS VERIFICATION FAILED:", error);
  process.exit(1);
});

import { aiBase, isOpenRouterBase, keyForAIBase } from "@/lib/api/ai-endpoint";
import { mockPollVideoJob } from "./mock-provider";
import type { ProviderPollResult, RenderProviderAdapter } from "./provider-adapters";
import { providerMedia } from "./providers/http";
import type { ProviderAdapterConfig, RenderRunRecord } from "./types";

export async function pollProviderJob(
  run: RenderRunRecord,
  jobId: string,
  openRouterKey: string | undefined,
  findAdapter: (run: RenderRunRecord) => Promise<{ adapter: RenderProviderAdapter; config: ProviderAdapterConfig }>,
): Promise<ProviderPollResult> {
  let result: ProviderPollResult;
  if (run.provider === "mock" || jobId.startsWith("mock_vjob_")) {
    const mock = mockPollVideoJob(jobId, run.attempts.length, run.plan.output.effectiveSeconds || run.plan.output.requestedSeconds || 4);
    result = mock.status === "processing" ? { status: "running" } : {
      status: "succeeded", mediaUrl: mock.mediaDataUrl, reportedCostUsd: mock.reportedCostUsd,
    };
  } else if (run.provider === "openrouter") {
    openRouterKey = keyForAIBase("https://openrouter.ai/api/v1", openRouterKey);
    if (!openRouterKey || !isOpenRouterBase(await aiBase())) throw new Error("OpenRouter API key is required to poll this video job.");
    const base = `https://openrouter.ai/api/v1/videos/${encodeURIComponent(jobId)}`;
    const options = { headers: { Authorization: `Bearer ${openRouterKey}` }, cache: "no-store" as const };
    const response = await fetch(base, { ...options, signal: AbortSignal.timeout(45_000) });
    const job = await response.json() as { status: string; error?: string; usage?: { cost?: number } };
    if (!response.ok) throw new Error(job.error || "Failed to poll video job (" + response.status + ").");
    if (job.status === "completed") {
      const content = await fetch(base + "/content?index=0", { ...options, signal: AbortSignal.timeout(175_000) });
      if (!content.ok) throw new Error("Failed to download completed video (" + content.status + ").");
      result = { status: "succeeded", mediaUrl: await providerMedia(content, "video", "video/mp4"), reportedCostUsd: job.usage?.cost };
    } else if (["pending", "in_progress", "processing", "queued"].includes(job.status)) {
      result = { status: "running" };
    } else {
      result = { status: ["cancelled", "canceled"].includes(job.status) ? "cancelled" : "failed", error: job.error || "OpenRouter job " + job.status + "." };
    }
  } else {
    const { adapter, config } = await findAdapter(run);
    if (!adapter.poll) throw new Error("This provider adapter does not support tracking jobs.");
    result = await adapter.poll(jobId, config, run.model, run.mode);
  }

  return result;
}

import { handleOpenRouter } from "@/lib/api/openrouter";

export async function GET(request: Request) {
  return handleOpenRouter(request);
}

export async function POST(request: Request) {
  return handleOpenRouter(request);
}

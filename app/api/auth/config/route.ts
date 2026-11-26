import { headers } from "next/headers";
import { signupDisabled, workspaceLocked } from "@/lib/workspace-lock";

export async function GET() {
  await headers();
  return Response.json({ signupDisabled: signupDisabled(), workspaceLocked: workspaceLocked() }, { headers: { "Cache-Control": "no-store" } });
}

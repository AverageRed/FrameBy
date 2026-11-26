import { getAuthDatabase } from "@/lib/auth";
import { signupDisabled } from "@/lib/workspace-lock";


async function handler(request: Request) {
  if (request.method === "POST" && signupDisabled() && new URL(request.url).pathname.replace(/\/+$/, "") === "/api/auth/sign-up/email") {
    return Response.json({ message: "Account signup is disabled." }, { status: 403 });
  }
  const configured = await getAuthDatabase();
  if (!configured) {
    return Response.json({ message: "Accounts are unavailable on this server." }, { status: 503 });
  }
  return configured.auth.handler(request);
}

export { handler as GET, handler as POST };

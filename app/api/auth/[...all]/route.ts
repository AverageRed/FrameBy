import { getAuthDatabase } from "@/lib/auth";


async function handler(request: Request) {
  const configured = await getAuthDatabase();
  if (!configured) {
    return Response.json({ message: "Accounts are unavailable on this server." }, { status: 503 });
  }
  return configured.auth.handler(request);
}

export { handler as GET, handler as POST };

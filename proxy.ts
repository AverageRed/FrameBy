import { NextResponse, type NextRequest } from "next/server";
import { getAuthDatabase } from "@/lib/auth";
import { workspaceLocked } from "@/lib/workspace-lock";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (/^\/(?:review|api\/reviews)\/rev_[a-f0-9]{24}\/?$/.test(path)) {
    const response = NextResponse.next();
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }
  if (!workspaceLocked() || ["/", "/login", "/logo-polished.svg", "/api/mcp", "/api/health"].includes(path) || path.startsWith("/api/auth/") || path.startsWith("/docs")) {
    return NextResponse.next();
  }
  if (/^\/api\/media\/asset_[a-f0-9]{16,64}$/.test(path) && request.nextUrl.searchParams.has("review")) {
    return NextResponse.next();
  }
  const configured = await getAuthDatabase();
  if (!configured) return new NextResponse("Workspace lock requires BETTER_AUTH_SECRET and BETTER_AUTH_URL.", { status: 503 });
  const session = await configured.auth.api.getSession({ headers: request.headers, query: { disableCookieCache: true } });
  if (session) return NextResponse.next();
  if (path.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in to access the workspace." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const login = new URL("/login", request.url);
  login.searchParams.set("next", path + request.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|storyboard/|avatars/).*)"],
};

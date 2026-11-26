export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!process.env.BETTER_AUTH_URL || (process.env.BETTER_AUTH_SECRET?.length ?? 0) < 32) {
    console.warn("Frameby accounts are disabled. Configure BETTER_AUTH_URL and a BETTER_AUTH_SECRET of at least 32 characters.");
  }
}

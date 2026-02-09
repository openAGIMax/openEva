export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // In production, strip proxy env vars inherited from build host / .env files.
    // Prevents Node.js fetch (undici) from routing API calls through
    // a local proxy that doesn't exist in the deployment environment.
    // In development, keep proxy settings so devs behind firewalls can reach external APIs.
    if (process.env.NODE_ENV === "production") {
      for (const key of [
        "HTTPS_PROXY", "https_proxy",
        "HTTP_PROXY", "http_proxy",
        "ALL_PROXY", "all_proxy",
      ]) {
        if (process.env[key]) {
          console.log(`[init] Clearing inherited proxy: ${key}=${process.env[key]}`);
          delete process.env[key];
        }
      }
    }

    const { startCronScheduler } = await import("@/lib/cron/service");
    startCronScheduler();
  }
}

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NODE_ENV === "production") {
      const missing = [];
      if (!process.env.JWT_SECRET) missing.push("JWT_SECRET");
      if (!process.env.APP_URL) missing.push("APP_URL");
      if (!process.env.STRIPE_SECRET_KEY) missing.push("STRIPE_SECRET_KEY (agent listings disabled until set)");
      if (!process.env.RESEND_API_KEY) missing.push("RESEND_API_KEY (password reset disabled until set)");
      if (missing.length) {
        console.warn("[production] configuration warnings: " + missing.join("; "));
      }
    }
    const { startScheduler } = await import("./lib/scheduler.js");
    startScheduler();
    // Facebook group sync: one run on boot, then every SYNC_INTERVAL_MIN
    // (fixtures adapter by default so the demo works without credentials).
    const { startFbSync } = await import("./lib/facebook.js");
    startFbSync();
  }
}

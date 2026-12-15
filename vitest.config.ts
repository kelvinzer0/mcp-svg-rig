import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      // Let Node-side unit tests import the Worker entry (which re-exports the
      // Durable Object) without a real `cloudflare:workers` runtime.
      "cloudflare:workers": new URL("./test/stubs/cloudflare-workers.ts", import.meta.url)
        .pathname,
    },
  },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
  },
});

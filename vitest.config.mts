import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

/**
 * Unit/component tests. Async Server Components are intentionally not
 * unit-tested here — use the SQL assertions in `supabase/tests/` and
 * browser checks for those (see the README "Testing" section).
 */
export default defineConfig({
  plugins: [tsconfigPaths()],
  resolve: {
    // Unit tests exercise `server-only` modules in a non-RSC environment;
    // map `server-only` to its no-op shim so imports don't throw.
    alias: {
      "server-only": fileURLToPath(
        new URL("node_modules/server-only/empty.js", import.meta.url),
      ),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    clearMocks: true,
    restoreMocks: true,
  },
});

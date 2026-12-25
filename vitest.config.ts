import { configDefaults, defineConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";
import { macroPlugins } from "./vite.config";

export default defineConfig({
  plugins: macroPlugins(),
  test: {
    environment: "happy-dom",
    // Not vmThreads: every use of a global (such as Math) is slow there, which made the lobby scenes take 6 times as long.
    pool: "threads",
    setupFiles: ["./vitest.setup.ts"],
    testTimeout: 15_000,
    exclude: [...configDefaults.exclude, "tests/**", ".claude/**"],
    // Its ES modules import each other without file extensions, which only a bundler resolves.
    server: { deps: { inline: ["quickhull3d"] } },
    browser: {
      provider: playwright(),
      instances: [
        {
          browser: "chromium",
          launch: process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : {},
        },
      ],
    },
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.macro.ts"],
      reporter: ["text-summary", "html"],
    },
  },
});

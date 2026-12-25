import { configDefaults, defineConfig, mergeConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";
import viteConfig from "./vite.config";

/**
 * CHROME_BIN points at a preinstalled Chromium (as in the cloud environment) when
 * Playwright's own download isn't there. On a Mac, the canvas draws on the GPU, as it
 * does for players: headless Chromium's software rendering takes twice the processor time.
 */
const launchOptions = {
  ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : {}),
  args: process.platform === "darwin" ? ["--use-angle=metal", "--enable-gpu"] : [],
};

export default mergeConfig(
  viteConfig,
  defineConfig({
    optimizeDeps: {
      noDiscovery: true,
      include: [
        "react",
        "react/compiler-runtime",
        "react-dom",
        "react-dom/client",
        "react-dom/server",
        "pixi.js",
        "@pixi/3d",
        "quickhull3d",
        "eventemitter3",
        "react-aria",
        "react-aria-components",
        "yjs",
        "y-indexeddb",
        "fractional-indexing",
        "@tiptap/y-tiptap",
        "@tiptap/core",
        "@tiptap/extension-collaboration",
        "@tiptap/extension-mention",
        "@tiptap/extension-placeholder",
        "@tiptap/starter-kit",
        "@tiptap/extension-collaboration-caret",
        "@tiptap/static-renderer/pm/react",
        "lib0/decoding",
        "lib0/encoding",
        "y-protocols/awareness",
        "y-protocols/sync",
        "trystero",
        "fuse.js",
        "@floating-ui/dom",
        "xstate",
        "@xstate/react",
        "use-sync-external-store/shim",
        "use-sync-external-store/shim/with-selector",
      ],
    },
    test: {
      include: ["tests/**/*.spec.ts"],
      exclude: configDefaults.exclude,
      setupFiles: ["./tests/setup.ts"],
      // Each file has its own page.
      maxWorkers: 5,
      expect: { poll: { timeout: 10_000, interval: 25 } },
      browser: {
        enabled: true,
        headless: true,
        locators: { exact: false },
        provider: playwright({ launchOptions }),
        instances: [{ browser: "chromium" }],
      },
    },
  }),
);

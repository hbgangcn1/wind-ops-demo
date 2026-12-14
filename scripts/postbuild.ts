/**
 * scripts/postbuild.ts
 *
 * Copy dist/index.html to dist/404.html so GitHub Pages can serve the SPA
 * for deep links (client-side routes like /diagnosis/wt-03 would otherwise 404).
 *
 * Fail loudly if dist/index.html is absent.
 */

import { copyFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "..");
const INDEX = resolve(ROOT, "dist", "index.html");
const FALLBACK = resolve(ROOT, "dist", "404.html");

if (!existsSync(INDEX)) {
  console.error(`[postbuild] ERROR: ${INDEX} not found. Did the build succeed?`);
  process.exit(1);
}

copyFileSync(INDEX, FALLBACK);
console.log(`[postbuild] copied dist/index.html -> dist/404.html`);

// A static site for GitHub Pages: the one page is prerendered to plain HTML at build time, and
// nothing runs on a server. `pnpm build` puts the site in dist/ (see scripts/pages-dist.mjs).
import { defineConfig } from "void/config";

export default defineConfig({
  output: "static",
  head: {
    title: "pmconf2026 Camera",
    htmlAttrs: { lang: "ja" },
    meta: [
      { charset: "utf-8" },
      // viewport-fit=cover lets the controls sit above the iPhone home indicator via safe-area insets.
      // No page zoom: Android honours user-scalable=no; iPhone Safari ignores it, so
      // usePreventPageZoom blocks the gestures there.
      {
        name: "viewport",
        content:
          "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover",
      },
      { name: "theme-color", content: "#000000" },
    ],
  },
});

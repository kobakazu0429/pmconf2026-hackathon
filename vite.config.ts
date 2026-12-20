import { voidReact } from "@void/react/plugin";
import { voidPlugin } from "void";
import { defineConfig } from "vite-plus";

export default defineConfig({
  // Relative URLs, so the site works under any path: https://<user>.github.io/<repository>/ or a
  // domain of its own. Void writes /assets/ into the HTML anyway; scripts/pages-dist.mjs fixes that.
  base: "./",
  plugins: [voidPlugin(), voidReact()],
  lint: {
    options: { typeAware: true, typeCheck: true },
  },
});

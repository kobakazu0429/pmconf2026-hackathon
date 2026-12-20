// Runs after `vp build` (see package.json): turns Void's output into the site for GitHub Pages.
//   dist/client/*  ->  dist/*   (dist/ssr and the rest are dropped)
// dist/.git and dist/CNAME are kept, so dist/ can be its own git repository.
// Void writes /assets/... into the prerendered HTML whatever Vite's base is, so the links are made
// relative (./assets/...): the site then works under any path, such as /<repository>/.
import { existsSync } from "node:fs";
import { cp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const DIST = "dist";
const STAGING = ".pages-staging";
const KEEP = new Set([".git", "CNAME"]);
// Build files no static host needs: Vite's manifest, Cloudflare's header rules
const SKIP = new Set([".vite", "_headers"]);

if (!existsSync(join(DIST, "client", "index.html"))) {
  throw new Error("dist/client/index.html is missing: run `vp build` first");
}

await rm(STAGING, { recursive: true, force: true });
await rename(join(DIST, "client"), STAGING);
for (const name of await readdir(DIST)) {
  if (!KEEP.has(name)) await rm(join(DIST, name), { recursive: true, force: true });
}
for (const name of await readdir(STAGING)) {
  if (!SKIP.has(name)) await cp(join(STAGING, name), join(DIST, name), { recursive: true });
}
await rm(STAGING, { recursive: true, force: true });

for (const name of (await readdir(DIST)).filter((n) => n.endsWith(".html"))) {
  const path = join(DIST, name);
  const html = await readFile(path, "utf8");
  const out = html.replace(/(src|href)="\/assets\//g, '$1="./assets/');
  if (/(src|href)="\//.test(out)) throw new Error(`${path} still has an absolute link`);
  if (name === "index.html" && out === html) {
    throw new Error("index.html had no /assets/ links to rewrite: check Void's output");
  }
  await writeFile(path, out);
}
// Serve every file as it is (GitHub Pages would otherwise run Jekyll, which skips _void/)
await writeFile(join(DIST, ".nojekyll"), "");

const files = await readdir(DIST, { recursive: true });
console.log(`dist/ is ready for GitHub Pages: ${files.length} entries`);

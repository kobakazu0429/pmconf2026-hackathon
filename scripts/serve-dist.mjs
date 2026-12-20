// `pnpm preview`: serves dist/ the way GitHub Pages serves a project site, under /pmconf2026/
// (or the path given: `pnpm preview /other-name/`). A folder without its trailing slash redirects,
// and a missing file gets 404.html with status 404.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

const ROOT = resolve("dist");
const prefix = process.argv[2] ?? "/pmconf2026/";
const port = Number(process.env.PORT ?? 4173);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
};

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
  const notFound = async () => {
    res.writeHead(404, { "content-type": TYPES[".html"] });
    res.end(await readFile(join(ROOT, "404.html")).catch(() => "404"));
  };
  if (path === prefix.slice(0, -1)) return res.writeHead(301, { location: prefix }).end();
  if (!path.startsWith(prefix)) return notFound();
  let file = normalize(join(ROOT, path.slice(prefix.length)));
  if (!file.startsWith(ROOT)) return notFound();
  try {
    if ((await stat(file)).isDirectory()) {
      if (!path.endsWith("/")) return res.writeHead(301, { location: `${path}/` }).end();
      file = join(file, "index.html");
    }
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    await notFound();
  }
}).listen(port, "0.0.0.0", () => console.log(`dist/ at http://localhost:${port}${prefix}`));

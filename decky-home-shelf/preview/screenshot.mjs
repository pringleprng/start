// Takes the README screenshots from the browser preview (run: npm run preview).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "out");
const shots = join(here, "..", "screenshots");
const types = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml" };

const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, "");
  try {
    const body = await readFile(join(root, path || "index.html"));
    res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
// Only the local preview: the Steam CDN fallbacks just fail, as they would for made-up games.
await ctx.route("**/*", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));

const shot = (page, name) => page.screenshot({ path: join(shots, name), type: "jpeg", quality: 88 });
const settle = (page, ms = 900) => page.waitForTimeout(ms);
const focusTile = async (page, n) => {
  await page.locator(".hs-tile").nth(n).focus();
  await settle(page);
};

async function open(query = "") {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(base + "index.html" + query);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector(".hs-tile");
  await settle(page, 1200);
  return page;
}

// 1. Home as it opens: most recently played game first, its art as the background.
let page = await open();
await focusTile(page, 0);
await shot(page, "home.jpg");

// 2. Move along the shelf: the background follows the selected game.
await focusTile(page, 2);
await shot(page, "home-selected.jpg");

// 3. ☰ (Options) on a game: the menu with "Hide from Home".
await focusTile(page, 3);
await page.keyboard.press("m");
await settle(page, 500);
await shot(page, "options-menu.jpg");

// 4. Hide it (X): gone from Home, focus moves on, Undo appears.
await page.locator(".mock-destructive").click();
await settle(page, 1200);
await shot(page, "after-hide.jpg");
await page.close();

// 5. Quick Access (⋯) › Home Shelf: settings, then the hidden list further down.
page = await open("?qam");
await shot(page, "quick-access.jpg");
await page.evaluate(() => {
  const c = document.querySelector(".qam-content");
  const hidden = [...document.querySelectorAll(".mock-section-title")].find((e) => e.textContent.startsWith("Hidden"));
  if (hidden) c.scrollTop = hidden.offsetTop - c.offsetTop - 10;
});
await settle(page, 400);
await shot(page, "quick-access-hidden.jpg");
await page.close();

await browser.close();
server.close();
console.log("screenshots in", shots);

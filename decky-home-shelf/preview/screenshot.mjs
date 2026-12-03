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

async function open(query = "", settings = null) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(base + "index.html" + query);
  await page.evaluate((s) => {
    localStorage.clear();
    if (s) localStorage.setItem("home-shelf-preview-settings", JSON.stringify(s));
  }, settings);
  await page.reload();
  await page.waitForSelector(".hs-tile");
  await settle(page, 2000); // bars slide away after 1.5 s
  return page;
}

// 1. Home: every game as box art, last played first, bars hidden, first game's art behind.
let page = await open();
await focusTile(page, 0);
await shot(page, "home.jpg");

// 2. Further down the grid: the background follows the selected game.
await page.keyboard.press("ArrowDown");
await settle(page, 300);
await page.keyboard.press("ArrowRight");
await page.keyboard.press("ArrowRight");
await settle(page, 1200);
await shot(page, "home-selected.jpg");

// 3. Up to the recent row, up again: the top bar (icons + search) with Steam's own bar above it.
await page.keyboard.press("ArrowUp");
await settle(page, 400);
await page.keyboard.press("ArrowUp");
await settle(page, 900);
await shot(page, "top-bar.jpg");

// 4. Back down to the recent row, ☰ (Options) on a game: Game page, Hide from Home.
await page.keyboard.press("ArrowDown");
await settle(page, 500);
await page.keyboard.press("ArrowRight");
await settle(page, 700);
await page.keyboard.press("m");
await settle(page, 300);
await page.locator(".mock-menu-item").first().focus();
await settle(page, 300);
await shot(page, "options-menu.jpg");
await page.close();

// 4a. The search bar: type and your games show under it, with a Steam Store search at the end.
page = await open();
await page.locator(".hs-search input").focus();
await settle(page, 400);
await page.keyboard.type("star", { delay: 60 });
await settle(page, 500);
await page.locator(".hs-result").first().focus();
await settle(page, 1200);
await shot(page, "search.jpg");
await page.close();

// 5. Select a game (A / tap): straight to its page in the Library, themed black + purple.
page = await open();
await focusTile(page, 1);
await page.keyboard.press("Enter");
await settle(page, 1200);
await shot(page, "game-page.jpg");
await page.close();

// 5a. A game series (found from titles, Steam and Wikidata), opened: oldest first.
page = await open();
await page.waitForTimeout(2000); // the series lookup is batched
await page.locator(".hs-grid .hs-tile.hs-group").first().focus();
await settle(page, 600);
await shot(page, "series-cover.jpg");
await page.keyboard.press("Enter");
await settle(page, 1200);
await shot(page, "series-open.jpg");
await page.close();

// 5b. Collections combined: Space and Cozy each show as one cover in the library.
page = await open("", { hidden: [1013, 1014], combined: ["uc-space", "uc-cozy"] });
await page.locator(".hs-grid .hs-tile.hs-group").first().focus();
await settle(page, 1200);
await shot(page, "combined.jpg");
await page.close();

// 6. Idle: the art fades to black and the boxes dim (shortest setting, 30 s).
page = await open("", { hidden: [1013, 1014], idleSeconds: 30 });
await focusTile(page, 0);
await page.waitForTimeout(32000);
await shot(page, "idle.jpg");
await page.close();

// 7. Quick Access (⋯) › Home Shelf: settings, then the hidden list further down.
page = await open("?qam");
await page.locator(".mock-field[tabindex]").first().focus(); // as on the Deck: focus is in Quick Access
await settle(page, 600);
await shot(page, "quick-access.jpg");
await page.evaluate(() => {
  const c = document.querySelector(".qam-content");
  const hidden = [...document.querySelectorAll(".mock-section-title")].find((e) => e.textContent.startsWith("Combine"));
  hidden?.parentElement?.querySelector("button")?.focus();
  if (hidden) c.scrollTop = hidden.offsetTop - c.offsetTop - 10;
});
await settle(page, 400);
await shot(page, "quick-access-hidden.jpg");
await page.close();

await browser.close();
server.close();
console.log("screenshots in", shots);

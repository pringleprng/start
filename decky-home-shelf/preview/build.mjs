// Builds the browser preview into preview/out/ (run: npm run preview).
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeArt } from "./art.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "out");
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [join(here, "main.tsx")],
  bundle: true,
  format: "esm",
  target: "es2022",
  jsx: "automatic",
  outfile: join(out, "app.js"),
  alias: {
    "@decky/ui": join(here, "mock-decky-ui.tsx"),
    "@decky/api": join(here, "mock-decky-api.ts"),
  },
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "warning",
});

writeArt(join(out, "art"));

const css = `
@font-face { font-family: "Motiva Sans"; src: local("Inter"); font-weight: 100 900; }
html, body { margin: 0; background: #000; }
* { box-sizing: border-box; }
.steam-screen { position: relative; width: 1280px; height: 800px; overflow: hidden; font-family: "Motiva Sans", Inter, sans-serif; color: #fff; }
.steam-route { position: absolute; inset: 0; }
.steam-header { position: absolute; top: 0; left: 0; right: 0; height: 40px; display: flex; align-items: center; justify-content: flex-end; padding: 0 22px; z-index: 5; }
.steam-header-right { display: flex; align-items: center; gap: 18px; font-size: 15px; font-weight: 500; }
.steam-footer { position: absolute; left: 0; right: 0; bottom: 0; height: 40px; z-index: 9; display: flex; justify-content: flex-end; align-items: center; gap: 22px; padding: 0 24px;
  background: linear-gradient(to top, rgba(14,20,27,.96), rgba(14,20,27,.82)); border-top: 1px solid rgba(255,255,255,.06); font-size: 14px; color: #dcdedf; }
.steam-footer span { display: inline-flex; align-items: center; gap: 7px; }
.glyph { display: inline-flex; align-items: center; justify-content: center; width: 21px; height: 21px; border-radius: 50%; background: #dcdedf; color: #0e141b; font-size: 11px; font-weight: 800; }
.glyph-menu { border-radius: 5px; width: 24px; font-size: 12px; }
.steam-toast { position: absolute; right: 18px; bottom: 54px; z-index: 7; width: 340px; display: flex; gap: 12px; align-items: center; padding: 12px 14px; border-radius: 6px;
  background: linear-gradient(135deg, #2b3646, #1c232e); box-shadow: 0 10px 30px rgba(0,0,0,.6); animation: hs-fade .25s ease both; }
.steam-toast-icon { width: 38px; height: 38px; border-radius: 6px; background: #1a9fff; display: flex; align-items: center; justify-content: center; font-size: 20px; }
.steam-toast-title { font-weight: 700; font-size: 14px; }
.steam-toast-body { font-size: 13px; color: #b8bcbf; margin-top: 2px; }

.mock-ctx-backdrop { position: absolute; inset: 0; z-index: 9; background: rgba(0,0,0,.35); }
.mock-ctx { position: absolute; }
.mock-menu { min-width: 280px; background: #3d4450; border-radius: 4px; padding: 6px 0; box-shadow: 0 12px 34px rgba(0,0,0,.7); font-family: "Motiva Sans", Inter, sans-serif; color: #fff; }
.mock-menu-label { padding: 8px 18px 10px; font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #b8bcbf; border-bottom: 1px solid rgba(255,255,255,.08); margin-bottom: 4px; }
.mock-menu-item { padding: 11px 18px; font-size: 16px; outline: none; cursor: pointer; }
.mock-menu-item:focus, .mock-menu-item:hover { background: #dcdedf; color: #0e141b; }
.mock-destructive { color: #ff8a80; }

.qam-dim { position: absolute; inset: 0; background: rgba(0,0,0,.45); z-index: 7; }
.qam { position: absolute; top: 0; right: 0; bottom: 40px; width: 410px; z-index: 8; display: flex; background: #1c1f26; box-shadow: -10px 0 30px rgba(0,0,0,.5); }
.qam-content { flex: 1; overflow: hidden; padding: 14px 0 0; font-family: "Motiva Sans", Inter, sans-serif; }
.qam-title { font-size: 20px; font-weight: 700; padding: 0 16px 8px; margin-top: 26px; }
.qam-tabs { width: 56px; background: #14161b; display: flex; flex-direction: column; align-items: center; gap: 6px; padding-top: 60px; }
.qam-tab { width: 42px; height: 42px; display: flex; align-items: center; justify-content: center; border-radius: 6px; font-size: 18px; filter: grayscale(1) brightness(1.6); opacity: .6; }
.qam-tab.active { background: #2f3540; opacity: 1; filter: grayscale(1) brightness(2); }
.mock-section { padding: 8px 16px 6px; }
.mock-section-title { font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #8b929a; padding: 8px 0 6px; }
.mock-field { padding: 9px 0; border-bottom: 1px solid rgba(255,255,255,.06); }
.mock-field-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.mock-label { font-size: 15px; color: #dcdedf; }
.mock-desc { font-size: 12px; color: #8b929a; margin-top: 3px; line-height: 1.35; }
.mock-value { font-size: 14px; color: #dcdedf; }
.mock-toggle { width: 44px; height: 22px; border-radius: 11px; background: #3d4450; position: relative; flex: none; }
.mock-toggle div { position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #b8bcbf; }
.mock-toggle.on { background: #1a9fff; }
.mock-toggle.on div { left: 25px; background: #fff; }
.mock-slider { position: relative; height: 6px; border-radius: 3px; background: #3d4450; margin: 12px 4px 4px; }
.mock-slider-fill { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 3px; background: #1a9fff; }
.mock-slider-knob { position: absolute; top: 50%; width: 16px; height: 16px; border-radius: 50%; background: #fff; transform: translate(-50%, -50%); }
.mock-notches { display: flex; justify-content: space-between; font-size: 11px; color: #8b929a; margin-top: 6px; }
.mock-button { margin-top: 7px; height: 34px; display: flex; align-items: center; justify-content: center; border-radius: 3px; background: #3d4450; font-size: 14px; color: #fff; outline: none; }
.mock-button:focus, .mock-button.focus { background: #dcdedf; color: #0e141b; }
.mock-title { font-weight: 700; }
`;

writeFileSync(
  join(out, "index.html"),
  `<!doctype html><html><head><meta charset="utf-8"><title>Home Shelf preview</title><style>${css}</style></head>
<body><div id="root"></div><script type="module" src="app.js"></script></body></html>`,
);
console.log("preview built:", out);

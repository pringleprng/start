// Everything is scoped under .hs-root so nothing leaks into the rest of Steam.
export const CSS = `
.hs-root {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: #0b0f15;
  color: #fff;
  font-family: "Motiva Sans", "Twemoji", "Noto Sans", Arial, sans-serif;
}

/* ---------- background: the game's own artwork ---------- */
.hs-backdrop { position: absolute; inset: 0; z-index: 0; pointer-events: none; }
.hs-layer { position: absolute; inset: 0; animation: hs-fade .5s ease both; }
.hs-hero {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; object-position: center 35%;
  filter: blur(var(--hs-blur, 0px));
  transform: scale(1.04);
  opacity: 0; transition: opacity .45s ease;
}
.hs-hero.hs-img-loaded { opacity: 1; }
.hs-hero-from-cover { filter: blur(calc(var(--hs-blur, 0px) + 36px)) saturate(1.3); transform: scale(1.3); }
.hs-hero-none { position: absolute; inset: 0; background: radial-gradient(ellipse at 30% 20%, #2a3b55 0%, #0b0f15 70%); }
.hs-shade {
  position: absolute; inset: 0;
  background:
    linear-gradient(to bottom, rgba(5,8,12,.62) 0%, rgba(5,8,12,0) 13%, rgba(5,8,12,0) 62%, rgba(8,11,16,.55) 86%, rgba(9,12,17,.82) 100%),
    linear-gradient(to right, rgba(6,9,13,.60) 0%, rgba(6,9,13,.25) 38%, rgba(6,9,13,0) 62%);
}
.hs-dim { position: absolute; inset: 0; background: #000; transition: opacity .3s; }

/* ---------- page ---------- */
.hs-scroller {
  position: absolute; inset: 0; z-index: 1;
  overflow-y: auto; overflow-x: hidden;
  scrollbar-width: none;
}
.hs-scroller::-webkit-scrollbar { display: none; }
.hs-top { padding: 54px 0 90px; min-height: 100%; box-sizing: border-box; }
.hs-heading {
  display: flex; align-items: baseline; gap: 14px;
  padding: 0 40px; margin-bottom: 2px;
  font-size: 15px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase;
  color: rgba(255,255,255,.92); text-shadow: 0 1px 6px rgba(0,0,0,.8);
}
.hs-heading-note { font-size: 12px; font-weight: 500; letter-spacing: .02em; text-transform: none; color: rgba(255,255,255,.6); }

/* ---------- the shelf ---------- */
.hs-row {
  position: relative;
  display: flex; align-items: center; gap: 16px;
  padding: 0 40px;
  overflow-x: auto; overflow-y: visible;
  scrollbar-width: none;
}
.hs-row::-webkit-scrollbar { display: none; }
.hs-row-end { flex: 0 0 24px; height: 1px; }
.hs-tile {
  position: relative; flex: 0 0 auto;
  border-radius: 6px; overflow: hidden;
  background: rgba(255,255,255,.06);
  box-shadow: 0 8px 24px rgba(0,0,0,.55);
  transition: transform .16s ease, box-shadow .16s ease, filter .16s ease;
  filter: brightness(.86);
  cursor: pointer;
}
.hs-tile.hs-selected { filter: none; box-shadow: 0 0 0 2px rgba(255,255,255,.35), 0 10px 26px rgba(0,0,0,.6); }
.hs-tile.hs-focused, .hs-tile.gpfocus, .hs-tile:focus-visible {
  filter: none;
  transform: scale(1.075);
  box-shadow: 0 0 0 3px #fff, 0 0 26px 4px rgba(120,190,255,.55), 0 14px 32px rgba(0,0,0,.7);
  z-index: 2; outline: none;
}
.hs-tile-art { width: 100%; height: 100%; object-fit: cover; display: block; opacity: 0; transition: opacity .3s; }
.hs-tile-art.hs-img-loaded { opacity: 1; }
.hs-tile-fallback {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  padding: 14px; text-align: center; font-size: 17px; font-weight: 700; line-height: 1.25;
  background: linear-gradient(160deg, #3a4f6d, #1a2230);
}
.hs-tile-name {
  position: absolute; left: 0; right: 0; bottom: 0;
  padding: 26px 10px 9px; font-size: 13px; font-weight: 600;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  background: linear-gradient(to top, rgba(0,0,0,.85), rgba(0,0,0,0));
  opacity: 0; transition: opacity .16s;
}
.hs-tile.hs-focused .hs-tile-name, .hs-tile.gpfocus .hs-tile-name { opacity: 1; }

/* ---------- selected game ---------- */
.hs-details { padding: 4px 40px 0; max-width: 760px; }
.hs-logo-box { height: 96px; display: flex; align-items: flex-end; margin-bottom: 10px; }
.hs-logo {
  max-height: 96px; max-width: 420px; object-fit: contain; object-position: left bottom;
  filter: drop-shadow(0 2px 12px rgba(0,0,0,.75));
  opacity: 0; transition: opacity .3s;
}
.hs-logo.hs-img-loaded { opacity: 1; }
.hs-title { font-size: 38px; font-weight: 800; line-height: 1.05; text-shadow: 0 2px 14px rgba(0,0,0,.8); }
.hs-meta {
  display: flex; align-items: center; flex-wrap: wrap; gap: 10px;
  font-size: 15px; color: rgba(255,255,255,.82); margin-bottom: 16px;
  text-shadow: 0 1px 6px rgba(0,0,0,.9);
}
.hs-sep::before { content: "•"; margin-right: 10px; opacity: .6; }
.hs-chip {
  font-size: 11px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase;
  padding: 3px 8px; border-radius: 3px; background: rgba(255,255,255,.14);
}
.hs-actions { display: flex; flex-wrap: wrap; gap: 10px; }
.hs-btn {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 140px; height: 42px; padding: 0 20px; box-sizing: border-box;
  border-radius: 4px; font-size: 15px; font-weight: 600; white-space: nowrap;
  color: #fff; background: rgba(255,255,255,.14);
  backdrop-filter: blur(8px);
  transition: background .12s, color .12s, transform .12s;
  cursor: pointer;
}
.hs-btn-primary { background: linear-gradient(to right, #47bfff, #1a6dff); min-width: 170px; }
.hs-btn.hs-focused, .hs-btn.gpfocus, .hs-btn:hover { background: #fff; color: #0e141b; transform: scale(1.04); }

/* ---------- empty + Steam's Home underneath ---------- */
.hs-empty {
  display: flex; flex-direction: column; justify-content: center; gap: 6px;
  padding: 0 40px; color: rgba(255,255,255,.7); font-size: 15px;
}
.hs-empty-title { font-size: 24px; font-weight: 700; color: #fff; }
.hs-stock { position: relative; }

@keyframes hs-fade { from { opacity: 0; } to { opacity: 1; } }
`;

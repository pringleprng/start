// Everything is scoped under .hs-root so nothing leaks into the rest of Steam.
// OLED: the page is true black (#000, pixels off) wherever there isn't game art, and
// nothing bright stays put: no text, no static bars, art fades out when idle.
export const CSS = `
.hs-root {
  position: fixed;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  background: #000;
}

/* ---------- background: the selected game's own art, kept dark ---------- */
.hs-backdrop { position: absolute; inset: 0; pointer-events: none; transition: opacity 2s ease; }
.hs-layer { position: absolute; inset: 0; animation: hs-fade .6s ease both; }
.hs-hero {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; object-position: center 30%;
  filter: blur(var(--hs-blur, 0px));
  transform: scale(1.04);
  opacity: 0; transition: opacity .5s ease;
}
.hs-hero.hs-img-loaded { opacity: 1; }
.hs-hero-from-cover { filter: blur(calc(var(--hs-blur, 0px) + 40px)) saturate(1.2); transform: scale(1.3); }
.hs-dim { position: absolute; inset: 0; background: #000; transition: opacity .3s; }
.hs-vignette {
  position: absolute; inset: 0;
  background:
    radial-gradient(ellipse 85% 75% at 50% 40%, rgba(0,0,0,0) 0%, rgba(0,0,0,.55) 70%, #000 100%),
    linear-gradient(to bottom, rgba(0,0,0,0) 60%, #000 100%);
}

/* ---------- the grid ---------- */
.hs-scroller {
  position: absolute; inset: 0;
  overflow-y: auto; overflow-x: hidden;
  scrollbar-width: none;
}
.hs-scroller::-webkit-scrollbar { display: none; }
.hs-page { transition: transform 1.5s ease; }

/* top bar: Library, Store, Media, Downloads, Friends, Settings ... search. Sits under Steam's own
   top bar (clock, battery, notifications), which comes back while you're up here. */
.hs-topbar {
  display: flex; align-items: center; gap: 12px;
  padding: 52px 48px 10px;
}
.hs-topbtn, .hs-search {
  display: flex; align-items: center; justify-content: center;
  height: 48px; border-radius: 24px; flex: none;
  color: #cbb8ea; background: #000;
  box-shadow: 0 0 0 1px var(--hs-line, #24163a);
  transition: background .15s, color .15s, box-shadow .15s, transform .15s;
  cursor: pointer;
}
.hs-topbtn { width: 48px; }
.hs-search { margin-left: auto; width: 360px; justify-content: flex-start; padding-left: 18px; box-sizing: border-box; }
.hs-topbtn.hs-focused, .hs-topbtn.gpfocus, .hs-topbtn:hover {
  background: #9333ea; color: #fff; transform: scale(1.08);
  box-shadow: 0 0 0 2px #a855f7, 0 0 18px rgba(168,85,247,.55);
}
.hs-search.hs-focused, .hs-search.gpfocus, .hs-search:hover {
  color: #fff; box-shadow: 0 0 0 2px #a855f7, 0 0 18px rgba(168,85,247,.45);
}

/* small row of every game you've played, newest first */
.hs-recent {
  position: relative;
  display: flex; gap: 18px;
  overflow-x: auto; overflow-y: hidden;
  padding: 18px 48px 16px;
  scrollbar-width: none;
}
.hs-recent::-webkit-scrollbar { display: none; }
.hs-recent .hs-tile { flex: 0 0 auto; width: 124px; }
.hs-recent-end { flex: 0 0 30px; height: 1px; }
.hs-divider {
  height: 1px; margin: 4px 48px 0;
  background: linear-gradient(to right, rgba(168,85,247,.45), rgba(168,85,247,.12) 60%, rgba(168,85,247,0));
}

/* the whole library, newest bought first (GRID_PAD / GRID_GAP in HomeShelf.tsx) */
.hs-grid { padding: 28px 48px 64px; }
.hs-grid-row {
  display: grid;
  grid-template-columns: repeat(var(--hs-cols, 5), minmax(0, 1fr));
  gap: 34px;
  margin-bottom: 34px;
}
.hs-tile {
  position: relative;
  aspect-ratio: 2 / 3;
  border-radius: 8px;
  overflow: hidden;
  background: #000;
  box-shadow: 0 0 0 1px rgba(168,85,247,.10);
  transition: transform .16s ease, box-shadow .16s ease, filter 1.5s ease;
  cursor: pointer;
}
.hs-tile.hs-focused, .hs-tile.gpfocus, .hs-tile:focus-visible {
  transform: scale(1.06);
  box-shadow: 0 0 0 3px #a855f7, 0 0 24px 2px rgba(168,85,247,.55), 0 10px 30px rgba(0,0,0,.9);
  z-index: 2; outline: none;
  transition: transform .16s ease, box-shadow .16s ease, filter .2s ease;
}
.hs-tile-art {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; display: block;
  opacity: 0; transition: opacity .3s;
}
.hs-tile-art.hs-img-loaded { opacity: 1; }
.hs-tile-art-wide { object-fit: contain; }

/* ---------- idle: fade the art away, dim the boxes ---------- */
.hs-idle .hs-backdrop { opacity: 0; }
.hs-idle .hs-tile, .hs-idle .hs-topbar { filter: brightness(.3); }
.hs-idle .hs-tile.hs-focused, .hs-idle .hs-tile.gpfocus { box-shadow: 0 0 0 2px rgba(168,85,247,.35); }

@keyframes hs-fade { from { opacity: 0; } to { opacity: 1; } }
`;

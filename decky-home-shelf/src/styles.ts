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
.hs-layer { position: absolute; inset: 0; }
.hs-hero {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; object-position: center 30%;
  transform: scale(1.04);
  opacity: 0; transition: opacity .1s linear;   /* shows as soon as it's loaded */
}
.hs-hero.hs-img-loaded { opacity: 1; }
.hs-blurred .hs-hero { filter: blur(var(--hs-blur, 0px)); }   /* no filter at all unless asked for */
.hs-backdrop .hs-hero-from-cover { filter: blur(calc(var(--hs-blur, 0px) + 40px)) saturate(1.2); transform: scale(1.3); }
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
  overflow: hidden;            /* the page moves as a layer (below), never by native scrolling */
  touch-action: none;
}
.hs-scroller::-webkit-scrollbar { display: none; }
.hs-shift { transition: transform 1.5s ease; }
/* Moving between rows: the whole page glides as one GPU layer (animated from slide.ts). */
.hs-page {
  position: relative;
  will-change: transform;
}

/* Slim one-line top bar: Library, Store, Media, Downloads, Friends, Settings, search ...
   profile, notifications, clock, battery. Icons in a dim purple, not white (OLED). */
.hs-topbar {
  display: flex; align-items: center; gap: 4px;
  height: 46px; padding: 4px 28px 0; box-sizing: border-box;
  --hs-icon: #9783c4;
}
.hs-topbtn, .hs-search {
  display: flex; align-items: center; justify-content: center; flex: none;
  height: 34px; border-radius: 17px;
  color: var(--hs-icon); background: transparent;
  transition: background .15s, color .15s, box-shadow .15s;
  cursor: pointer;
}
.hs-topbtn { width: 34px; }
.hs-search {
  width: 250px; height: 30px; margin-left: 10px; padding-left: 12px; box-sizing: border-box; justify-content: flex-start;
  box-shadow: 0 0 0 1px #261843;
}
.hs-avatar img { width: 26px; height: 26px; border-radius: 50%; opacity: .8; filter: saturate(.75); }
/* The search bar: Steam's own text field (so A brings up the on-screen keyboard), stripped down
   to just the text, with our icon in front. */
.hs-search { position: relative; padding-left: 0; cursor: text; }
.hs-search-icon { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); pointer-events: none; }
.hs-search > :not(.hs-search-icon), .hs-search > :not(.hs-search-icon) * {
  margin: 0 !important; padding: 0 !important; min-height: 0 !important; min-width: 0 !important;
  background: transparent !important; border: 0 !important; box-shadow: none !important;
}
.hs-search > :not(.hs-search-icon) { width: 100%; height: 100%; }
.hs-search *::before, .hs-search *::after { display: none !important; }
.hs-search:not(#hs-none) input {   /* :not(#..) so it wins over the reset above */
  display: block; width: 100% !important; height: 30px !important; line-height: 30px !important; box-sizing: border-box;
  padding: 0 12px 0 36px !important; color: #d9c9f5 !important; font-size: 14px !important;
  font-family: "Motiva Sans", "Noto Sans", Arial, sans-serif !important; outline: none !important; caret-color: #a855f7;
}
.hs-search:not(#hs-none) input::placeholder { color: #6e5d93 !important; opacity: 1; }
.hs-search + .hs-topbtn { margin-left: 6px; }
.hs-push { margin-left: auto !important; }
.hs-topbtn.hs-focused, .hs-topbtn.gpfocus, .hs-topbtn:hover,
.hs-search.hs-focused, .hs-search.gpfocus, .hs-search:hover, .hs-search:focus-within {
  background: #1e0b3a; color: #e4d4ff;
  box-shadow: 0 0 0 1.5px #a855f7, 0 0 12px rgba(168,85,247,.35);
}
.hs-avatar.hs-focused img, .hs-avatar.gpfocus img { opacity: 1; }
.hs-status {
  display: flex; align-items: center; gap: 12px; margin-left: 14px;
  color: var(--hs-icon); font-size: 14px; font-weight: 500; font-variant-numeric: tabular-nums;
  font-family: "Motiva Sans", "Noto Sans", Arial, sans-serif;
  white-space: nowrap;
}
/* CPU 54° GPU 61°: same dim purple as the clock; amber when warm, red when hot */
.hs-temp { display: inline-flex; align-items: baseline; gap: 4px; }
.hs-temp-label { font-size: 10px; font-weight: 700; letter-spacing: .06em; opacity: .65; }
.hs-temp-warm { color: #c99a4b; }
.hs-temp-hot { color: #d0605a; }

/* small row of every game you've played, newest first */
.hs-recent {
  position: relative;
  overflow: hidden;
  padding: 14px 48px 16px;
}
.hs-recent-track {
  position: relative;
  display: flex; gap: 18px;
  width: max-content;
  will-change: transform;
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
  transition: transform .26s cubic-bezier(.33, 0, .2, 1), box-shadow .26s ease, filter 1.5s ease;
  cursor: pointer;
}
.hs-tile.hs-focused, .hs-tile.gpfocus, .hs-tile:focus-visible {
  transform: scale(1.06);
  box-shadow: 0 0 0 3px #a855f7, 0 0 24px 2px rgba(168,85,247,.55), 0 10px 30px rgba(0,0,0,.9);
  z-index: 2; outline: none;
  transition: transform .26s cubic-bezier(.33, 0, .2, 1), box-shadow .26s ease, filter .2s ease;
}
.hs-tile-art {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; display: block;
  opacity: 0; transition: opacity .3s;
}
.hs-tile-art.hs-img-loaded { opacity: 1; }
.hs-tile-art-wide { object-fit: contain; }

/* a combined collection: its games' covers two by two, on a little stack */
.hs-group-art {
  position: absolute; inset: 0;
  display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 2px;
  background: #000;
}
.hs-group-n2 { grid-template-columns: 1fr; }
.hs-group-n3 .hs-group-cell:first-child { grid-column: 1 / span 2; }
.hs-group-cell { position: relative; overflow: hidden; }
.hs-tile.hs-group {
  box-shadow: 0 0 0 1px rgba(168,85,247,.35), 5px -5px 0 -1px #1a0d30, 10px -10px 0 -2px #0f071d;
}
.hs-tile.hs-group.hs-focused, .hs-tile.hs-group.gpfocus {
  box-shadow: 0 0 0 3px #a855f7, 0 0 24px 2px rgba(168,85,247,.55), 6px -6px 0 0 #1a0d30, 11px -11px 0 -1px #0f071d;
}

/* a series, opened: its games oldest first, over black */
.hs-sheet {
  position: absolute; inset: 0; z-index: 6;
  display: flex; align-items: center; justify-content: center;
  overflow-y: auto; scrollbar-width: none;
  background: rgba(0,0,0,.9);
  animation: hs-fade .22s ease both;
}
.hs-sheet::-webkit-scrollbar { display: none; }
.hs-sheet-grid {
  display: grid; grid-template-columns: repeat(var(--hs-sheet-cols, 5), 196px);
  gap: 34px; padding: 56px 48px; margin: auto;
}
.hs-sheet-tile { width: 196px; animation: hs-pop .32s cubic-bezier(.2, .8, .2, 1) backwards; }
@keyframes hs-pop { from { opacity: 0; transform: translateY(14px) scale(.94); } to { opacity: 1; transform: none; } }

/* search results: under the top bar, over black */
.hs-results {
  position: absolute; left: 0; right: 0; top: 50px; bottom: 0; z-index: 5;
  overflow-y: auto; scrollbar-width: none;
  background: rgba(0,0,0,.96);
  animation: hs-fade .15s ease both;
}
.hs-results::-webkit-scrollbar { display: none; }
.hs-results-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 22px; padding: 22px 48px 48px; }
.hs-result-store {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
  padding: 0 12px; text-align: center; color: #9783c4; background: #07030d;
  box-shadow: 0 0 0 1px rgba(168,85,247,.35);
  font: 500 13px/1.3 "Motiva Sans", "Noto Sans", Arial, sans-serif;
}
.hs-result-store.hs-focused, .hs-result-store.gpfocus { color: #e4d4ff; background: #1e0b3a; }

/* ---------- idle: fade the art away, dim the boxes ---------- */
.hs-idle .hs-backdrop { opacity: 0; }
.hs-idle .hs-tile, .hs-idle .hs-topbar { filter: brightness(.3); }
.hs-idle .hs-tile.hs-focused, .hs-idle .hs-tile.gpfocus { box-shadow: 0 0 0 2px rgba(168,85,247,.35); }

@keyframes hs-fade { from { opacity: 0; } to { opacity: 1; } }
`;

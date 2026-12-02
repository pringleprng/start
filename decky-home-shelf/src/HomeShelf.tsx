import { Focusable, Menu, MenuItem, NavEntryPositionPreferences, showContextMenu } from "@decky/ui";
import { toaster } from "@decky/api";
import { ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Art } from "./Art";
import { Bars } from "./bars";
import { Game, artUrls, getLibrary, getRecent, openGame } from "./games";
import { hideFromHome, useSettings } from "./settings";
import { CSS } from "./styles";

const DIR_UP = 9;
const DIR_DOWN = 10;
const DIR_LEFT = 11;
const DIR_RIGHT = 12;

function showGameMenu(game: Game, target: EventTarget | undefined, onHide: (g: Game) => void) {
  showContextMenu(
    <Menu label={game.name} cancelText="Cancel">
      <MenuItem onSelected={() => openGame(game)}>Game page</MenuItem>
      <MenuItem tone="destructive" onSelected={() => onHide(game)}>
        Hide from Home (finished)
      </MenuItem>
    </Menu>,
    target,
  );
}

/** Crossfading full-screen art of a game over true black: its hero image, or its box art blown up. */
function Backdrop({ game, blur, dim }: { game: Game | null; blur: number; dim: number }) {
  const [layers, setLayers] = useState<{ game: Game; n: number }[]>(game ? [{ game, n: 0 }] : []);
  const counter = useRef(0);

  useEffect(() => {
    if (!game) return undefined;
    // Wait a moment so flicking through the grid doesn't load every hero on the way.
    const t = setTimeout(() => {
      setLayers((prev) =>
        prev[prev.length - 1]?.game.appid === game.appid ? prev : [...prev.slice(-1), { game, n: ++counter.current }],
      );
    }, 160);
    return () => clearTimeout(t);
  }, [game?.appid]);

  return (
    <div className="hs-backdrop" style={{ ["--hs-blur" as any]: `${blur}px` }}>
      {layers.map(({ game: g, n }) => (
        <div className="hs-layer" key={n}>
          <Art
            urls={artUrls(g, "hero")}
            className="hs-hero"
            fallback={<Art urls={artUrls(g, "portrait")} className="hs-hero hs-hero-from-cover" />}
          />
        </div>
      ))}
      <div className="hs-dim" style={{ opacity: dim / 100 }} />
      <div className="hs-vignette" />
    </div>
  );
}

type Section = "recent" | "grid";
const tileKey = (section: Section, appid: number) => `${section}:${appid}`;

function Tile({
  game,
  section,
  index,
  setRef,
  onFocusTile,
  onHide,
  onMove,
}: {
  game: Game;
  section: Section;
  index: number;
  setRef: (key: string, el: HTMLDivElement | null) => void;
  onFocusTile: (g: Game, section: Section) => void;
  onHide: (g: Game, section: Section) => void;
  onMove: (section: Section, index: number, dir: number, e: Event) => void;
}) {
  const el = useRef<HTMLDivElement | null>(null);
  const key = tileKey(section, game.appid);
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      el.current = node;
      setRef(key, node);
    },
    [key],
  );
  const hide = (g: Game) => onHide(g, section);
  const menu = () => showGameMenu(game, el.current ?? undefined, hide);

  return (
    <Focusable
      ref={ref}
      className="hs-tile"
      focusClassName="hs-focused"
      noFocusRing
      onActivate={() => openGame(game)}
      onClick={() => openGame(game)}
      onOKActionDescription="Game page"
      onSecondaryButton={() => hide(game)}
      onSecondaryActionDescription="Hide from Home"
      onOptionsButton={menu}
      onOptionsActionDescription="Options"
      onMenuButton={menu}
      onMenuActionDescription="Options"
      onGamepadDirection={(e) => {
        const dir = e.detail?.button;
        if (dir === DIR_UP || dir === DIR_DOWN || dir === DIR_LEFT || dir === DIR_RIGHT) onMove(section, index, dir, e);
      }}
      onFocus={() => onFocusTile(game, section)}
      onGamepadFocus={() => onFocusTile(game, section)}
      onContextMenu={(e) => {
        e.preventDefault();
        menu();
      }}
    >
      <Art
        lazy
        urls={artUrls(game, "portrait")}
        className="hs-tile-art"
        fallback={<Art lazy urls={artUrls(game, "landscape")} className="hs-tile-art hs-tile-art-wide" />}
      />
    </Focusable>
  );
}

const chunk = <T,>(items: T[], size: number): T[][] => {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
};

// Layout numbers shared with styles.ts (the grid's side padding and gaps).
const GRID_PAD = 48;
const GRID_GAP = 34;
const BUFFER_ROWS = 3; // rows built above and below the screen

/** The element in `els` whose horizontal centre is nearest to `from`'s. */
function nearestByX(from: HTMLElement | undefined, els: HTMLElement[]): HTMLElement | undefined {
  if (!from || !els.length) return els[0];
  const r = from.getBoundingClientRect();
  const x = r.left + r.width / 2;
  let best: HTMLElement | undefined;
  let bestD = Infinity;
  for (const el of els) {
    const b = el.getBoundingClientRect();
    const d = Math.abs(b.left + b.width / 2 - x);
    if (d < bestD) {
      bestD = d;
      best = el;
    }
  }
  return best;
}

/**
 * Replaces Steam's Home page. No text: a small row of recently played games, then every game in
 * the library as box art, most recently bought first.
 */
export function HomeShelf({ stock }: { stock?: ReactNode }) {
  const settings = useSettings();
  const [tick, setTick] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [idle, setIdle] = useState(false);
  const [shift, setShift] = useState({ x: 0, y: 0 });
  const [range, setRange] = useState({ first: 0, last: 6 });
  const [width, setWidth] = useState(1280);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const recentRowRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const tiles = useRef(new Map<string, HTMLDivElement>());
  const pendingFocus = useRef<string | null>(null);
  const bars = useRef<Bars | null>(null);

  // Pick up a game you just closed without needing to leave Home.
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 15000);
    return () => clearInterval(id);
  }, []);

  const recent = useMemo(() => getRecent(settings), [settings, tick]);
  const library = useMemo(() => getLibrary(settings), [settings, tick]);
  const cols = settings.perRow;
  const rows = useMemo(() => chunk(library, cols), [library, cols]);
  const selected =
    recent.find((g) => g.appid === selectedId) ?? library.find((g) => g.appid === selectedId) ?? recent[0] ?? library[0] ?? null;
  const background = settings.followFocus ? selected : recent[0] ?? library[0] ?? null;

  // Every library row is the same height, so only the rows near the screen need to exist.
  const cardW = Math.max(40, (width - GRID_PAD * 2 - GRID_GAP * (cols - 1)) / cols);
  const rowH = cardW * 1.5 + GRID_GAP;
  const updateRange = useCallback(() => {
    const scroller = scrollerRef.current;
    const grid = gridRef.current;
    if (!scroller || !grid) return;
    // Where the first library row starts, in the scroller's own coordinates.
    const top =
      grid.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top +
      scroller.scrollTop +
      parseFloat(getComputedStyle(grid).paddingTop || "0");
    const first = Math.max(0, Math.floor((scroller.scrollTop - top) / rowH) - BUFFER_ROWS);
    const last = Math.max(first, Math.ceil((scroller.scrollTop + scroller.clientHeight - top) / rowH) + BUFFER_ROWS);
    setRange((r) => (r.first === first && r.last === last ? r : { first, last }));
  }, [rowH]);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return undefined;
    const measure = () => {
      setWidth(scroller.clientWidth || 1280);
      updateRange();
    };
    measure();
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(updateRange);
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    const win = scroller.ownerDocument.defaultView ?? window;
    win.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", onScroll);
      win.removeEventListener("resize", measure);
    };
  }, [updateRange, settings.enabled]);

  useEffect(updateRange, [rows.length, recent.length, updateRange]);

  const setRef = useCallback((key: string, el: HTMLDivElement | null) => {
    if (el) tiles.current.set(key, el);
    else tiles.current.delete(key);
  }, []);

  // Top and bottom bars: out of the way until you go up to them.
  useEffect(() => {
    if (!settings.enabled || !settings.autoHideBars || !rootRef.current) return undefined;
    const b = new Bars(rootRef.current);
    bars.current = b;
    const t = setTimeout(() => b.hide(), 1500);
    return () => {
      clearTimeout(t);
      b.dispose();
      bars.current = null;
    };
  }, [settings.enabled, settings.autoHideBars]);

  // OLED: dim when nobody's touching anything.
  useEffect(() => {
    setIdle(false);
    const doc = rootRef.current?.ownerDocument;
    if (!settings.enabled || !settings.idleSeconds || !doc) return undefined;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), settings.idleSeconds * 1000);
    };
    const events = ["keydown", "pointerdown", "pointermove", "wheel", "touchstart", "focusin", "vgp_onbuttondown"];
    events.forEach((ev) => doc.addEventListener(ev, wake, true));
    wake();
    return () => {
      clearTimeout(timer);
      events.forEach((ev) => doc.removeEventListener(ev, wake, true));
    };
  }, [settings.enabled, settings.idleSeconds]);

  // OLED: nudge everything a pixel or two every couple of minutes.
  useEffect(() => {
    const id = setInterval(() => {
      const r = () => Math.round(Math.random() * 4 - 2);
      setShift({ x: r(), y: r() });
    }, 120000);
    return () => clearInterval(id);
  }, []);

  const keepInView = (el: HTMLElement) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const box = scroller.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const margin = 44;
    if (r.top < box.top + margin) {
      scroller.scrollTo({ top: Math.max(0, scroller.scrollTop + r.top - box.top - margin), behavior: "smooth" });
    } else if (r.bottom > box.bottom - margin) {
      scroller.scrollTo({ top: scroller.scrollTop + r.bottom - box.bottom + margin, behavior: "smooth" });
    }
  };

  const keepInRow = (el: HTMLElement) => {
    const row = recentRowRef.current;
    if (!row) return;
    const margin = el.offsetWidth;
    const left = el.offsetLeft;
    const right = left + el.offsetWidth;
    if (left - margin < row.scrollLeft) row.scrollTo({ left: Math.max(0, left - margin), behavior: "smooth" });
    else if (right + margin > row.scrollLeft + row.clientWidth) row.scrollTo({ left: right + margin - row.clientWidth, behavior: "smooth" });
  };

  const onFocusTile = useCallback((g: Game, section: Section) => {
    setSelectedId(g.appid);
    bars.current?.hide();
    const el = tiles.current.get(tileKey(section, g.appid));
    if (!el) return;
    if (section === "recent") {
      keepInRow(el);
      scrollerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      keepInView(el);
    }
  }, []);

  const focusKey = (key: string | undefined) => (key ? tiles.current.get(key)?.focus() : undefined);

  // The D-pad is handled here rather than left to Steam's row navigation.
  //  Recent row: left/right along the row; down into the library below.
  //  Library: left/right box to box (wrapping onto the row above/below); up/down keep the column.
  //  Up from the top brings back the top and bottom bars.
  const onMove = useCallback(
    (section: Section, i: number, dir: number, e: Event) => {
      const from = tiles.current.get(tileKey(section, (section === "recent" ? recent : library)[i]?.appid ?? -1));
      const recentEls = () =>
        recent.map((g) => tiles.current.get(tileKey("recent", g.appid))).filter((x): x is HTMLDivElement => !!x);
      const visibleRecentEls = () => {
        const row = recentRowRef.current?.getBoundingClientRect();
        const els = recentEls();
        const shown = row ? els.filter((el) => {
          const b = el.getBoundingClientRect();
          return b.right > row.left && b.left < row.right;
        }) : els;
        return shown.length ? shown : els;
      };

      if (dir === DIR_UP && ((section === "recent") || (section === "grid" && i < cols && !recent.length))) {
        bars.current?.show(); // and let Steam move up into the top bar if it wants to
        return;
      }
      // From here on we always decide; stay put at the edges instead of wandering off.
      e.preventDefault();
      e.stopPropagation();

      if (section === "recent") {
        if (dir === DIR_LEFT && i > 0) focusKey(tileKey("recent", recent[i - 1].appid));
        else if (dir === DIR_RIGHT && i + 1 < recent.length) focusKey(tileKey("recent", recent[i + 1].appid));
        else if (dir === DIR_DOWN && library.length) {
          const firstRow = (rows[0] ?? [])
            .map((g) => tiles.current.get(tileKey("grid", g.appid)))
            .filter((x): x is HTMLDivElement => !!x);
          nearestByX(from, firstRow)?.focus();
        }
        return;
      }

      const row = Math.floor(i / cols);
      let target: number | null = null;
      if (dir === DIR_LEFT) target = i - 1;
      else if (dir === DIR_RIGHT) target = i + 1;
      else if (dir === DIR_DOWN) target = row + 1 < rows.length ? Math.min(i + cols, library.length - 1) : null;
      else if (dir === DIR_UP) {
        if (row === 0) {
          nearestByX(from, visibleRecentEls())?.focus();
          return;
        }
        target = i - cols;
      }
      const g = target != null && target >= 0 ? library[target] : undefined;
      if (g) focusKey(tileKey("grid", g.appid));
    },
    [recent, library, rows, cols],
  );

  const hide = useCallback(
    (g: Game, section: Section) => {
      const list = section === "recent" ? recent : library;
      const i = list.findIndex((x) => x.appid === g.appid);
      const next = list[i + 1] ?? list[i - 1] ?? null;
      pendingFocus.current = next ? tileKey(section, next.appid) : null;
      setSelectedId(next?.appid ?? null);
      hideFromHome(g.appid);
      try {
        toaster.toast({ title: "Hidden from Home", body: `${g.name} is still in your Library.` });
      } catch {
        /* toasts are a nicety */
      }
    },
    [recent, library],
  );

  // After hiding, put focus on the box that took its place instead of losing it.
  useEffect(() => {
    if (pendingFocus.current == null) return;
    const key = pendingFocus.current;
    pendingFocus.current = null;
    focusKey(key);
  }, [recent, library]);

  if (!settings.enabled) return <>{stock ?? null}</>;

  const first = Math.min(range.first, Math.max(0, rows.length - 1));
  const last = Math.min(range.last, rows.length - 1);

  return (
    <div className={`hs-root${idle ? " hs-idle" : ""}`} ref={rootRef}>
      <style>{CSS}</style>
      {settings.backdrop && <Backdrop game={background} blur={settings.blur} dim={settings.dim} />}
      <div className="hs-scroller" ref={scrollerRef}>
        <div className="hs-page" style={{ transform: `translate(${shift.x}px, ${shift.y}px)` }}>
          {recent.length > 0 && (
            <>
              <Focusable className="hs-recent" flow-children="row" ref={recentRowRef}>
                {recent.map((g, i) => (
                  <Tile
                    key={g.appid}
                    game={g}
                    section="recent"
                    index={i}
                    setRef={setRef}
                    onFocusTile={onFocusTile}
                    onHide={hide}
                    onMove={onMove}
                  />
                ))}
                <div className="hs-recent-end" />
              </Focusable>
              <div className="hs-divider" />
            </>
          )}
          <div className="hs-grid" ref={gridRef} style={{ ["--hs-cols" as any]: cols }}>
            {first > 0 && <div style={{ height: first * rowH }} />}
            {rows.slice(first, last + 1).map((line, k) => {
              const r = first + k;
              return (
                <Focusable
                  key={r}
                  className="hs-grid-row"
                  flow-children="row"
                  navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X}
                >
                  {line.map((g, c) => (
                    <Tile
                      key={g.appid}
                      game={g}
                      section="grid"
                      index={r * cols + c}
                      setRef={setRef}
                      onFocusTile={onFocusTile}
                      onHide={hide}
                      onMove={onMove}
                    />
                  ))}
                </Focusable>
              );
            })}
            {last < rows.length - 1 && <div style={{ height: (rows.length - 1 - last) * rowH }} />}
          </div>
        </div>
      </div>
    </div>
  );
}

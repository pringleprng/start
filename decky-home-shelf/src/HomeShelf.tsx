import { Focusable, Menu, MenuItem, NavEntryPositionPreferences, showContextMenu } from "@decky/ui";
import { toaster } from "@decky/api";
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Art } from "./Art";
import { Bars } from "./bars";
import { Game, artUrls, getGames, openGame } from "./games";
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

function Tile({
  game,
  row,
  col,
  setRef,
  onFocusTile,
  onHide,
  onMove,
}: {
  game: Game;
  row: number;
  col: number;
  setRef: (appid: number, el: HTMLDivElement | null) => void;
  onFocusTile: (g: Game) => void;
  onHide: (g: Game) => void;
  onMove: (row: number, col: number, dir: number, e: Event) => void;
}) {
  const el = useRef<HTMLDivElement | null>(null);
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      el.current = node;
      setRef(game.appid, node);
    },
    [game.appid],
  );
  const menu = () => showGameMenu(game, el.current ?? undefined, onHide);

  return (
    <Focusable
      ref={ref}
      className="hs-tile"
      focusClassName="hs-focused"
      noFocusRing
      onActivate={() => openGame(game)}
      onClick={() => openGame(game)}
      onOKActionDescription="Game page"
      onSecondaryButton={() => onHide(game)}
      onSecondaryActionDescription="Hide from Home"
      onOptionsButton={menu}
      onOptionsActionDescription="Options"
      onMenuButton={menu}
      onMenuActionDescription="Options"
      onGamepadDirection={(e) => {
        const dir = e.detail?.button;
        if (dir === DIR_UP || dir === DIR_DOWN || dir === DIR_LEFT || dir === DIR_RIGHT) onMove(row, col, dir, e);
      }}
      onFocus={() => onFocusTile(game)}
      onGamepadFocus={() => onFocusTile(game)}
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

/** Replaces Steam's Home page: every game as box art, newest played first. No text. */
export function HomeShelf({ stock }: { stock?: ReactNode }) {
  const settings = useSettings();
  const [tick, setTick] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [idle, setIdle] = useState(false);
  const [shift, setShift] = useState({ x: 0, y: 0 });
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const tiles = useRef(new Map<number, HTMLDivElement>());
  const pendingFocus = useRef<number | null>(null);
  const bars = useRef<Bars | null>(null);

  // Pick up a game you just closed without needing to leave Home.
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 15000);
    return () => clearInterval(id);
  }, []);

  const games = useMemo(() => getGames(settings), [settings, tick]);
  const cols = settings.perRow;
  const rows = useMemo(() => chunk(games, cols), [games, cols]);
  const selected = games.find((g) => g.appid === selectedId) ?? games[0] ?? null;
  const background = settings.followFocus ? selected : games[0] ?? null;

  const setRef = useCallback((appid: number, el: HTMLDivElement | null) => {
    if (el) tiles.current.set(appid, el);
    else tiles.current.delete(appid);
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

  // OLED: nudge the whole grid a pixel or two every couple of minutes.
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
      scroller.scrollTo({ top: scroller.scrollTop + r.top - box.top - margin, behavior: "smooth" });
    } else if (r.bottom > box.bottom - margin) {
      scroller.scrollTo({ top: scroller.scrollTop + r.bottom - box.bottom + margin, behavior: "smooth" });
    }
  };

  const onFocusTile = useCallback((g: Game) => {
    setSelectedId(g.appid);
    bars.current?.hide();
    const el = tiles.current.get(g.appid);
    if (el) keepInView(el);
  }, []);

  // The D-pad moves around the grid here rather than leaving it to Steam's row navigation:
  // left/right go to the previous/next box (wrapping onto the row above/below), up/down keep
  // the column (the last box if that row is shorter). Up from the top row brings back the bars.
  const onMove = useCallback(
    (row: number, col: number, dir: number, e: Event) => {
      const i = row * cols + col;
      let target: number | null = null;
      if (dir === DIR_LEFT) target = i - 1;
      else if (dir === DIR_RIGHT) target = i + 1;
      else if (dir === DIR_DOWN) target = row + 1 < rows.length ? Math.min(i + cols, games.length - 1) : null;
      else if (dir === DIR_UP) {
        if (row === 0) {
          bars.current?.show(); // and let Steam move up into the top bar if it wants to
          return;
        }
        target = i - cols;
      }
      // Stay put at the edges instead of letting focus wander off the grid.
      e.preventDefault();
      e.stopPropagation();
      const g = target != null && target >= 0 ? games[target] : undefined;
      if (g) tiles.current.get(g.appid)?.focus();
    },
    [rows, games, cols],
  );

  const hide = useCallback(
    (g: Game) => {
      const i = games.findIndex((x) => x.appid === g.appid);
      const next = games[i + 1] ?? games[i - 1] ?? null;
      pendingFocus.current = next?.appid ?? null;
      setSelectedId(next?.appid ?? null);
      hideFromHome(g.appid);
      try {
        toaster.toast({ title: "Hidden from Home", body: `${g.name} is still in your Library.` });
      } catch {
        /* toasts are a nicety */
      }
    },
    [games],
  );

  // After hiding, put focus on the box that took its place instead of losing it.
  useEffect(() => {
    if (pendingFocus.current == null) return;
    const el = tiles.current.get(pendingFocus.current);
    pendingFocus.current = null;
    el?.focus();
  }, [games]);

  if (!settings.enabled) return <>{stock ?? null}</>;

  return (
    <div className={`hs-root${idle ? " hs-idle" : ""}`} ref={rootRef}>
      <style>{CSS}</style>
      {settings.backdrop && <Backdrop game={background} blur={settings.blur} dim={settings.dim} />}
      <div className="hs-scroller" ref={scrollerRef}>
        <div
          className="hs-grid"
          style={{ ["--hs-cols" as any]: cols, transform: `translate(${shift.x}px, ${shift.y}px)` }}
        >
          {rows.map((line, r) => (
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
                  row={r}
                  col={c}
                  setRef={setRef}
                  onFocusTile={onFocusTile}
                  onHide={hide}
                  onMove={onMove}
                />
              ))}
            </Focusable>
          ))}
        </div>
      </div>
    </div>
  );
}

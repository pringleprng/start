import { Focusable, Menu, MenuItem, showContextMenu } from "@decky/ui";
import { toaster } from "@decky/api";
import { FocusEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Art } from "./Art";
import { Game, artUrls, getRecentGames, openGame, playGame, playtime, timeAgo } from "./games";
import { hideFromHome, showOnHome, useSettings } from "./settings";
import { CSS } from "./styles";

const TILE_SIZES = [
  { w: 150, h: 225 },
  { w: 190, h: 285 },
  { w: 228, h: 342 },
];

function showGameMenu(game: Game, target: EventTarget | undefined, onHide: (g: Game) => void) {
  showContextMenu(
    <Menu label={game.name} cancelText="Cancel">
      <MenuItem onSelected={() => playGame(game)}>{game.installed ? "Play" : "Install"}</MenuItem>
      <MenuItem onSelected={() => openGame(game)}>Game page</MenuItem>
      <MenuItem tone="destructive" onSelected={() => onHide(game)}>
        Hide from Home (finished)
      </MenuItem>
    </Menu>,
    target,
  );
}

/** Crossfading full-screen artwork of a game: its hero image, or its cover blown up if it has none. */
function Backdrop({ game, blur, dim }: { game: Game | null; blur: number; dim: number }) {
  const [layers, setLayers] = useState<{ game: Game; n: number }[]>(game ? [{ game, n: 0 }] : []);
  const counter = useRef(0);

  useEffect(() => {
    if (!game) return undefined;
    // Wait a moment so flicking through the shelf doesn't load every hero on the way.
    const t = setTimeout(() => {
      setLayers((prev) =>
        prev[prev.length - 1]?.game.appid === game.appid
          ? prev
          : [...prev.slice(-1), { game, n: ++counter.current }],
      );
    }, 140);
    return () => clearTimeout(t);
  }, [game?.appid]);

  return (
    <div className="hs-backdrop" style={{ ["--hs-blur" as any]: `${blur}px` }}>
      {layers.map(({ game: g, n }) => (
        <div className="hs-layer" key={n}>
          <Art
            urls={artUrls(g, "hero")}
            className="hs-hero"
            fallback={
              <Art urls={artUrls(g, "portrait")} className="hs-hero hs-hero-from-cover" fallback={<div className="hs-hero-none" />} />
            }
          />
        </div>
      ))}
      <div className="hs-shade" />
      <div className="hs-dim" style={{ opacity: dim / 100 }} />
    </div>
  );
}

function Tile({
  game,
  size,
  selected,
  setRef,
  onFocusTile,
  onHide,
}: {
  game: Game;
  size: { w: number; h: number };
  selected: boolean;
  setRef: (appid: number, el: HTMLDivElement | null) => void;
  onFocusTile: (g: Game) => void;
  onHide: (g: Game) => void;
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
      className={`hs-tile${selected ? " hs-selected" : ""}`}
      focusClassName="hs-focused"
      noFocusRing
      style={{ width: size.w, height: size.h }}
      onActivate={() => openGame(game)}
      onClick={() => openGame(game)}
      onOKActionDescription="Game page"
      onSecondaryButton={() => onHide(game)}
      onSecondaryActionDescription="Hide from Home"
      onOptionsButton={menu}
      onOptionsActionDescription="Options"
      onMenuButton={menu}
      onMenuActionDescription="Options"
      onFocus={() => onFocusTile(game)}
      onGamepadFocus={() => onFocusTile(game)}
      onContextMenu={(e) => {
        e.preventDefault();
        menu();
      }}
    >
      <Art
        urls={artUrls(game, "portrait")}
        className="hs-tile-art"
        fallback={
          <div className="hs-tile-fallback">
            <span>{game.name}</span>
          </div>
        }
      />
      <div className="hs-tile-name">{game.name}</div>
    </Focusable>
  );
}

function ActionButton({ children, onActivate, primary }: { children: ReactNode; onActivate: () => void; primary?: boolean }) {
  // A press and a tap can both report for one press: act once.
  const last = useRef(0);
  const fire = () => {
    const now = Date.now();
    if (now - last.current < 600) return;
    last.current = now;
    onActivate();
  };
  return (
    <Focusable
      className={`hs-btn${primary ? " hs-btn-primary" : ""}`}
      focusClassName="hs-focused"
      noFocusRing
      onActivate={fire}
      onClick={fire}
    >
      {children}
    </Focusable>
  );
}

/** Replaces the top of Steam's Home page. `stock` is Steam's own Home, shown underneath when enabled. */
export function HomeShelf({ stock }: { stock?: ReactNode }) {
  const settings = useSettings();
  const [tick, setTick] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [lastHidden, setLastHidden] = useState<Game | null>(null);
  const tiles = useRef(new Map<number, HTMLDivElement>());
  const rowRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<number | null>(null);

  // Pick up a game you just closed without needing to leave Home.
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 15000);
    return () => clearInterval(id);
  }, []);

  const games = useMemo(() => getRecentGames(settings), [settings, tick]);
  const selected = games.find((g) => g.appid === selectedId) ?? games[0] ?? null;
  const background = settings.followFocus ? selected : games[0] ?? null;
  const size = TILE_SIZES[settings.tileSize] ?? TILE_SIZES[1];

  const setRef = useCallback((appid: number, el: HTMLDivElement | null) => {
    if (el) tiles.current.set(appid, el);
    else tiles.current.delete(appid);
  }, []);

  const keepInView = (el: HTMLElement) => {
    const row = rowRef.current;
    if (!row) return;
    const margin = el.offsetWidth * 0.75;
    const left = el.offsetLeft;
    const right = left + el.offsetWidth;
    if (left - margin < row.scrollLeft) {
      row.scrollTo({ left: Math.max(0, left - margin), behavior: "smooth" });
    } else if (right + margin > row.scrollLeft + row.clientWidth) {
      row.scrollTo({ left: right + margin - row.clientWidth, behavior: "smooth" });
    }
  };

  const onFocusTile = useCallback((g: Game) => {
    setSelectedId(g.appid);
    const el = tiles.current.get(g.appid);
    if (el) keepInView(el);
    scrollerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const hide = useCallback(
    (g: Game) => {
      const i = games.findIndex((x) => x.appid === g.appid);
      const next = games[i + 1] ?? games[i - 1] ?? null;
      pendingFocus.current = next?.appid ?? null;
      setSelectedId(next?.appid ?? null);
      setLastHidden(g);
      hideFromHome(g.appid);
      try {
        toaster.toast({ title: "Hidden from Home", body: `${g.name} is still in your Library.` });
      } catch {
        /* toasts are a nicety */
      }
    },
    [games],
  );

  const undo = () => {
    if (!lastHidden) return;
    showOnHome(lastHidden.appid);
    pendingFocus.current = lastHidden.appid;
    setSelectedId(lastHidden.appid);
    setLastHidden(null);
  };

  // After hiding (or undoing), put focus back on a game instead of losing it.
  useEffect(() => {
    if (pendingFocus.current == null) return;
    const el = tiles.current.get(pendingFocus.current);
    pendingFocus.current = null;
    el?.focus();
  }, [games]);

  // Steam's own Home below the shelf: scroll whatever gets focus there into view.
  const onFocusCapture = (e: FocusEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (topRef.current?.contains(target)) return;
    const box = scrollerRef.current?.getBoundingClientRect();
    const r = target.getBoundingClientRect();
    if (box && (r.top < box.top + 60 || r.bottom > box.bottom - 60)) {
      target.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  };

  if (!settings.enabled) return <>{stock ?? null}</>;

  const hiddenCount = settings.hidden.length;
  const time = selected ? playtime(selected.minutes) : null;

  return (
    <div className="hs-root">
      <style>{CSS}</style>
      <Backdrop game={background} blur={settings.blur} dim={settings.dim} />
      <div className="hs-scroller" ref={scrollerRef} onFocusCapture={onFocusCapture}>
        <div className="hs-top" ref={topRef}>
          <div className="hs-heading">
            <span>Recently played</span>
            {hiddenCount > 0 && (
              <span className="hs-heading-note">
                {hiddenCount} finished game{hiddenCount === 1 ? "" : "s"} hidden
              </span>
            )}
          </div>

          {games.length > 0 ? (
            <Focusable className="hs-row" flow-children="right" ref={rowRef} style={{ height: size.h + 44 }}>
              {games.map((g) => (
                <Tile
                  key={g.appid}
                  game={g}
                  size={size}
                  selected={selected?.appid === g.appid}
                  setRef={setRef}
                  onFocusTile={onFocusTile}
                  onHide={hide}
                />
              ))}
              <div className="hs-row-end" />
            </Focusable>
          ) : (
            <div className="hs-empty" style={{ height: size.h + 44 }}>
              <div className="hs-empty-title">
                {hiddenCount > 0 ? "Everything you've played is hidden from Home" : "Nothing played yet"}
              </div>
              <div>
                {hiddenCount > 0
                  ? "Bring games back from Quick Access (⋯) › Home Shelf."
                  : "Games you play show up here, newest first."}
              </div>
            </div>
          )}

          {selected && (
            <div className="hs-details">
              <div className="hs-logo-box" key={selected.appid}>
                <Art urls={artUrls(selected, "logo")} className="hs-logo" fallback={<div className="hs-title">{selected.name}</div>} />
              </div>
              <div className="hs-meta">
                <span>{timeAgo(selected.lastPlayed)}</span>
                {time && <span className="hs-sep">{time}</span>}
                {selected.isShortcut && <span className="hs-chip">Non-Steam</span>}
                {!selected.installed && <span className="hs-chip">Not installed</span>}
              </div>
              <Focusable className="hs-actions" flow-children="right">
                <ActionButton primary onActivate={() => playGame(selected)}>
                  {selected.installed ? "▶  Play" : "Install"}
                </ActionButton>
                <ActionButton onActivate={() => openGame(selected)}>Game page</ActionButton>
                <ActionButton onActivate={() => hide(selected)}>Hide from Home</ActionButton>
                {lastHidden && (
                  <ActionButton onActivate={undo}>Undo hide: {lastHidden.name}</ActionButton>
                )}
              </Focusable>
            </div>
          )}
        </div>

        {settings.showStockHome && stock ? <div className="hs-stock">{stock}</div> : null}
      </div>
    </div>
  );
}

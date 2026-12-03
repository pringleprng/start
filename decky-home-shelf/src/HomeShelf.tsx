import { Focusable, Menu, MenuItem, NavEntryPositionPreferences, TextField, showContextMenu } from "@decky/ui";
import { toaster } from "@decky/api";
import { ComponentType, ReactNode, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MdAccountCircle, MdDownload, MdMoreHoriz, MdNotifications, MdPeople, MdPhotoLibrary, MdSearch, MdSettings, MdStorefront, MdVideoLibrary } from "react-icons/md";
import { Art } from "./Art";
import { Bars } from "./bars";
import { Entry, Game, artUrls, combine, getLibrary, getRecent, keywordId, openGame, searchGames, wordsToGroupBy } from "./games";
import { myAvatarUrl, openCollection, openDownloads, openFriends, openLibrary, openMedia, openNotifications, openProfile, openQuickAccess, openSettings, openStore, openStoreSearch } from "./nav";
import { useSeriesVersion, wantSeries } from "./series";
import { getSettings, hideFromHome, updateSettings, useSettings } from "./settings";
import { slide, where } from "./slide";
import { formatTemp, tempItems, tempLevel, useTemps } from "./temps";
import { CSS } from "./styles";

const DIR_UP = 9;
const DIR_DOWN = 10;
const DIR_LEFT = 11;
const DIR_RIGHT = 12;

const toast = (title: string, body: string) => {
  try {
    toaster.toast({ title, body });
  } catch {
    /* toasts are a nicety */
  }
};

/** ☰ › Group by a word in this name: the words two or more of your games share. */
function showWordMenu(game: Game, target: EventTarget | undefined) {
  const s = getSettings();
  const options = wordsToGroupBy(game.name, s);
  const have = new Set(s.keywordGroups.map(keywordId));
  showContextMenu(
    <Menu label="Group every game with this word" cancelText="Cancel">
      {options.length ? (
        options.map(({ word, games }) => (
          <MenuItem
            key={word}
            disabled={have.has(keywordId(word))}
            onSelected={() => {
              updateSettings({ keywordGroups: [...getSettings().keywordGroups, word] });
              toast(`Grouped: ${word}`, `${games} games with "${word}" in their name are now one cover in your library.`);
            }}
          >
            {word} ({games} games)
          </MenuItem>
        ))
      ) : (
        <MenuItem disabled onSelected={() => undefined}>
          No word in this name is shared by another game
        </MenuItem>
      )}
    </Menu>,
    target,
  );
}

function showEntryMenu(entry: Entry, target: EventTarget | undefined, onHide: (g: Game) => void, onOpenSeries: () => void) {
  const group = entry.group;
  showContextMenu(
    group?.kind === "series" ? (
      <Menu label={group.name} cancelText="Cancel">
        <MenuItem onSelected={onOpenSeries}>Open series</MenuItem>
        <MenuItem onSelected={() => updateSettings({ splitSeries: [...getSettings().splitSeries, group.id] })}>
          Show these games separately
        </MenuItem>
      </Menu>
    ) : group?.kind === "keyword" ? (
      <Menu label={group.name} cancelText="Cancel">
        <MenuItem onSelected={onOpenSeries}>Open group</MenuItem>
        <MenuItem
          onSelected={() => updateSettings({ keywordGroups: getSettings().keywordGroups.filter((w) => keywordId(w) !== group.id) })}
        >
          Remove this group (show the games separately)
        </MenuItem>
      </Menu>
    ) : group ? (
      <Menu label={group.name} cancelText="Cancel">
        <MenuItem onSelected={() => openCollection(group.id)}>Open collection</MenuItem>
        <MenuItem onSelected={() => updateSettings({ combined: getSettings().combined.filter((id) => id !== group.id) })}>
          Show these games separately
        </MenuItem>
      </Menu>
    ) : (
      <Menu label={entry.game.name} cancelText="Cancel">
        <MenuItem onSelected={() => openGame(entry.game)}>Game page</MenuItem>
        <MenuItem onSelected={() => showWordMenu(entry.game, target)}>Group by a word in this name...</MenuItem>
        <MenuItem tone="destructive" onSelected={() => onHide(entry.game)}>
          Hide from Home (finished)
        </MenuItem>
      </Menu>
    ),
    target,
  );
}

/** A combined collection's cover: its newest games' box art (2: stacked, 3: one across the top, 4: two by two). */
function GroupArt({ games }: { games: Game[] }) {
  const four = games.slice(0, 4);
  return (
    <div className={`hs-group-art hs-group-n${four.length}`}>
      {four.map((g) => (
        <div className="hs-group-cell" key={g.appid}>
          <Art lazy urls={artUrls(g, "portrait")} className="hs-tile-art" fallback={<Art lazy urls={artUrls(g, "landscape")} className="hs-tile-art hs-tile-art-wide" />} />
        </div>
      ))}
    </div>
  );
}

/** Starts loading a game's background art so it's ready the moment it's selected. */
const preloaded = new Set<string>();
function preloadHero(game: Game | undefined, win: Window) {
  if (!game) return;
  const url = artUrls(game, "hero")[0];
  if (!url || preloaded.has(url)) return;
  preloaded.add(url);
  const img = new (win as any).Image();
  img.decoding = "async";
  img.src = url;
}

/** Full-screen art of a game over true black: its hero image, or its box art blown up. */
function Backdrop({ game, blur, dim }: { game: Game | null; blur: number; dim: number }) {
  const [layers, setLayers] = useState<{ game: Game; n: number }[]>(game ? [{ game, n: 0 }] : []);
  const counter = useRef(0);

  // Changes as soon as the selection does (the art around the selection is preloaded).
  useEffect(() => {
    if (!game) return;
    setLayers((prev) => (prev[prev.length - 1]?.game.appid === game.appid ? prev : [...prev.slice(-1), { game, n: ++counter.current }]));
  }, [game?.appid]);

  return (
    <div className={`hs-backdrop${blur > 0 ? " hs-blurred" : ""}`} style={{ ["--hs-blur" as any]: `${blur}px` }}>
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

/**
 * A series, opened: its games' box art, oldest first (Halo, Halo 2, Halo 3 ...). A goes to a
 * game's page, B (or a tap outside) closes it.
 */
function showSheetGameMenu(game: Game, target: EventTarget | undefined, kind: string | undefined) {
  showContextMenu(
    <Menu label={game.name} cancelText="Cancel">
      <MenuItem onSelected={() => openGame(game)}>Game page</MenuItem>
      <MenuItem onSelected={() => updateSettings({ ungrouped: [...getSettings().ungrouped, game.appid] })}>
        {kind === "keyword" ? "Take out of this group" : "Take out of this series"}
      </MenuItem>
    </Menu>,
    target,
  );
}

function SeriesSheet({ entry, onClose, onFocusGame }: { entry: Entry; onClose: () => void; onFocusGame: (g: Game) => void }) {
  const games = useMemo(
    () => [...(entry.group?.games ?? [])].sort((a, b) => (a.released || 9e12) - (b.released || 9e12) || a.name.localeCompare(b.name)),
    [entry],
  );
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const sheetRef = useRef<HTMLDivElement>(null);
  const cols = Math.min(5, Math.max(1, games.length));
  useEffect(() => {
    const t = setTimeout(() => focusEl(refs.current[0]), 30);
    return () => clearTimeout(t);
  }, []);
  // A game taken out: keep focus inside on the one that took its place.
  const count = useRef(games.length);
  useEffect(() => {
    if (games.length !== count.current) {
      count.current = games.length;
      const active = sheetRef.current?.ownerDocument.activeElement;
      if (!active || !sheetRef.current?.contains(active)) focusEl(refs.current[0]);
    }
  }, [games.length]);
  const move = (i: number, dir: number, e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    const row = Math.floor(i / cols);
    const rows = Math.ceil(games.length / cols);
    let t = i;
    if (dir === DIR_LEFT) t = i - 1;
    else if (dir === DIR_RIGHT) t = i + 1;
    else if (dir === DIR_UP) t = i - cols;
    else if (dir === DIR_DOWN) t = row + 1 < rows ? Math.min(i + cols, games.length - 1) : i;
    const el = t >= 0 && t < games.length ? refs.current[t] : null;
    if (!el) return;
    focusEl(el);
    const sheet = sheetRef.current;
    if (sheet) {
      const box = sheet.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      if (r.top < box.top + 30) glide(sheet, { top: sheet.scrollTop + r.top - box.top - 30 });
      else if (r.bottom > box.bottom - 30) glide(sheet, { top: sheet.scrollTop + r.bottom - box.bottom + 30 });
    }
  };
  return (
    <div className="hs-sheet" ref={sheetRef} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <Focusable className="hs-sheet-grid" flow-children="row" style={{ ["--hs-sheet-cols" as any]: cols }}>
        {games.map((g, i) => (
          <Focusable
            key={g.appid}
            ref={(el: HTMLDivElement | null) => {
              refs.current[i] = el;
            }}
            className="hs-tile hs-sheet-tile"
            style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}
            focusClassName="hs-focused"
            noFocusRing
            onActivate={() => openGame(g)}
            onClick={() => openGame(g)}
            onOKActionDescription="Game page"
            onOptionsButton={() => showSheetGameMenu(g, refs.current[i] ?? undefined, entry.group?.kind)}
            onOptionsActionDescription="Options"
            onMenuButton={() => showSheetGameMenu(g, refs.current[i] ?? undefined, entry.group?.kind)}
            onMenuActionDescription="Options"
            onContextMenu={(e: any) => {
              e.preventDefault();
              showSheetGameMenu(g, refs.current[i] ?? undefined, entry.group?.kind);
            }}
            onCancelButton={(e: any) => {
              e?.preventDefault?.();
              e?.stopPropagation?.();
              onClose();
            }}
            onCancelActionDescription="Close"
            onFocus={() => onFocusGame(g)}
            onGamepadFocus={() => onFocusGame(g)}
            onGamepadDirection={(e) => {
              const dir = e.detail?.button;
              if (dir === DIR_UP || dir === DIR_DOWN || dir === DIR_LEFT || dir === DIR_RIGHT) move(i, dir, e);
            }}
          >
            <Art urls={artUrls(g, "portrait")} className="hs-tile-art" fallback={<Art urls={artUrls(g, "landscape")} className="hs-tile-art hs-tile-art-wide" />} />
          </Focusable>
        ))}
      </Focusable>
    </div>
  );
}

type Section = "recent" | "grid";
const tileKey = (section: Section, key: string) => `${section}:${key}`;

function TileView({
  entry,
  section,
  index,
  setRef,
  onFocusTile,
  onHide,
  onMove,
  onOpenSeries,
  preferred,
}: {
  onOpenSeries: (e: Entry, section: Section) => void;
  preferred?: boolean;
  entry: Entry;
  section: Section;
  index: number;
  setRef: (key: string, el: HTMLDivElement | null) => void;
  onFocusTile: (e: Entry, section: Section, index: number) => void;
  onHide: (g: Game, section: Section) => void;
  onMove: (section: Section, index: number, dir: number, e: Event) => void;
}) {
  const el = useRef<HTMLDivElement | null>(null);
  const key = tileKey(section, entry.key);
  const { game, group } = entry;
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      el.current = node;
      setRef(key, node);
    },
    [key],
  );
  const hide = (g: Game) => onHide(g, section);
  const menu = () => showEntryMenu(entry, el.current ?? undefined, hide, () => onOpenSeries(entry, section));
  const open = () =>
    group?.kind === "series" || group?.kind === "keyword" ? onOpenSeries(entry, section) : group ? openCollection(group.id) : openGame(game);

  return (
    <Focusable
      ref={ref}
      className={`hs-tile${group ? " hs-group" : ""}`}
      focusClassName="hs-focused"
      noFocusRing
      preferredFocus={preferred}
      onActivate={open}
      onClick={open}
      onOKActionDescription={group?.kind === "series" ? "Open series" : group?.kind === "keyword" ? "Open group" : group ? "Open collection" : "Game page"}
      onSecondaryButton={group ? undefined : () => hide(game)}
      onSecondaryActionDescription={group ? undefined : "Hide from Home"}
      onOptionsButton={menu}
      onOptionsActionDescription="Options"
      onMenuButton={menu}
      onMenuActionDescription="Options"
      onGamepadDirection={(e) => {
        const dir = e.detail?.button;
        if (dir === DIR_UP || dir === DIR_DOWN || dir === DIR_LEFT || dir === DIR_RIGHT) onMove(section, index, dir, e);
      }}
      onFocus={() => onFocusTile(entry, section, index)}
      onGamepadFocus={() => onFocusTile(entry, section, index)}
      onContextMenu={(e) => {
        e.preventDefault();
        menu();
      }}
    >
      {group ? (
        <GroupArt games={group.games} />
      ) : (
        <Art
          lazy
          urls={artUrls(game, "portrait")}
          className="hs-tile-art"
          fallback={<Art lazy urls={artUrls(game, "landscape")} className="hs-tile-art hs-tile-art-wide" />}
        />
      )}
    </Focusable>
  );
}

/** Same game(s) on the cover: a tile only needs drawing again when what it shows changes. */
const sameEntry = (a: Entry, b: Entry) =>
  a === b ||
  (a.key === b.key &&
    a.game.appid === b.game.appid &&
    a.group?.name === b.group?.name &&
    (a.group?.games ?? []).map((g) => g.appid).join() === (b.group?.games ?? []).map((g) => g.appid).join());
const Tile = memo(
  TileView,
  (a, b) =>
    sameEntry(a.entry, b.entry) &&
    a.section === b.section &&
    a.index === b.index &&
    a.preferred === b.preferred &&
    a.setRef === b.setRef &&
    a.onFocusTile === b.onFocusTile &&
    a.onHide === b.onHide &&
    a.onMove === b.onMove &&
    a.onOpenSeries === b.onOpenSeries,
);

/** A function that keeps the same identity but always runs the latest version (so tiles needn't redraw). */
function useStable<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const latest = useRef(fn);
  latest.current = fn;
  return useCallback((...args: A) => latest.current(...args), []);
}

/** The previous list when nothing in it changed, so nothing redraws for nothing. */
function useSameList<T>(next: T[], same: (a: T, b: T) => boolean): T[] {
  const prev = useRef(next);
  if (prev.current !== next && (prev.current.length !== next.length || next.some((x, i) => !same(x, prev.current[i])))) prev.current = next;
  return prev.current;
}
const sameGame = (a: Game, b: Game) => a.appid === b.appid && a.lastPlayed === b.lastPlayed;

/** Runs `fn` once the next frame is on screen, so a move starts before any other work. */
function afterPaint(win: Window, fn: () => void) {
  let done = false;
  const go = () => {
    if (!done) {
      done = true;
      fn();
    }
  };
  win.requestAnimationFrame(() => win.setTimeout(go, 0));
  win.setTimeout(go, 100); // rAF doesn't run while the window is hidden
}

const chunk = <T,>(items: T[], size: number): T[][] => {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
};

// Layout numbers shared with styles.ts.
const GRID_PAD = 48; // library side padding
const GRID_GAP = 34; // library gaps
const RECENT_PAD = 48; // recent row side padding
const RECENT_STEP = 124 + 18; // recent cover width + gap
const BUFFER_ROWS = 3; // library rows built above and below the screen
const BUFFER_COVERS = 10; // recent covers built left and right of the screen

/**
 * Scrolls `el` to `to` with a glide that eases in and out, driven frame by frame so it's smooth
 * even where the browser's own smooth scrolling is off. A new call takes over from a running one,
 * starting from wherever the last one had got to, so quick presses flow into each other.
 */
const glides = new WeakMap<HTMLElement, number>();
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function glide(el: HTMLElement, to: { top?: number; left?: number }, ms = 380) {
  const win = el.ownerDocument.defaultView ?? window;
  const prev = glides.get(el);
  if (prev) win.cancelAnimationFrame(prev);
  const from = { top: el.scrollTop, left: el.scrollLeft };
  const target = {
    top: to.top == null ? from.top : Math.max(0, Math.min(to.top, el.scrollHeight - el.clientHeight)),
    left: to.left == null ? from.left : Math.max(0, Math.min(to.left, el.scrollWidth - el.clientWidth)),
  };
  if (Math.abs(target.top - from.top) < 1 && Math.abs(target.left - from.left) < 1) {
    glides.delete(el);
    return;
  }
  const start = win.performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    const k = easeInOut(t);
    el.scrollTop = from.top + (target.top - from.top) * k;
    el.scrollLeft = from.left + (target.left - from.left) * k;
    if (t < 1) glides.set(el, win.requestAnimationFrame(step));
    else glides.delete(el);
  };
  glides.set(el, win.requestAnimationFrame(step));
}

/**
 * Focus without the browser snapping it into view; the glide above does the scrolling.
 * For the search bar, that's the text field inside it.
 */
const focusEl = (el: HTMLElement | undefined | null) =>
  (el?.classList?.contains("hs-search") ? el.querySelector("input") ?? el : el)?.focus({ preventScroll: true });

type Spot = { section: Section; key: string };
/** Where you were, so coming back to Home (e.g. B from a game page) lands on the same game. */
let lastSpot: Spot | null = null;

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

type TopItem = { id: string; Icon: ComponentType<{ size?: number }>; label: string; run: (doc: Document) => unknown };
// In order, left to right. The status area (clock, battery) sits after them and isn't focusable.
const TOP_ITEMS: TopItem[] = [
  { id: "library", Icon: MdVideoLibrary, label: "Library", run: () => openLibrary() },
  { id: "store", Icon: MdStorefront, label: "Store", run: () => openStore() },
  { id: "media", Icon: MdPhotoLibrary, label: "Media", run: () => openMedia() },
  { id: "downloads", Icon: MdDownload, label: "Downloads", run: () => openDownloads() },
  { id: "friends", Icon: MdPeople, label: "Friends", run: () => openFriends() },
  { id: "settings", Icon: MdSettings, label: "Settings", run: () => openSettings() },
  { id: "search", Icon: MdSearch, label: "Search", run: () => undefined }, // a text field: see SearchBox
  { id: "quickaccess", Icon: MdMoreHoriz, label: "Quick Access", run: () => openQuickAccess() },
  { id: "profile", Icon: MdAccountCircle, label: "My profile", run: () => openProfile() },
  { id: "notifications", Icon: MdNotifications, label: "Notifications", run: () => openNotifications() },
];

const TopButton = memo(function TopButton({
  item,
  index,
  setRef,
  onFocusTop,
  onTopMove,
}: {
  item: TopItem;
  index: number;
  setRef: (key: string, el: HTMLDivElement | null) => void;
  onFocusTop: () => void;
  onTopMove: (index: number, dir: number, e: Event) => void;
}) {
  const el = useRef<HTMLDivElement | null>(null);
  const last = useRef(0);
  const ref = useCallback((node: HTMLDivElement | null) => {
    el.current = node;
    setRef(`top:${item.id}`, node);
  }, []);
  const fire = () => {
    const now = Date.now();
    if (now - last.current < 600) return; // A press and tap can both report
    last.current = now;
    item.run(el.current?.ownerDocument ?? document);
  };
  const search = item.id === "search";
  const avatar = item.id === "profile" ? myAvatarUrl() : null;
  return (
    <Focusable
      ref={ref}
      className={search ? "hs-search" : `hs-topbtn${avatar ? " hs-avatar" : ""}${item.id === "profile" ? " hs-push" : ""}`}
      focusClassName="hs-focused"
      noFocusRing
      onActivate={fire}
      onClick={fire}
      onOKActionDescription={item.label}
      onFocus={onFocusTop}
      onGamepadFocus={onFocusTop}
      onGamepadDirection={(e) => {
        const dir = e.detail?.button;
        if (dir === DIR_UP || dir === DIR_DOWN || dir === DIR_LEFT || dir === DIR_RIGHT) onTopMove(index, dir, e);
      }}
    >
      {avatar ? <img src={avatar} alt="" draggable={false} /> : <item.Icon size={search ? 18 : 20} />}
    </Focusable>
  );
});

type RowProps = {
  line: Entry[];
  row: number;
  cols: number;
  /** The cover Steam should focus first, if it's in this row. */
  preferredKey: string;
  setRef: (key: string, el: HTMLDivElement | null) => void;
  onFocusTile: (e: Entry, section: Section, index: number) => void;
  onHide: (g: Game, section: Section) => void;
  onMove: (section: Section, index: number, dir: number, e: Event) => void;
  onOpenSeries: (e: Entry, section: Section) => void;
};
/** One row of the library (drawn again only when its covers change). */
const GridRow = memo(function GridRow({ line, row, cols, preferredKey, setRef, onFocusTile, onHide, onMove, onOpenSeries }: RowProps) {
  return (
    <Focusable className="hs-grid-row" flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X}>
      {line.map((e, c) => (
        <Tile
          key={e.key}
          entry={e}
          section="grid"
          index={row * cols + c}
          preferred={tileKey("grid", e.key) === preferredKey}
          setRef={setRef}
          onFocusTile={onFocusTile}
          onHide={onHide}
          onMove={onMove}
          onOpenSeries={onOpenSeries}
        />
      ))}
    </Focusable>
  );
});

/**
 * The search bar: Steam's own text field, so pressing A on it brings up the on-screen keyboard.
 * As you type, the games that match show underneath (SearchResults). Down (or Enter) goes to them;
 * B clears what you typed.
 */
const SearchBox = memo(function SearchBox({
  index,
  value,
  onChange,
  setRef,
  onFocusSearch,
  onTopMove,
  onSubmit,
}: {
  index: number;
  value: string;
  onChange: (v: string) => void;
  setRef: (key: string, el: HTMLDivElement | null) => void;
  onFocusSearch: () => void;
  onTopMove: (index: number, dir: number, e: Event) => void;
  onSubmit: () => void;
}) {
  const ref = useCallback((node: HTMLDivElement | null) => setRef("top:search", node), []);
  return (
    <Focusable
      ref={ref}
      className={`hs-search${value ? " hs-search-typed" : ""}`}
      onFocus={onFocusSearch}
      onGamepadDirection={(e) => {
        const dir = e.detail?.button;
        if (dir === DIR_UP || dir === DIR_DOWN || dir === DIR_LEFT || dir === DIR_RIGHT) onTopMove(index, dir, e);
      }}
      onCancelButton={(e: any) => {
        if (!value) return;
        e?.preventDefault?.();
        e?.stopPropagation?.();
        onChange("");
      }}
      onCancelActionDescription={value ? "Clear" : undefined}
    >
      <MdSearch className="hs-search-icon" size={18} />
      <TextField
        value={value}
        placeholder="Search your games"
        onChange={(e) => onChange(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onSubmit();
          }
        }}
      />
    </Focusable>
  );
});

const RESULT_COLS = 7;
/**
 * What the search found: your games' box art, best match first (hidden ones too: search finds
 * everything you own), and last, a button to search the Steam Store for the same words.
 */
function SearchResults({
  games,
  query,
  setRef,
  onBack,
  onFocusGame,
}: {
  games: Game[];
  query: string;
  setRef: (key: string, el: HTMLDivElement | null) => void;
  onBack: () => void;
  onFocusGame: (g: Game | null) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const count = games.length + 1; // + the Store button
  const move = (i: number, dir: number, e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    const row = Math.floor(i / RESULT_COLS);
    const rows = Math.ceil(count / RESULT_COLS);
    let t = i;
    if (dir === DIR_LEFT) t = i - 1;
    else if (dir === DIR_RIGHT) t = i + 1;
    else if (dir === DIR_UP) {
      if (row === 0) return onBack();
      t = i - RESULT_COLS;
    } else if (dir === DIR_DOWN) t = row + 1 < rows ? Math.min(i + RESULT_COLS, count - 1) : i;
    const el = t >= 0 && t < count ? refs.current[t] : null;
    if (!el) return;
    focusEl(el);
    const box = boxRef.current;
    if (box) {
      const b = box.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      if (r.top < b.top + 24) glide(box, { top: box.scrollTop + r.top - b.top - 24 });
      else if (r.bottom > b.bottom - 24) glide(box, { top: box.scrollTop + r.bottom - b.bottom + 24 });
    }
  };
  const tile = (i: number, el: HTMLDivElement | null) => {
    refs.current[i] = el;
    setRef(`result:${i}`, el);
  };
  const back = (e: any) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    onBack();
  };
  return (
    <div className="hs-results" ref={boxRef}>
      <Focusable className="hs-results-grid" flow-children="row">
        {games.map((g, i) => (
          <Focusable
            key={g.appid}
            ref={(el: HTMLDivElement | null) => tile(i, el)}
            className="hs-tile hs-result"
            focusClassName="hs-focused"
            noFocusRing
            onActivate={() => openGame(g)}
            onClick={() => openGame(g)}
            onOKActionDescription="Game page"
            onCancelButton={back}
            onCancelActionDescription="Back to search"
            onFocus={() => onFocusGame(g)}
            onGamepadDirection={(e) => {
              const dir = e.detail?.button;
              if (dir === DIR_UP || dir === DIR_DOWN || dir === DIR_LEFT || dir === DIR_RIGHT) move(i, dir, e);
            }}
          >
            <Art lazy urls={artUrls(g, "portrait")} className="hs-tile-art" fallback={<Art lazy urls={artUrls(g, "landscape")} className="hs-tile-art hs-tile-art-wide" />} />
          </Focusable>
        ))}
        <Focusable
          ref={(el: HTMLDivElement | null) => tile(games.length, el)}
          className="hs-tile hs-result hs-result-store"
          focusClassName="hs-focused"
          noFocusRing
          onActivate={() => openStoreSearch(query)}
          onClick={() => openStoreSearch(query)}
          onOKActionDescription="Search the Store"
          onCancelButton={back}
          onCancelActionDescription="Back to search"
          onFocus={() => onFocusGame(null)}
          onGamepadDirection={(e) => {
            const dir = e.detail?.button;
            if (dir === DIR_UP || dir === DIR_DOWN || dir === DIR_LEFT || dir === DIR_RIGHT) move(games.length, dir, e);
          }}
        >
          <MdStorefront size={34} />
          <span>Search the Steam Store</span>
        </Focusable>
      </Focusable>
    </div>
  );
}

/**
 * CPU and GPU temperatures, clock and battery for the top bar (Steam's own bar stays tucked
 * away on Home). A temperature turns amber at 80 °C and red at 90 °C.
 */
const Status = memo(function Status({ showTemps, fahrenheit }: { showTemps: boolean; fahrenheit: boolean }) {
  const temps = useTemps(showTemps);
  const [now, setNow] = useState(() => new Date());
  const [battery, setBattery] = useState<{ level: number; charging: boolean } | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10000);
    let unregister: { unregister?: () => void } | undefined;
    try {
      unregister = (window as any).SteamClient?.System?.RegisterForBatteryStateChanges?.((b: any) =>
        setBattery(b?.bHasBattery ? { level: Math.max(0, Math.min(1, b.flLevel ?? 0)), charging: (b.eACState ?? 0) >= 2 } : null),
      );
    } catch {
      /* no battery info (desktop PC) */
    }
    return () => {
      clearInterval(id);
      try {
        unregister?.unregister?.();
      } catch {
        /* ignore */
      }
    };
  }, []);
  return (
    <div className="hs-status">
      {tempItems(temps).map(([label, c]) => (
        <span key={label} className={`hs-temp${tempLevel(c) ? ` hs-temp-${tempLevel(c)}` : ""}`}>
          <span className="hs-temp-label">{label}</span>
          {formatTemp(c, fahrenheit)}
        </span>
      ))}
      <span>{now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
      {battery && (
        <svg width="26" height="14" viewBox="0 0 26 14" aria-hidden="true">
          <rect x="1" y="1" width="21" height="12" rx="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <rect x="23" y="4.5" width="2" height="5" rx="1" fill="currentColor" />
          <rect x="3.5" y="3.5" width={Math.max(1, 16 * battery.level)} height="7" rx="1.5" fill="currentColor" />
          {battery.charging && <path d="M12 2.5 8.5 7.5h3l-1 4 4-5.5h-3z" fill="#000" stroke="currentColor" strokeWidth=".6" />}
        </svg>
      )}
    </div>
  );
});

/**
 * Replaces Steam's Home page. No text: going up reaches a slim one-line bar with icons for the
 * Library, Store, Media, Downloads, Friends, Settings, a search bar, Quick Access, your profile, notifications,
 * and the clock and battery; then a small row with every game you've played, newest first, that
 * scrolls on to the right; then every game in the library as box art, most recently bought first.
 * In the library, game series and the collections you choose show as one cover each; the
 * recently played row keeps every game separate.
 */
export function HomeShelf({ stock }: { stock?: ReactNode }) {
  const settings = useSettings();
  const [tick, setTick] = useState(0);
  const [selectedKey, setSelectedKey] = useState<string | null>(lastSpot?.key ?? null);
  const [idle, setIdle] = useState(false);
  const [shift, setShift] = useState({ x: 0, y: 0 });
  const [range, setRange] = useState({ first: 0, last: 6 });
  const [hrange, setHrange] = useState({ first: 0, last: 14 });
  const [width, setWidth] = useState(1280);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const recentRowRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const tiles = useRef(new Map<string, HTMLDivElement>());
  const pendingFocus = useRef<string | null>(null);
  const bars = useRef<Bars | null>(null);
  // Where focus is (or is going), so the covers around it always stay built, even while the
  // page is still moving after quick presses.
  const focusedRecent = useRef(0);
  const focusedRow = useRef(0);
  // How far the page is moved up, and the recent row moved left (pixels).
  const offsetY = useRef(0);
  const offsetX = useRef(0);
  const preferredRef = useRef("");

  // When you last pressed something: background work waits until you've stopped moving around.
  const lastInput = useRef(0);
  // Pick up a game you just closed without needing to leave Home.
  useEffect(() => {
    const id = setInterval(() => {
      if (Date.now() - lastInput.current > 3000) setTick((t) => t + 1);
    }, 15000);
    return () => clearInterval(id);
  }, []);

  // Entries: games, or collections / series shown as one cover.
  const seriesVersion = useSeriesVersion();
  const [sheet, setSheet] = useState<{ entry: Entry; from: string } | null>(null);
  const [sheetGame, setSheetGame] = useState<Game | null>(null);
  // Search: what you've typed, whether the results are showing, and the result you're on.
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchOpenRef = useRef(false);
  searchOpenRef.current = searchOpen;
  const [searchGame, setSearchGame] = useState<Game | null>(null);
  // Top row: every played game on its own. Bottom (library): series and collections combined.
  const recentGames = useSameList(
    useMemo(() => (settings.showRecent ? getRecent(settings) : []), [settings, tick]),
    sameGame,
  );
  const recent = useMemo(() => recentGames.map((g): Entry => ({ key: String(g.appid), game: g })), [recentGames]);
  const libraryGames = useSameList(
    useMemo(() => getLibrary(settings), [settings, tick]),
    sameGame,
  );
  const library = useMemo(
    () => combine(libraryGames, settings),
    [libraryGames, settings, seriesVersion],
  );
  // Find out which series your games belong to (asked once per game, then remembered).
  useEffect(() => {
    if (settings.enabled && settings.groupSeries) wantSeries(libraryGames.filter((g) => !g.isShortcut).map((g) => g.appid));
  }, [libraryGames, settings.enabled, settings.groupSeries]);
  const cols = settings.perRow;
  const rows = useMemo(() => chunk(library, cols), [library, cols]);
  const recentRef = useRef(recent);
  recentRef.current = recent;
  const libraryRef = useRef(library);
  libraryRef.current = library;
  const selected =
    recent.find((e) => e.key === selectedKey) ?? library.find((e) => e.key === selectedKey) ?? recent[0] ?? library[0] ?? null;
  const results = useMemo(
    () => (query.trim() ? searchGames(query, getLibrary(settings, { includeHidden: true })) : []),
    [query, settings, tick],
  );
  const showResults = searchOpen && !!query.trim();
  const showResultsRef = useRef(false);
  showResultsRef.current = showResults;
  const background =
    (sheet && sheetGame) || (showResults && searchGame) || ((settings.followFocus ? selected : recent[0] ?? library[0])?.game ?? null);

  // Library rows are all the same height and recent covers all the same width, so only the
  // ones near the screen need to exist.
  const cardW = Math.max(40, (width - GRID_PAD * 2 - GRID_GAP * (cols - 1)) / cols);
  const rowH = cardW * 1.5 + GRID_GAP;
  const rowHRef = useRef(rowH);
  rowHRef.current = rowH;
  /** Page position where the first library row starts (unaffected by the page's movement). */
  const gridRowsTop = () => {
    const grid = gridRef.current;
    return grid ? grid.offsetTop + parseFloat(getComputedStyle(grid).paddingTop || "0") : 0;
  };
  /** Page position of the recent row (the top of the page proper; the top bar is above it). */
  const pageTop = () => (recentRowRef.current ?? gridRef.current)?.offsetTop ?? 0;
  const visibleRowWidth = () => Math.max(0, (recentRowRef.current?.clientWidth ?? 0) - RECENT_PAD);

  const updateRange = useCallback(() => {
    const scroller = scrollerRef.current;
    const rowH = rowHRef.current;
    // Everything between where the page is drawn now (it may still be moving) and where it's going.
    if (scroller && gridRef.current) {
      const top = gridRowsTop();
      const drawn = pageRef.current ? where(pageRef.current).at : offsetY.current;
      const lo = Math.min(drawn, offsetY.current);
      const hi = Math.max(drawn, offsetY.current);
      const fr = focusedRow.current;
      const first = Math.max(0, Math.min(Math.floor((lo - top) / rowH) - BUFFER_ROWS, fr - BUFFER_ROWS));
      const last = Math.max(first, Math.ceil((hi + scroller.clientHeight - top) / rowH) + BUFFER_ROWS, fr + BUFFER_ROWS);
      setRange((r) => (r.first === first && r.last === last ? r : { first, last }));
    }
    if (recentRowRef.current) {
      const drawn = trackRef.current ? where(trackRef.current).at : offsetX.current;
      const lo = Math.min(drawn, offsetX.current);
      const hi = Math.max(drawn, offsetX.current);
      const fc = focusedRecent.current;
      const first = Math.max(0, Math.min(Math.floor(lo / RECENT_STEP) - BUFFER_COVERS, fc - BUFFER_COVERS));
      const last = Math.max(first, Math.ceil((hi + visibleRowWidth()) / RECENT_STEP) + BUFFER_COVERS, fc + BUFFER_COVERS);
      setHrange((r) => (r.first === first && r.last === last ? r : { first, last }));
    }
  }, []);

  // Building the covers that come into view waits until the move has started on screen.
  const rangeQueued = useRef(false);
  const queueRange = () => {
    if (rangeQueued.current) return;
    rangeQueued.current = true;
    afterPaint(rootRef.current?.ownerDocument.defaultView ?? window, () => {
      rangeQueued.current = false;
      updateRange();
    });
  };

  /**
   * Moving the page: a GPU layer (see slide.ts), so the browser draws the motion itself, smoothly,
   * even while Steam's UI is busy. Presses that come while it's moving carry on at the same speed.
   * `animate: false` jumps (arriving on Home, dragging with a finger).
   */
  const moveY = (y: number, animate = true) => {
    const scroller = scrollerRef.current;
    const page = pageRef.current;
    if (!scroller || !page) return;
    const max = Math.max(0, page.offsetHeight - scroller.clientHeight);
    const to = Math.round(Math.max(0, Math.min(y, max)));
    if (to === offsetY.current && animate) return;
    offsetY.current = to;
    slide(page, "y", to, { animate, rest: 520, moving: 300 });
    if (animate) queueRange();
    else updateRange();
  };
  const moveX = (x: number, animate = true) => {
    const track = trackRef.current;
    if (!track) return;
    const max = Math.max(0, track.scrollWidth - visibleRowWidth());
    const to = Math.round(Math.max(0, Math.min(x, max)));
    if (to === offsetX.current && animate) return;
    offsetX.current = to;
    slide(track, "x", to, { animate, rest: 400, moving: 280 });
    if (animate) queueRange();
    else updateRange();
  };

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return undefined;
    const measure = () => {
      setWidth(scroller.clientWidth || 1280);
      moveY(offsetY.current, false);
      updateRange();
    };
    measure();
    // The page never scrolls natively; if Steam's navigation or the browser tries to snap
    // something into view, undo it before it's drawn (focus handling moves the page smoothly).
    const lock = (e: Event) => {
      const el = e.target as HTMLElement;
      if (el === scroller || el === recentRowRef.current) {
        if (el.scrollTop) el.scrollTop = 0;
        if (el.scrollLeft) el.scrollLeft = 0;
      }
    };
    scroller.addEventListener("scroll", lock, { passive: true, capture: true });
    // Mouse wheel / trackpad.
    const onWheel = (e: WheelEvent) => {
      lastInput.current = Date.now();
      const k = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? scroller.clientHeight : 1;
      const inRow = recentRowRef.current?.contains(e.target as Node) && Math.abs(e.deltaX) > Math.abs(e.deltaY);
      if (inRow) moveX(offsetX.current + e.deltaX * k);
      else moveY(offsetY.current + e.deltaY * k);
    };
    scroller.addEventListener("wheel", onWheel, { passive: true });
    // Finger on the touchscreen: the page (or the recent row, sideways) follows it.
    let drag: { id: number; x: number; y: number; ox: number; oy: number; axis: "" | "x" | "y"; inRow: boolean } | null = null;
    let swallowClick = false;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: offsetX.current, oy: offsetY.current, axis: "", inRow: !!recentRowRef.current?.contains(e.target as Node) };
    };
    const onMovePtr = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.axis && Math.hypot(dx, dy) > 8) drag.axis = drag.inRow && Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (drag.axis === "y") moveY(drag.oy - dy, false);
      if (drag.axis === "x") moveX(drag.ox - dx, false);
    };
    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      swallowClick = !!drag.axis;
      drag = null;
    };
    const onClick = (e: MouseEvent) => {
      if (swallowClick) {
        e.stopPropagation();
        e.preventDefault();
        swallowClick = false;
      }
    };
    scroller.addEventListener("pointerdown", onDown, { passive: true });
    scroller.addEventListener("pointermove", onMovePtr, { passive: true });
    scroller.addEventListener("pointerup", onUp, { passive: true });
    scroller.addEventListener("pointercancel", onUp, { passive: true });
    scroller.addEventListener("click", onClick, true);
    const win = scroller.ownerDocument.defaultView ?? window;
    win.addEventListener("resize", measure);
    return () => {
      scroller.removeEventListener("scroll", lock, { capture: true } as any);
      scroller.removeEventListener("wheel", onWheel);
      scroller.removeEventListener("pointerdown", onDown);
      scroller.removeEventListener("pointermove", onMovePtr);
      scroller.removeEventListener("pointerup", onUp);
      scroller.removeEventListener("pointercancel", onUp);
      scroller.removeEventListener("click", onClick, true);
      win.removeEventListener("resize", measure);
    };
  }, [updateRange, settings.enabled]);

  useEffect(updateRange, [rows.length, recent.length, rowH, updateRange]);

  // Arriving on Home: the top bar starts just out of sight, and focus goes back to the game you
  // were on (or the most recent one).
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !settings.enabled) return;
    let spot = lastSpot;
    const inRecent = spot?.section === "recent" ? recent.findIndex((e) => e.key === spot!.key) : -1;
    const inLibrary = spot?.section === "grid" ? library.findIndex((e) => e.key === spot!.key) : -1;
    if (inRecent < 0 && inLibrary < 0) spot = recent[0] ? { section: "recent", key: recent[0].key } : library[0] ? { section: "grid", key: library[0].key } : null;
    if (spot?.section === "grid" && inLibrary >= 0) {
      const row = Math.floor(inLibrary / cols);
      focusedRow.current = row;
      moveY(Math.max(pageTop(), gridRowsTop() + row * rowH - Math.max(40, (scroller.clientHeight - (rowH - GRID_GAP)) / 2)), false);
    } else moveY(pageTop(), false);
    if (spot?.section === "recent" && inRecent > 0) {
      focusedRecent.current = inRecent;
      moveX(inRecent * RECENT_STEP - visibleRowWidth() / 3, false);
    }
    updateRange();
    if (spot) pendingFocus.current = tileKey(spot.section, spot.key);
    // Steam may hand focus to the first thing on the page (the top bar) as the page opens.
    const again = setTimeout(() => {
      const active = rootRef.current?.ownerDocument.activeElement;
      if (spot && (!active || !rootRef.current?.contains(active) || active.closest(".hs-topbar"))) {
        focusEl(tiles.current.get(tileKey(spot.section, spot.key)));
      }
    }, 350);
    return () => clearTimeout(again);
  }, [settings.enabled]);

  const setRef = useCallback((key: string, el: HTMLDivElement | null) => {
    if (el) tiles.current.set(key, el);
    else tiles.current.delete(key);
  }, []);

  // Top and bottom bars: out of the way until you go up to them.
  useEffect(() => {
    if (!settings.enabled || !settings.autoHideBars || !rootRef.current) return undefined;
    const b = new Bars(rootRef.current, () => moveY(0));
    bars.current = b;
    const t = setTimeout(() => {
      if (!rootRef.current?.ownerDocument.activeElement?.closest(".hs-topbar")) b.hide();
    }, 1500);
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

  /** Library: keep the focused row at the same height on screen, so each row move flows by one row. */
  const centreRow = (index: number) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const row = Math.floor(index / cols);
    const anchor = Math.max(40, (scroller.clientHeight - (rowH - GRID_GAP)) / 2);
    moveY(Math.max(pageTop(), gridRowsTop() + row * rowH - anchor));
  };

  const keepInRow = (el: HTMLElement) => {
    const margin = el.offsetWidth * 1.5;
    const left = el.offsetLeft;
    const right = left + el.offsetWidth;
    const span = visibleRowWidth();
    if (left - margin < offsetX.current) moveX(left - margin);
    else if (right + margin > offsetX.current + span) moveX(right + margin - span);
  };

  // The background follows the selection straight away. While you hold a direction it waits
  // until you stop, instead of flashing every game you pass (and loading all their art).
  const lastSelect = useRef(0);
  const selectTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(selectTimer.current), []);
  const select = (key: string, then: () => void) => {
    const win = rootRef.current?.ownerDocument.defaultView ?? window;
    const now = Date.now();
    const quick = now - lastSelect.current < 180;
    lastSelect.current = now;
    win.clearTimeout(selectTimer.current);
    const apply = () => {
      setSelectedKey(key);
      then();
    };
    if (quick) selectTimer.current = win.setTimeout(apply, 140);
    else afterPaint(win, apply);
  };

  const closeSearch = () => {
    if (searchOpenRef.current) setSearchOpen(false);
  };
  const onFocusTile = useStable((entry: Entry, section: Section, index: number) => {
    lastInput.current = Date.now();
    closeSearch();
    lastSpot = { section, key: entry.key };
    if (section === "recent") focusedRecent.current = index;
    else focusedRow.current = Math.floor(index / cols);
    // Move first: nothing else should hold up the start of the motion.
    const el = tiles.current.get(tileKey(section, entry.key));
    if (el) {
      if (section === "recent") {
        keepInRow(el);
        moveY(pageTop());
      } else {
        centreRow(index);
      }
    }
    bars.current?.hide();
    // Then the background, and the art for the games around it so it's ready when you get there.
    const win = rootRef.current?.ownerDocument.defaultView ?? window;
    const list = section === "recent" ? recentRef.current : libraryRef.current;
    const near = section === "recent" ? [-2, -1, 1, 2] : [-1, 1, -cols, cols, cols - 1, cols + 1];
    select(entry.key, () => near.forEach((d) => preloadHero(list[index + d]?.game, win)));
  });

  const openSeries = useCallback((entry: Entry, section: Section) => {
    setSheetGame(null);
    setSheet({ entry, from: tileKey(section, entry.key) });
  }, []);
  const closeSeries = useCallback(() => {
    setSheet((s) => {
      if (s) pendingFocus.current = s.from;
      return null;
    });
    setSheetGame(null);
  }, []);

  const onFocusTop = useStable(() => {
    lastInput.current = Date.now();
    closeSearch();
    bars.current?.show(false, true); // Steam's button hints; Home's own bar replaces Steam's top bar
    moveY(0);
  });
  const onFocusSearch = useStable(() => {
    lastInput.current = Date.now();
    setSearchOpen(true);
    bars.current?.show(false, true);
    moveY(0);
  });
  const onSearchChange = useStable((v: string) => {
    setQuery(v);
    setSearchOpen(true);
  });
  const focusFirstResult = useStable(() => focusKey("result:0"));
  const onBackToSearch = useStable(() => focusKey("top:search"));
  const onFocusResult = useStable((g: Game | null) => {
    lastInput.current = Date.now();
    setSearchOpen(true);
    bars.current?.show(false, true);
    if (g) setSearchGame(g);
  });

  const focusKey = (key: string | undefined) => (key ? focusEl(tiles.current.get(key)) : undefined);
  // Holding a direction can outrun the covers built around the screen: build the one you're
  // moving to first, then focus it as soon as it exists.
  const focusRecent = (idx: number) => {
    focusedRecent.current = idx;
    const key = tileKey("recent", recent[idx].key);
    if (tiles.current.has(key)) return focusKey(key);
    pendingFocus.current = key;
    setHrange((r) => ({ first: Math.min(r.first, Math.max(0, idx - BUFFER_COVERS)), last: Math.max(r.last, idx + BUFFER_COVERS) }));
  };
  const focusLibrary = (idx: number) => {
    const key = tileKey("grid", library[idx].key);
    const row = Math.floor(idx / cols);
    focusedRow.current = row;
    if (tiles.current.has(key)) return focusKey(key);
    pendingFocus.current = key;
    setRange((r) => ({ first: Math.min(r.first, Math.max(0, row - BUFFER_ROWS)), last: Math.max(r.last, row + BUFFER_ROWS) }));
  };
  const els = (keys: string[]) => keys.map((k) => tiles.current.get(k)).filter((x): x is HTMLDivElement => !!x);
  const topEls = () => els(TOP_ITEMS.map((t) => `top:${t.id}`));
  const visibleRecentEls = () => {
    const box = recentRowRef.current?.getBoundingClientRect();
    const all = els(recent.map((e) => tileKey("recent", e.key)));
    const shown = box ? all.filter((el) => {
      const b = el.getBoundingClientRect();
      return b.right > box.left && b.left < box.right;
    }) : all;
    return shown.length ? shown : all;
  };
  const firstLibraryRowEls = () => els((rows[0] ?? []).map((e) => tileKey("grid", e.key)));

  // The D-pad is handled here rather than left to Steam's row navigation.
  //  Top bar: left/right along it; down to the recent row (or the library).
  //  Recent row: left/right along it (it keeps going to the right); up to the top bar; down to the library.
  //  Library: left/right box to box (wrapping onto the row above/below); up/down keep the column;
  //  up from its top row goes back to the recent row.
  const onTopMove = useStable(
    (i: number, dir: number, e: Event) => {
      if (dir === DIR_UP) return; // let Steam take you up into its own top bar
      e.preventDefault();
      e.stopPropagation();
      const from = tiles.current.get(`top:${TOP_ITEMS[i].id}`);
      if (dir === DIR_LEFT && i > 0) focusKey(`top:${TOP_ITEMS[i - 1].id}`);
      else if (dir === DIR_RIGHT && i + 1 < TOP_ITEMS.length) focusKey(`top:${TOP_ITEMS[i + 1].id}`);
      else if (dir === DIR_DOWN && TOP_ITEMS[i].id === "search" && showResultsRef.current) focusFirstResult();
      else if (dir === DIR_DOWN) focusEl(nearestByX(from, recent.length ? visibleRecentEls() : firstLibraryRowEls()));
    },
  );

  const onMove = useStable(
    (section: Section, i: number, dir: number, e: Event) => {
      lastInput.current = Date.now();
      e.preventDefault();
      e.stopPropagation();
      const from = tiles.current.get(tileKey(section, (section === "recent" ? recent : library)[i]?.key ?? ""));

      if (section === "recent") {
        if (dir === DIR_LEFT && i > 0) focusRecent(i - 1);
        else if (dir === DIR_RIGHT && i + 1 < recent.length) focusRecent(i + 1);
        else if (dir === DIR_DOWN && library.length) focusEl(nearestByX(from, firstLibraryRowEls()));
        else if (dir === DIR_UP) focusEl(nearestByX(from, topEls()));
        return;
      }

      const row = Math.floor(i / cols);
      let target: number | null = null;
      if (dir === DIR_LEFT) target = i - 1;
      else if (dir === DIR_RIGHT) target = i + 1;
      else if (dir === DIR_DOWN) target = row + 1 < rows.length ? Math.min(i + cols, library.length - 1) : null;
      else if (dir === DIR_UP) {
        if (row === 0) {
          focusEl(nearestByX(from, recent.length ? visibleRecentEls() : topEls()));
          return;
        }
        target = i - cols;
      }
      if (target != null && target >= 0 && target < library.length) focusLibrary(target);
    },
  );

  const hide = useStable(
    (g: Game, section: Section) => {
      const list = section === "recent" ? recent : library;
      const i = list.findIndex((x) => x.key === String(g.appid));
      const next = list[i + 1] ?? list[i - 1] ?? null;
      pendingFocus.current = next ? tileKey(section, next.key) : null;
      setSelectedKey(next?.key ?? null);
      hideFromHome(g.appid);
      try {
        toaster.toast({ title: "Hidden from Home", body: `${g.name} is still in your Library.` });
      } catch {
        /* toasts are a nicety */
      }
    },
  );

  // Put focus where it was asked for (after hiding a game, or when arriving) once that box exists.
  useEffect(() => {
    const key = pendingFocus.current;
    if (key == null) return;
    const el = tiles.current.get(key);
    if (!el) return;
    pendingFocus.current = null;
    focusEl(el);
  }, [recent, library, range, hrange, sheet]);

  // The open series as it is now: a game taken out shows straight away; if the series is gone, close.
  const sheetEntry = sheet ? library.find((e) => e.key === sheet.entry.key && e.group) ?? null : null;
  useEffect(() => {
    if (sheet && !sheetEntry) closeSeries();
  }, [sheet, sheetEntry]);

  if (!settings.enabled) return <>{stock ?? null}</>;

  const first = Math.min(range.first, Math.max(0, rows.length - 1));
  const last = Math.min(range.last, rows.length - 1);
  const rFirst = Math.min(hrange.first, Math.max(0, recent.length - 1));
  const rLast = Math.min(hrange.last, recent.length - 1);
  // Where Steam should put focus when Home opens (only matters then, so it doesn't follow every move).
  if (!preferredRef.current)
    preferredRef.current = lastSpot ? tileKey(lastSpot.section, lastSpot.key) : recent[0] ? tileKey("recent", recent[0].key) : library[0] ? tileKey("grid", library[0].key) : "";
  const preferredKey = preferredRef.current;

  return (
    <div className={`hs-root${idle ? " hs-idle" : ""}`} ref={rootRef}>
      <style>{CSS}</style>
      {settings.backdrop && <Backdrop game={background} blur={settings.blur} dim={settings.dim} />}
      <div className="hs-scroller" ref={scrollerRef}>
        <div className="hs-shift" style={{ transform: `translate(${shift.x}px, ${shift.y}px)` }}>
        <div className="hs-page" ref={pageRef}>
          <Focusable className="hs-topbar" flow-children="row">
            {TOP_ITEMS.map((item, i) =>
              item.id === "search" ? (
                <SearchBox
                  key={item.id}
                  index={i}
                  value={query}
                  onChange={onSearchChange}
                  setRef={setRef}
                  onFocusSearch={onFocusSearch}
                  onTopMove={onTopMove}
                  onSubmit={focusFirstResult}
                />
              ) : (
                <TopButton key={item.id} item={item} index={i} setRef={setRef} onFocusTop={onFocusTop} onTopMove={onTopMove} />
              ),
            )}
            <Status showTemps={settings.showTemps} fahrenheit={settings.fahrenheit} />
          </Focusable>
          {recent.length > 0 && (
            <>
              <Focusable className="hs-recent" flow-children="row" ref={recentRowRef}>
                <div className="hs-recent-track" ref={trackRef}>
                {rFirst > 0 && <div style={{ flex: `0 0 ${rFirst * RECENT_STEP - 18}px` }} />}
                {recent.slice(rFirst, rLast + 1).map((e, k) => (
                  <Tile
                    key={e.key}
                    entry={e}
                    section="recent"
                    index={rFirst + k}
                    preferred={tileKey("recent", e.key) === preferredKey}
                    setRef={setRef}
                    onFocusTile={onFocusTile}
                    onHide={hide}
                    onMove={onMove}
                    onOpenSeries={openSeries}
                  />
                ))}
                {rLast < recent.length - 1 && <div style={{ flex: `0 0 ${(recent.length - 1 - rLast) * RECENT_STEP - 18}px` }} />}
                <div className="hs-recent-end" />
                </div>
              </Focusable>
              <div className="hs-divider" />
            </>
          )}
          <div className="hs-grid" ref={gridRef} style={{ ["--hs-cols" as any]: cols }}>
            {first > 0 && <div style={{ height: first * rowH }} />}
            {rows.slice(first, last + 1).map((line, k) => (
              <GridRow
                key={first + k}
                line={line}
                row={first + k}
                cols={cols}
                preferredKey={line.some((e) => tileKey("grid", e.key) === preferredKey) ? preferredKey : ""}
                setRef={setRef}
                onFocusTile={onFocusTile}
                onHide={hide}
                onMove={onMove}
                onOpenSeries={openSeries}
              />
            ))}
            {last < rows.length - 1 && <div style={{ height: (rows.length - 1 - last) * rowH }} />}
          </div>
        </div>
        </div>
      </div>
      {showResults && <SearchResults games={results} query={query} setRef={setRef} onBack={onBackToSearch} onFocusGame={onFocusResult} />}
      {sheetEntry && <SeriesSheet key={sheetEntry.key} entry={sheetEntry} onClose={closeSeries} onFocusGame={setSheetGame} />}
    </div>
  );
}

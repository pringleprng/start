const manifest = {"name":"Home Shelf"};
const API_VERSION = 2;
const internalAPIConnection = window.__DECKY_SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED_deckyLoaderAPIInit;
if (!internalAPIConnection) {
    throw new Error('[@decky/api]: Failed to connect to the loader as as the loader API was not initialized. This is likely a bug in Decky Loader.');
}
let api;
try {
    api = internalAPIConnection.connect(API_VERSION, manifest.name);
}
catch {
    api = internalAPIConnection.connect(1, manifest.name);
    console.warn(`[@decky/api] Requested API version ${API_VERSION} but the running loader only supports version 1. Some features may not work.`);
}
if (api._version != API_VERSION) {
    console.warn(`[@decky/api] Requested API version ${API_VERSION} but the running loader only supports version ${api._version}. Some features may not work.`);
}
const callable = api.callable;
const routerHook = api.routerHook;
const toaster = api.toaster;
const definePlugin = (fn) => {
    return (...args) => {
        return fn(...args);
    };
};

var DefaultContext = {
  color: undefined,
  size: undefined,
  className: undefined,
  style: undefined,
  attr: undefined
};
var IconContext = SP_REACT.createContext && /*#__PURE__*/SP_REACT.createContext(DefaultContext);

var _excluded = ["attr", "size", "title"];
function _objectWithoutProperties(e, t) { if (null == e) return {}; var o, r, i = _objectWithoutPropertiesLoose(e, t); if (Object.getOwnPropertySymbols) { var n = Object.getOwnPropertySymbols(e); for (r = 0; r < n.length; r++) o = n[r], -1 === t.indexOf(o) && {}.propertyIsEnumerable.call(e, o) && (i[o] = e[o]); } return i; }
function _objectWithoutPropertiesLoose(r, e) { if (null == r) return {}; var t = {}; for (var n in r) if ({}.hasOwnProperty.call(r, n)) { if (-1 !== e.indexOf(n)) continue; t[n] = r[n]; } return t; }
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
function ownKeys(e, r) { var t = Object.keys(e); if (Object.getOwnPropertySymbols) { var o = Object.getOwnPropertySymbols(e); r && (o = o.filter(function (r) { return Object.getOwnPropertyDescriptor(e, r).enumerable; })), t.push.apply(t, o); } return t; }
function _objectSpread(e) { for (var r = 1; r < arguments.length; r++) { var t = null != arguments[r] ? arguments[r] : {}; r % 2 ? ownKeys(Object(t), true).forEach(function (r) { _defineProperty(e, r, t[r]); }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(e, Object.getOwnPropertyDescriptors(t)) : ownKeys(Object(t)).forEach(function (r) { Object.defineProperty(e, r, Object.getOwnPropertyDescriptor(t, r)); }); } return e; }
function _defineProperty(e, r, t) { return (r = _toPropertyKey(r)) in e ? Object.defineProperty(e, r, { value: t, enumerable: true, configurable: true, writable: true }) : e[r] = t, e; }
function _toPropertyKey(t) { var i = _toPrimitive(t, "string"); return "symbol" == typeof i ? i : i + ""; }
function _toPrimitive(t, r) { if ("object" != typeof t || !t) return t; var e = t[Symbol.toPrimitive]; if (void 0 !== e) { var i = e.call(t, r); if ("object" != typeof i) return i; throw new TypeError("@@toPrimitive must return a primitive value."); } return ("string" === r ? String : Number)(t); }
function Tree2Element(tree) {
  return tree && tree.map((node, i) => /*#__PURE__*/SP_REACT.createElement(node.tag, _objectSpread({
    key: i
  }, node.attr), Tree2Element(node.child)));
}
function GenIcon(data) {
  return props => /*#__PURE__*/SP_REACT.createElement(IconBase, _extends({
    attr: _objectSpread({}, data.attr)
  }, props), Tree2Element(data.child));
}
function IconBase(props) {
  var elem = conf => {
    var attr = props.attr,
      size = props.size,
      title = props.title,
      svgProps = _objectWithoutProperties(props, _excluded);
    var computedSize = size || conf.size || "1em";
    var className;
    if (conf.className) className = conf.className;
    if (props.className) className = (className ? className + " " : "") + props.className;
    return /*#__PURE__*/SP_REACT.createElement("svg", _extends({
      stroke: "currentColor",
      fill: "currentColor",
      strokeWidth: "0"
    }, conf.attr, attr, svgProps, {
      className: className,
      style: _objectSpread(_objectSpread({
        color: props.color || conf.color
      }, conf.style), props.style),
      height: computedSize,
      width: computedSize,
      xmlns: "http://www.w3.org/2000/svg"
    }), title && /*#__PURE__*/SP_REACT.createElement("title", null, title), props.children);
  };
  return IconContext !== undefined ? /*#__PURE__*/SP_REACT.createElement(IconContext.Consumer, null, conf => elem(conf)) : elem(DefaultContext);
}

// THIS FILE IS AUTO GENERATED
function MdViewCarousel (props) {
  return GenIcon({"attr":{"viewBox":"0 0 24 24"},"child":[{"tag":"path","attr":{"fill":"none","d":"M0 0h24v24H0z"},"child":[]},{"tag":"path","attr":{"d":"M2 7h4v10H2zm5 12h10V5H7zM18 7h4v10h-4z"},"child":[]}]})(props);
}

/**
 * An <img> that walks down a list of candidate URLs until one loads, then fades in.
 * Shows `fallback` when none of them load.
 */
function Art({ urls, className, fallback }) {
    const key = urls.join("|");
    const [state, setState] = SP_REACT.useState({ key, i: 0, loaded: false });
    SP_REACT.useEffect(() => {
        setState((s) => (s.key === key ? s : { key, i: 0, loaded: false }));
    }, [key]);
    const { i, loaded } = state.key === key ? state : { i: 0, loaded: false };
    if (i >= urls.length)
        return SP_JSX.jsx(SP_JSX.Fragment, { children: fallback ?? null });
    return (SP_JSX.jsx("img", { className: `${className ?? ""} hs-img${loaded ? " hs-img-loaded" : ""}`, src: urls[i], alt: "", draggable: false, onLoad: (e) => {
            // A 1x1 "missing" placeholder counts as missing.
            const img = e.currentTarget;
            if (img.naturalWidth <= 1 && img.naturalHeight <= 1)
                setState({ key, i: i + 1, loaded: false });
            else
                setState({ key, i, loaded: true });
        }, onError: () => setState({ key, i: i + 1, loaded: false }) }, urls[i]));
}

const APP_TYPE_GAME = 1;
const APP_TYPE_SHORTCUT = 1073741824; // non-Steam games added to Steam
const store = () => window.appStore;
function allApps() {
    const s = store();
    try {
        const apps = s?.allApps;
        if (Array.isArray(apps) && apps.length)
            return apps;
    }
    catch {
        /* fall through */
    }
    try {
        if (s?.m_mapApps?.values)
            return Array.from(s.m_mapApps.values());
    }
    catch {
        /* fall through */
    }
    return [];
}
const lastPlayedOf = (a) => Math.max(a.rt_last_time_played ?? 0, a.rt_last_time_locally_played ?? 0);
function toGame(a) {
    const isShortcut = a.app_type === APP_TYPE_SHORTCUT;
    return {
        appid: a.appid,
        name: a.display_name || `App ${a.appid}`,
        lastPlayed: lastPlayedOf(a),
        minutes: a.minutes_playtime_forever ?? 0,
        isShortcut,
        installed: isShortcut || a.local_per_client_data?.installed !== false,
        overview: a,
    };
}
/** Games you've played, newest first. Games hidden from Home are left out unless asked for. */
function getRecentGames(settings, opts = {}) {
    const hidden = new Set(settings.hidden);
    return allApps()
        .filter((a) => a &&
        (a.app_type === APP_TYPE_GAME || (settings.includeNonSteam && a.app_type === APP_TYPE_SHORTCUT)) &&
        a.visible_in_game_list !== false && // respects Steam's own "Hide this game"
        lastPlayedOf(a) > 0 &&
        (opts.includeHidden || !hidden.has(a.appid)))
        .sort((a, b) => lastPlayedOf(b) - lastPlayedOf(a))
        .slice(0, opts.limit ?? settings.maxGames)
        .map(toGame);
}
function getGame(appid) {
    try {
        const a = store()?.GetAppOverviewByAppID?.(appid);
        return a ? toGame(a) : null;
    }
    catch {
        return null;
    }
}
const STEAM_CDN = "https://cdn.cloudflare.steamstatic.com/steam/apps";
/**
 * Every place the artwork might be, best first. Steam's own lookups come first, so custom
 * artwork (e.g. from SteamGridDB) wins; the image element walks down the list until one loads.
 */
function artUrls(game, kind) {
    const s = store();
    const urls = [];
    const add = (v) => {
        if (typeof v === "string" && v)
            urls.push(v);
        else if (Array.isArray(v))
            v.forEach(add);
    };
    const fromStore = (method, ...args) => {
        try {
            const fn = s?.[method];
            if (typeof fn === "function")
                add(fn.call(s, game.overview, ...args));
        }
        catch {
            /* method missing in this Steam build */
        }
    };
    const id = game.appid;
    const local = (shortcutFile, steamFile) => {
        if (game.isShortcut) {
            add(`/customimages/${id}${shortcutFile}.png`);
            add(`/customimages/${id}${shortcutFile}.jpg`);
        }
        else {
            add(`/assets/${id}/${steamFile}`);
            add(`${STEAM_CDN}/${id}/${steamFile}`);
        }
    };
    switch (kind) {
        case "portrait":
            fromStore("GetCustomVerticalCapsuleURLs");
            fromStore("GetVerticalCapsuleURLForApp");
            fromStore("GetCachedVerticalCapsuleURL");
            local("p", "library_600x900_2x.jpg");
            if (!game.isShortcut)
                add(`${STEAM_CDN}/${id}/library_600x900.jpg`);
            break;
        case "hero":
            fromStore("GetCustomHeroImageURLs");
            local("_hero", "library_hero.jpg");
            break;
        case "logo":
            fromStore("GetCustomLogoImageURLs");
            local("_logo", "logo.png");
            break;
        case "landscape":
            fromStore("GetCustomLandcapeImageURLs"); // sic: Steam's own spelling
            local("", "header.jpg");
            break;
    }
    return Array.from(new Set(urls));
}
let lastOpen = 0;
function openGame(game) {
    const now = Date.now();
    if (now - lastOpen < 600)
        return; // A press and click can both arrive for one tap
    lastOpen = now;
    DFL.Navigation.Navigate(`/library/app/${game.appid}`);
}
function playGame(game) {
    const run = window.SteamClient?.Apps?.RunGame;
    if (!game.installed || typeof run !== "function") {
        openGame(game); // Steam's game page offers Install / Play
        return;
    }
    let gameId = String(game.appid);
    try {
        gameId = game.overview.GetGameID?.() ?? gameId;
    }
    catch {
        /* keep appid */
    }
    run(gameId, "", -1, 100);
}
function timeAgo(unixSeconds) {
    if (!unixSeconds)
        return "Never played";
    const then = new Date(unixSeconds * 1000);
    const now = new Date();
    const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((startOfDay(now) - startOfDay(then)) / 86400000);
    if (days <= 0) {
        const mins = Math.max(0, Math.round((now.getTime() - then.getTime()) / 60000));
        if (mins < 2)
            return "Played just now";
        if (mins < 60)
            return `Played ${mins} minutes ago`;
        const hrs = Math.round(mins / 60);
        return `Played ${hrs} hour${hrs === 1 ? "" : "s"} ago`;
    }
    if (days === 1)
        return "Played yesterday";
    if (days < 7)
        return `Played ${days} days ago`;
    if (days < 28) {
        const weeks = Math.round(days / 7);
        return `Played ${weeks} week${weeks === 1 ? "" : "s"} ago`;
    }
    return `Last played ${then.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: then.getFullYear() === now.getFullYear() ? undefined : "numeric",
    })}`;
}
function playtime(minutes) {
    if (!minutes)
        return null;
    if (minutes < 60)
        return `${minutes} min played`;
    const hrs = minutes / 60;
    return `${hrs < 10 ? hrs.toFixed(1) : Math.round(hrs).toLocaleString()} hrs played`;
}

const DEFAULTS = {
    enabled: true,
    hidden: [],
    maxGames: 20,
    tileSize: 1,
    includeNonSteam: true,
    followFocus: true,
    blur: 0,
    dim: 15,
    showStockHome: false,
};
const loadFromBackend = callable("get_settings");
const saveToBackend = callable("save_settings");
const clamp = (v, min, max, fallback) => typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
const bool = (v, fallback) => (typeof v === "boolean" ? v : fallback);
function normalize(raw) {
    const s = raw ?? {};
    const hidden = Array.isArray(s.hidden)
        ? Array.from(new Set(s.hidden.filter((id) => typeof id === "number" && Number.isFinite(id))))
        : [];
    return {
        enabled: bool(s.enabled, DEFAULTS.enabled),
        hidden,
        maxGames: clamp(s.maxGames, 3, 60, DEFAULTS.maxGames),
        tileSize: clamp(s.tileSize, 0, 2, DEFAULTS.tileSize),
        includeNonSteam: bool(s.includeNonSteam, DEFAULTS.includeNonSteam),
        followFocus: bool(s.followFocus, DEFAULTS.followFocus),
        blur: clamp(s.blur, 0, 30, DEFAULTS.blur),
        dim: clamp(s.dim, 0, 90, DEFAULTS.dim),
        showStockHome: bool(s.showStockHome, DEFAULTS.showStockHome),
    };
}
let current = { ...DEFAULTS };
const listeners = new Set();
let saveTimer;
function emit() {
    listeners.forEach((l) => l(current));
}
function persist() {
    clearTimeout(saveTimer);
    // Sliders fire on every step; write once they settle.
    saveTimer = setTimeout(() => {
        saveToBackend(current).catch((e) => console.error("[Home Shelf] save failed", e));
    }, 400);
}
async function initSettings() {
    try {
        current = normalize(await loadFromBackend());
    }
    catch (e) {
        console.error("[Home Shelf] could not load settings, using defaults", e);
    }
    emit();
}
function flushSettings() {
    if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = undefined;
        saveToBackend(current).catch(() => { });
    }
}
function updateSettings(patch) {
    current = normalize({ ...current, ...patch });
    emit();
    persist();
}
function hideFromHome(appid) {
    if (!current.hidden.includes(appid))
        updateSettings({ hidden: [...current.hidden, appid] });
}
function showOnHome(appid) {
    updateSettings({ hidden: current.hidden.filter((id) => id !== appid) });
}
function useSettings() {
    const [s, setS] = SP_REACT.useState(current);
    SP_REACT.useEffect(() => {
        listeners.add(setS);
        setS(current);
        return () => {
            listeners.delete(setS);
        };
    }, []);
    return s;
}

// Everything is scoped under .hs-root so nothing leaks into the rest of Steam.
const CSS = `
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

const TILE_SIZES = [
    { w: 150, h: 225 },
    { w: 190, h: 285 },
    { w: 228, h: 342 },
];
function showGameMenu(game, target, onHide) {
    DFL.showContextMenu(SP_JSX.jsxs(DFL.Menu, { label: game.name, cancelText: "Cancel", children: [SP_JSX.jsx(DFL.MenuItem, { onSelected: () => playGame(game), children: game.installed ? "Play" : "Install" }), SP_JSX.jsx(DFL.MenuItem, { onSelected: () => openGame(game), children: "Game page" }), SP_JSX.jsx(DFL.MenuItem, { tone: "destructive", onSelected: () => onHide(game), children: "Hide from Home (finished)" })] }), target);
}
/** Crossfading full-screen artwork of a game: its hero image, or its cover blown up if it has none. */
function Backdrop({ game, blur, dim }) {
    const [layers, setLayers] = SP_REACT.useState(game ? [{ game, n: 0 }] : []);
    const counter = SP_REACT.useRef(0);
    SP_REACT.useEffect(() => {
        if (!game)
            return undefined;
        // Wait a moment so flicking through the shelf doesn't load every hero on the way.
        const t = setTimeout(() => {
            setLayers((prev) => prev[prev.length - 1]?.game.appid === game.appid
                ? prev
                : [...prev.slice(-1), { game, n: ++counter.current }]);
        }, 140);
        return () => clearTimeout(t);
    }, [game?.appid]);
    return (SP_JSX.jsxs("div", { className: "hs-backdrop", style: { ["--hs-blur"]: `${blur}px` }, children: [layers.map(({ game: g, n }) => (SP_JSX.jsx("div", { className: "hs-layer", children: SP_JSX.jsx(Art, { urls: artUrls(g, "hero"), className: "hs-hero", fallback: SP_JSX.jsx(Art, { urls: artUrls(g, "portrait"), className: "hs-hero hs-hero-from-cover", fallback: SP_JSX.jsx("div", { className: "hs-hero-none" }) }) }) }, n))), SP_JSX.jsx("div", { className: "hs-shade" }), SP_JSX.jsx("div", { className: "hs-dim", style: { opacity: dim / 100 } })] }));
}
function Tile({ game, size, selected, setRef, onFocusTile, onHide, }) {
    const el = SP_REACT.useRef(null);
    const ref = SP_REACT.useCallback((node) => {
        el.current = node;
        setRef(game.appid, node);
    }, [game.appid]);
    const menu = () => showGameMenu(game, el.current ?? undefined, onHide);
    return (SP_JSX.jsxs(DFL.Focusable, { ref: ref, className: `hs-tile${selected ? " hs-selected" : ""}`, focusClassName: "hs-focused", noFocusRing: true, style: { width: size.w, height: size.h }, onActivate: () => openGame(game), onClick: () => openGame(game), onOKActionDescription: "Game page", onSecondaryButton: () => onHide(game), onSecondaryActionDescription: "Hide from Home", onOptionsButton: menu, onOptionsActionDescription: "Options", onMenuButton: menu, onMenuActionDescription: "Options", onFocus: () => onFocusTile(game), onGamepadFocus: () => onFocusTile(game), onContextMenu: (e) => {
            e.preventDefault();
            menu();
        }, children: [SP_JSX.jsx(Art, { urls: artUrls(game, "portrait"), className: "hs-tile-art", fallback: SP_JSX.jsx("div", { className: "hs-tile-fallback", children: SP_JSX.jsx("span", { children: game.name }) }) }), SP_JSX.jsx("div", { className: "hs-tile-name", children: game.name })] }));
}
function ActionButton({ children, onActivate, primary }) {
    // A press and a tap can both report for one press: act once.
    const last = SP_REACT.useRef(0);
    const fire = () => {
        const now = Date.now();
        if (now - last.current < 600)
            return;
        last.current = now;
        onActivate();
    };
    return (SP_JSX.jsx(DFL.Focusable, { className: `hs-btn${primary ? " hs-btn-primary" : ""}`, focusClassName: "hs-focused", noFocusRing: true, onActivate: fire, onClick: fire, children: children }));
}
/** Replaces the top of Steam's Home page. `stock` is Steam's own Home, shown underneath when enabled. */
function HomeShelf({ stock }) {
    const settings = useSettings();
    const [tick, setTick] = SP_REACT.useState(0);
    const [selectedId, setSelectedId] = SP_REACT.useState(null);
    const [lastHidden, setLastHidden] = SP_REACT.useState(null);
    const tiles = SP_REACT.useRef(new Map());
    const rowRef = SP_REACT.useRef(null);
    const scrollerRef = SP_REACT.useRef(null);
    const topRef = SP_REACT.useRef(null);
    const pendingFocus = SP_REACT.useRef(null);
    // Pick up a game you just closed without needing to leave Home.
    SP_REACT.useEffect(() => {
        const id = setInterval(() => setTick((t) => t + 1), 15000);
        return () => clearInterval(id);
    }, []);
    const games = SP_REACT.useMemo(() => getRecentGames(settings), [settings, tick]);
    const selected = games.find((g) => g.appid === selectedId) ?? games[0] ?? null;
    const background = settings.followFocus ? selected : games[0] ?? null;
    const size = TILE_SIZES[settings.tileSize] ?? TILE_SIZES[1];
    const setRef = SP_REACT.useCallback((appid, el) => {
        if (el)
            tiles.current.set(appid, el);
        else
            tiles.current.delete(appid);
    }, []);
    const keepInView = (el) => {
        const row = rowRef.current;
        if (!row)
            return;
        const margin = el.offsetWidth * 0.75;
        const left = el.offsetLeft;
        const right = left + el.offsetWidth;
        if (left - margin < row.scrollLeft) {
            row.scrollTo({ left: Math.max(0, left - margin), behavior: "smooth" });
        }
        else if (right + margin > row.scrollLeft + row.clientWidth) {
            row.scrollTo({ left: right + margin - row.clientWidth, behavior: "smooth" });
        }
    };
    const onFocusTile = SP_REACT.useCallback((g) => {
        setSelectedId(g.appid);
        const el = tiles.current.get(g.appid);
        if (el)
            keepInView(el);
        scrollerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    }, []);
    const hide = SP_REACT.useCallback((g) => {
        const i = games.findIndex((x) => x.appid === g.appid);
        const next = games[i + 1] ?? games[i - 1] ?? null;
        pendingFocus.current = next?.appid ?? null;
        setSelectedId(next?.appid ?? null);
        setLastHidden(g);
        hideFromHome(g.appid);
        try {
            toaster.toast({ title: "Hidden from Home", body: `${g.name} is still in your Library.` });
        }
        catch {
            /* toasts are a nicety */
        }
    }, [games]);
    const undo = () => {
        if (!lastHidden)
            return;
        showOnHome(lastHidden.appid);
        pendingFocus.current = lastHidden.appid;
        setSelectedId(lastHidden.appid);
        setLastHidden(null);
    };
    // After hiding (or undoing), put focus back on a game instead of losing it.
    SP_REACT.useEffect(() => {
        if (pendingFocus.current == null)
            return;
        const el = tiles.current.get(pendingFocus.current);
        pendingFocus.current = null;
        el?.focus();
    }, [games]);
    // Steam's own Home below the shelf: scroll whatever gets focus there into view.
    const onFocusCapture = (e) => {
        const target = e.target;
        if (topRef.current?.contains(target))
            return;
        const box = scrollerRef.current?.getBoundingClientRect();
        const r = target.getBoundingClientRect();
        if (box && (r.top < box.top + 60 || r.bottom > box.bottom - 60)) {
            target.scrollIntoView({ block: "center", behavior: "smooth" });
        }
    };
    if (!settings.enabled)
        return SP_JSX.jsx(SP_JSX.Fragment, { children: stock ?? null });
    const hiddenCount = settings.hidden.length;
    const time = selected ? playtime(selected.minutes) : null;
    return (SP_JSX.jsxs("div", { className: "hs-root", children: [SP_JSX.jsx("style", { children: CSS }), SP_JSX.jsx(Backdrop, { game: background, blur: settings.blur, dim: settings.dim }), SP_JSX.jsxs("div", { className: "hs-scroller", ref: scrollerRef, onFocusCapture: onFocusCapture, children: [SP_JSX.jsxs("div", { className: "hs-top", ref: topRef, children: [SP_JSX.jsxs("div", { className: "hs-heading", children: [SP_JSX.jsx("span", { children: "Recently played" }), hiddenCount > 0 && (SP_JSX.jsxs("span", { className: "hs-heading-note", children: [hiddenCount, " finished game", hiddenCount === 1 ? "" : "s", " hidden"] }))] }), games.length > 0 ? (SP_JSX.jsxs(DFL.Focusable, { className: "hs-row", "flow-children": "right", ref: rowRef, style: { height: size.h + 44 }, children: [games.map((g) => (SP_JSX.jsx(Tile, { game: g, size: size, selected: selected?.appid === g.appid, setRef: setRef, onFocusTile: onFocusTile, onHide: hide }, g.appid))), SP_JSX.jsx("div", { className: "hs-row-end" })] })) : (SP_JSX.jsxs("div", { className: "hs-empty", style: { height: size.h + 44 }, children: [SP_JSX.jsx("div", { className: "hs-empty-title", children: hiddenCount > 0 ? "Everything you've played is hidden from Home" : "Nothing played yet" }), SP_JSX.jsx("div", { children: hiddenCount > 0
                                            ? "Bring games back from Quick Access (⋯) › Home Shelf."
                                            : "Games you play show up here, newest first." })] })), selected && (SP_JSX.jsxs("div", { className: "hs-details", children: [SP_JSX.jsx("div", { className: "hs-logo-box", children: SP_JSX.jsx(Art, { urls: artUrls(selected, "logo"), className: "hs-logo", fallback: SP_JSX.jsx("div", { className: "hs-title", children: selected.name }) }) }, selected.appid), SP_JSX.jsxs("div", { className: "hs-meta", children: [SP_JSX.jsx("span", { children: timeAgo(selected.lastPlayed) }), time && SP_JSX.jsx("span", { className: "hs-sep", children: time }), selected.isShortcut && SP_JSX.jsx("span", { className: "hs-chip", children: "Non-Steam" }), !selected.installed && SP_JSX.jsx("span", { className: "hs-chip", children: "Not installed" })] }), SP_JSX.jsxs(DFL.Focusable, { className: "hs-actions", "flow-children": "right", children: [SP_JSX.jsx(ActionButton, { primary: true, onActivate: () => playGame(selected), children: selected.installed ? "▶  Play" : "Install" }), SP_JSX.jsx(ActionButton, { onActivate: () => openGame(selected), children: "Game page" }), SP_JSX.jsx(ActionButton, { onActivate: () => hide(selected), children: "Hide from Home" }), lastHidden && (SP_JSX.jsxs(ActionButton, { onActivate: undo, children: ["Undo hide: ", lastHidden.name] }))] })] }))] }), settings.showStockHome && stock ? SP_JSX.jsx("div", { className: "hs-stock", children: stock }) : null] })] }));
}

const note = { fontSize: 12, lineHeight: 1.4, color: "#9aa4b1", padding: "2px 0 6px" };
/** The Quick Access (⋯) panel: settings, and the list of games hidden from Home. */
function Panel() {
    const s = useSettings();
    const hidden = SP_REACT.useMemo(() => s.hidden
        .map((appid) => ({ appid, game: getGame(appid) }))
        .sort((a, b) => (a.game?.name ?? "").localeCompare(b.game?.name ?? "")), [s.hidden]);
    const recent = SP_REACT.useMemo(() => getRecentGames(s, { limit: 12 }), [s]);
    return (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsxs(DFL.PanelSection, { title: "Home", children: [SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "Home Shelf", description: "Your games, last played first, over the game's own art.", checked: s.enabled, onChange: (enabled) => updateSettings({ enabled }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.SliderField, { label: "Games on the shelf", value: s.maxGames, min: 5, max: 40, step: 1, showValue: true, onChange: (maxGames) => updateSettings({ maxGames }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.SliderField, { label: "Cover size", value: s.tileSize, min: 0, max: 2, step: 1, notchCount: 3, notchLabels: [
                                { notchIndex: 0, label: "Small", value: 0 },
                                { notchIndex: 1, label: "Medium", value: 1 },
                                { notchIndex: 2, label: "Large", value: 2 },
                            ], notchTicksVisible: true, onChange: (v) => updateSettings({ tileSize: v }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "Include non-Steam games", checked: s.includeNonSteam, onChange: (includeNonSteam) => updateSettings({ includeNonSteam }) }) })] }), SP_JSX.jsxs(DFL.PanelSection, { title: "Background", children: [SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "Follow the selected game", description: "Off: always the game you played last.", checked: s.followFocus, onChange: (followFocus) => updateSettings({ followFocus }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.SliderField, { label: "Blur", value: s.blur, min: 0, max: 30, step: 1, showValue: true, valueSuffix: "px", onChange: (blur) => updateSettings({ blur }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.SliderField, { label: "Darken", value: s.dim, min: 0, max: 90, step: 5, showValue: true, valueSuffix: "%", onChange: (dim) => updateSettings({ dim }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "Keep Steam's Home below", description: "Adds Steam's own Home sections under the shelf. Steam's Recent Games row there doesn't know about hidden games.", checked: s.showStockHome, onChange: (showStockHome) => updateSettings({ showStockHome }) }) })] }), SP_JSX.jsx(DFL.PanelSection, { title: `Hidden from Home (${hidden.length})`, children: hidden.length === 0 ? (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx("div", { style: note, children: "Nothing hidden. On Home, press X on a game you've finished (or \u2630 \u203A Hide from Home). It stays in your Library." }) })) : (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx("div", { style: note, children: "Hidden only from Home. They're still in your Library and collections." }) }), hidden.map(({ appid, game }) => (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ButtonItem, { layout: "below", label: game?.name ?? `App ${appid}`, description: game ? timeAgo(game.lastPlayed) : "No longer in your library", onClick: () => showOnHome(appid), children: "Show on Home again" }) }, appid))), hidden.length > 1 && (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ButtonItem, { layout: "below", onClick: () => updateSettings({ hidden: [] }), children: "Show all on Home again" }) }))] })) }), SP_JSX.jsx(DFL.PanelSection, { title: "On Home now", children: recent.length === 0 ? (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx("div", { style: note, children: "No played games to show." }) })) : (recent.map((g) => (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ButtonItem, { layout: "below", label: g.name, description: timeAgo(g.lastPlayed), onClick: () => hideFromHome(g.appid), children: "Hide from Home" }) }, g.appid)))) })] }));
}

const HOME_ROUTE = "/library/home";
/** If anything in Home Shelf throws, fall back to Steam's own Home instead of a blank page. */
class SafeHome extends SP_REACT.Component {
    constructor() {
        super(...arguments);
        this.state = { failed: false };
    }
    static getDerivedStateFromError() {
        return { failed: true };
    }
    componentDidCatch(error) {
        console.error("[Home Shelf] crashed, showing Steam's Home instead", error);
    }
    render() {
        return this.state.failed ? this.props.stock : this.props.children;
    }
}
const withShelf = (stock) => (SP_JSX.jsx(SafeHome, { stock: stock, children: SP_JSX.jsx(HomeShelf, { stock: stock }) }));
var index = definePlugin(() => {
    initSettings();
    const patch = routerHook.addPatch(HOME_ROUTE, (props) => {
        const child = props?.children;
        if (!child)
            return props;
        if (typeof child.type === "function") {
            // Decky hands us a fresh wrapper every render; wrap what Steam's Home renders.
            DFL.afterPatch(child, "type", (_args, ret) => withShelf(ret));
        }
        else {
            props.children = withShelf(child);
        }
        return props;
    });
    return {
        name: "Home Shelf",
        titleView: SP_JSX.jsx("div", { className: DFL.staticClasses.Title, children: "Home Shelf" }),
        content: SP_JSX.jsx(Panel, {}),
        icon: SP_JSX.jsx(MdViewCarousel, {}),
        onDismount() {
            flushSettings();
            routerHook.removePatch(HOME_ROUTE, patch);
        },
    };
});

export { index as default };
//# sourceMappingURL=index.js.map

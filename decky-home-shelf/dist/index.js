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
function MdStorefront (props) {
  return GenIcon({"attr":{"viewBox":"0 0 24 24"},"child":[{"tag":"path","attr":{"fill":"none","d":"M0 0h24v24H0z"},"child":[]},{"tag":"path","attr":{"d":"m21.9 8.89-1.05-4.37c-.22-.9-1-1.52-1.91-1.52H5.05c-.9 0-1.69.63-1.9 1.52L2.1 8.89c-.24 1.02-.02 2.06.62 2.88.08.11.19.19.28.29V19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-6.94c.09-.09.2-.18.28-.28.64-.82.87-1.87.62-2.89m-2.99-3.9 1.05 4.37c.1.42.01.84-.25 1.17-.14.18-.44.47-.94.47-.61 0-1.14-.49-1.21-1.14L16.98 5zM13 5h1.96l.54 4.52c.05.39-.07.78-.33 1.07-.22.26-.54.41-.95.41-.67 0-1.22-.59-1.22-1.31zM8.49 9.52 9.04 5H11v4.69c0 .72-.55 1.31-1.29 1.31-.34 0-.65-.15-.89-.41a1.42 1.42 0 0 1-.33-1.07m-4.45-.16L5.05 5h1.97l-.58 4.86c-.08.65-.6 1.14-1.21 1.14-.49 0-.8-.29-.93-.47-.27-.32-.36-.75-.26-1.17M5 19v-6.03c.08.01.15.03.23.03.87 0 1.66-.36 2.24-.95.6.6 1.4.95 2.31.95.87 0 1.65-.36 2.23-.93.59.57 1.39.93 2.29.93.84 0 1.64-.35 2.24-.95.58.59 1.37.95 2.24.95.08 0 .15-.02.23-.03V19z"},"child":[]}]})(props);
}function MdPeople (props) {
  return GenIcon({"attr":{"viewBox":"0 0 24 24"},"child":[{"tag":"path","attr":{"fill":"none","d":"M0 0h24v24H0z"},"child":[]},{"tag":"path","attr":{"d":"M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3m-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3m0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5m8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5"},"child":[]}]})(props);
}function MdNotifications (props) {
  return GenIcon({"attr":{"viewBox":"0 0 24 24"},"child":[{"tag":"path","attr":{"d":"M12 22c1.1 0 2-.9 2-2h-4a2 2 0 0 0 2 2m6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1z"},"child":[]}]})(props);
}function MdMoreHoriz (props) {
  return GenIcon({"attr":{"viewBox":"0 0 24 24"},"child":[{"tag":"path","attr":{"fill":"none","d":"M0 0h24v24H0z"},"child":[]},{"tag":"path","attr":{"d":"M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2m12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2m-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2"},"child":[]}]})(props);
}function MdPhotoLibrary (props) {
  return GenIcon({"attr":{"viewBox":"0 0 24 24"},"child":[{"tag":"path","attr":{"fill":"none","d":"M0 0h24v24H0z"},"child":[]},{"tag":"path","attr":{"d":"M22 16V4c0-1.1-.9-2-2-2H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2m-11-4 2.03 2.71L16 11l4 5H8zM2 6v14c0 1.1.9 2 2 2h14v-2H4V6z"},"child":[]}]})(props);
}function MdDownload (props) {
  return GenIcon({"attr":{"viewBox":"0 0 24 24"},"child":[{"tag":"path","attr":{"fill":"none","d":"M0 0h24v24H0z"},"child":[]},{"tag":"path","attr":{"d":"M5 20h14v-2H5zM19 9h-4V3H9v6H5l7 7z"},"child":[]}]})(props);
}function MdVideoLibrary (props) {
  return GenIcon({"attr":{"viewBox":"0 0 24 24"},"child":[{"tag":"path","attr":{"fill":"none","d":"M0 0h24v24H0z"},"child":[]},{"tag":"path","attr":{"d":"M4 6H2v14c0 1.1.9 2 2 2h14v-2H4zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m-8 12.5v-9l6 4.5z"},"child":[]}]})(props);
}function MdViewCarousel (props) {
  return GenIcon({"attr":{"viewBox":"0 0 24 24"},"child":[{"tag":"path","attr":{"fill":"none","d":"M0 0h24v24H0z"},"child":[]},{"tag":"path","attr":{"d":"M2 7h4v10H2zm5 12h10V5H7zM18 7h4v10h-4z"},"child":[]}]})(props);
}function MdSettings (props) {
  return GenIcon({"attr":{"viewBox":"0 0 24 24"},"child":[{"tag":"path","attr":{"fill":"none","d":"M0 0h24v24H0z"},"child":[]},{"tag":"path","attr":{"d":"M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6"},"child":[]}]})(props);
}function MdSearch (props) {
  return GenIcon({"attr":{"viewBox":"0 0 24 24"},"child":[{"tag":"path","attr":{"fill":"none","d":"M0 0h24v24H0z"},"child":[]},{"tag":"path","attr":{"d":"M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14"},"child":[]}]})(props);
}function MdAccountCircle (props) {
  return GenIcon({"attr":{"viewBox":"0 0 24 24"},"child":[{"tag":"path","attr":{"fill":"none","d":"M0 0h24v24H0z"},"child":[]},{"tag":"path","attr":{"d":"M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2m0 4c1.93 0 3.5 1.57 3.5 3.5S13.93 13 12 13s-3.5-1.57-3.5-3.5S10.07 6 12 6m0 14c-2.03 0-4.43-.82-6.14-2.88a9.95 9.95 0 0 1 12.28 0C16.43 19.18 14.03 20 12 20"},"child":[]}]})(props);
}

/**
 * An <img> that walks down a list of candidate URLs until one loads, then fades in.
 * Shows `fallback` when none of them load.
 */
function Art({ urls, className, fallback, lazy, }) {
    const key = urls.join("|");
    const [state, setState] = SP_REACT.useState({ key, i: 0, loaded: false });
    SP_REACT.useEffect(() => {
        setState((s) => (s.key === key ? s : { key, i: 0, loaded: false }));
    }, [key]);
    const { i, loaded } = state.key === key ? state : { i: 0, loaded: false };
    if (i >= urls.length)
        return SP_JSX.jsx(SP_JSX.Fragment, { children: fallback ?? null });
    return (SP_JSX.jsx("img", { className: `${className ?? ""} hs-img${loaded ? " hs-img-loaded" : ""}`, src: urls[i], alt: "", draggable: false, loading: lazy ? "lazy" : undefined, decoding: "async", onLoad: (e) => {
            // A 1x1 "missing" placeholder counts as missing.
            const img = e.currentTarget;
            if (img.naturalWidth <= 1 && img.naturalHeight <= 1)
                setState({ key, i: i + 1, loaded: false });
            else
                setState({ key, i, loaded: true });
        }, onError: () => setState({ key, i: i + 1, loaded: false }) }, urls[i]));
}

/** True for a CSS class module: a plain object whose values are all class-name strings. */
const isClassModule = (m) => {
    if (!m || typeof m !== "object" || m.__esModule || m === window)
        return false;
    const keys = Object.keys(m);
    if (!keys.length || (keys.length === 1 && m.version) || (keys.length > 1000 && m.AboutSettings))
        return false;
    return keys.every((k) => !Object.getOwnPropertyDescriptor(m, k)?.get && typeof m[k] === "string");
};
const matches = (filter, m) => {
    try {
        return !!filter(m);
    }
    catch {
        return false;
    }
};
/**
 * Steam's own module list, read directly. Decky's class list is a snapshot taken when Decky
 * starts; any part of Steam's UI that loads later (or a Decky version that maps a module
 * differently) is missing from it. Reading Steam's modules again finds those.
 */
let steamRequire;
const live = [];
const seen = new Set();
let lastScan = 0;
function steamModules() {
    // One look per theme rebuild is plenty.
    if (Date.now() - lastScan < 1000)
        return live;
    lastScan = Date.now();
    try {
        if (!steamRequire) {
            const chunks = window.webpackChunksteamui;
            // Webpack runs a pushed chunk's callback with its internal require function.
            chunks?.push?.([[Symbol("home-shelf")], {}, (r) => (steamRequire = r)]);
        }
        const ids = steamRequire?.m ? Object.keys(steamRequire.m) : [];
        if (ids.length === seen.size)
            return live;
        for (const id of ids) {
            if (seen.has(id))
                continue;
            seen.add(id);
            try {
                const mod = steamRequire(id);
                for (const m of [mod, mod?.default])
                    if (isClassModule(m))
                        live.push(m);
            }
            catch {
                /* a module's side effect failed; it isn't a class list */
            }
        }
    }
    catch {
        /* not webpack Steam */
    }
    return live;
}
/** Finds a Steam class module by the classes it's known to contain. */
const findMod = (filter) => {
    try {
        const m = DFL.findClassModule(filter);
        if (m)
            return m;
    }
    catch {
        /* fall through */
    }
    return steamModules().find((m) => matches(filter, m));
};
/** Decky's named class map when it has one, otherwise the module that matches `filter`. */
const pick = (named, filter) => named && typeof named === "object" && Object.keys(named).length ? named : findMod(filter);
/** ".a.b" selector for a class map entry (entries can hold several space-separated classes). */
const cls = (mod, key) => {
    const v = mod?.[key];
    if (typeof v !== "string" || !v.trim())
        return undefined;
    const esc = (s) => (globalThis.CSS?.escape ? globalThis.CSS.escape(s) : s);
    return v
        .trim()
        .split(/\s+/)
        .map((c) => "." + esc(c))
        .join("");
};
/** Selector template: S`${a}${b}.gpfocus` gives undefined if any class is missing. */
const S = (strings, ...parts) => parts.some((p) => !p) ? undefined : strings.reduce((acc, s, i) => acc + s + (parts[i] ?? ""), "");

/**
 * Slides Steam's top bar (clock, battery, search) and bottom bar (button hints) out of the way
 * while Home Shelf is on screen, and back in when asked. Everything is undone on dispose().
 *
 * Both bars are found by Steam's own class names; as a fallback, by what they look like: the
 * full-width strips touching the top and bottom edges of the window. If neither works, the bar
 * is simply left alone.
 */
class Bars {
    /** `onTopEdge`: a finger or mouse at the top edge (Home shows its own top bar instead of Steam's). */
    constructor(root, onTopEdge) {
        this.root = root;
        this.onTopEdge = onTopEdge;
        this.tagged = new Set();
        this.topHidden = false;
        this.bottomHidden = false;
        // Steam's own class names for the bars, looked up once.
        this.footerSel = cls(pick(DFL.footerClasses, (m) => m.QuickAccessFooter), "BasicFooter");
        this.headerSel = (() => {
            const header = findMod((m) => m.Header && m.InQuickAccess);
            const top = cls(header, "Header");
            const inQam = cls(header, "InQuickAccess");
            return top && inQam ? `${top}:not(${inQam})` : undefined;
        })();
        // Focus anywhere outside the grid (the bars themselves, Quick Access, the main menu, a
        // context menu) brings the bars back, so their button hints are there when you need them.
        // The grid hides them again when a box gets focus.
        this.onFocusIn = (e) => {
            const t = e.target;
            if (t && !this.root.contains(t))
                this.show();
        };
        // Mouse or finger at the bottom edge brings back the button hints; at the top edge, Home's
        // own top bar (or Steam's, if Home doesn't have one).
        this.onPointer = (e) => {
            const h = this.win.innerHeight;
            if (e.clientY <= 44 || e.clientY >= h - 44) {
                clearTimeout(this.edgeTimer);
                const atTop = e.clientY <= 44;
                if (atTop && this.onTopEdge)
                    this.onTopEdge();
                this.show(atTop && !this.onTopEdge, true);
            }
            else if (!this.topHidden || !this.bottomHidden) {
                clearTimeout(this.edgeTimer);
                this.edgeTimer = setTimeout(() => this.hide(), 1200);
            }
        };
        // Decky runs plugin code in another window; Steam's UI is the one this element lives in.
        this.doc = root.ownerDocument;
        this.win = this.doc.defaultView ?? window;
        this.style = this.doc.createElement("style");
        this.style.textContent = `
      [data-hs-bar] { transition: transform .28s ease, opacity .28s ease !important; }
      html.hs-top-hidden [data-hs-bar="top"] { transform: translateY(-110%) !important; opacity: 0 !important; pointer-events: none !important; }
      html.hs-bottom-hidden [data-hs-bar="bottom"] { transform: translateY(110%) !important; opacity: 0 !important; pointer-events: none !important; }
    `;
        this.doc.head.appendChild(this.style);
        this.tag();
        // Steam re-creates parts of its UI now and then; keep the tags on.
        this.rescan = setInterval(() => this.tag(), 2500);
        this.doc.addEventListener("focusin", this.onFocusIn, true);
        this.doc.addEventListener("pointermove", this.onPointer, true);
        this.doc.addEventListener("pointerdown", this.onPointer, true);
    }
    strip(edge) {
        const w = this.win.innerWidth;
        const h = this.win.innerHeight;
        const y = edge === "top" ? 14 : h - 14;
        for (const fx of [0.97, 0.9, 0.8, 0.6, 0.4]) {
            // Everything stacked at that point, not just the top one: an overlay (Quick Access,
            // a dimmer) may be lying over the bar.
            for (const hit of this.doc.elementsFromPoint(w * fx, y)) {
                let el = hit;
                while (el && el !== this.doc.body && el !== this.doc.documentElement) {
                    if (this.root.contains(el))
                        break;
                    const r = el.getBoundingClientRect();
                    const touches = edge === "top" ? r.top <= 2 : r.bottom >= h - 2;
                    if (touches && r.width >= w * 0.9 && r.height >= 24 && r.height <= 120)
                        return el;
                    el = el.parentElement;
                }
            }
        }
        return null;
    }
    mark(el, which) {
        if (!el || this.root.contains(el))
            return;
        el.setAttribute("data-hs-bar", which);
        this.tagged.add(el);
    }
    tag() {
        // Only look while a bar is showing; hidden ones can't be hit-tested.
        if (!this.topHidden)
            this.mark(this.strip("top"), "top");
        if (!this.bottomHidden)
            this.mark(this.strip("bottom"), "bottom");
        if (this.footerSel)
            this.doc.querySelectorAll(this.footerSel).forEach((el) => this.mark(el, "bottom"));
        // The top bar; the same component also heads Quick Access, which must be left alone.
        if (this.headerSel)
            this.doc.querySelectorAll(this.headerSel).forEach((el) => this.mark(el, "top"));
    }
    apply() {
        const html = this.doc.documentElement.classList;
        html.toggle("hs-top-hidden", this.topHidden);
        html.toggle("hs-bottom-hidden", this.bottomHidden);
    }
    /** Bring back Steam's bars: both by default, or just the bottom one (button hints). */
    show(top = true, bottom = true) {
        if (top)
            this.topHidden = false;
        if (bottom)
            this.bottomHidden = false;
        this.apply();
    }
    hide() {
        if (this.topHidden && this.bottomHidden)
            return; // already out of the way: nothing to do on each move
        this.tag();
        this.topHidden = true;
        this.bottomHidden = true;
        this.apply();
    }
    dispose() {
        clearInterval(this.rescan);
        clearTimeout(this.edgeTimer);
        this.doc.removeEventListener("focusin", this.onFocusIn, true);
        this.doc.removeEventListener("pointermove", this.onPointer, true);
        this.doc.removeEventListener("pointerdown", this.onPointer, true);
        this.doc.documentElement.classList.remove("hs-top-hidden", "hs-bottom-hidden");
        this.tagged.forEach((el) => el.removeAttribute("data-hs-bar"));
        this.tagged.clear();
        this.style.remove();
    }
}

const getSeries = callable("get_series");
const lookupSeries = callable("lookup_series");
let known = new Map();
let version = 0;
const listeners$1 = new Set();
const asked = new Set();
let waiting = new Set();
let timer;
const strings = (v) => (Array.isArray(v) ? v.filter((s) => typeof s === "string" && !!s) : []);
function take(answer) {
    if (!answer)
        return;
    const next = new Map(known);
    for (const [k, v] of Object.entries(answer)) {
        if (Array.isArray(v))
            next.set(Number(k), { series: strings(v), steam: [] });
        else if (v && typeof v === "object")
            next.set(Number(k), { series: strings(v.series), steam: strings(v.steam) });
    }
    known = next;
    version++;
    listeners$1.forEach((l) => l(version));
}
async function initSeries() {
    try {
        take(await getSeries());
    }
    catch (e) {
        console.error("[Home Shelf] could not read the series cache", e);
    }
}
/** Ask Wikidata (via the backend) about games we don't know yet; batched, once per session each. */
function wantSeries(appids) {
    for (const id of appids)
        if (!known.has(id) && !asked.has(id))
            waiting.add(id);
    if (!waiting.size)
        return;
    clearTimeout(timer);
    timer = setTimeout(async () => {
        const ids = [...waiting];
        waiting = new Set();
        ids.forEach((id) => asked.add(id));
        try {
            take(await lookupSeries(ids));
        }
        catch (e) {
            console.error("[Home Shelf] series lookup failed", e);
        }
    }, 1500);
}
/** Re-render when new series answers arrive. */
function useSeriesVersion() {
    const [v, setV] = SP_REACT.useState(version);
    SP_REACT.useEffect(() => {
        listeners$1.add(setV);
        setV(version);
        return () => {
            listeners$1.delete(setV);
        };
    }, []);
    return v;
}
const wikidataSeries = (appid) => known.get(appid)?.series ?? [];
/** Steam's franchise for a game: from Steam's store (via the backend), or the Steam client. */
function steamFranchises(appid) {
    const out = [...(known.get(appid)?.steam ?? [])];
    try {
        const assoc = window.appDetailsStore?.GetAssociations?.(appid);
        for (const f of assoc?.rgFranchises ?? [])
            if (typeof f?.strName === "string" && f.strName && !out.includes(f.strName))
                out.push(f.strName);
    }
    catch {
        /* not loaded */
    }
    return out;
}
const EDITION = /\s*[-–—:]?\s*\b(game of the year( edition)?|goty( edition)?|definitive edition|complete edition|remastered|remaster(ed)? edition|pixel remaster|enhanced edition|deluxe edition|ultimate edition|anniversary edition|director'?s cut|special edition|gold edition|hd remaster|hd)\s*$/i;
/**
 * The series part of a title, and whether the title itself says it's part of one:
 * "FINAL FANTASY IV" -> "FINAL FANTASY" (numbered), "DARK SOULS: REMASTERED" -> "DARK SOULS"
 * (the base game itself), "Warhammer 40,000: Darktide" -> "Warhammer 40,000" (neither).
 */
function titleParts(name) {
    let s = name.replace(/[™®©]/g, "").trim();
    for (let i = 0; i < 2; i++)
        s = s.replace(EDITION, "").trim();
    s = s.replace(/\s*\((19|20)\d\d\)\s*$/, "");
    const whole = s;
    const head = s.split(/\s*[:–—]\s+|\s+-\s+/)[0];
    const base = head.replace(/\s+(\d+|[IVXLC]+)$/, "").trim(); // sequel number; capital roman numerals only
    return { base, numbered: base !== head, exact: whole === base };
}
/** Comparable form of a series name: "FINAL FANTASY", "Final Fantasy (series)" -> "final fantasy". */
function seriesKey(name) {
    return name
        .toLowerCase()
        .replace(/[™®©]/g, "")
        .replace(/\((video game )?(series|franchise)\)/g, "")
        .replace(/\b(video game series|series|franchise)\b/g, "")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
}
/** "FINAL FANTASY" -> "Final Fantasy" for names that are all capitals. */
const niceName = (name) => name === name.toUpperCase() && /[A-Z]/.test(name) ? name.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()) : name;

const APP_TYPE_GAME = 1;
const APP_TYPE_SHORTCUT = 1073741824; // non-Steam games added to Steam
const store = () => window.appStore;
const STEAMID64_BASE = 76561197960265728n;
/** Your own Steam account ID (the short form), or null if Steam hasn't said yet. */
function myAccountId() {
    try {
        const sid = window.App?.m_CurrentUser?.strSteamID;
        return sid ? Number(BigInt(sid) - STEAMID64_BASE) : null;
    }
    catch {
        return null;
    }
}
/** The family member a game is borrowed from (Steam Families / Family Sharing), or null if it's yours. */
function lenderOf(a) {
    const owner = a.owner_account_id;
    if (!owner)
        return null;
    const me = myAccountId();
    if (me != null)
        return owner !== me ? owner : null;
    try {
        return a.BIsBorrowed?.() ? owner : null;
    }
    catch {
        return null;
    }
}
/** A Steam account's display name, from the friends list. */
function accountName(accountId) {
    const fs = window.friendStore;
    const name = (p) => p?.display_name || p?.persona?.m_strPlayerName || p?.m_persona?.m_strPlayerName || null;
    for (const get of [
        () => fs?.m_FriendsUIFriendStore?.GetPlayer?.(accountId),
        () => fs?.GetFriendState?.(accountId),
        () => fs?.m_mapPlayerCache?.get?.(accountId),
    ]) {
        try {
            const n = name(get());
            if (n)
                return n;
        }
        catch {
            /* try the next */
        }
    }
    return null;
}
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
        purchased: a.rt_purchased_time ?? 0,
        lender: lenderOf(a),
        released: a.rt_original_release_date || a.rt_steam_release_date || 0,
        minutes: a.minutes_playtime_forever ?? 0,
        isShortcut,
        installed: isShortcut || a.local_per_client_data?.installed !== false,
        overview: a,
    };
}
const sortName = (a) => (a.sort_as || a.display_name || "").toLowerCase();
const byName = (a, b) => sortName(a).localeCompare(sortName(b));
const isGame = (a, settings) => a && (a.app_type === APP_TYPE_GAME || (settings.includeNonSteam && a.app_type === APP_TYPE_SHORTCUT)) && a.visible_in_game_list !== false; // respects Steam's own "Hide this game"
/**
 * Games (and non-Steam games, if wanted) in the library, minus Steam-hidden ones, ones hidden
 * from Home, and ones borrowed from family accounts you've hidden.
 */
function libraryGames(settings, includeHidden = false) {
    const hidden = new Set(settings.hidden);
    const lenders = new Set(settings.hiddenLenders);
    return allApps().filter((a) => {
        if (!isGame(a, settings))
            return false;
        if (includeHidden)
            return true;
        if (hidden.has(a.appid))
            return false;
        const lender = lenders.size ? lenderOf(a) : null;
        return !(lender != null && lenders.has(lender));
    });
}
/** Family members who share their library with you, with how many of their games you can see. */
function getFamilyAccounts(settings) {
    const me = myAccountId();
    const counts = new Map();
    try {
        for (const id of store()?.sharedLibraryAccountIds ?? [])
            if (typeof id === "number" && id !== me)
                counts.set(id, 0);
    }
    catch {
        /* older Steam */
    }
    for (const a of allApps()) {
        if (!isGame(a, settings))
            continue;
        const lender = lenderOf(a);
        if (lender != null)
            counts.set(lender, (counts.get(lender) ?? 0) + 1);
    }
    return Array.from(counts, ([accountId, games]) => ({
        accountId,
        games,
        name: accountName(accountId) ?? `Family member ${accountId}`,
    })).sort((x, y) => x.name.localeCompare(y.name));
}
/** Every game you've played, newest first (or just the first `limit`). */
function getRecent(settings, opts = {}) {
    return libraryGames(settings, opts.includeHidden)
        .filter((a) => lastPlayedOf(a) > 0)
        .sort((a, b) => lastPlayedOf(b) - lastPlayedOf(a))
        .slice(0, opts.limit ?? Infinity)
        .map(toGame);
}
/** Every game in the library, most recently bought first; ones without a purchase date (non-Steam) last, A-Z. */
function getLibrary(settings, opts = {}) {
    const games = libraryGames(settings, opts.includeHidden);
    const bought = games.filter((a) => (a.rt_purchased_time ?? 0) > 0);
    const other = games.filter((a) => !((a.rt_purchased_time ?? 0) > 0));
    bought.sort((a, b) => (b.rt_purchased_time ?? 0) - (a.rt_purchased_time ?? 0) || byName(a, b));
    other.sort(byName);
    return bought.concat(other).map(toGame);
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
/** Straight to the game's page in your Library (where you launch it). */
function openGame(game) {
    const now = Date.now();
    if (now - lastOpen < 600)
        return; // A press and click can both arrive for one tap
    lastOpen = now;
    DFL.Navigation.Navigate(`/library/app/${game.appid}`);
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
function getCollections() {
    try {
        const list = window.collectionStore?.userCollections ?? [];
        return list
            .map((c) => {
            const ids = c?.apps instanceof Set ? c.apps : new Set(c?.m_rgApps ?? (c?.allApps ?? []).map((a) => a?.appid));
            return { id: String(c?.id ?? c?.m_strId ?? ""), name: String(c?.displayName ?? c?.m_strName ?? ""), appids: ids };
        })
            .filter((c) => c.id && c.name)
            .sort((a, b) => a.name.localeCompare(b.name));
    }
    catch {
        return [];
    }
}
/** A name made comparable: lower case, no accents or ™, punctuation as spaces. */
const plain = (s) => s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[™®©]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
/**
 * Whether a game's own name says it's part of a series: "Halo" in "Halo: Reach", "Final Fantasy"
 * in "FINAL FANTASY VII". A publisher's franchise that isn't in the name ("Kagura Games") isn't.
 */
function nameCarries(gameName, series) {
    const s = seriesKey(series).replace(/^the /, "");
    if (s.length < 2)
        return false;
    return ` ${plain(gameName).replace(/^the /, "")} `.includes(` ${s} `);
}
/**
 * Which series each game belongs to, among `games`. Each game's possible series, most precise
 * first: Wikidata's series, Steam's franchise, then its title (only when one of the games with that
 * title is numbered or is the base game itself). A game joins the most precise one that it shares
 * with at least one other game. Games you took out of their series, and non-Steam games' store
 * data, are left out.
 *
 * To keep unrelated games apart: a Steam franchise only counts when the game's own name carries
 * it (publishers often use "franchise" for everything they sell, "Kagura Games" and the like), and
 * a game that Wikidata puts in a series never falls back to a broader Steam franchise (two
 * different Tom Clancy's series don't become one "Tom Clancy's" cover).
 */
function seriesOf(games, skip = new Set(), ungrouped = new Set()) {
    const pool = games.filter((g) => !ungrouped.has(g.appid));
    const names = new Map();
    const sources = new Map();
    const note = (k, n, source) => {
        if (!names.has(k))
            names.set(k, niceName(n));
        if (!sources.has(k))
            sources.set(k, source);
    };
    // Title groups: only real series (a numbered game or the base game itself among them).
    const titles = new Map();
    const titleStrong = new Map();
    for (const g of pool) {
        const t = titleParts(g.name);
        const k = seriesKey(t.base);
        if (k.length < 3)
            continue;
        titles.set(g.appid, { key: k, name: t.base });
        titleStrong.set(k, (titleStrong.get(k) ?? false) || t.numbered || t.exact);
    }
    const cands = new Map();
    const members = new Map();
    for (const g of pool) {
        const keys = [];
        const add = (n, source) => {
            const k = seriesKey(n);
            if (!k || keys.includes(k))
                return;
            keys.push(k);
            note(k, n, source);
        };
        if (!g.isShortcut) {
            const wd = wikidataSeries(g.appid);
            wd.forEach((n) => add(n, "wikidata"));
            if (!wd.length)
                steamFranchises(g.appid).filter((n) => nameCarries(g.name, n)).forEach((n) => add(n, "steam"));
        }
        const t = titles.get(g.appid);
        if (t && titleStrong.get(t.key))
            add(t.name, "title");
        cands.set(g.appid, keys);
        for (const k of keys) {
            if (!members.has(k))
                members.set(k, new Set());
            members.get(k).add(g.appid);
        }
    }
    // Most precise shared series first; then make sure nobody is left alone in one.
    const of = new Map();
    for (const g of pool) {
        // If the most precise series is one you split, the game stays on its own (it doesn't fall
        // back into something broader).
        const k = (cands.get(g.appid) ?? []).find((c) => members.get(c).size >= 2);
        if (k && !skip.has(k))
            of.set(g.appid, k);
    }
    for (let pass = 0; pass < 2; pass++) {
        const sizes = new Map();
        for (const k of of.values())
            sizes.set(k, (sizes.get(k) ?? 0) + 1);
        for (const [id, k] of of) {
            if ((sizes.get(k) ?? 0) >= 2)
                continue;
            of.delete(id);
            const other = (cands.get(id) ?? []).find((c) => c !== k && !skip.has(c) && (sizes.get(c) ?? 0) >= 1);
            if (other)
                of.set(id, other);
        }
    }
    const sizes = new Map();
    for (const k of of.values())
        sizes.set(k, (sizes.get(k) ?? 0) + 1);
    for (const [id, k] of of)
        if ((sizes.get(k) ?? 0) < 2)
            of.delete(id);
    return { of, names, sources };
}
/** Series found in the library (for Quick Access), biggest first, with where each was found. */
function detectSeries(settings) {
    // Games already in one of your keyword groups aren't part of a series cover.
    const inKeyword = keywordHome(getLibrary(settings), settings);
    const { of, names, sources } = seriesOf(getLibrary(settings).filter((g) => !inKeyword.has(g.appid)), new Set(), new Set(settings.ungrouped));
    const counts = new Map();
    for (const k of of.values())
        counts.set(k, (counts.get(k) ?? 0) + 1);
    return Array.from(counts, ([key, games]) => ({ key, games, name: names.get(key) ?? key, source: sources.get(key) ?? "title" })).sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));
}
/** Scripts written without spaces between words: there, a keyword is found anywhere in the name. */
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;
/** What identifies a keyword group: "Futanari", "futanari" and "FUTANARI" are the same group. */
const keywordId = (word) => plain(word.replace(/\*+\s*$/, "")) + (/\*\s*$/.test(word) ? "*" : "");
/**
 * Matches names with `word` in them as a whole word: "futanari" finds "Futanari Lovers",
 * "FUTANARI ISLAND 2", "Futanari's Day" and "FutanariQuest", but "run" doesn't find "Ruin Runner"
 * and "art" doesn't find "Smart". A plain plural counts ("futanaris"). Ending the word with *
 * matches the start of words instead ("futa*" finds "Futanari"). Case and accents don't matter.
 */
function keywordMatcher(word) {
    const id = keywordId(word);
    const prefix = id.endsWith("*");
    const w = prefix ? id.slice(0, -1) : id;
    if (!w)
        return () => false;
    if (NO_SPACES.test(w)) {
        const bare = w.replace(/ /g, "");
        return (name) => plain(name).replace(/ /g, "").includes(bare);
    }
    const pattern = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(^| )${pattern}${prefix ? "" : "(s|es)?( |$)"}`);
    // Also try the name with joined-up words split apart: "FutanariQuest" -> "Futanari Quest".
    return (name) => re.test(plain(name)) || re.test(plain(name.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")));
}
/** Which keyword group each game goes in (the first of your words its name has). */
function keywordHome(games, settings) {
    const home = new Map();
    if (!settings.keywordGroups.length)
        return home;
    const ungrouped = new Set(settings.ungrouped);
    const matchers = settings.keywordGroups.map((w) => [w, keywordMatcher(w)]);
    for (const g of games) {
        if (ungrouped.has(g.appid))
            continue;
        const hit = matchers.find(([, m]) => m(g.name));
        if (hit)
            home.set(g.appid, hit[0]);
    }
    return home;
}
/** How many library games each of your keywords finds (for Quick Access). */
function keywordCounts(settings) {
    const counts = new Map(settings.keywordGroups.map((w) => [w, 0]));
    for (const w of keywordHome(getLibrary(settings), settings).values())
        counts.set(w, (counts.get(w) ?? 0) + 1);
    return counts;
}
const STOP_WORDS = new Set("the and for with from game games edition remastered remaster definitive deluxe complete ultimate collection bundle pack simulator vol volume part chapter episode season of in on to an a".split(" "));
/**
 * Words in a game's name worth grouping by ("Futanari" in "Futanari Lovers 2"), with how many
 * library games have each, most first. Only words two or more games share.
 */
function wordsToGroupBy(name, settings) {
    const lib = getLibrary(settings, { includeHidden: true });
    const seen = new Set();
    const out = [];
    for (const raw of name.replace(/[™®©]/g, "").replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2").split(/[^\p{L}\p{N}']+/u)) {
        const word = raw.replace(/^'+|'+$/g, "");
        const key = plain(word);
        if (key.length < 3 || STOP_WORDS.has(key) || /^\d+$/.test(key) || /^[ivxlc]+$/.test(key) || seen.has(key))
            continue;
        seen.add(key);
        const m = keywordMatcher(key);
        const games = lib.filter((g) => m(g.name)).length;
        if (games >= 2)
            out.push({ word: niceName(word), games });
    }
    return out.sort((a, b) => b.games - a.games).slice(0, 8);
}
/**
 * Games whose names match what you typed, best first: names that start with it, then ones with a
 * word that starts with it, then the rest; most recently played first among equals.
 */
function searchGames(query, games, limit = 48) {
    const q = plain(query);
    if (!q)
        return [];
    const words = q.split(" ");
    const scored = [];
    for (const g of games) {
        const n = plain(g.name);
        if (!words.every((w) => n.includes(w)))
            continue;
        const padded = ` ${n}`;
        const score = n.startsWith(q) ? 0 : padded.includes(` ${q}`) ? 1 : words.every((w) => padded.includes(` ${w}`)) ? 2 : 3;
        scored.push({ g, score });
    }
    return scored
        .sort((a, b) => a.score - b.score || b.g.lastPlayed - a.g.lastPlayed || a.g.name.localeCompare(b.g.name))
        .slice(0, limit)
        .map((x) => x.g);
}
/**
 * Turns a sorted list of games (the library, newest bought first) into entries, folding each
 * keyword group, combined collection, then game series, into one entry where its first member
 * would have been. (The recently played row doesn't use this: it keeps every game separate.)
 * Your keyword groups come first, then collections (the first one you combined), then series.
 * A group with only one game showing is just that game.
 */
function combine(games, settings) {
    const home = new Map();
    for (const [appid, word] of keywordHome(games, settings))
        home.set(appid, { kind: "keyword", id: keywordId(word), name: niceName(word.replace(/\*+\s*$/, "")) });
    if (settings.combined.length) {
        const collections = new Map(getCollections().map((c) => [c.id, c]));
        for (const id of settings.combined) {
            const c = collections.get(id);
            if (!c)
                continue;
            for (const appid of c.appids)
                if (!home.has(appid))
                    home.set(appid, { kind: "collection", id, name: c.name });
        }
    }
    if (settings.groupSeries) {
        const rest = games.filter((g) => !home.has(g.appid));
        const { of, names } = seriesOf(rest, new Set(settings.splitSeries), new Set(settings.ungrouped));
        for (const [appid, k] of of)
            home.set(appid, { kind: "series", id: k, name: names.get(k) ?? k });
    }
    if (!home.size)
        return games.map((g) => ({ key: String(g.appid), game: g }));
    const out = [];
    const groups = new Map();
    for (const g of games) {
        const h = home.get(g.appid);
        if (!h) {
            out.push({ key: String(g.appid), game: g });
            continue;
        }
        const key = `${h.kind === "collection" ? "c" : h.kind === "keyword" ? "k" : "s"}:${h.id}`;
        const existing = groups.get(key);
        if (existing)
            existing.group.games.push(g);
        else {
            const e = { key, game: g, group: { kind: h.kind, id: h.id, name: h.name, games: [g] } };
            groups.set(key, e);
            out.push(e);
        }
    }
    return out.map((e) => (e.group && e.group.games.length === 1 ? { key: String(e.game.appid), game: e.game } : e));
}

/** Steam's own navigator for the window Home is in (Library, Downloads, Settings, ...). */
function steamNavigator() {
    try {
        const win = window.SteamUIStore?.GetFocusedWindowInstance?.() ?? DFL.Router?.WindowStore?.GamepadUIMainWindowInstance;
        return win?.Navigator ?? win?.m_Navigator;
    }
    catch {
        return undefined;
    }
}
/** Runs the first of `tries` that exists and doesn't throw; returns whether one did. */
function first(...tries) {
    for (const t of tries) {
        try {
            if (t() !== false)
                return true;
        }
        catch {
            /* try the next way */
        }
    }
    return false;
}
/** Calls obj[name](...args) if it's a function; false if there's no such method. */
const call = (obj, name, ...args) => {
    const fn = obj?.[name];
    if (typeof fn !== "function")
        return false;
    fn.apply(obj, args);
    return true;
};
const openLibrary = () => first(() => call(steamNavigator(), "LibraryTab", "AllGames"), () => DFL.Navigation.NavigateToLibraryTab(), () => DFL.Navigation.Navigate("/library"));
const openStore = () => first(() => call(steamNavigator(), "SteamWeb", "https://store.steampowered.com/"), () => DFL.Navigation.NavigateToSteamWeb("https://store.steampowered.com/"));
/** The Steam Store's search results for what you typed. */
const openStoreSearch = (query) => {
    const url = `https://store.steampowered.com/search/?term=${encodeURIComponent(query.trim())}`;
    return first(() => call(steamNavigator(), "SteamWeb", url), () => DFL.Navigation.NavigateToSteamWeb(url));
};
const openMedia = () => first(() => {
    return call(steamNavigator()?.Media, "Grid", { state: { filter: { listSource: { type: "recents" }, mediaType: "all" } } });
}, () => DFL.Navigation.Navigate("/media"));
const openDownloads = () => first(() => call(steamNavigator(), "Downloads"), () => DFL.Navigation.Navigate("/downloads"));
const openFriends = () => first(() => DFL.Navigation.NavigateToChat());
const openSettings = () => first(() => call(steamNavigator(), "Settings"), () => DFL.Navigation.Navigate("/settings"));
/** Your own Steam ID (64-bit, as text), if Steam has it. */
const mySteamId = () => {
    try {
        return window.App?.m_CurrentUser?.strSteamID ?? null;
    }
    catch {
        return null;
    }
};
/** Your Steam Community profile, in Steam's own browser. */
const openProfile = () => {
    const id = mySteamId();
    const url = id ? `https://steamcommunity.com/profiles/${id}/` : "https://steamcommunity.com/my/";
    return first(() => call(steamNavigator(), "SteamWeb", url), () => DFL.Navigation.NavigateToSteamWeb(url));
};
/** Quick Access, open on the notifications tab. */
const openNotifications = () => first(() => DFL.Navigation.OpenQuickAccessMenu(0 /* QuickAccessTab.Notifications */));
/** Your avatar picture, if the friends list has it. */
function myAvatarUrl() {
    try {
        const id = mySteamId();
        if (!id)
            return null;
        const accountId = Number(BigInt(id) - 76561197960265728n);
        const fs = window.friendStore;
        const p = fs?.m_FriendsUIFriendStore?.GetPlayer?.(accountId) ?? fs?.GetFriendState?.(accountId);
        return p?.avatar_url_medium || p?.persona?.avatar_url_medium || p?.m_persona?.avatar_url_medium || null;
    }
    catch {
        return null;
    }
}
/** The Quick Access menu, open on Decky's tab (where Home Shelf's settings are). */
const openQuickAccess = () => first(() => DFL.Navigation.OpenQuickAccessMenu(999 /* QuickAccessTab.Decky */), () => DFL.Navigation.OpenQuickAccessMenu());
/** A Steam collection's page in your Library. */
const openCollection = (id) => first(() => call(steamNavigator(), "Collection", id), () => DFL.Navigation.Navigate(`/library/collection/${encodeURIComponent(id)}`));

const DEFAULTS = {
    enabled: true,
    hidden: [],
    hiddenLenders: [],
    combined: [],
    keywordGroups: [],
    groupSeries: true,
    splitSeries: [],
    ungrouped: [],
    perRow: 5,
    showRecent: true,
    includeNonSteam: true,
    autoHideBars: true,
    backdrop: true,
    followFocus: true,
    blur: 0,
    dim: 60,
    idleSeconds: 60,
    oledTheme: true,
    showTemps: true,
    fahrenheit: false,
};
const loadFromBackend = callable("get_settings");
const saveToBackend = callable("save_settings");
const clamp = (v, min, max, fallback) => typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
const bool = (v, fallback) => (typeof v === "boolean" ? v : fallback);
/** Keywords: trimmed, up to 40 characters, no repeats (ignoring case). */
function words(v) {
    const out = [];
    const seen = new Set();
    for (const w of Array.isArray(v) ? v : []) {
        if (typeof w !== "string")
            continue;
        const t = w.replace(/\s+/g, " ").trim().slice(0, 40);
        if (!t || seen.has(t.toLowerCase()))
            continue;
        seen.add(t.toLowerCase());
        out.push(t);
    }
    return out;
}
function normalize(raw) {
    const s = raw ?? {};
    const hidden = Array.isArray(s.hidden)
        ? Array.from(new Set(s.hidden.filter((id) => typeof id === "number" && Number.isFinite(id))))
        : [];
    const hiddenLenders = Array.isArray(s.hiddenLenders)
        ? Array.from(new Set(s.hiddenLenders.filter((id) => typeof id === "number" && Number.isFinite(id))))
        : [];
    const combined = Array.isArray(s.combined)
        ? Array.from(new Set(s.combined.filter((id) => typeof id === "string" && id.length > 0)))
        : [];
    return {
        enabled: bool(s.enabled, DEFAULTS.enabled),
        hidden,
        hiddenLenders,
        combined,
        keywordGroups: words(s.keywordGroups),
        groupSeries: bool(s.groupSeries, DEFAULTS.groupSeries),
        splitSeries: Array.isArray(s.splitSeries) ? Array.from(new Set(s.splitSeries.filter((k) => typeof k === "string" && k))) : [],
        ungrouped: Array.isArray(s.ungrouped) ? Array.from(new Set(s.ungrouped.filter((n) => typeof n === "number" && Number.isFinite(n)))) : [],
        perRow: clamp(s.perRow, 3, 8, DEFAULTS.perRow),
        showRecent: bool(s.showRecent, DEFAULTS.showRecent),
        includeNonSteam: bool(s.includeNonSteam, DEFAULTS.includeNonSteam),
        autoHideBars: bool(s.autoHideBars, DEFAULTS.autoHideBars),
        backdrop: bool(s.backdrop, DEFAULTS.backdrop),
        followFocus: bool(s.followFocus, DEFAULTS.followFocus),
        blur: clamp(s.blur, 0, 30, DEFAULTS.blur),
        dim: clamp(s.dim, 0, 95, DEFAULTS.dim),
        idleSeconds: clamp(s.idleSeconds, 0, 600, DEFAULTS.idleSeconds),
        oledTheme: bool(s.oledTheme, DEFAULTS.oledTheme),
        showTemps: bool(s.showTemps, DEFAULTS.showTemps),
        fahrenheit: bool(s.fahrenheit, DEFAULTS.fahrenheit),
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
const getSettings = () => current;
/** Calls `fn` now and on every change; returns an unsubscribe function. */
function watchSettings(fn) {
    listeners.add(fn);
    fn(current);
    return () => {
        listeners.delete(fn);
    };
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

/**
 * Moves a layer (the page up and down, the recently played row sideways) as a GPU animation.
 *
 * A single press eases in and out gently. A press that comes while the layer is still moving
 * (holding the D-pad, quick taps) carries on at the speed it's already going and eases out at the
 * new place, so the motion never stops and restarts between presses and never falls far behind.
 * The browser's compositor draws it, so it stays smooth even while Steam is busy.
 */
/** From standing still: gentle start, gentle stop. */
const REST = [0.45, 0.05, 0.25, 1];
const REST_SLOPE = REST[1] / REST[0];
/** A CSS cubic-bezier timing function: progress at time p, and how fast it's changing there. */
function bezier([x1, y1, x2, y2]) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const X = (u) => ((ax * u + bx) * u + cx) * u;
    const Y = (u) => ((ay * u + by) * u + cy) * u;
    const dX = (u) => (3 * ax * u + 2 * bx) * u + cx;
    const dY = (u) => (3 * ay * u + 2 * by) * u + cy;
    const solve = (x) => {
        let u = x;
        for (let i = 0; i < 8; i++) {
            const e = X(u) - x;
            const d = dX(u);
            if (Math.abs(e) < 1e-7 || Math.abs(d) < 1e-6)
                break;
            u -= e / d;
        }
        if (u >= 0 && u <= 1 && Math.abs(X(u) - x) < 1e-4)
            return u;
        let lo = 0, hi = 1;
        u = x;
        for (let i = 0; i < 40; i++) {
            if (X(u) < x)
                lo = u;
            else
                hi = u;
            u = (lo + hi) / 2;
        }
        return u;
    };
    return {
        at: (p) => Y(solve(p)),
        slope: (p) => {
            const u = solve(p);
            const d = dX(u);
            return d > 1e-6 ? dY(u) / d : 0;
        },
    };
}
const runs = new WeakMap();
const targets = new WeakMap();
const transform = (axis, v) => (axis === "y" ? `translate3d(0, ${-v}px, 0)` : `translate3d(${-v}px, 0, 0)`);
const now = (el) => (el.ownerDocument.defaultView ?? window).performance.now();
/** Where the layer is drawn right now (pixels moved), and how fast it's going (pixels per ms). */
function where(el) {
    const run = runs.get(el);
    const target = targets.get(el) ?? 0;
    if (!run)
        return { at: target, speed: 0 };
    // The animation's own clock: it only starts counting once it's actually on screen.
    const t = run.anim ? (typeof run.anim.currentTime === "number" ? run.anim.currentTime : 0) : now(el) - run.start;
    if (t >= run.dur)
        return { at: run.to, speed: 0 };
    const b = bezier(run.curve);
    const p = Math.max(0, t / run.dur);
    const d = run.to - run.from;
    return { at: run.from + d * b.at(p), speed: (d * b.slope(p)) / run.dur };
}
/**
 * Moves `el` so it's shifted `to` pixels (up for "y", left for "x").
 * `rest`: how long a move from standing still takes; `moving`: a move that takes over from one
 * still running. `animate: false` jumps there (arriving on Home, following a finger).
 */
function slide(el, axis, to, { animate = true, rest = 520, moving = 380 } = {}) {
    const { at, speed } = where(el);
    const run = runs.get(el);
    targets.set(el, to);
    el.style.transform = transform(axis, to);
    if (run) {
        run.anim?.cancel();
        runs.delete(el);
    }
    const d = to - at;
    if (!animate || (Math.abs(d) < 0.5 && Math.abs(speed) < 0.02)) {
        if (typeof el.animate !== "function") {
            // Fallback mode (CSS transition): apply now, without animating.
            el.style.transition = "none";
        }
        return;
    }
    const fast = Math.abs(speed) > 0.05;
    const dur = fast ? moving : rest;
    let curve = REST;
    if (Math.abs(d) >= 1) {
        // Start at the speed it's already going: the curve's starting slope is that speed.
        const s = (speed * dur) / d;
        if (s > REST_SLOPE || s < 0) {
            const x1 = s > 0 ? Math.min(0.33, 0.95 / s) : 0.33;
            curve = [x1, Math.max(-1, Math.min(1, s * x1)), 0.25, 1];
        }
    }
    const easing = `cubic-bezier(${curve.map((n) => +n.toFixed(4)).join(", ")})`;
    if (typeof el.animate === "function") {
        const anim = el.animate([{ transform: transform(axis, at) }, { transform: transform(axis, to) }], { duration: dur, easing });
        // `at` is where the last frame drew it. Start the new move on that same clock, so the next
        // frame carries straight on from there instead of standing still for a frame.
        const clock = el.ownerDocument.timeline?.currentTime;
        if (typeof clock === "number")
            anim.startTime = clock;
        const r = { from: at, to, dur, curve, start: now(el), anim };
        runs.set(el, r);
        anim.onfinish = () => {
            if (runs.get(el) === r)
                runs.delete(el);
        };
    }
    else {
        // No Web Animations: a CSS transition from where it is now.
        el.style.transition = "none";
        el.style.transform = transform(axis, at);
        el.style.transition = `transform ${dur}ms ${easing}`;
        el.style.transform = transform(axis, to);
        runs.set(el, { from: at, to, dur, curve, start: now(el) });
    }
}

const getTemps = callable("get_temps");
/** Asks for the temperatures every few seconds while `on`. */
function useTemps(on, every = 4000) {
    const [temps, setTemps] = SP_REACT.useState(null);
    SP_REACT.useEffect(() => {
        if (!on) {
            setTemps(null);
            return undefined;
        }
        let alive = true;
        let busy = false;
        let last = "";
        const poll = async () => {
            if (busy)
                return;
            busy = true;
            try {
                const t = (await getTemps()) ?? null;
                // Only redraw when something changed.
                const key = JSON.stringify(t);
                if (alive && key !== last) {
                    last = key;
                    setTemps(t);
                }
            }
            catch {
                /* backend not ready: try again next time */
            }
            finally {
                busy = false;
            }
        };
        poll();
        const id = setInterval(poll, every);
        return () => {
            alive = false;
            clearInterval(id);
        };
    }, [on, every]);
    return temps;
}
/** What to show: [label, °C] for each temperature there is. */
function tempItems(t) {
    if (!t)
        return [];
    const out = [];
    if (typeof t.apu === "number")
        out.push(["APU", t.apu]);
    if (typeof t.cpu === "number")
        out.push(["CPU", t.cpu]);
    if (typeof t.gpu === "number")
        out.push(["GPU", t.gpu]);
    return out;
}
const formatTemp = (c, fahrenheit) => `${Math.round(fahrenheit ? (c * 9) / 5 + 32 : c)}°`;
/** Getting warm (80 °C) / hot (90 °C): the number changes colour. */
const tempLevel = (c) => (c >= 90 ? "hot" : c >= 80 ? "warm" : "");

// Everything is scoped under .hs-root so nothing leaks into the rest of Steam.
// OLED: the page is true black (#000, pixels off) wherever there isn't game art, and
// nothing bright stays put: no text, no static bars, art fades out when idle.
const CSS = `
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
  /* room above the icons: TVs crop the screen's edges (overscan) */
  height: 58px; padding: 16px 28px 0; box-sizing: border-box;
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
  /* the page stops with this row at the top of the screen: room for a focused cover's ring */
  padding: 30px 48px 16px;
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

/* a combined cover: its games' box art two by two, edged like any other cover */
.hs-group-art {
  position: absolute; inset: 0;
  display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 2px;
  background: #000;
}
.hs-group-n2 { grid-template-columns: 1fr; }
.hs-group-n3 .hs-group-cell:first-child { grid-column: 1 / span 2; }
.hs-group-cell { position: relative; overflow: hidden; }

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
  position: absolute; left: 0; right: 0; top: 62px; bottom: 0; z-index: 5;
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

const DIR_UP = 9;
const DIR_DOWN = 10;
const DIR_LEFT = 11;
const DIR_RIGHT = 12;
const toast = (title, body) => {
    try {
        toaster.toast({ title, body });
    }
    catch {
        /* toasts are a nicety */
    }
};
/** ☰ › Group by a word in this name: the words two or more of your games share. */
function showWordMenu(game, target) {
    const s = getSettings();
    const options = wordsToGroupBy(game.name, s);
    const have = new Set(s.keywordGroups.map(keywordId));
    DFL.showContextMenu(SP_JSX.jsx(DFL.Menu, { label: "Group every game with this word", cancelText: "Cancel", children: options.length ? (options.map(({ word, games }) => (SP_JSX.jsxs(DFL.MenuItem, { disabled: have.has(keywordId(word)), onSelected: () => {
                updateSettings({ keywordGroups: [...getSettings().keywordGroups, word] });
                toast(`Grouped: ${word}`, `${games} games with "${word}" in their name are now one cover in your library.`);
            }, children: [word, " (", games, " games)"] }, word)))) : (SP_JSX.jsx(DFL.MenuItem, { disabled: true, onSelected: () => undefined, children: "No word in this name is shared by another game" })) }), target);
}
function showEntryMenu(entry, target, onHide, onOpenSeries) {
    const group = entry.group;
    DFL.showContextMenu(group?.kind === "series" ? (SP_JSX.jsxs(DFL.Menu, { label: group.name, cancelText: "Cancel", children: [SP_JSX.jsx(DFL.MenuItem, { onSelected: onOpenSeries, children: "Open series" }), SP_JSX.jsx(DFL.MenuItem, { onSelected: () => updateSettings({ splitSeries: [...getSettings().splitSeries, group.id] }), children: "Show these games separately" })] })) : group?.kind === "keyword" ? (SP_JSX.jsxs(DFL.Menu, { label: group.name, cancelText: "Cancel", children: [SP_JSX.jsx(DFL.MenuItem, { onSelected: onOpenSeries, children: "Open group" }), SP_JSX.jsx(DFL.MenuItem, { onSelected: () => updateSettings({ keywordGroups: getSettings().keywordGroups.filter((w) => keywordId(w) !== group.id) }), children: "Remove this group (show the games separately)" })] })) : group ? (SP_JSX.jsxs(DFL.Menu, { label: group.name, cancelText: "Cancel", children: [SP_JSX.jsx(DFL.MenuItem, { onSelected: () => openCollection(group.id), children: "Open collection" }), SP_JSX.jsx(DFL.MenuItem, { onSelected: () => updateSettings({ combined: getSettings().combined.filter((id) => id !== group.id) }), children: "Show these games separately" })] })) : (SP_JSX.jsxs(DFL.Menu, { label: entry.game.name, cancelText: "Cancel", children: [SP_JSX.jsx(DFL.MenuItem, { onSelected: () => openGame(entry.game), children: "Game page" }), SP_JSX.jsx(DFL.MenuItem, { onSelected: () => showWordMenu(entry.game, target), children: "Group by a word in this name..." }), SP_JSX.jsx(DFL.MenuItem, { tone: "destructive", onSelected: () => onHide(entry.game), children: "Hide from Home (finished)" })] })), target);
}
/** A combined collection's cover: its newest games' box art (2: stacked, 3: one across the top, 4: two by two). */
function GroupArt({ games }) {
    const four = games.slice(0, 4);
    return (SP_JSX.jsx("div", { className: `hs-group-art hs-group-n${four.length}`, children: four.map((g) => (SP_JSX.jsx("div", { className: "hs-group-cell", children: SP_JSX.jsx(Art, { lazy: true, urls: artUrls(g, "portrait"), className: "hs-tile-art", fallback: SP_JSX.jsx(Art, { lazy: true, urls: artUrls(g, "landscape"), className: "hs-tile-art hs-tile-art-wide" }) }) }, g.appid))) }));
}
/** Starts loading a game's background art so it's ready the moment it's selected. */
const preloaded = new Set();
function preloadHero(game, win) {
    if (!game)
        return;
    const url = artUrls(game, "hero")[0];
    if (!url || preloaded.has(url))
        return;
    preloaded.add(url);
    const img = new win.Image();
    img.decoding = "async";
    img.src = url;
}
/** Full-screen art of a game over true black: its hero image, or its box art blown up. */
function Backdrop({ game, blur, dim }) {
    const [layers, setLayers] = SP_REACT.useState(game ? [{ game, n: 0 }] : []);
    const counter = SP_REACT.useRef(0);
    // Changes as soon as the selection does (the art around the selection is preloaded).
    SP_REACT.useEffect(() => {
        if (!game)
            return;
        setLayers((prev) => (prev[prev.length - 1]?.game.appid === game.appid ? prev : [...prev.slice(-1), { game, n: ++counter.current }]));
    }, [game?.appid]);
    return (SP_JSX.jsxs("div", { className: `hs-backdrop${blur > 0 ? " hs-blurred" : ""}`, style: { ["--hs-blur"]: `${blur}px` }, children: [layers.map(({ game: g, n }) => (SP_JSX.jsx("div", { className: "hs-layer", children: SP_JSX.jsx(Art, { urls: artUrls(g, "hero"), className: "hs-hero", fallback: SP_JSX.jsx(Art, { urls: artUrls(g, "portrait"), className: "hs-hero hs-hero-from-cover" }) }) }, n))), SP_JSX.jsx("div", { className: "hs-dim", style: { opacity: dim / 100 } }), SP_JSX.jsx("div", { className: "hs-vignette" })] }));
}
/**
 * A series, opened: its games' box art, oldest first (Halo, Halo 2, Halo 3 ...). A goes to a
 * game's page, B (or a tap outside) closes it.
 */
function showSheetGameMenu(game, target, kind) {
    DFL.showContextMenu(SP_JSX.jsxs(DFL.Menu, { label: game.name, cancelText: "Cancel", children: [SP_JSX.jsx(DFL.MenuItem, { onSelected: () => openGame(game), children: "Game page" }), SP_JSX.jsx(DFL.MenuItem, { onSelected: () => updateSettings({ ungrouped: [...getSettings().ungrouped, game.appid] }), children: kind === "keyword" ? "Take out of this group" : "Take out of this series" })] }), target);
}
function SeriesSheet({ entry, onClose, onFocusGame }) {
    const games = SP_REACT.useMemo(() => [...(entry.group?.games ?? [])].sort((a, b) => (a.released || 9e12) - (b.released || 9e12) || a.name.localeCompare(b.name)), [entry]);
    const refs = SP_REACT.useRef([]);
    const sheetRef = SP_REACT.useRef(null);
    const cols = Math.min(5, Math.max(1, games.length));
    SP_REACT.useEffect(() => {
        const t = setTimeout(() => focusEl(refs.current[0]), 30);
        return () => clearTimeout(t);
    }, []);
    // A game taken out: keep focus inside on the one that took its place.
    const count = SP_REACT.useRef(games.length);
    SP_REACT.useEffect(() => {
        if (games.length !== count.current) {
            count.current = games.length;
            const active = sheetRef.current?.ownerDocument.activeElement;
            if (!active || !sheetRef.current?.contains(active))
                focusEl(refs.current[0]);
        }
    }, [games.length]);
    const move = (i, dir, e) => {
        e.preventDefault();
        e.stopPropagation();
        const row = Math.floor(i / cols);
        const rows = Math.ceil(games.length / cols);
        let t = i;
        if (dir === DIR_LEFT)
            t = i - 1;
        else if (dir === DIR_RIGHT)
            t = i + 1;
        else if (dir === DIR_UP)
            t = i - cols;
        else if (dir === DIR_DOWN)
            t = row + 1 < rows ? Math.min(i + cols, games.length - 1) : i;
        const el = t >= 0 && t < games.length ? refs.current[t] : null;
        if (!el)
            return;
        focusEl(el);
        const sheet = sheetRef.current;
        if (sheet) {
            const box = sheet.getBoundingClientRect();
            const r = el.getBoundingClientRect();
            if (r.top < box.top + 30)
                glide(sheet, { top: sheet.scrollTop + r.top - box.top - 30 });
            else if (r.bottom > box.bottom - 30)
                glide(sheet, { top: sheet.scrollTop + r.bottom - box.bottom + 30 });
        }
    };
    return (SP_JSX.jsx("div", { className: "hs-sheet", ref: sheetRef, onClick: (e) => e.target === e.currentTarget && onClose(), children: SP_JSX.jsx(DFL.Focusable, { className: "hs-sheet-grid", "flow-children": "row", style: { ["--hs-sheet-cols"]: cols }, children: games.map((g, i) => (SP_JSX.jsx(DFL.Focusable, { ref: (el) => {
                    refs.current[i] = el;
                }, className: "hs-tile hs-sheet-tile", style: { animationDelay: `${Math.min(i, 10) * 30}ms` }, focusClassName: "hs-focused", noFocusRing: true, onActivate: () => openGame(g), onClick: () => openGame(g), onOKActionDescription: "Game page", onOptionsButton: () => showSheetGameMenu(g, refs.current[i] ?? undefined, entry.group?.kind), onOptionsActionDescription: "Options", onMenuButton: () => showSheetGameMenu(g, refs.current[i] ?? undefined, entry.group?.kind), onMenuActionDescription: "Options", onContextMenu: (e) => {
                    e.preventDefault();
                    showSheetGameMenu(g, refs.current[i] ?? undefined, entry.group?.kind);
                }, onCancelButton: (e) => {
                    e?.preventDefault?.();
                    e?.stopPropagation?.();
                    onClose();
                }, onCancelActionDescription: "Close", onFocus: () => onFocusGame(g), onGamepadFocus: () => onFocusGame(g), onGamepadDirection: (e) => {
                    const dir = e.detail?.button;
                    if (dir === DIR_UP || dir === DIR_DOWN || dir === DIR_LEFT || dir === DIR_RIGHT)
                        move(i, dir, e);
                }, children: SP_JSX.jsx(Art, { urls: artUrls(g, "portrait"), className: "hs-tile-art", fallback: SP_JSX.jsx(Art, { urls: artUrls(g, "landscape"), className: "hs-tile-art hs-tile-art-wide" }) }) }, g.appid))) }) }));
}
const tileKey = (section, key) => `${section}:${key}`;
function TileView({ entry, section, index, setRef, onFocusTile, onHide, onMove, onOpenSeries, preferred, }) {
    const el = SP_REACT.useRef(null);
    const key = tileKey(section, entry.key);
    const { game, group } = entry;
    const ref = SP_REACT.useCallback((node) => {
        el.current = node;
        setRef(key, node);
    }, [key]);
    const hide = (g) => onHide(g, section);
    const menu = () => showEntryMenu(entry, el.current ?? undefined, hide, () => onOpenSeries(entry, section));
    const open = () => group?.kind === "series" || group?.kind === "keyword" ? onOpenSeries(entry, section) : group ? openCollection(group.id) : openGame(game);
    return (SP_JSX.jsx(DFL.Focusable, { ref: ref, className: `hs-tile${group ? " hs-group" : ""}`, focusClassName: "hs-focused", noFocusRing: true, preferredFocus: preferred, onActivate: open, onClick: open, onOKActionDescription: group?.kind === "series" ? "Open series" : group?.kind === "keyword" ? "Open group" : group ? "Open collection" : "Game page", onSecondaryButton: group ? undefined : () => hide(game), onSecondaryActionDescription: group ? undefined : "Hide from Home", onOptionsButton: menu, onOptionsActionDescription: "Options", onMenuButton: menu, onMenuActionDescription: "Options", onGamepadDirection: (e) => {
            const dir = e.detail?.button;
            if (dir === DIR_UP || dir === DIR_DOWN || dir === DIR_LEFT || dir === DIR_RIGHT)
                onMove(section, index, dir, e);
        }, onFocus: () => onFocusTile(entry, section, index), onGamepadFocus: () => onFocusTile(entry, section, index), onContextMenu: (e) => {
            e.preventDefault();
            menu();
        }, children: group ? (SP_JSX.jsx(GroupArt, { games: group.games })) : (SP_JSX.jsx(Art, { lazy: true, urls: artUrls(game, "portrait"), className: "hs-tile-art", fallback: SP_JSX.jsx(Art, { lazy: true, urls: artUrls(game, "landscape"), className: "hs-tile-art hs-tile-art-wide" }) })) }));
}
/** Same game(s) on the cover: a tile only needs drawing again when what it shows changes. */
const sameEntry = (a, b) => a === b ||
    (a.key === b.key &&
        a.game.appid === b.game.appid &&
        a.group?.name === b.group?.name &&
        (a.group?.games ?? []).map((g) => g.appid).join() === (b.group?.games ?? []).map((g) => g.appid).join());
const Tile = SP_REACT.memo(TileView, (a, b) => sameEntry(a.entry, b.entry) &&
    a.section === b.section &&
    a.index === b.index &&
    a.preferred === b.preferred &&
    a.setRef === b.setRef &&
    a.onFocusTile === b.onFocusTile &&
    a.onHide === b.onHide &&
    a.onMove === b.onMove &&
    a.onOpenSeries === b.onOpenSeries);
/** A function that keeps the same identity but always runs the latest version (so tiles needn't redraw). */
function useStable(fn) {
    const latest = SP_REACT.useRef(fn);
    latest.current = fn;
    return SP_REACT.useCallback((...args) => latest.current(...args), []);
}
/** The previous list when nothing in it changed, so nothing redraws for nothing. */
function useSameList(next, same) {
    const prev = SP_REACT.useRef(next);
    if (prev.current !== next && (prev.current.length !== next.length || next.some((x, i) => !same(x, prev.current[i]))))
        prev.current = next;
    return prev.current;
}
const sameGame = (a, b) => a.appid === b.appid && a.lastPlayed === b.lastPlayed;
/** Runs `fn` once the next frame is on screen, so a move starts before any other work. */
function afterPaint(win, fn) {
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
const chunk = (items, size) => {
    const rows = [];
    for (let i = 0; i < items.length; i += size)
        rows.push(items.slice(i, i + size));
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
const glides = new WeakMap();
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function glide(el, to, ms = 380) {
    const win = el.ownerDocument.defaultView ?? window;
    const prev = glides.get(el);
    if (prev)
        win.cancelAnimationFrame(prev);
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
    const step = (now) => {
        const t = Math.min(1, (now - start) / ms);
        const k = easeInOut(t);
        el.scrollTop = from.top + (target.top - from.top) * k;
        el.scrollLeft = from.left + (target.left - from.left) * k;
        if (t < 1)
            glides.set(el, win.requestAnimationFrame(step));
        else
            glides.delete(el);
    };
    glides.set(el, win.requestAnimationFrame(step));
}
/**
 * Focus without the browser snapping it into view; the glide above does the scrolling.
 * For the search bar, that's the text field inside it.
 */
const focusEl = (el) => (el?.classList?.contains("hs-search") ? el.querySelector("input") ?? el : el)?.focus({ preventScroll: true });
/** Where you were, so coming back to Home (e.g. B from a game page) lands on the same game. */
let lastSpot = null;
/** The element in `els` whose horizontal centre is nearest to `from`'s. */
function nearestByX(from, els) {
    if (!from || !els.length)
        return els[0];
    const r = from.getBoundingClientRect();
    const x = r.left + r.width / 2;
    let best;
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
// In order, left to right. The status area (clock, battery) sits after them and isn't focusable.
const TOP_ITEMS = [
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
const TopButton = SP_REACT.memo(function TopButton({ item, index, setRef, onFocusTop, onTopMove, }) {
    const el = SP_REACT.useRef(null);
    const last = SP_REACT.useRef(0);
    const ref = SP_REACT.useCallback((node) => {
        el.current = node;
        setRef(`top:${item.id}`, node);
    }, []);
    const fire = () => {
        const now = Date.now();
        if (now - last.current < 600)
            return; // A press and tap can both report
        last.current = now;
        item.run(el.current?.ownerDocument ?? document);
    };
    const search = item.id === "search";
    const avatar = item.id === "profile" ? myAvatarUrl() : null;
    return (SP_JSX.jsx(DFL.Focusable, { ref: ref, className: search ? "hs-search" : `hs-topbtn${avatar ? " hs-avatar" : ""}${item.id === "profile" ? " hs-push" : ""}`, focusClassName: "hs-focused", noFocusRing: true, onActivate: fire, onClick: fire, onOKActionDescription: item.label, onFocus: onFocusTop, onGamepadFocus: onFocusTop, onGamepadDirection: (e) => {
            const dir = e.detail?.button;
            if (dir === DIR_UP || dir === DIR_DOWN || dir === DIR_LEFT || dir === DIR_RIGHT)
                onTopMove(index, dir, e);
        }, children: avatar ? SP_JSX.jsx("img", { src: avatar, alt: "", draggable: false }) : SP_JSX.jsx(item.Icon, { size: search ? 18 : 20 }) }));
});
/** One row of the library (drawn again only when its covers change). */
const GridRow = SP_REACT.memo(function GridRow({ line, row, cols, preferredKey, setRef, onFocusTile, onHide, onMove, onOpenSeries }) {
    return (SP_JSX.jsx(DFL.Focusable, { className: "hs-grid-row", "flow-children": "row", navEntryPreferPosition: DFL.NavEntryPositionPreferences.MAINTAIN_X, children: line.map((e, c) => (SP_JSX.jsx(Tile, { entry: e, section: "grid", index: row * cols + c, preferred: tileKey("grid", e.key) === preferredKey, setRef: setRef, onFocusTile: onFocusTile, onHide: onHide, onMove: onMove, onOpenSeries: onOpenSeries }, e.key))) }));
});
/**
 * The search bar: Steam's own text field, so pressing A on it brings up the on-screen keyboard.
 * As you type, the games that match show underneath (SearchResults). Down (or Enter) goes to them;
 * B clears what you typed.
 */
const SearchBox = SP_REACT.memo(function SearchBox({ index, value, onChange, setRef, onFocusSearch, onTopMove, onSubmit, }) {
    const ref = SP_REACT.useCallback((node) => setRef("top:search", node), []);
    return (SP_JSX.jsxs(DFL.Focusable, { ref: ref, className: `hs-search${value ? " hs-search-typed" : ""}`, onFocus: onFocusSearch, onGamepadDirection: (e) => {
            const dir = e.detail?.button;
            if (dir === DIR_UP || dir === DIR_DOWN || dir === DIR_LEFT || dir === DIR_RIGHT)
                onTopMove(index, dir, e);
        }, onCancelButton: (e) => {
            if (!value)
                return;
            e?.preventDefault?.();
            e?.stopPropagation?.();
            onChange("");
        }, onCancelActionDescription: value ? "Clear" : undefined, children: [SP_JSX.jsx(MdSearch, { className: "hs-search-icon", size: 18 }), SP_JSX.jsx(DFL.TextField, { value: value, placeholder: "Search your games", onChange: (e) => onChange(e.currentTarget.value), onKeyDown: (e) => {
                    if (e.key === "Enter") {
                        e.preventDefault();
                        onSubmit();
                    }
                } })] }));
});
const RESULT_COLS = 7;
/**
 * What the search found: your games' box art, best match first (hidden ones too: search finds
 * everything you own), and last, a button to search the Steam Store for the same words.
 */
function SearchResults({ games, query, setRef, onBack, onFocusGame, }) {
    const boxRef = SP_REACT.useRef(null);
    const refs = SP_REACT.useRef([]);
    const count = games.length + 1; // + the Store button
    const move = (i, dir, e) => {
        e.preventDefault();
        e.stopPropagation();
        const row = Math.floor(i / RESULT_COLS);
        const rows = Math.ceil(count / RESULT_COLS);
        let t = i;
        if (dir === DIR_LEFT)
            t = i - 1;
        else if (dir === DIR_RIGHT)
            t = i + 1;
        else if (dir === DIR_UP) {
            if (row === 0)
                return onBack();
            t = i - RESULT_COLS;
        }
        else if (dir === DIR_DOWN)
            t = row + 1 < rows ? Math.min(i + RESULT_COLS, count - 1) : i;
        const el = t >= 0 && t < count ? refs.current[t] : null;
        if (!el)
            return;
        focusEl(el);
        const box = boxRef.current;
        if (box) {
            const b = box.getBoundingClientRect();
            const r = el.getBoundingClientRect();
            if (r.top < b.top + 24)
                glide(box, { top: box.scrollTop + r.top - b.top - 24 });
            else if (r.bottom > b.bottom - 24)
                glide(box, { top: box.scrollTop + r.bottom - b.bottom + 24 });
        }
    };
    const tile = (i, el) => {
        refs.current[i] = el;
        setRef(`result:${i}`, el);
    };
    const back = (e) => {
        e?.preventDefault?.();
        e?.stopPropagation?.();
        onBack();
    };
    return (SP_JSX.jsx("div", { className: "hs-results", ref: boxRef, children: SP_JSX.jsxs(DFL.Focusable, { className: "hs-results-grid", "flow-children": "row", children: [games.map((g, i) => (SP_JSX.jsx(DFL.Focusable, { ref: (el) => tile(i, el), className: "hs-tile hs-result", focusClassName: "hs-focused", noFocusRing: true, onActivate: () => openGame(g), onClick: () => openGame(g), onOKActionDescription: "Game page", onCancelButton: back, onCancelActionDescription: "Back to search", onFocus: () => onFocusGame(g), onGamepadDirection: (e) => {
                        const dir = e.detail?.button;
                        if (dir === DIR_UP || dir === DIR_DOWN || dir === DIR_LEFT || dir === DIR_RIGHT)
                            move(i, dir, e);
                    }, children: SP_JSX.jsx(Art, { lazy: true, urls: artUrls(g, "portrait"), className: "hs-tile-art", fallback: SP_JSX.jsx(Art, { lazy: true, urls: artUrls(g, "landscape"), className: "hs-tile-art hs-tile-art-wide" }) }) }, g.appid))), SP_JSX.jsxs(DFL.Focusable, { ref: (el) => tile(games.length, el), className: "hs-tile hs-result hs-result-store", focusClassName: "hs-focused", noFocusRing: true, onActivate: () => openStoreSearch(query), onClick: () => openStoreSearch(query), onOKActionDescription: "Search the Store", onCancelButton: back, onCancelActionDescription: "Back to search", onFocus: () => onFocusGame(null), onGamepadDirection: (e) => {
                        const dir = e.detail?.button;
                        if (dir === DIR_UP || dir === DIR_DOWN || dir === DIR_LEFT || dir === DIR_RIGHT)
                            move(games.length, dir, e);
                    }, children: [SP_JSX.jsx(MdStorefront, { size: 34 }), SP_JSX.jsx("span", { children: "Search the Steam Store" })] })] }) }));
}
/**
 * CPU and GPU temperatures, clock and battery for the top bar (Steam's own bar stays tucked
 * away on Home). A temperature turns amber at 80 °C and red at 90 °C.
 */
const Status = SP_REACT.memo(function Status({ showTemps, fahrenheit }) {
    const temps = useTemps(showTemps);
    const [now, setNow] = SP_REACT.useState(() => new Date());
    const [battery, setBattery] = SP_REACT.useState(null);
    SP_REACT.useEffect(() => {
        const id = setInterval(() => setNow(new Date()), 10000);
        let unregister;
        try {
            unregister = window.SteamClient?.System?.RegisterForBatteryStateChanges?.((b) => setBattery(b?.bHasBattery ? { level: Math.max(0, Math.min(1, b.flLevel ?? 0)), charging: (b.eACState ?? 0) >= 2 } : null));
        }
        catch {
            /* no battery info (desktop PC) */
        }
        return () => {
            clearInterval(id);
            try {
                unregister?.unregister?.();
            }
            catch {
                /* ignore */
            }
        };
    }, []);
    return (SP_JSX.jsxs("div", { className: "hs-status", children: [tempItems(temps).map(([label, c]) => (SP_JSX.jsxs("span", { className: `hs-temp${tempLevel(c) ? ` hs-temp-${tempLevel(c)}` : ""}`, children: [SP_JSX.jsx("span", { className: "hs-temp-label", children: label }), formatTemp(c, fahrenheit)] }, label))), SP_JSX.jsx("span", { children: now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) }), battery && (SP_JSX.jsxs("svg", { width: "26", height: "14", viewBox: "0 0 26 14", "aria-hidden": "true", children: [SP_JSX.jsx("rect", { x: "1", y: "1", width: "21", height: "12", rx: "3", fill: "none", stroke: "currentColor", strokeWidth: "1.6" }), SP_JSX.jsx("rect", { x: "23", y: "4.5", width: "2", height: "5", rx: "1", fill: "currentColor" }), SP_JSX.jsx("rect", { x: "3.5", y: "3.5", width: Math.max(1, 16 * battery.level), height: "7", rx: "1.5", fill: "currentColor" }), battery.charging && SP_JSX.jsx("path", { d: "M12 2.5 8.5 7.5h3l-1 4 4-5.5h-3z", fill: "#000", stroke: "currentColor", strokeWidth: ".6" })] }))] }));
});
/**
 * Replaces Steam's Home page. No text: going up reaches a slim one-line bar with icons for the
 * Library, Store, Media, Downloads, Friends, Settings, a search bar, Quick Access, your profile, notifications,
 * and the clock and battery; then a small row with every game you've played, newest first, that
 * scrolls on to the right; then every game in the library as box art, most recently bought first.
 * In the library, game series and the collections you choose show as one cover each; the
 * recently played row keeps every game separate.
 */
function HomeShelf({ stock }) {
    const settings = useSettings();
    const [tick, setTick] = SP_REACT.useState(0);
    const [selectedKey, setSelectedKey] = SP_REACT.useState(lastSpot?.key ?? null);
    const [idle, setIdle] = SP_REACT.useState(false);
    const [shift, setShift] = SP_REACT.useState({ x: 0, y: 0 });
    const [range, setRange] = SP_REACT.useState({ first: 0, last: 6 });
    const [hrange, setHrange] = SP_REACT.useState({ first: 0, last: 14 });
    const [width, setWidth] = SP_REACT.useState(1280);
    const rootRef = SP_REACT.useRef(null);
    const scrollerRef = SP_REACT.useRef(null);
    const pageRef = SP_REACT.useRef(null);
    const recentRowRef = SP_REACT.useRef(null);
    const trackRef = SP_REACT.useRef(null);
    const gridRef = SP_REACT.useRef(null);
    const tiles = SP_REACT.useRef(new Map());
    const pendingFocus = SP_REACT.useRef(null);
    const bars = SP_REACT.useRef(null);
    // Where focus is (or is going), so the covers around it always stay built, even while the
    // page is still moving after quick presses.
    const focusedRecent = SP_REACT.useRef(0);
    const focusedRow = SP_REACT.useRef(0);
    // How far the page is moved up, and the recent row moved left (pixels).
    const offsetY = SP_REACT.useRef(0);
    const offsetX = SP_REACT.useRef(0);
    const preferredRef = SP_REACT.useRef("");
    // When you last pressed something: background work waits until you've stopped moving around.
    const lastInput = SP_REACT.useRef(0);
    // Pick up a game you just closed without needing to leave Home.
    SP_REACT.useEffect(() => {
        const id = setInterval(() => {
            if (Date.now() - lastInput.current > 3000)
                setTick((t) => t + 1);
        }, 15000);
        return () => clearInterval(id);
    }, []);
    // Entries: games, or collections / series shown as one cover.
    const seriesVersion = useSeriesVersion();
    const [sheet, setSheet] = SP_REACT.useState(null);
    const [sheetGame, setSheetGame] = SP_REACT.useState(null);
    // Search: what you've typed, whether the results are showing, and the result you're on.
    const [query, setQuery] = SP_REACT.useState("");
    const [searchOpen, setSearchOpen] = SP_REACT.useState(false);
    const searchOpenRef = SP_REACT.useRef(false);
    searchOpenRef.current = searchOpen;
    const [searchGame, setSearchGame] = SP_REACT.useState(null);
    // Top row: every played game on its own. Bottom (library): series and collections combined.
    const recentGames = useSameList(SP_REACT.useMemo(() => (settings.showRecent ? getRecent(settings) : []), [settings, tick]), sameGame);
    const recent = SP_REACT.useMemo(() => recentGames.map((g) => ({ key: String(g.appid), game: g })), [recentGames]);
    const libraryGames = useSameList(SP_REACT.useMemo(() => getLibrary(settings), [settings, tick]), sameGame);
    const library = SP_REACT.useMemo(() => combine(libraryGames, settings), [libraryGames, settings, seriesVersion]);
    // Find out which series your games belong to (asked once per game, then remembered).
    SP_REACT.useEffect(() => {
        if (settings.enabled && settings.groupSeries)
            wantSeries(libraryGames.filter((g) => !g.isShortcut).map((g) => g.appid));
    }, [libraryGames, settings.enabled, settings.groupSeries]);
    const cols = settings.perRow;
    const rows = SP_REACT.useMemo(() => chunk(library, cols), [library, cols]);
    const recentRef = SP_REACT.useRef(recent);
    recentRef.current = recent;
    const libraryRef = SP_REACT.useRef(library);
    libraryRef.current = library;
    const selected = recent.find((e) => e.key === selectedKey) ?? library.find((e) => e.key === selectedKey) ?? recent[0] ?? library[0] ?? null;
    const results = SP_REACT.useMemo(() => (query.trim() ? searchGames(query, getLibrary(settings, { includeHidden: true })) : []), [query, settings, tick]);
    const showResults = searchOpen && !!query.trim();
    const showResultsRef = SP_REACT.useRef(false);
    showResultsRef.current = showResults;
    const background = (sheet && sheetGame) || (showResults && searchGame) || ((settings.followFocus ? selected : recent[0] ?? library[0])?.game ?? null);
    // Library rows are all the same height and recent covers all the same width, so only the
    // ones near the screen need to exist.
    const cardW = Math.max(40, (width - GRID_PAD * 2 - GRID_GAP * (cols - 1)) / cols);
    const rowH = cardW * 1.5 + GRID_GAP;
    const rowHRef = SP_REACT.useRef(rowH);
    rowHRef.current = rowH;
    /** Page position where the first library row starts (unaffected by the page's movement). */
    const gridRowsTop = () => {
        const grid = gridRef.current;
        return grid ? grid.offsetTop + parseFloat(getComputedStyle(grid).paddingTop || "0") : 0;
    };
    /** Page position of the recent row (the top of the page proper; the top bar is above it). */
    const pageTop = () => (recentRowRef.current ?? gridRef.current)?.offsetTop ?? 0;
    const visibleRowWidth = () => Math.max(0, (recentRowRef.current?.clientWidth ?? 0) - RECENT_PAD);
    const updateRange = SP_REACT.useCallback(() => {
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
    const rangeQueued = SP_REACT.useRef(false);
    const queueRange = () => {
        if (rangeQueued.current)
            return;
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
    const moveY = (y, animate = true) => {
        const scroller = scrollerRef.current;
        const page = pageRef.current;
        if (!scroller || !page)
            return;
        const max = Math.max(0, page.offsetHeight - scroller.clientHeight);
        const to = Math.round(Math.max(0, Math.min(y, max)));
        if (to === offsetY.current && animate)
            return;
        offsetY.current = to;
        slide(page, "y", to, { animate, rest: 520, moving: 300 });
        if (animate)
            queueRange();
        else
            updateRange();
    };
    const moveX = (x, animate = true) => {
        const track = trackRef.current;
        if (!track)
            return;
        const max = Math.max(0, track.scrollWidth - visibleRowWidth());
        const to = Math.round(Math.max(0, Math.min(x, max)));
        if (to === offsetX.current && animate)
            return;
        offsetX.current = to;
        slide(track, "x", to, { animate, rest: 400, moving: 280 });
        if (animate)
            queueRange();
        else
            updateRange();
    };
    SP_REACT.useLayoutEffect(() => {
        const scroller = scrollerRef.current;
        if (!scroller)
            return undefined;
        const measure = () => {
            setWidth(scroller.clientWidth || 1280);
            moveY(offsetY.current, false);
            updateRange();
        };
        measure();
        // The page never scrolls natively; if Steam's navigation or the browser tries to snap
        // something into view, undo it before it's drawn (focus handling moves the page smoothly).
        const lock = (e) => {
            const el = e.target;
            if (el === scroller || el === recentRowRef.current) {
                if (el.scrollTop)
                    el.scrollTop = 0;
                if (el.scrollLeft)
                    el.scrollLeft = 0;
            }
        };
        scroller.addEventListener("scroll", lock, { passive: true, capture: true });
        // Mouse wheel / trackpad.
        const onWheel = (e) => {
            lastInput.current = Date.now();
            const k = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? scroller.clientHeight : 1;
            const inRow = recentRowRef.current?.contains(e.target) && Math.abs(e.deltaX) > Math.abs(e.deltaY);
            if (inRow)
                moveX(offsetX.current + e.deltaX * k);
            else
                moveY(offsetY.current + e.deltaY * k);
        };
        scroller.addEventListener("wheel", onWheel, { passive: true });
        // Finger on the touchscreen: the page (or the recent row, sideways) follows it.
        let drag = null;
        let swallowClick = false;
        const onDown = (e) => {
            if (e.pointerType !== "touch" && e.pointerType !== "pen")
                return;
            drag = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: offsetX.current, oy: offsetY.current, axis: "", inRow: !!recentRowRef.current?.contains(e.target) };
        };
        const onMovePtr = (e) => {
            if (!drag || e.pointerId !== drag.id)
                return;
            const dx = e.clientX - drag.x;
            const dy = e.clientY - drag.y;
            if (!drag.axis && Math.hypot(dx, dy) > 8)
                drag.axis = drag.inRow && Math.abs(dx) > Math.abs(dy) ? "x" : "y";
            if (drag.axis === "y")
                moveY(drag.oy - dy, false);
            if (drag.axis === "x")
                moveX(drag.ox - dx, false);
        };
        const onUp = (e) => {
            if (!drag || e.pointerId !== drag.id)
                return;
            swallowClick = !!drag.axis;
            drag = null;
        };
        const onClick = (e) => {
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
            scroller.removeEventListener("scroll", lock, { capture: true });
            scroller.removeEventListener("wheel", onWheel);
            scroller.removeEventListener("pointerdown", onDown);
            scroller.removeEventListener("pointermove", onMovePtr);
            scroller.removeEventListener("pointerup", onUp);
            scroller.removeEventListener("pointercancel", onUp);
            scroller.removeEventListener("click", onClick, true);
            win.removeEventListener("resize", measure);
        };
    }, [updateRange, settings.enabled]);
    SP_REACT.useEffect(updateRange, [rows.length, recent.length, rowH, updateRange]);
    // Arriving on Home: the top bar starts just out of sight, and focus goes back to the game you
    // were on (or the most recent one).
    SP_REACT.useLayoutEffect(() => {
        const scroller = scrollerRef.current;
        if (!scroller || !settings.enabled)
            return;
        let spot = lastSpot;
        const inRecent = spot?.section === "recent" ? recent.findIndex((e) => e.key === spot.key) : -1;
        const inLibrary = spot?.section === "grid" ? library.findIndex((e) => e.key === spot.key) : -1;
        if (inRecent < 0 && inLibrary < 0)
            spot = recent[0] ? { section: "recent", key: recent[0].key } : library[0] ? { section: "grid", key: library[0].key } : null;
        if (spot?.section === "grid" && inLibrary >= 0) {
            const row = Math.floor(inLibrary / cols);
            focusedRow.current = row;
            moveY(Math.max(pageTop(), gridRowsTop() + row * rowH - Math.max(40, (scroller.clientHeight - (rowH - GRID_GAP)) / 2)), false);
        }
        else
            moveY(pageTop(), false);
        if (spot?.section === "recent" && inRecent > 0) {
            focusedRecent.current = inRecent;
            moveX(inRecent * RECENT_STEP - visibleRowWidth() / 3, false);
        }
        updateRange();
        if (spot)
            pendingFocus.current = tileKey(spot.section, spot.key);
        // Steam may hand focus to the first thing on the page (the top bar) as the page opens.
        const again = setTimeout(() => {
            const active = rootRef.current?.ownerDocument.activeElement;
            if (spot && (!active || !rootRef.current?.contains(active) || active.closest(".hs-topbar"))) {
                focusEl(tiles.current.get(tileKey(spot.section, spot.key)));
            }
        }, 350);
        return () => clearTimeout(again);
    }, [settings.enabled]);
    const setRef = SP_REACT.useCallback((key, el) => {
        if (el)
            tiles.current.set(key, el);
        else
            tiles.current.delete(key);
    }, []);
    // Top and bottom bars: out of the way until you go up to them.
    SP_REACT.useEffect(() => {
        if (!settings.enabled || !settings.autoHideBars || !rootRef.current)
            return undefined;
        const b = new Bars(rootRef.current, () => moveY(0));
        bars.current = b;
        const t = setTimeout(() => {
            if (!rootRef.current?.ownerDocument.activeElement?.closest(".hs-topbar"))
                b.hide();
        }, 1500);
        return () => {
            clearTimeout(t);
            b.dispose();
            bars.current = null;
        };
    }, [settings.enabled, settings.autoHideBars]);
    // OLED: dim when nobody's touching anything.
    SP_REACT.useEffect(() => {
        setIdle(false);
        const doc = rootRef.current?.ownerDocument;
        if (!settings.enabled || !settings.idleSeconds || !doc)
            return undefined;
        let timer;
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
    SP_REACT.useEffect(() => {
        const id = setInterval(() => {
            const r = () => Math.round(Math.random() * 4 - 2);
            setShift({ x: r(), y: r() });
        }, 120000);
        return () => clearInterval(id);
    }, []);
    /** Library: keep the focused row at the same height on screen, so each row move flows by one row. */
    const centreRow = (index) => {
        const scroller = scrollerRef.current;
        if (!scroller)
            return;
        const row = Math.floor(index / cols);
        const anchor = Math.max(40, (scroller.clientHeight - (rowH - GRID_GAP)) / 2);
        moveY(Math.max(pageTop(), gridRowsTop() + row * rowH - anchor));
    };
    const keepInRow = (el) => {
        const margin = el.offsetWidth * 1.5;
        const left = el.offsetLeft;
        const right = left + el.offsetWidth;
        const span = visibleRowWidth();
        if (left - margin < offsetX.current)
            moveX(left - margin);
        else if (right + margin > offsetX.current + span)
            moveX(right + margin - span);
    };
    // The background follows the selection straight away. While you hold a direction it waits
    // until you stop, instead of flashing every game you pass (and loading all their art).
    const lastSelect = SP_REACT.useRef(0);
    const selectTimer = SP_REACT.useRef(undefined);
    SP_REACT.useEffect(() => () => clearTimeout(selectTimer.current), []);
    const select = (key, then) => {
        const win = rootRef.current?.ownerDocument.defaultView ?? window;
        const now = Date.now();
        const quick = now - lastSelect.current < 180;
        lastSelect.current = now;
        win.clearTimeout(selectTimer.current);
        const apply = () => {
            setSelectedKey(key);
            then();
        };
        if (quick)
            selectTimer.current = win.setTimeout(apply, 140);
        else
            afterPaint(win, apply);
    };
    const closeSearch = () => {
        if (searchOpenRef.current)
            setSearchOpen(false);
    };
    const onFocusTile = useStable((entry, section, index) => {
        lastInput.current = Date.now();
        closeSearch();
        lastSpot = { section, key: entry.key };
        if (section === "recent")
            focusedRecent.current = index;
        else
            focusedRow.current = Math.floor(index / cols);
        // Move first: nothing else should hold up the start of the motion.
        const el = tiles.current.get(tileKey(section, entry.key));
        if (el) {
            if (section === "recent") {
                keepInRow(el);
                moveY(pageTop());
            }
            else {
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
    const openSeries = SP_REACT.useCallback((entry, section) => {
        setSheetGame(null);
        setSheet({ entry, from: tileKey(section, entry.key) });
    }, []);
    const closeSeries = SP_REACT.useCallback(() => {
        setSheet((s) => {
            if (s)
                pendingFocus.current = s.from;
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
    const onSearchChange = useStable((v) => {
        setQuery(v);
        setSearchOpen(true);
    });
    const focusFirstResult = useStable(() => focusKey("result:0"));
    const onBackToSearch = useStable(() => focusKey("top:search"));
    const onFocusResult = useStable((g) => {
        lastInput.current = Date.now();
        setSearchOpen(true);
        bars.current?.show(false, true);
        if (g)
            setSearchGame(g);
    });
    const focusKey = (key) => (key ? focusEl(tiles.current.get(key)) : undefined);
    // Holding a direction can outrun the covers built around the screen: build the one you're
    // moving to first, then focus it as soon as it exists.
    const focusRecent = (idx) => {
        focusedRecent.current = idx;
        const key = tileKey("recent", recent[idx].key);
        if (tiles.current.has(key))
            return focusKey(key);
        pendingFocus.current = key;
        setHrange((r) => ({ first: Math.min(r.first, Math.max(0, idx - BUFFER_COVERS)), last: Math.max(r.last, idx + BUFFER_COVERS) }));
    };
    const focusLibrary = (idx) => {
        const key = tileKey("grid", library[idx].key);
        const row = Math.floor(idx / cols);
        focusedRow.current = row;
        if (tiles.current.has(key))
            return focusKey(key);
        pendingFocus.current = key;
        setRange((r) => ({ first: Math.min(r.first, Math.max(0, row - BUFFER_ROWS)), last: Math.max(r.last, row + BUFFER_ROWS) }));
    };
    const els = (keys) => keys.map((k) => tiles.current.get(k)).filter((x) => !!x);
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
    const onTopMove = useStable((i, dir, e) => {
        if (dir === DIR_UP)
            return; // let Steam take you up into its own top bar
        e.preventDefault();
        e.stopPropagation();
        const from = tiles.current.get(`top:${TOP_ITEMS[i].id}`);
        if (dir === DIR_LEFT && i > 0)
            focusKey(`top:${TOP_ITEMS[i - 1].id}`);
        else if (dir === DIR_RIGHT && i + 1 < TOP_ITEMS.length)
            focusKey(`top:${TOP_ITEMS[i + 1].id}`);
        else if (dir === DIR_DOWN && TOP_ITEMS[i].id === "search" && showResultsRef.current)
            focusFirstResult();
        else if (dir === DIR_DOWN)
            focusEl(nearestByX(from, recent.length ? visibleRecentEls() : firstLibraryRowEls()));
    });
    const onMove = useStable((section, i, dir, e) => {
        lastInput.current = Date.now();
        e.preventDefault();
        e.stopPropagation();
        const from = tiles.current.get(tileKey(section, (section === "recent" ? recent : library)[i]?.key ?? ""));
        if (section === "recent") {
            if (dir === DIR_LEFT && i > 0)
                focusRecent(i - 1);
            else if (dir === DIR_RIGHT && i + 1 < recent.length)
                focusRecent(i + 1);
            else if (dir === DIR_DOWN && library.length)
                focusEl(nearestByX(from, firstLibraryRowEls()));
            else if (dir === DIR_UP)
                focusEl(nearestByX(from, topEls()));
            return;
        }
        const row = Math.floor(i / cols);
        let target = null;
        if (dir === DIR_LEFT)
            target = i - 1;
        else if (dir === DIR_RIGHT)
            target = i + 1;
        else if (dir === DIR_DOWN)
            target = row + 1 < rows.length ? Math.min(i + cols, library.length - 1) : null;
        else if (dir === DIR_UP) {
            if (row === 0) {
                focusEl(nearestByX(from, recent.length ? visibleRecentEls() : topEls()));
                return;
            }
            target = i - cols;
        }
        if (target != null && target >= 0 && target < library.length)
            focusLibrary(target);
    });
    const hide = useStable((g, section) => {
        const list = section === "recent" ? recent : library;
        const i = list.findIndex((x) => x.key === String(g.appid));
        const next = list[i + 1] ?? list[i - 1] ?? null;
        pendingFocus.current = next ? tileKey(section, next.key) : null;
        setSelectedKey(next?.key ?? null);
        hideFromHome(g.appid);
        try {
            toaster.toast({ title: "Hidden from Home", body: `${g.name} is still in your Library.` });
        }
        catch {
            /* toasts are a nicety */
        }
    });
    // Put focus where it was asked for (after hiding a game, or when arriving) once that box exists.
    SP_REACT.useEffect(() => {
        const key = pendingFocus.current;
        if (key == null)
            return;
        const el = tiles.current.get(key);
        if (!el)
            return;
        pendingFocus.current = null;
        focusEl(el);
    }, [recent, library, range, hrange, sheet]);
    // The open series as it is now: a game taken out shows straight away; if the series is gone, close.
    const sheetEntry = sheet ? library.find((e) => e.key === sheet.entry.key && e.group) ?? null : null;
    SP_REACT.useEffect(() => {
        if (sheet && !sheetEntry)
            closeSeries();
    }, [sheet, sheetEntry]);
    if (!settings.enabled)
        return SP_JSX.jsx(SP_JSX.Fragment, { children: stock ?? null });
    const first = Math.min(range.first, Math.max(0, rows.length - 1));
    const last = Math.min(range.last, rows.length - 1);
    const rFirst = Math.min(hrange.first, Math.max(0, recent.length - 1));
    const rLast = Math.min(hrange.last, recent.length - 1);
    // Where Steam should put focus when Home opens (only matters then, so it doesn't follow every move).
    if (!preferredRef.current)
        preferredRef.current = lastSpot ? tileKey(lastSpot.section, lastSpot.key) : recent[0] ? tileKey("recent", recent[0].key) : library[0] ? tileKey("grid", library[0].key) : "";
    const preferredKey = preferredRef.current;
    return (SP_JSX.jsxs("div", { className: `hs-root${idle ? " hs-idle" : ""}`, ref: rootRef, children: [SP_JSX.jsx("style", { children: CSS }), settings.backdrop && SP_JSX.jsx(Backdrop, { game: background, blur: settings.blur, dim: settings.dim }), SP_JSX.jsx("div", { className: "hs-scroller", ref: scrollerRef, children: SP_JSX.jsx("div", { className: "hs-shift", style: { transform: `translate(${shift.x}px, ${shift.y}px)` }, children: SP_JSX.jsxs("div", { className: "hs-page", ref: pageRef, children: [SP_JSX.jsxs(DFL.Focusable, { className: "hs-topbar", "flow-children": "row", children: [TOP_ITEMS.map((item, i) => item.id === "search" ? (SP_JSX.jsx(SearchBox, { index: i, value: query, onChange: onSearchChange, setRef: setRef, onFocusSearch: onFocusSearch, onTopMove: onTopMove, onSubmit: focusFirstResult }, item.id)) : (SP_JSX.jsx(TopButton, { item: item, index: i, setRef: setRef, onFocusTop: onFocusTop, onTopMove: onTopMove }, item.id))), SP_JSX.jsx(Status, { showTemps: settings.showTemps, fahrenheit: settings.fahrenheit })] }), recent.length > 0 && (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsx(DFL.Focusable, { className: "hs-recent", "flow-children": "row", ref: recentRowRef, children: SP_JSX.jsxs("div", { className: "hs-recent-track", ref: trackRef, children: [rFirst > 0 && SP_JSX.jsx("div", { style: { flex: `0 0 ${rFirst * RECENT_STEP - 18}px` } }), recent.slice(rFirst, rLast + 1).map((e, k) => (SP_JSX.jsx(Tile, { entry: e, section: "recent", index: rFirst + k, preferred: tileKey("recent", e.key) === preferredKey, setRef: setRef, onFocusTile: onFocusTile, onHide: hide, onMove: onMove, onOpenSeries: openSeries }, e.key))), rLast < recent.length - 1 && SP_JSX.jsx("div", { style: { flex: `0 0 ${(recent.length - 1 - rLast) * RECENT_STEP - 18}px` } }), SP_JSX.jsx("div", { className: "hs-recent-end" })] }) }), SP_JSX.jsx("div", { className: "hs-divider" })] })), SP_JSX.jsxs("div", { className: "hs-grid", ref: gridRef, style: { ["--hs-cols"]: cols }, children: [first > 0 && SP_JSX.jsx("div", { style: { height: first * rowH } }), rows.slice(first, last + 1).map((line, k) => (SP_JSX.jsx(GridRow, { line: line, row: first + k, cols: cols, preferredKey: line.some((e) => tileKey("grid", e.key) === preferredKey) ? preferredKey : "", setRef: setRef, onFocusTile: onFocusTile, onHide: hide, onMove: onMove, onOpenSeries: openSeries }, first + k))), last < rows.length - 1 && SP_JSX.jsx("div", { style: { height: (rows.length - 1 - last) * rowH } })] })] }) }) }), showResults && SP_JSX.jsx(SearchResults, { games: results, query: query, setRef: setRef, onBack: onBackToSearch, onFocusGame: onFocusResult }), sheetEntry && SP_JSX.jsx(SeriesSheet, { entry: sheetEntry, onClose: closeSeries, onFocusGame: setSheetGame }, sheetEntry.key)] }));
}

/**
 * OLED theme for all of Steam's Game Mode UI: true black wherever Steam paints a background,
 * purple wherever it would use its blue/grey highlight.
 *
 * Steam's class names are hashed and change between builds, so every selector is built at
 * runtime from Decky's class maps (or by looking the class up in Steam's own loaded styles).
 * A rule whose class can't be found is simply skipped. Nothing here sets a background on
 * <html> or <body>: the Quick Access and main menu windows float over your game and must stay
 * see-through.
 */
const ACCENT = "#a855f7";
let ruleCount = 0;
const rule = (selectors, body) => {
    const ok = selectors.filter(Boolean);
    if (!ok.length)
        return "";
    ruleCount++;
    return `${ok.join(",\n")} { ${body} }\n`;
};
function buildTheme() {
    // Decky's class maps by name, or the same module looked up by the classes it contains
    // (Decky versions differ in which maps they have and when they read them).
    const ui = pick(DFL.gamepadUIClasses, (m) => m.BasicUiRoot);
    const tabs = pick(DFL.gamepadTabbedPageClasses, (m) => m.GamepadTabbedPage);
    const ctx = pick(DFL.gamepadContextMenuClasses, (m) => m.BasicContextMenuModal);
    // Decky 3.3 matches Quick Access more loosely and can land on a different list with the same
    // two names; prefer the one with the battery labels (the real panel), as older Decky did.
    const qam = findMod((m) => m.Title && m.QuickAccessMenu && m.BatteryDetailsLabels) ||
        findMod((m) => m.QuickAccessMenu && m.Tab && m.Selected && m.Title) ||
        pick(DFL.quickAccessMenuClasses, (m) => m.Title && m.QuickAccessMenu);
    const menu = pick(DFL.mainMenuAppRunningClasses, (m) => m.AppRunningControls && m.OverlayAchievements);
    const dialog = pick(DFL.gamepadDialogClasses, (m) => m.GamepadDialogContent && !m.BindingButtons);
    const slider = pick(DFL.gamepadSliderClasses, (m) => m.SliderControlPanelGroup);
    const footer = pick(DFL.footerClasses, (m) => m.QuickAccessFooter);
    const lib = pick(DFL.gamepadLibraryClasses, (m) => m.GamepadLibrary);
    const details = pick(DFL.basicAppDetailsSectionStylerClasses, (m) => m.AppDetailsRoot);
    const appDetails = pick(DFL.appDetailsClasses, (m) => m.HeaderLoaded);
    const play = pick(DFL.appActionButtonClasses, (m) => m.PlayButtonContainer);
    const search = pick(DFL.searchBarClasses, (m) => m.SearchAndTitleContainer);
    const toast = pick(DFL.toastClasses, (m) => m.StandardTemplateContainer && m.ShortTemplate);
    const asset = pick(DFL.libraryAssetImageClasses, (m) => m.LongTitles && m.GreyBackground);
    // Modules found by the classes they're known to contain.
    const header = findMod((m) => m.Header && m.InQuickAccess);
    const home = findMod((m) => m.TabbedContent && m.RecentSection);
    const sliderTrack = findMod((m) => m.SliderTrack && m.SliderControl);
    const gsearch = findMod((m) => m.GamepadSearch);
    const audio = findMod((m) => m.VolumePopin);
    const paged = findMod((m) => m.PagedSettingsDialog_PageListColumn || m.PagedSettingDialog_ContentColumn);
    const page = findMod((m) => m.GamepadPage && m.DialogBackground);
    const downloads = findMod((m) => m.DownloadsPage);
    const throbber = findMod((m) => m.PreloadThrobber && m.Container);
    const libSettings = findMod((m) => m.LibrarySettings);
    const content = findMod((m) => m.ContentManagement);
    const basicCtx = findMod((m) => m !== ctx && m.contextMenuItem && m.Focused);
    const core = [
        ["UI", ui],
        ["tabs", tabs],
        ["menus", ctx],
        ["Quick Access", qam],
        ["main menu", menu],
        ["dialogs", dialog],
        ["top bar", header],
        ["footer", footer],
        ["library", lib],
        ["game page", details],
    ];
    const missing = core.filter(([, m]) => !m).map(([name]) => name);
    ruleCount = 0;
    const BLACK = "background: #000";
    let css = `:root {
  --hs-accent: ${ACCENT};
  --hs-accent-strong: #9333ea;
  --hs-accent-soft: rgba(168, 85, 247, 0.24);
  --hs-accent-text: #e9d5ff;
  --hs-line: #24163a;
  --hs-raised: #110a1c;
}\n`;
    // ---------- true black backgrounds ----------
    css += rule([
        S `${cls(ui, "BasicHome")}${cls(ui, "OpaqueBackground")}`,
        cls(home, "TabbedContent"),
        cls(lib, "GamepadLibrary"),
        cls(appDetails, "ScrollContainer"),
        cls(tabs, "TabContents"),
        cls(tabs, "TabContentsScroll"),
        cls(tabs, "TabHeaderRowWrapper"),
        cls(qam, "QuickAccessMenu"),
        cls(qam, "Tab"),
        cls(menu, "Menu"),
        cls(gsearch, "GamepadSearch"),
        cls(audio, "VolumePopin"),
        cls(downloads, "DownloadsPage"),
        cls(paged, "PagedSettingDialog_ContentColumn"),
        cls(paged, "PagedSettingsDialog_PageListColumn"),
        S `${cls(page, "GamepadPage")}${cls(page, "DialogBackground")}`,
        S `.BasicUI ${cls(libSettings, "LibrarySettings")}`,
        S `.BasicUI ${cls(content, "ContentManagement")}`,
        S `.BasicUI ${cls(asset, "GreyBackground")}`,
        cls(toast, "StandardTemplateContainer"),
        cls(toast, "StandardTemplate"),
        cls(toast, "ShortTemplate"),
        cls(toast, "PinnedTemplate"),
        ".GamepadMode.friendlist",
        ".GamepadMode.friendlist .FriendsListSteamDeckTabs",
        ".GamepadMode.friendlist .TabPanelHeader",
        ".GamepadMode .multiChatDialog",
        ".multiChatDialog.GamepadMode",
    ], BLACK);
    css += rule([
        cls(details, "AppDetailsRoot"),
        S `${cls(dialog, "ModalPosition")} > ${cls(dialog, "GamepadDialogContent")}`,
        cls(throbber, "Container"),
        S `${cls(qam, "Menu")}::before`,
        ".settings-container",
        ".spinnyboi",
    ], "background: #000 !important");
    css += rule([cls(qam, "Title")], `${BLACK}; box-shadow: none`);
    css += rule([S `${cls(header, "Header")}::before`, S `${cls(header, "Header")}${cls(header, "InQuickAccess")}`], `${BLACK} !important; box-shadow: none !important`);
    css += rule([cls(footer, "BasicFooter")], `${BLACK} !important; border-top: 1px solid var(--hs-line) !important`);
    css += rule([S `${cls(ui, "GamepadDialogOverlay")} .ModalOverlayBackground`], "background: rgba(0, 0, 0, 0.88) !important");
    css += rule([cls(search, "SearchFieldBackground"), cls(search, "SearchBox")], "background: #000 !important; border: 1px solid var(--hs-line)");
    // Context menus: black items, purple focus. (Not !important: that would break the focus colour.)
    css += rule([cls(ctx, "contextMenuItem"), cls(basicCtx, "contextMenuItem")], BLACK);
    css += rule([cls(ctx, "contextMenuContents")], `${BLACK}; box-shadow: 0 0 0 1px var(--hs-line), 0 12px 40px #000`);
    css += rule([S `${cls(dialog, "Field")}${cls(dialog, "WithBottomSeparatorStandard")}::after`], "background: var(--hs-line)");
    // ---------- purple accents ----------
    css += rule([S `${cls(qam, "Tab")}${cls(qam, "Selected")}`, S `${cls(qam, "Tab")}${cls(qam, "Selected")}.gpfocus`], "background: var(--hs-accent-soft) !important; color: #fff");
    css += rule([S `${cls(menu, "Item")}.gpfocus`], "background: var(--hs-accent-soft) !important");
    css += rule([S `${cls(menu, "Item")} ${cls(menu, "ActiveDot")}`], "background: var(--hs-accent) !important");
    css += rule([S `${cls(tabs, "Tab")}${cls(tabs, "Selected")}`], "background: var(--hs-accent-soft) !important; color: #fff !important");
    css += rule([S `${cls(dialog, "Field")}${cls(dialog, "HighlightOnFocus")}.gpfocus`, S `${cls(dialog, "Field")}${cls(dialog, "HighlightOnFocus")}.gpfocuswithin`], "background: var(--hs-accent-soft) !important");
    css += rule([S `${cls(dialog, "ToggleRail")}::before`], "background: var(--hs-accent) !important");
    css += rule([cls(sliderTrack, "SliderTrack")], "--left-track-color: var(--hs-accent) !important");
    css += rule([S `${cls(slider, "SliderNotchTick")}${cls(slider, "TickActive")}`], "background-color: var(--hs-accent) !important");
    css += rule(["button.DialogButton"], "background: var(--hs-raised) !important; color: #fff");
    css += rule(["button.DialogButton.gpfocus", "button.DialogButton:hover"], "background: var(--hs-accent-strong) !important; color: #fff !important");
    css += rule([S `${cls(ctx, "contextMenuItem")}${cls(ctx, "Focused")}`, S `${cls(basicCtx, "contextMenuItem")}${cls(basicCtx, "Focused")}`], "background: var(--hs-accent-strong) !important; color: #fff !important");
    // The Play button on a game's page.
    css += rule([S `${cls(play, "Green")} ${cls(play, "ButtonChild")}`, S `.BasicUI ${cls(play, "Green")} ${cls(play, "ButtonChild")}`], "background: linear-gradient(to right, var(--hs-accent), var(--hs-accent-strong)) !important; color: #fff !important");
    // OLED: Steam's bright white icons become a dim purple (white -> about #9782be, still ~5.7:1
    // against black), and the text next to them a soft lavender instead of near-white.
    const ICON = "filter: brightness(0.45) sepia(1) hue-rotate(220deg) saturate(1.5) !important";
    css += rule([
        S `${cls(header, "Header")} svg`,
        S `${cls(header, "Header")} img`,
        S `${cls(footer, "FooterLegend")} svg`,
        S `${cls(footer, "FooterLegend")} img`,
        S `${cls(qam, "Tab")} svg`,
        S `${cls(menu, "ItemIcon")} svg`,
        S `${cls(menu, "ItemIcon")} img`,
    ], ICON);
    css += rule([cls(header, "Header"), cls(footer, "FooterLegend")], "color: #b3a2d3 !important");
    // Steam's focus pulse animations: grey -> purple.
    for (const mod of [ui, tabs, ctx, qam]) {
        if (!mod)
            continue;
        for (const [key, name] of Object.entries(mod)) {
            if (!/^ItemFocusAnim-(darkGrey|darkerGrey|grey)(-nocolor)?$/.test(key) || typeof name !== "string")
                continue;
            const color = key.endsWith("-nocolor") ? "" : " color: #fff;";
            css += `@keyframes ${name.trim().split(/\s+/)[0]} { 0% { background-color: rgba(168, 85, 247, 0.36);${color} } 100% { background-color: var(--hs-accent-soft);${color} } }\n`;
        }
    }
    return { css, rules: ruleCount, missing };
}
const STYLE_ID = "home-shelf-oled-theme";
/** Puts the theme into Steam's main UI window and every Steam popup (Quick Access, menus, toasts). */
class OledTheme {
    constructor() {
        this.docs = new Set();
        this.css = "";
        this.on = false;
        this.watchingPopups = false;
        this.ticks = 0;
        this.listeners = new Set();
        this.last = "";
    }
    start() {
        if (this.on)
            return;
        this.on = true;
        this.ticks = 0;
        this.rebuild();
        this.sweep();
        // Keep checking rather than giving up after a while: Steam's UI may still be starting, it
        // loads parts of itself (and their class names) later, and it can rebuild its windows
        // without reloading Decky's plugins.
        this.timer = setInterval(() => this.check(), 3000);
    }
    check() {
        this.ticks++;
        // Every 3 s for the first two minutes, then every 15 s.
        if (this.ticks > 40 && this.ticks % 5)
            return;
        if (!this.build || this.build.missing.length || !this.build.rules)
            this.rebuild();
        this.sweep();
    }
    rebuild() {
        try {
            this.build = buildTheme();
            this.css = this.build.css;
            this.error = undefined;
            this.docs.forEach((doc) => this.inject(doc));
        }
        catch (e) {
            this.error = String(e?.message ?? e);
            console.error("[Home Shelf] OLED theme could not be built", e);
        }
        this.notify();
    }
    sweep() {
        // Forget windows that have closed.
        this.docs.forEach((doc) => {
            try {
                if (!doc.defaultView)
                    this.docs.delete(doc);
            }
            catch {
                this.docs.delete(doc);
            }
        });
        try {
            const sp = DFL.findSP();
            if (sp?.document)
                this.inject(sp.document);
        }
        catch {
            /* Steam UI not ready yet */
        }
        try {
            window.g_PopupManager?.GetPopups?.()?.forEach?.((p) => this.inject(p?.m_popup?.document));
        }
        catch {
            /* no popups */
        }
        if (!this.watchingPopups) {
            try {
                const pm = window.g_PopupManager;
                if (pm?.AddPopupCreatedCallback) {
                    this.watchingPopups = true;
                    this.unsubscribe = pm.AddPopupCreatedCallback((popup) => {
                        // The new window's document needs a moment to exist.
                        [0, 300, 1500].forEach((ms) => setTimeout(() => this.inject(popup?.m_popup?.document), ms));
                    });
                }
            }
            catch {
                /* the regular sweep still reaches popups */
            }
        }
        this.notify();
    }
    inject(doc) {
        if (!this.on || !this.css)
            return;
        try {
            if (!doc?.head)
                return;
            let el = doc.getElementById(STYLE_ID);
            if (!el) {
                el = doc.createElement("style");
                el.id = STYLE_ID;
                doc.head.appendChild(el);
            }
            if (el.textContent !== this.css)
                el.textContent = this.css;
            this.docs.add(doc);
        }
        catch {
            /* window closing */
        }
    }
    stop() {
        this.on = false;
        clearInterval(this.timer);
        try {
            this.unsubscribe?.Unregister();
        }
        catch {
            /* ignore */
        }
        this.unsubscribe = undefined;
        this.watchingPopups = false;
        this.docs.forEach((doc) => {
            try {
                doc.getElementById(STYLE_ID)?.remove();
            }
            catch {
                /* window already gone */
            }
        });
        this.docs.clear();
        this.notify();
    }
    status() {
        return {
            on: this.on,
            rules: this.build?.rules ?? 0,
            windows: this.docs.size,
            missing: this.build?.missing ?? [],
            error: this.error,
        };
    }
    /** Calls `fn` whenever the status changes; returns an unsubscribe function. */
    onStatus(fn) {
        this.listeners.add(fn);
        return () => {
            this.listeners.delete(fn);
        };
    }
    notify() {
        const s = this.status();
        const key = JSON.stringify(s);
        if (key === this.last)
            return;
        this.last = key;
        this.listeners.forEach((l) => l(s));
    }
}
/** The one theme instance, shared by the plugin and its Quick Access panel. */
const theme = new OledTheme();

const note = { fontSize: 12, lineHeight: 1.4, color: "#b9a7d1", padding: "2px 0 6px" };
const IDLE_STEPS = [0, 30, 60, 120, 300];
const SOURCE = { wikidata: "from Wikidata", steam: "Steam franchise", title: "numbered titles" };
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
const idleLabel = (s) => (s === 0 ? "Never" : s < 60 ? `${s}s` : `${s / 60} min`);
/** The Quick Access (⋯) panel: settings, and the list of games hidden from Home. */
function useThemeStatus() {
    const [status, setStatus] = SP_REACT.useState(() => theme.status());
    SP_REACT.useEffect(() => {
        setStatus(theme.status());
        return theme.onStatus(setStatus);
    }, []);
    return status;
}
/** One line that says whether the theme reached Steam, for checking it after Steam or Decky updates. */
function themeStatusText(t) {
    if (t.error)
        return `Theme error: ${t.error}`;
    if (!t.on)
        return "Starting…";
    if (!t.rules)
        return "Waiting for Steam's styles…";
    if (!t.windows)
        return `Waiting for Steam's windows… (${t.rules} rules ready)`;
    const where = `Active: ${t.rules} rules in ${t.windows} window${t.windows === 1 ? "" : "s"}`;
    return t.missing.length ? `${where}. Not found: ${t.missing.join(", ")}` : where;
}
function Panel() {
    const s = useSettings();
    const hidden = SP_REACT.useMemo(() => s.hidden
        .map((appid) => ({ appid, game: getGame(appid) }))
        .sort((a, b) => (a.game?.name ?? "").localeCompare(b.game?.name ?? "")), [s.hidden]);
    const recent = SP_REACT.useMemo(() => getRecent(s, { limit: 12 }), [s]);
    const family = SP_REACT.useMemo(() => getFamilyAccounts(s), [s]);
    const collections = SP_REACT.useMemo(() => getCollections(), [s]);
    const seriesVersion = useSeriesVersion();
    const series = SP_REACT.useMemo(() => (s.groupSeries ? detectSeries(s) : []), [s, seriesVersion]);
    const setSeriesCombined = (key, on) => updateSettings({ splitSeries: on ? s.splitSeries.filter((k) => k !== key) : [...s.splitSeries, key] });
    const setCombined = (id, on) => updateSettings({ combined: on ? [...s.combined.filter((x) => x !== id), id] : s.combined.filter((x) => x !== id) });
    const setLenderShown = (accountId, shown) => updateSettings({
        hiddenLenders: shown ? s.hiddenLenders.filter((id) => id !== accountId) : [...s.hiddenLenders, accountId],
    });
    const idleIndex = Math.max(0, IDLE_STEPS.indexOf(s.idleSeconds));
    // Keyword groups: the word being typed, how many games it would group, and each group's size.
    const [word, setWord] = SP_REACT.useState("");
    const themeStatus = useThemeStatus();
    const library = SP_REACT.useMemo(() => getLibrary(s), [s]);
    const wordMatches = SP_REACT.useMemo(() => {
        const m = keywordMatcher(word);
        return word.trim() ? library.filter((g) => m(g.name)).length : 0;
    }, [word, library]);
    const counts = SP_REACT.useMemo(() => keywordCounts(s), [s]);
    const haveWord = !!keywordId(word) && s.keywordGroups.some((w) => keywordId(w) === keywordId(word));
    const addWord = () => {
        const w = word.replace(/\s+/g, " ").trim();
        if (!w || haveWord)
            return;
        updateSettings({ keywordGroups: [...s.keywordGroups, w] });
        setWord("");
    };
    // What the top bar shows, and which sensor each number comes from.
    const temps = useTemps(s.showTemps);
    const tempNote = !s.showTemps
        ? "CPU and GPU temperatures next to the clock."
        : !temps
            ? "Reading the sensors..."
            : tempItems(temps).length
                ? tempItems(temps)
                    .map(([label, c]) => `${label} ${formatTemp(c, s.fahrenheit)} (${temps.from?.[label.toLowerCase()] ?? "sensor"})`)
                    .join(" · ")
                : "No temperature sensors found on this machine.";
    return (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsxs(DFL.PanelSection, { title: "Home", children: [SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "Home Shelf", description: "Your played games in a small row, then your whole library, newest bought first. Select a game to go to its page in your Library.", checked: s.enabled, onChange: (enabled) => updateSettings({ enabled }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.SliderField, { label: "Library box art per row", value: s.perRow, min: 3, max: 8, step: 1, showValue: true, onChange: (perRow) => updateSettings({ perRow }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "Recently played row", description: "The small row at the top: every game you've played, newest first.", checked: s.showRecent, onChange: (showRecent) => updateSettings({ showRecent }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "Include non-Steam games", checked: s.includeNonSteam, onChange: (includeNonSteam) => updateSettings({ includeNonSteam }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "Auto-hide top and bottom bars", description: "On Home they slide away. Press up from the top row, or touch the top or bottom edge, to bring them back.", checked: s.autoHideBars, onChange: (autoHideBars) => updateSettings({ autoHideBars }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "Temperatures in the top bar", description: tempNote, checked: s.showTemps, onChange: (showTemps) => updateSettings({ showTemps }) }) }), s.showTemps && (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "Show in \u00B0F", checked: s.fahrenheit, onChange: (fahrenheit) => updateSettings({ fahrenheit }) }) }))] }), SP_JSX.jsxs(DFL.PanelSection, { title: "Background and OLED", children: [SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "OLED black theme for all of Steam", description: SP_JSX.jsxs(SP_JSX.Fragment, { children: ["Black backgrounds and purple highlights in menus, Quick Access, the Library and game pages. Off: Steam's normal colours.", s.oledTheme && SP_JSX.jsx("div", { style: { marginTop: 4, opacity: 0.8 }, children: themeStatusText(themeStatus) })] }), checked: s.oledTheme, onChange: (oledTheme) => updateSettings({ oledTheme }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "Game art background", description: "Off: pure black.", checked: s.backdrop, onChange: (backdrop) => updateSettings({ backdrop }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "Follow the selected game", description: "Off: always the game you played last.", checked: s.followFocus, onChange: (followFocus) => updateSettings({ followFocus }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.SliderField, { label: "Darken", value: s.dim, min: 0, max: 95, step: 5, showValue: true, valueSuffix: "%", onChange: (dim) => updateSettings({ dim }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.SliderField, { label: "Blur", value: s.blur, min: 0, max: 30, step: 1, showValue: true, valueSuffix: "px", onChange: (blur) => updateSettings({ blur }) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.SliderField, { label: "Dim Home when idle", description: "Fades the background to black and darkens the box art until you press something.", value: idleIndex, min: 0, max: IDLE_STEPS.length - 1, step: 1, notchCount: IDLE_STEPS.length, notchLabels: IDLE_STEPS.map((v, i) => ({ notchIndex: i, label: idleLabel(v), value: i })), notchTicksVisible: true, onChange: (i) => updateSettings({ idleSeconds: IDLE_STEPS[i] ?? 60 }) }) })] }), SP_JSX.jsxs(DFL.PanelSection, { title: "Keyword groups", children: [SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx("div", { style: note, children: "Every game with your word in its name shows as one cover in your library: for example, all games with \"Futanari\". Whole words only, so \"Run\" doesn't catch \"Runner\"; end it with * to match the start of words (\"Futa*\"). You can also make one from a game's \u2630 menu on Home (Group by a word in this name)." }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.TextField, { label: "Word to group by", value: word, onChange: (e) => setWord(e.currentTarget.value) }) }), SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ButtonItem, { layout: "below", disabled: !word.trim() || haveWord, onClick: addWord, children: !word.trim() ? "Type a word, then add it" : haveWord ? "Already a group" : `Add group (${plural(wordMatches, "game")})` }) }), s.keywordGroups.map((w) => (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ButtonItem, { layout: "below", label: w, description: plural(counts.get(w) ?? 0, "game"), onClick: () => updateSettings({ keywordGroups: s.keywordGroups.filter((x) => x !== w) }), children: "Remove group" }) }, w)))] }), SP_JSX.jsxs(DFL.PanelSection, { title: "Combine games", children: [SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: "Group game series", description: "In your library (the bottom part of Home), Halo, Final Fantasy and other series each show as one cover. The recently played row keeps every game separate. Series come from Wikidata, numbered titles, and Steam store franchises (only when the franchise name is in the game's own name, so a publisher's label doesn't lump unrelated games together). Each one below says where it came from.", checked: s.groupSeries, onChange: (groupSeries) => updateSettings({ groupSeries }) }) }), s.groupSeries && series.length > 0 && (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx("div", { style: note, children: "Series found in your library. Switch one off to show its games separately." }) }), series.map((x) => (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: x.name, description: `${x.games} games · ${SOURCE[x.source]}`, checked: !s.splitSeries.includes(x.key), onChange: (on) => setSeriesCombined(x.key, on) }) }, x.key)))] })), s.ungrouped.length > 0 && (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx("div", { style: note, children: "Games you took out of a series or keyword group (\u2630 on a game inside an opened one):" }) }), s.ungrouped.map((appid) => (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ButtonItem, { layout: "below", label: getGame(appid)?.name ?? `App ${appid}`, onClick: () => updateSettings({ ungrouped: s.ungrouped.filter((x) => x !== appid) }), children: "Put back" }) }, appid)))] })), collections.length > 0 && (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx("div", { style: note, children: "Your Steam collections: switch one on to show it as one cover in your library too. Selecting it opens the collection." }) }), collections.map((c) => (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: c.name, description: `${c.appids.size} game${c.appids.size === 1 ? "" : "s"}`, checked: s.combined.includes(c.id), onChange: (on) => setCombined(c.id, on) }) }, c.id)))] }))] }), SP_JSX.jsx(DFL.PanelSection, { title: "Family libraries", children: family.length === 0 ? (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx("div", { style: note, children: "No family members are sharing games with you." }) })) : (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx("div", { style: note, children: "Switch someone off to keep the games you borrow from them off Home. They stay in your Library." }) }), family.map((f) => (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ToggleField, { label: f.name, description: `${f.games} game${f.games === 1 ? "" : "s"} you can borrow`, checked: !s.hiddenLenders.includes(f.accountId), onChange: (shown) => setLenderShown(f.accountId, shown) }) }, f.accountId)))] })) }), SP_JSX.jsx(DFL.PanelSection, { title: `Hidden from Home (${hidden.length})`, children: hidden.length === 0 ? (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx("div", { style: note, children: "Nothing hidden. On Home, press X on a game you've finished (or \u2630 \u203A Hide from Home). It stays in your Library." }) })) : (SP_JSX.jsxs(SP_JSX.Fragment, { children: [SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx("div", { style: note, children: "Hidden only from Home. They're still in your Library and collections." }) }), hidden.map(({ appid, game }) => (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ButtonItem, { layout: "below", label: game?.name ?? `App ${appid}`, description: game ? timeAgo(game.lastPlayed) : "No longer in your library", onClick: () => showOnHome(appid), children: "Show on Home again" }) }, appid))), hidden.length > 1 && (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ButtonItem, { layout: "below", onClick: () => updateSettings({ hidden: [] }), children: "Show all on Home again" }) }))] })) }), SP_JSX.jsx(DFL.PanelSection, { title: "Last played", children: recent.length === 0 ? (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx("div", { style: note, children: "No games to show." }) })) : (recent.map((g) => (SP_JSX.jsx(DFL.PanelSectionRow, { children: SP_JSX.jsx(DFL.ButtonItem, { layout: "below", label: g.name, description: timeAgo(g.lastPlayed), onClick: () => hideFromHome(g.appid), children: "Hide from Home" }) }, g.appid)))) })] }));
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
    // The OLED theme follows its setting (on by default) once settings have loaded.
    let stopWatching;
    let dismounted = false;
    initSeries();
    initSettings().then(() => {
        if (dismounted)
            return;
        stopWatching = watchSettings((s) => {
            try {
                if (s.oledTheme)
                    theme.start();
                else
                    theme.stop();
            }
            catch (e) {
                console.error("[Home Shelf] OLED theme failed", e);
            }
        });
    });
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
            dismounted = true;
            flushSettings();
            stopWatching?.();
            theme.stop();
            routerHook.removePatch(HOME_ROUTE, patch);
        },
    };
});

export { index as default };
//# sourceMappingURL=index.js.map

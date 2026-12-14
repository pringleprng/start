import {
  appActionButtonClasses,
  appDetailsClasses,
  basicAppDetailsSectionStylerClasses,
  findSP,
  footerClasses,
  gamepadContextMenuClasses,
  gamepadDialogClasses,
  gamepadLibraryClasses,
  gamepadSliderClasses,
  gamepadTabbedPageClasses,
  gamepadUIClasses,
  libraryAssetImageClasses,
  mainMenuAppRunningClasses,
  quickAccessMenuClasses,
  searchBarClasses,
  toastClasses,
} from "@decky/ui";
import { Mod, S, cls, findMod as find, pick } from "./classes";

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

export const ACCENT = "#a855f7";

let ruleCount = 0;
const rule = (selectors: (string | undefined)[], body: string) => {
  const ok = selectors.filter(Boolean);
  if (!ok.length) return "";
  ruleCount++;
  return `${ok.join(",\n")} { ${body} }\n`;
};

export interface ThemeBuild {
  css: string;
  /** How many theme rules found their Steam classes. */
  rules: number;
  /** Steam class lists that couldn't be found (their rules are skipped). */
  missing: string[];
}

export function buildTheme(): ThemeBuild {
  // Decky's class maps by name, or the same module looked up by the classes it contains
  // (Decky versions differ in which maps they have and when they read them).
  const ui = pick(gamepadUIClasses, (m) => m.BasicUiRoot);
  const tabs = pick(gamepadTabbedPageClasses, (m) => m.GamepadTabbedPage);
  const ctx = pick(gamepadContextMenuClasses, (m) => m.BasicContextMenuModal);
  // Decky 3.3 matches Quick Access more loosely and can land on a different list with the same
  // two names; prefer the one with the battery labels (the real panel), as older Decky did.
  const qam =
    find((m) => m.Title && m.QuickAccessMenu && m.BatteryDetailsLabels) ||
    find((m) => m.QuickAccessMenu && m.Tab && m.Selected && m.Title) ||
    pick(quickAccessMenuClasses, (m) => m.Title && m.QuickAccessMenu);
  const menu = pick(mainMenuAppRunningClasses, (m) => m.AppRunningControls && m.OverlayAchievements);
  const dialog = pick(gamepadDialogClasses, (m) => m.GamepadDialogContent && !m.BindingButtons);
  const slider = pick(gamepadSliderClasses, (m) => m.SliderControlPanelGroup);
  const footer = pick(footerClasses, (m) => m.QuickAccessFooter);
  const lib = pick(gamepadLibraryClasses, (m) => m.GamepadLibrary);
  const details = pick(basicAppDetailsSectionStylerClasses, (m) => m.AppDetailsRoot);
  const appDetails = pick(appDetailsClasses, (m) => m.HeaderLoaded);
  const play = pick(appActionButtonClasses, (m) => m.PlayButtonContainer);
  const search = pick(searchBarClasses, (m) => m.SearchAndTitleContainer);
  const toast = pick(toastClasses, (m) => m.StandardTemplateContainer && m.ShortTemplate);
  const asset = pick(libraryAssetImageClasses, (m) => m.LongTitles && m.GreyBackground);

  // Modules found by the classes they're known to contain.
  const header = find((m) => m.Header && m.InQuickAccess);
  const home = find((m) => m.TabbedContent && m.RecentSection);
  const sliderTrack = find((m) => m.SliderTrack && m.SliderControl);
  const gsearch = find((m) => m.GamepadSearch);
  const audio = find((m) => m.VolumePopin);
  const paged = find((m) => m.PagedSettingsDialog_PageListColumn || m.PagedSettingDialog_ContentColumn);
  const page = find((m) => m.GamepadPage && m.DialogBackground);
  const downloads = find((m) => m.DownloadsPage);
  const throbber = find((m) => m.PreloadThrobber && m.Container);
  const libSettings = find((m) => m.LibrarySettings);
  const content = find((m) => m.ContentManagement);
  const basicCtx = find((m) => m !== ctx && m.contextMenuItem && m.Focused);

  const core: [string, Mod][] = [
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
  css += rule(
    [
      S`${cls(ui, "BasicHome")}${cls(ui, "OpaqueBackground")}`,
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
      S`${cls(page, "GamepadPage")}${cls(page, "DialogBackground")}`,
      S`.BasicUI ${cls(libSettings, "LibrarySettings")}`,
      S`.BasicUI ${cls(content, "ContentManagement")}`,
      S`.BasicUI ${cls(asset, "GreyBackground")}`,
      cls(toast, "StandardTemplateContainer"),
      cls(toast, "StandardTemplate"),
      cls(toast, "ShortTemplate"),
      cls(toast, "PinnedTemplate"),
      ".GamepadMode.friendlist",
      ".GamepadMode.friendlist .FriendsListSteamDeckTabs",
      ".GamepadMode.friendlist .TabPanelHeader",
      ".GamepadMode .multiChatDialog",
      ".multiChatDialog.GamepadMode",
    ],
    BLACK,
  );
  css += rule(
    [
      cls(details, "AppDetailsRoot"),
      S`${cls(dialog, "ModalPosition")} > ${cls(dialog, "GamepadDialogContent")}`,
      cls(throbber, "Container"),
      S`${cls(qam, "Menu")}::before`,
      ".settings-container",
      ".spinnyboi",
    ],
    "background: #000 !important",
  );
  css += rule([cls(qam, "Title")], `${BLACK}; box-shadow: none`);
  css += rule([S`${cls(header, "Header")}::before`, S`${cls(header, "Header")}${cls(header, "InQuickAccess")}`], `${BLACK} !important; box-shadow: none !important`);
  css += rule([cls(footer, "BasicFooter")], `${BLACK} !important; border-top: 1px solid var(--hs-line) !important`);
  css += rule([S`${cls(ui, "GamepadDialogOverlay")} .ModalOverlayBackground`], "background: rgba(0, 0, 0, 0.88) !important");
  css += rule([cls(search, "SearchFieldBackground"), cls(search, "SearchBox")], "background: #000 !important; border: 1px solid var(--hs-line)");
  // Context menus: black items, purple focus. (Not !important: that would break the focus colour.)
  css += rule([cls(ctx, "contextMenuItem"), cls(basicCtx, "contextMenuItem")], BLACK);
  css += rule([cls(ctx, "contextMenuContents")], `${BLACK}; box-shadow: 0 0 0 1px var(--hs-line), 0 12px 40px #000`);
  css += rule([S`${cls(dialog, "Field")}${cls(dialog, "WithBottomSeparatorStandard")}::after`], "background: var(--hs-line)");

  // ---------- purple accents ----------
  css += rule([S`${cls(qam, "Tab")}${cls(qam, "Selected")}`, S`${cls(qam, "Tab")}${cls(qam, "Selected")}.gpfocus`], "background: var(--hs-accent-soft) !important; color: #fff");
  css += rule([S`${cls(menu, "Item")}.gpfocus`], "background: var(--hs-accent-soft) !important");
  css += rule([S`${cls(menu, "Item")} ${cls(menu, "ActiveDot")}`], "background: var(--hs-accent) !important");
  css += rule([S`${cls(tabs, "Tab")}${cls(tabs, "Selected")}`], "background: var(--hs-accent-soft) !important; color: #fff !important");
  css += rule(
    [S`${cls(dialog, "Field")}${cls(dialog, "HighlightOnFocus")}.gpfocus`, S`${cls(dialog, "Field")}${cls(dialog, "HighlightOnFocus")}.gpfocuswithin`],
    "background: var(--hs-accent-soft) !important",
  );
  css += rule([S`${cls(dialog, "ToggleRail")}::before`], "background: var(--hs-accent) !important");
  css += rule([cls(sliderTrack, "SliderTrack")], "--left-track-color: var(--hs-accent) !important");
  css += rule([S`${cls(slider, "SliderNotchTick")}${cls(slider, "TickActive")}`], "background-color: var(--hs-accent) !important");
  css += rule(["button.DialogButton"], "background: var(--hs-raised) !important; color: #fff");
  css += rule(["button.DialogButton.gpfocus", "button.DialogButton:hover"], "background: var(--hs-accent-strong) !important; color: #fff !important");
  css += rule([S`${cls(ctx, "contextMenuItem")}${cls(ctx, "Focused")}`, S`${cls(basicCtx, "contextMenuItem")}${cls(basicCtx, "Focused")}`], "background: var(--hs-accent-strong) !important; color: #fff !important");
  // The Play button on a game's page.
  css += rule(
    [S`${cls(play, "Green")} ${cls(play, "ButtonChild")}`, S`.BasicUI ${cls(play, "Green")} ${cls(play, "ButtonChild")}`],
    "background: linear-gradient(to right, var(--hs-accent), var(--hs-accent-strong)) !important; color: #fff !important",
  );

  // OLED: Steam's bright white icons become a dim purple (white -> about #9782be, still ~5.7:1
  // against black), and the text next to them a soft lavender instead of near-white.
  const ICON = "filter: brightness(0.45) sepia(1) hue-rotate(220deg) saturate(1.5) !important";
  css += rule(
    [
      S`${cls(header, "Header")} svg`,
      S`${cls(header, "Header")} img`,
      S`${cls(footer, "FooterLegend")} svg`,
      S`${cls(footer, "FooterLegend")} img`,
      S`${cls(qam, "Tab")} svg`,
      S`${cls(menu, "ItemIcon")} svg`,
      S`${cls(menu, "ItemIcon")} img`,
    ],
    ICON,
  );
  css += rule([cls(header, "Header"), cls(footer, "FooterLegend")], "color: #b3a2d3 !important");

  // Steam's focus pulse animations: grey -> purple.
  for (const mod of [ui, tabs, ctx, qam]) {
    if (!mod) continue;
    for (const [key, name] of Object.entries(mod)) {
      if (!/^ItemFocusAnim-(darkGrey|darkerGrey|grey)(-nocolor)?$/.test(key) || typeof name !== "string") continue;
      const color = key.endsWith("-nocolor") ? "" : " color: #fff;";
      css += `@keyframes ${name.trim().split(/\s+/)[0]} { 0% { background-color: rgba(168, 85, 247, 0.36);${color} } 100% { background-color: var(--hs-accent-soft);${color} } }\n`;
    }
  }
  return { css, rules: ruleCount, missing };
}

export const buildThemeCss = () => buildTheme().css;

const STYLE_ID = "home-shelf-oled-theme";

export interface ThemeStatus {
  on: boolean;
  /** Theme rules that found their Steam classes. */
  rules: number;
  /** Steam windows the theme is in right now. */
  windows: number;
  /** Steam class lists not found (yet). */
  missing: string[];
  error?: string;
}

/** Puts the theme into Steam's main UI window and every Steam popup (Quick Access, menus, toasts). */
export class OledTheme {
  private docs = new Set<Document>();
  private css = "";
  private build?: ThemeBuild;
  private error?: string;
  private on = false;
  private watchingPopups = false;
  private unsubscribe?: { Unregister(): void };
  private timer?: ReturnType<typeof setInterval>;
  private ticks = 0;
  private listeners = new Set<(s: ThemeStatus) => void>();
  private last = "";

  start() {
    if (this.on) return;
    this.on = true;
    this.ticks = 0;
    this.rebuild();
    this.sweep();
    // Keep checking rather than giving up after a while: Steam's UI may still be starting, it
    // loads parts of itself (and their class names) later, and it can rebuild its windows
    // without reloading Decky's plugins.
    this.timer = setInterval(() => this.check(), 3000);
  }

  private check() {
    this.ticks++;
    // Every 3 s for the first two minutes, then every 15 s.
    if (this.ticks > 40 && this.ticks % 5) return;
    if (!this.build || this.build.missing.length || !this.build.rules) this.rebuild();
    this.sweep();
  }

  private rebuild() {
    try {
      this.build = buildTheme();
      this.css = this.build.css;
      this.error = undefined;
      this.docs.forEach((doc) => this.inject(doc));
    } catch (e) {
      this.error = String((e as any)?.message ?? e);
      console.error("[Home Shelf] OLED theme could not be built", e);
    }
    this.notify();
  }

  private sweep() {
    // Forget windows that have closed.
    this.docs.forEach((doc) => {
      try {
        if (!doc.defaultView) this.docs.delete(doc);
      } catch {
        this.docs.delete(doc);
      }
    });
    try {
      const sp = findSP();
      if (sp?.document) this.inject(sp.document);
    } catch {
      /* Steam UI not ready yet */
    }
    try {
      (window as any).g_PopupManager?.GetPopups?.()?.forEach?.((p: any) => this.inject(p?.m_popup?.document));
    } catch {
      /* no popups */
    }
    if (!this.watchingPopups) {
      try {
        const pm = (window as any).g_PopupManager;
        if (pm?.AddPopupCreatedCallback) {
          this.watchingPopups = true;
          this.unsubscribe = pm.AddPopupCreatedCallback((popup: any) => {
            // The new window's document needs a moment to exist.
            [0, 300, 1500].forEach((ms) => setTimeout(() => this.inject(popup?.m_popup?.document), ms));
          });
        }
      } catch {
        /* the regular sweep still reaches popups */
      }
    }
    this.notify();
  }

  inject(doc: Document | undefined | null) {
    if (!this.on || !this.css) return;
    try {
      if (!doc?.head) return;
      let el = doc.getElementById(STYLE_ID) as HTMLStyleElement | null;
      if (!el) {
        el = doc.createElement("style");
        el.id = STYLE_ID;
        doc.head.appendChild(el);
      }
      if (el.textContent !== this.css) el.textContent = this.css;
      this.docs.add(doc);
    } catch {
      /* window closing */
    }
  }

  stop() {
    this.on = false;
    clearInterval(this.timer);
    try {
      this.unsubscribe?.Unregister();
    } catch {
      /* ignore */
    }
    this.unsubscribe = undefined;
    this.watchingPopups = false;
    this.docs.forEach((doc) => {
      try {
        doc.getElementById(STYLE_ID)?.remove();
      } catch {
        /* window already gone */
      }
    });
    this.docs.clear();
    this.notify();
  }

  status(): ThemeStatus {
    return {
      on: this.on,
      rules: this.build?.rules ?? 0,
      windows: this.docs.size,
      missing: this.build?.missing ?? [],
      error: this.error,
    };
  }

  /** Calls `fn` whenever the status changes; returns an unsubscribe function. */
  onStatus(fn: (s: ThemeStatus) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notify() {
    const s = this.status();
    const key = JSON.stringify(s);
    if (key === this.last) return;
    this.last = key;
    this.listeners.forEach((l) => l(s));
  }
}

/** The one theme instance, shared by the plugin and its Quick Access panel. */
export const theme = new OledTheme();

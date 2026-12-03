// Browser stand-ins for @decky/ui so the real Home Shelf components can render outside Steam.
// Only the preview uses this file; on the Deck, Decky Loader provides the real components.
//
// Steam's CSS class modules are mocked with made-up class names, and the mock components below
// carry them, styled in Steam's default grey/blue (see build.mjs). That way the plugin's real
// OLED theme (src/theme.ts) builds its selectors from these maps exactly as it does on the Deck.
import { ReactNode, forwardRef, useState } from "react";
import { createRoot, Root } from "react-dom/client";

const mod = (name: string, keys: string[]) => Object.fromEntries(keys.map((k) => [k, `${name}_${k}_x1`]));

export const staticClasses = { Title: "mock-title" };
export const footerClasses = mod("footer", ["BasicFooter", "FooterLegend"]);
export const gamepadUIClasses = mod("gamepadui", ["BasicUiRoot", "BasicHome", "OpaqueBackground", "GamepadDialogOverlay", "ItemFocusAnim-darkerGrey"]);
export const gamepadTabbedPageClasses = mod("gamepadtabbedpage", ["GamepadTabbedPage", "Tab", "Selected", "TabContents", "TabContentsScroll", "TabHeaderRowWrapper"]);
export const gamepadContextMenuClasses = mod("gamepadcontextmenu", ["BasicContextMenuModal", "contextMenu", "contextMenuContents", "contextMenuItem", "Focused"]);
export const quickAccessMenuClasses = mod("quickaccessmenu", ["QuickAccessMenu", "Tab", "Selected", "Title", "Menu"]);
export const mainMenuAppRunningClasses = mod("mainmenu", ["Menu", "Item", "ActiveDot", "ItemIcon"]);
export const gamepadDialogClasses = mod("gamepaddialog", ["Field", "HighlightOnFocus", "WithBottomSeparatorStandard", "ToggleRail", "Toggle", "ModalPosition", "GamepadDialogContent"]);
export const gamepadSliderClasses = mod("gamepadslider", ["SliderNotchTick", "TickActive", "SliderHandle"]);
export const gamepadLibraryClasses = mod("gamepadlibrary", ["GamepadLibrary"]);
export const basicAppDetailsSectionStylerClasses = mod("basicappdetailssectionstyler", ["AppDetailsRoot", "AppDetailsContent"]);
export const appDetailsClasses = mod("appdetails", ["ScrollContainer", "Glassy"]);
export const appActionButtonClasses = mod("appactionbutton", ["Green", "ButtonChild", "PlayButton"]);
export const searchBarClasses = mod("searchbar", ["SearchFieldBackground", "SearchBox"]);
export const toastClasses = mod("toast", ["StandardTemplateContainer", "StandardTemplate", "ShortTemplate", "PinnedTemplate"]);
export const libraryAssetImageClasses = mod("libraryassetimage", ["GreyBackground"]);
export const headerClasses = mod("header", ["Header", "InQuickAccess"]);
export const sliderTrackClasses = mod("gamepadslidertrack", ["SliderTrack", "SliderControl"]);

const ALL_MODULES = [
  footerClasses, gamepadUIClasses, gamepadTabbedPageClasses, gamepadContextMenuClasses, quickAccessMenuClasses,
  mainMenuAppRunningClasses, gamepadDialogClasses, gamepadSliderClasses, gamepadLibraryClasses,
  basicAppDetailsSectionStylerClasses, appDetailsClasses, appActionButtonClasses, searchBarClasses, toastClasses,
  libraryAssetImageClasses, headerClasses, sliderTrackClasses,
];
export const findClassModule = (filter: (m: any) => boolean) => ALL_MODULES.find(filter);
export const findSP = () => window;
export const Router: any = undefined; // Steam's window store; nav.ts falls back to Navigation.Navigate

export enum NavEntryPositionPreferences {
  FIRST,
  LAST,
  MAINTAIN_X,
  MAINTAIN_Y,
  PREFERRED_CHILD,
}
const mockNavigate = (path: string) => window.dispatchEvent(new CustomEvent("mock-navigate", { detail: path }));
export const Navigation = {
  Navigate: mockNavigate,
  NavigateToSteamWeb: (url: string) => mockNavigate(url),
  NavigateToChat: () => mockNavigate("(friends & chat)"),
  NavigateToLibraryTab: () => mockNavigate("(library)"),
  OpenQuickAccessMenu: (tab?: number) => mockNavigate(`(quick access, tab ${tab})`),
};
export function afterPatch() {
  return { unpatch() {} };
}

/** Steam marks the focused element with .gpfocus; do the same on DOM focus. */
const gpfocus = {
  onFocus: (e: any) => e.currentTarget.classList.add("gpfocus"),
  onBlur: (e: any) => e.currentTarget.classList.remove("gpfocus"),
};

export const Focusable = forwardRef<HTMLDivElement, any>(function Focusable(props, ref) {
  // How many times buttons get drawn (tests use this to check covers don't redraw for nothing).
  (window as any).__hsFocusableRenders = ((window as any).__hsFocusableRenders ?? 0) + 1;
  const {
    children,
    focusClassName,
    focusWithinClassName: _fw,
    noFocusRing: _nf,
    onActivate,
    onCancel: _oc,
    "flow-children": _flow,
    onOKActionDescription,
    onSecondaryActionDescription,
    onOptionsActionDescription,
    onMenuActionDescription,
    onCancelActionDescription: _cad,
    onSecondaryButton,
    onOptionsButton,
    onMenuButton,
    onOKButton: _ok,
    onCancelButton,
    onGamepadFocus,
    onGamepadBlur: _gb,
    actionDescriptionMap: _adm,
    preferredFocus: _pf,
    navEntryPreferPosition: _nep,
    onButtonDown: _bd,
    onButtonUp: _bu,
    onGamepadDirection,
    className,
    onFocus,
    onBlur,
    ...rest
  } = props;
  const [focused, setFocused] = useState(false);
  const leaf = !!(onActivate || onSecondaryButton);
  const legend = leaf
    ? JSON.stringify({
        a: onOKActionDescription ?? "Select",
        x: onSecondaryActionDescription,
        menu: onMenuActionDescription ?? onOptionsActionDescription,
      })
    : undefined;
  return (
    <div
      ref={ref}
      {...rest}
      className={[className, focused && focusClassName].filter(Boolean).join(" ")}
      tabIndex={leaf ? 0 : undefined}
      data-nav={leaf ? "1" : undefined}
      data-legend={legend}
      onFocus={(e) => {
        if (e.target === e.currentTarget) {
          setFocused(true);
          onGamepadFocus?.(e);
        }
        onFocus?.(e);
      }}
      onBlur={(e) => {
        if (e.target === e.currentTarget) setFocused(false);
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        // Keys typed in a text box reach the Focusable around it (like the D-pad on a Steam text
        // field), once.
        const fromInput = (e.target as HTMLElement).tagName === "INPUT" && !(e.nativeEvent as any).__mockHandled;
        if (e.target !== e.currentTarget && !fromInput) return;
        (e.nativeEvent as any).__mockHandled = true;
        // Arrow keys stand in for the D-pad. Like Steam, the component's onGamepadDirection gets
        // first go; only if it doesn't prevent the default does the mock do its own (deliberately
        // dumb) move, so the preview shows whether the plugin handles a direction itself.
        const dirs: Record<string, number> = { ArrowUp: 9, ArrowDown: 10, ArrowLeft: 11, ArrowRight: 12 };
        if (e.key in dirs) {
          e.preventDefault();
          const ev = new CustomEvent("vgp_ondirection", { detail: { button: dirs[e.key] }, cancelable: true });
          onGamepadDirection?.(ev);
          if (!ev.defaultPrevented && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
            (window as any).__mockDefaultMoves = ((window as any).__mockDefaultMoves ?? 0) + 1;
          }
        }
        if (e.key === "Enter") onActivate?.(e);
        if (e.key === "Escape" || (e.key === "Backspace" && !fromInput)) onCancelButton?.(e);
        if (e.key === "x") onSecondaryButton?.(e);
        if (e.key === "m") (onMenuButton ?? onOptionsButton)?.(e);
      }}
    >
      {children}
    </div>
  );
});

// ---------- context menu ----------
const ctx = gamepadContextMenuClasses;
let menuRoot: Root | null = null;
let menuHost: HTMLDivElement | null = null;
const closeMenu = () => {
  menuRoot?.unmount();
  menuHost?.remove();
  menuRoot = null;
  menuHost = null;
};

export function showContextMenu(children: ReactNode, parent?: EventTarget) {
  closeMenu();
  const r = (parent as HTMLElement | undefined)?.getBoundingClientRect?.();
  menuHost = document.createElement("div");
  menuHost.className = "mock-ctx-backdrop";
  document.body.appendChild(menuHost);
  menuRoot = createRoot(menuHost);
  menuRoot.render(
    <div className="mock-ctx" style={{ left: r ? r.right + 12 : 200, top: r ? r.top + 20 : 120 }}>
      {children}
    </div>,
  );
  return { Hide: closeMenu, Show() {} };
}

export function Menu({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <div className={`mock-menu ${ctx.contextMenuContents}`}>
      <div className="mock-menu-label">{label}</div>
      {children}
    </div>
  );
}

export function MenuItem({ children, onSelected, tone, disabled }: { children?: ReactNode; onSelected?: () => void; tone?: string; disabled?: boolean }) {
  return (
    <div
      className={`mock-menu-item ${ctx.contextMenuItem}${tone === "destructive" ? " mock-destructive" : ""}${disabled ? " mock-disabled" : ""}`}
      tabIndex={0}
      aria-disabled={disabled || undefined}
      onFocus={(e) => e.currentTarget.classList.add(ctx.Focused)}
      onBlur={(e) => e.currentTarget.classList.remove(ctx.Focused)}
      onClick={() => {
        if (disabled) return;
        closeMenu();
        onSelected?.();
      }}
    >
      {children}
    </div>
  );
}

// ---------- Quick Access panel pieces ----------
const dlg = gamepadDialogClasses;
const field = `mock-field ${dlg.Field} ${dlg.HighlightOnFocus} ${dlg.WithBottomSeparatorStandard}`;

export function PanelSection({ title, children }: { title?: string; children?: ReactNode }) {
  return (
    <div className="mock-section">
      {title && <div className="mock-section-title">{title}</div>}
      {children}
    </div>
  );
}

export function PanelSectionRow({ children }: { children?: ReactNode }) {
  return <div className="mock-row">{children}</div>;
}

export function ToggleField({ label, description, checked, onChange }: any) {
  return (
    <div className={field} tabIndex={0} {...gpfocus} onClick={() => onChange?.(!checked)}>
      <div className="mock-field-top">
        <div className="mock-label">{label}</div>
        <div className={`mock-toggle ${dlg.Toggle}${checked ? " on" : ""}`}>
          <div className={`mock-toggle-rail ${dlg.ToggleRail}`} />
          <div className="mock-toggle-knob" />
        </div>
      </div>
      {description && <div className="mock-desc">{description}</div>}
    </div>
  );
}

export function SliderField({ label, value, min = 0, max = 100, showValue, valueSuffix = "", notchLabels }: any) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className={field} tabIndex={0} {...gpfocus}>
      <div className="mock-field-top">
        <div className="mock-label">{label}</div>
        {showValue && (
          <div className="mock-value">
            {value}
            {valueSuffix}
          </div>
        )}
      </div>
      <div className={`mock-slider ${sliderTrackClasses.SliderTrack}`} style={{ ["--pct" as any]: `${pct}%` }}>
        <div className="mock-slider-knob" style={{ left: `${pct}%` }} />
      </div>
      {notchLabels && (
        <div className="mock-notches">
          {notchLabels.map((n: any) => (
            <span key={n.notchIndex}>{n.label}</span>
          ))}
        </div>
      )}
    </div>
  );
}

export function ButtonItem({ label, description, children, onClick, disabled }: any) {
  return (
    <div className={field}>
      {label && <div className="mock-label">{label}</div>}
      {description && <div className="mock-desc">{description}</div>}
      <button className="DialogButton mock-button" {...gpfocus} disabled={disabled} onClick={onClick}>
        {children}
      </button>
    </div>
  );
}

// ---------- text field (Steam's: pressing A on it brings up the on-screen keyboard) ----------
export function TextField({ label, description, value, onChange, placeholder, onKeyDown, bShowClearAction: _c, focusOnMount: _f, ...rest }: any) {
  return (
    <div className={`mock-textfield${label ? ` ${field}` : ""}`}>
      {label && <div className="mock-label">{label}</div>}
      <input
        {...rest}
        className="mock-input"
        type="text"
        value={value ?? ""}
        placeholder={placeholder}
        onChange={onChange}
        onKeyDown={onKeyDown}
        onFocus={(e) => {
          e.currentTarget.classList.add("gpfocus");
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          e.currentTarget.classList.remove("gpfocus");
          rest.onBlur?.(e);
        }}
      />
      {description && <div className="mock-desc">{description}</div>}
    </div>
  );
}

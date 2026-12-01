// Browser stand-ins for @decky/ui so the real Home Shelf components can render outside Steam.
// Only the preview uses this file; on the Deck, Decky Loader provides the real components.
import { ReactNode, forwardRef, useState } from "react";
import { createRoot, Root } from "react-dom/client";

export const staticClasses = { Title: "mock-title" };
export const footerClasses = { BasicFooter: "mock-basic-footer" };
export enum NavEntryPositionPreferences {
  FIRST,
  LAST,
  MAINTAIN_X,
  MAINTAIN_Y,
  PREFERRED_CHILD,
}
export const Navigation = { Navigate: (path: string) => console.log("[mock] navigate", path) };
export function afterPatch() {
  return { unpatch() {} };
}

export const Focusable = forwardRef<HTMLDivElement, any>(function Focusable(props, ref) {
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
    onCancelButton: _cb,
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
        if (e.target !== e.currentTarget) return;
        // Arrow keys stand in for the D-pad: left/right along a row, up/down via the component.
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          const sibs = [...(e.currentTarget.parentElement?.children ?? [])] as HTMLElement[];
          const i = sibs.indexOf(e.currentTarget);
          sibs[e.key === "ArrowLeft" ? i - 1 : i + 1]?.focus();
          e.preventDefault();
        }
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          onGamepadDirection?.(
            new CustomEvent("vgp_ondirection", { detail: { button: e.key === "ArrowUp" ? 9 : 10 }, cancelable: true }),
          );
          e.preventDefault();
        }
        if (e.key === "Enter") onActivate?.(e);
        if (e.key === "x") onSecondaryButton?.(e);
        if (e.key === "m") (onMenuButton ?? onOptionsButton)?.(e);
      }}
    >
      {children}
    </div>
  );
});

// ---------- context menu ----------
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
    <div className="mock-menu">
      <div className="mock-menu-label">{label}</div>
      {children}
    </div>
  );
}

export function MenuItem({ children, onSelected, tone }: { children?: ReactNode; onSelected?: () => void; tone?: string }) {
  return (
    <div
      className={`mock-menu-item${tone === "destructive" ? " mock-destructive" : ""}`}
      tabIndex={0}
      onClick={() => {
        closeMenu();
        onSelected?.();
      }}
    >
      {children}
    </div>
  );
}

// ---------- Quick Access panel pieces ----------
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
    <div className="mock-field" tabIndex={0} onClick={() => onChange?.(!checked)}>
      <div className="mock-field-top">
        <div className="mock-label">{label}</div>
        <div className={`mock-toggle${checked ? " on" : ""}`}>
          <div />
        </div>
      </div>
      {description && <div className="mock-desc">{description}</div>}
    </div>
  );
}

export function SliderField({ label, value, min = 0, max = 100, showValue, valueSuffix = "", notchLabels }: any) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="mock-field">
      <div className="mock-field-top">
        <div className="mock-label">{label}</div>
        {showValue && (
          <div className="mock-value">
            {value}
            {valueSuffix}
          </div>
        )}
      </div>
      <div className="mock-slider">
        <div className="mock-slider-fill" style={{ width: `${pct}%` }} />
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

export function ButtonItem({ label, description, children, onClick }: any) {
  return (
    <div className="mock-field">
      {label && <div className="mock-label">{label}</div>}
      {description && <div className="mock-desc">{description}</div>}
      <div className="mock-button" tabIndex={0} onClick={onClick}>
        {children}
      </div>
    </div>
  );
}

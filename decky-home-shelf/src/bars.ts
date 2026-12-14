import { footerClasses } from "@decky/ui";
import { cls, findMod, pick } from "./classes";

/**
 * Slides Steam's top bar (clock, battery, search) and bottom bar (button hints) out of the way
 * while Home Shelf is on screen, and back in when asked. Everything is undone on dispose().
 *
 * Both bars are found by Steam's own class names; as a fallback, by what they look like: the
 * full-width strips touching the top and bottom edges of the window. If neither works, the bar
 * is simply left alone.
 */
export class Bars {
  private doc: Document;
  private win: Window;
  private style: HTMLStyleElement;
  private tagged = new Set<HTMLElement>();
  private rescan: ReturnType<typeof setInterval>;
  private edgeTimer?: ReturnType<typeof setTimeout>;
  private topHidden = false;
  private bottomHidden = false;
  // Steam's own class names for the bars, looked up once.
  private footerSel = cls(pick(footerClasses, (m) => m.QuickAccessFooter), "BasicFooter");
  private headerSel = (() => {
    const header = findMod((m) => m.Header && m.InQuickAccess);
    const top = cls(header, "Header");
    const inQam = cls(header, "InQuickAccess");
    return top && inQam ? `${top}:not(${inQam})` : undefined;
  })();

  /** `onTopEdge`: a finger or mouse at the top edge (Home shows its own top bar instead of Steam's). */
  constructor(
    private root: HTMLElement,
    private onTopEdge?: () => void,
  ) {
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

  private strip(edge: "top" | "bottom"): HTMLElement | null {
    const w = this.win.innerWidth;
    const h = this.win.innerHeight;
    const y = edge === "top" ? 14 : h - 14;
    for (const fx of [0.97, 0.9, 0.8, 0.6, 0.4]) {
      // Everything stacked at that point, not just the top one: an overlay (Quick Access,
      // a dimmer) may be lying over the bar.
      for (const hit of this.doc.elementsFromPoint(w * fx, y)) {
        let el = hit as HTMLElement | null;
        while (el && el !== this.doc.body && el !== this.doc.documentElement) {
          if (this.root.contains(el)) break;
          const r = el.getBoundingClientRect();
          const touches = edge === "top" ? r.top <= 2 : r.bottom >= h - 2;
          if (touches && r.width >= w * 0.9 && r.height >= 24 && r.height <= 120) return el;
          el = el.parentElement;
        }
      }
    }
    return null;
  }

  private mark(el: HTMLElement | null, which: "top" | "bottom") {
    if (!el || this.root.contains(el)) return;
    el.setAttribute("data-hs-bar", which);
    this.tagged.add(el);
  }

  tag() {
    // Only look while a bar is showing; hidden ones can't be hit-tested.
    if (!this.topHidden) this.mark(this.strip("top"), "top");
    if (!this.bottomHidden) this.mark(this.strip("bottom"), "bottom");
    if (this.footerSel) this.doc.querySelectorAll<HTMLElement>(this.footerSel).forEach((el) => this.mark(el, "bottom"));
    // The top bar; the same component also heads Quick Access, which must be left alone.
    if (this.headerSel) this.doc.querySelectorAll<HTMLElement>(this.headerSel).forEach((el) => this.mark(el, "top"));
  }

  private apply() {
    const html = this.doc.documentElement.classList;
    html.toggle("hs-top-hidden", this.topHidden);
    html.toggle("hs-bottom-hidden", this.bottomHidden);
  }

  /** Bring back Steam's bars: both by default, or just the bottom one (button hints). */
  show(top = true, bottom = true) {
    if (top) this.topHidden = false;
    if (bottom) this.bottomHidden = false;
    this.apply();
  }

  hide() {
    if (this.topHidden && this.bottomHidden) return; // already out of the way: nothing to do on each move
    this.tag();
    this.topHidden = true;
    this.bottomHidden = true;
    this.apply();
  }

  // Focus anywhere outside the grid (the bars themselves, Quick Access, the main menu, a
  // context menu) brings the bars back, so their button hints are there when you need them.
  // The grid hides them again when a box gets focus.
  private onFocusIn = (e: FocusEvent) => {
    const t = e.target as Node | null;
    if (t && !this.root.contains(t)) this.show();
  };

  // Mouse or finger at the bottom edge brings back the button hints; at the top edge, Home's
  // own top bar (or Steam's, if Home doesn't have one).
  private onPointer = (e: PointerEvent) => {
    const h = this.win.innerHeight;
    if (e.clientY <= 44 || e.clientY >= h - 44) {
      clearTimeout(this.edgeTimer);
      const atTop = e.clientY <= 44;
      if (atTop && this.onTopEdge) this.onTopEdge();
      this.show(atTop && !this.onTopEdge, true);
    } else if (!this.topHidden || !this.bottomHidden) {
      clearTimeout(this.edgeTimer);
      this.edgeTimer = setTimeout(() => this.hide(), 1200);
    }
  };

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

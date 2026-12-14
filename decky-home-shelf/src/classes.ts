import { findClassModule } from "@decky/ui";

/** A Steam CSS class module: readable name -> hashed class name(s) for this Steam build. */
export type Mod = Record<string, string> | void | undefined | null;

/** True for a CSS class module: a plain object whose values are all class-name strings. */
const isClassModule = (m: any): m is Record<string, string> => {
  if (!m || typeof m !== "object" || m.__esModule || m === window) return false;
  const keys = Object.keys(m);
  if (!keys.length || (keys.length === 1 && m.version) || (keys.length > 1000 && m.AboutSettings)) return false;
  return keys.every((k) => !Object.getOwnPropertyDescriptor(m, k)?.get && typeof m[k] === "string");
};

const matches = (filter: (m: any) => boolean, m: any) => {
  try {
    return !!filter(m);
  } catch {
    return false;
  }
};

/**
 * Steam's own module list, read directly. Decky's class list is a snapshot taken when Decky
 * starts; any part of Steam's UI that loads later (or a Decky version that maps a module
 * differently) is missing from it. Reading Steam's modules again finds those.
 */
let steamRequire: any;
const live: Record<string, string>[] = [];
const seen = new Set<string>();
let lastScan = 0;

function steamModules(): Record<string, string>[] {
  // One look per theme rebuild is plenty.
  if (Date.now() - lastScan < 1000) return live;
  lastScan = Date.now();
  try {
    if (!steamRequire) {
      const chunks = (window as any).webpackChunksteamui;
      // Webpack runs a pushed chunk's callback with its internal require function.
      chunks?.push?.([[Symbol("home-shelf")], {}, (r: any) => (steamRequire = r)]);
    }
    const ids = steamRequire?.m ? Object.keys(steamRequire.m) : [];
    if (ids.length === seen.size) return live;
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      try {
        const mod = steamRequire(id);
        for (const m of [mod, mod?.default]) if (isClassModule(m)) live.push(m);
      } catch {
        /* a module's side effect failed; it isn't a class list */
      }
    }
  } catch {
    /* not webpack Steam */
  }
  return live;
}

/** Finds a Steam class module by the classes it's known to contain. */
export const findMod = (filter: (m: any) => boolean): Mod => {
  try {
    const m = findClassModule(filter);
    if (m) return m;
  } catch {
    /* fall through */
  }
  return steamModules().find((m) => matches(filter, m));
};

/** Decky's named class map when it has one, otherwise the module that matches `filter`. */
export const pick = (named: unknown, filter: (m: any) => boolean): Mod =>
  named && typeof named === "object" && Object.keys(named).length ? (named as Record<string, string>) : findMod(filter);

/** ".a.b" selector for a class map entry (entries can hold several space-separated classes). */
export const cls = (mod: Mod, key: string): string | undefined => {
  const v = mod?.[key];
  if (typeof v !== "string" || !v.trim()) return undefined;
  const esc = (s: string) => ((globalThis as any).CSS?.escape ? (globalThis as any).CSS.escape(s) : s);
  return v
    .trim()
    .split(/\s+/)
    .map((c) => "." + esc(c))
    .join("");
};

/** Selector template: S`${a}${b}.gpfocus` gives undefined if any class is missing. */
export const S = (strings: TemplateStringsArray, ...parts: (string | undefined)[]) =>
  parts.some((p) => !p) ? undefined : strings.reduce((acc, s, i) => acc + s + (parts[i] ?? ""), "");

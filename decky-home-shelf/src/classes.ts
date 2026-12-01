import { findClassModule } from "@decky/ui";

/** A Steam CSS class module: readable name -> hashed class name(s) for this Steam build. */
export type Mod = Record<string, string> | void | undefined | null;

/** Finds a Steam class module by the classes it's known to contain. */
export const findMod = (filter: (m: any) => boolean): Mod => {
  try {
    return findClassModule(filter);
  } catch {
    return undefined;
  }
};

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

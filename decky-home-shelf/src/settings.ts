import { callable } from "@decky/api";
import { useEffect, useState } from "react";

export interface Settings {
  /** Replace Steam's Home with the grid. Off = Steam's normal Home. */
  enabled: boolean;
  /** App IDs hidden from Home (only from Home: Steam and the Library are untouched). */
  hidden: number[];
  /** Family accounts (account IDs) whose shared games are kept off Home. */
  hiddenLenders: number[];
  /** Steam collections (IDs) shown as one cover on Home instead of each game. */
  combined: string[];
  /** Your own groups: every game with this word in its name shows as one cover ("Futanari"). */
  keywordGroups: string[];
  /** Show each game series (Halo, Final Fantasy, ...) as one cover. */
  groupSeries: boolean;
  /** Series (keys) you chose to show as separate games again. */
  splitSeries: string[];
  /** Games (app IDs) you took out of their series: always shown on their own. */
  ungrouped: number[];
  /** Box art per row. (Was "columns" with 7 by default; renamed so older installs get the new, larger default.) */
  perRow: number;
  /** The small row at the top with every game you've played, newest first. */
  showRecent: boolean;
  includeNonSteam: boolean;
  /** Slide Steam's top and bottom bars away on Home until you go up to them. */
  autoHideBars: boolean;
  /** The selected game's art behind the grid. */
  backdrop: boolean;
  /** Background shows the selected game; off = always the most recently played one. */
  followFocus: boolean;
  blur: number;
  dim: number;
  /** Seconds without input before Home dims itself (0 = never). */
  idleSeconds: number;
  /** Black backgrounds and purple highlights across all of Steam's Game Mode UI. */
  oledTheme: boolean;
  /** CPU and GPU temperatures in Home's top bar, next to the clock. */
  showTemps: boolean;
  /** Temperatures in °F instead of °C. */
  fahrenheit: boolean;
}

export const DEFAULTS: Settings = {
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

const loadFromBackend = callable<[], Partial<Settings> | null>("get_settings");
const saveToBackend = callable<[settings: Settings], boolean>("save_settings");

const clamp = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;

const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

/** Keywords: trimmed, up to 40 characters, no repeats (ignoring case). */
export function words(v: unknown): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const w of Array.isArray(v) ? v : []) {
    if (typeof w !== "string") continue;
    const t = w.replace(/\s+/g, " ").trim().slice(0, 40);
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out;
}

function normalize(raw: Partial<Settings> | null | undefined): Settings {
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

let current: Settings = { ...DEFAULTS };
const listeners = new Set<(s: Settings) => void>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;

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

export async function initSettings(): Promise<void> {
  try {
    current = normalize(await loadFromBackend());
  } catch (e) {
    console.error("[Home Shelf] could not load settings, using defaults", e);
  }
  emit();
}

export function flushSettings() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    saveToBackend(current).catch(() => {});
  }
}

export const getSettings = () => current;

/** Calls `fn` now and on every change; returns an unsubscribe function. */
export function watchSettings(fn: (s: Settings) => void): () => void {
  listeners.add(fn);
  fn(current);
  return () => {
    listeners.delete(fn);
  };
}

export function updateSettings(patch: Partial<Settings>) {
  current = normalize({ ...current, ...patch });
  emit();
  persist();
}

export function hideFromHome(appid: number) {
  if (!current.hidden.includes(appid)) updateSettings({ hidden: [...current.hidden, appid] });
}

export function showOnHome(appid: number) {
  updateSettings({ hidden: current.hidden.filter((id) => id !== appid) });
}

export function useSettings(): Settings {
  const [s, setS] = useState(current);
  useEffect(() => {
    listeners.add(setS);
    setS(current);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s;
}

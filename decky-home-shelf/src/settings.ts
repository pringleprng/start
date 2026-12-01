import { callable } from "@decky/api";
import { useEffect, useState } from "react";

export type TileSize = 0 | 1 | 2; // small, medium, large

export interface Settings {
  /** Replace the top of Home with the shelf. Off = Steam's normal Home. */
  enabled: boolean;
  /** App IDs hidden from Home (only from Home: Steam and the Library are untouched). */
  hidden: number[];
  maxGames: number;
  tileSize: TileSize;
  includeNonSteam: boolean;
  /** Background shows the selected game; off = always the most recently played one. */
  followFocus: boolean;
  blur: number;
  dim: number;
  /** Show Steam's own Home sections (What's New, ...) under the shelf. */
  showStockHome: boolean;
}

export const DEFAULTS: Settings = {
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

const loadFromBackend = callable<[], Partial<Settings> | null>("get_settings");
const saveToBackend = callable<[settings: Settings], boolean>("save_settings");

const clamp = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;

const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

function normalize(raw: Partial<Settings> | null | undefined): Settings {
  const s = raw ?? {};
  const hidden = Array.isArray(s.hidden)
    ? Array.from(new Set(s.hidden.filter((id) => typeof id === "number" && Number.isFinite(id))))
    : [];
  return {
    enabled: bool(s.enabled, DEFAULTS.enabled),
    hidden,
    maxGames: clamp(s.maxGames, 3, 60, DEFAULTS.maxGames),
    tileSize: clamp(s.tileSize, 0, 2, DEFAULTS.tileSize) as TileSize,
    includeNonSteam: bool(s.includeNonSteam, DEFAULTS.includeNonSteam),
    followFocus: bool(s.followFocus, DEFAULTS.followFocus),
    blur: clamp(s.blur, 0, 30, DEFAULTS.blur),
    dim: clamp(s.dim, 0, 90, DEFAULTS.dim),
    showStockHome: bool(s.showStockHome, DEFAULTS.showStockHome),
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

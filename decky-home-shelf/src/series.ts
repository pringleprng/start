import { callable } from "@decky/api";
import { useEffect, useState } from "react";

/**
 * Which series a game belongs to (Halo, Final Fantasy, ...), from these places, most precise first:
 *  1. Wikidata ("part of the series"), looked up by Steam app ID through the Python backend.
 *  2. Steam's own "Franchise" (set by the publisher): from Steam's store through the backend, or
 *     from the Steam client when it already has it.
 *  3. The title, only for real numbered series: "FINAL FANTASY" + "FINAL FANTASY II", "Portal" +
 *     "Portal 2". Two games that merely share a prefix ("Warhammer 40,000: ...") aren't a series.
 * Answers from the backend are kept in series.json, so each game is asked about once.
 */

type Answer = { series?: string[]; steam?: string[] } | string[];
const getSeries = callable<[], Record<string, Answer>>("get_series");
const lookupSeries = callable<[appids: number[]], Record<string, Answer>>("lookup_series");

let known = new Map<number, { series: string[]; steam: string[] }>();
let version = 0;
const listeners = new Set<(v: number) => void>();
const asked = new Set<number>();
let waiting = new Set<number>();
let timer: ReturnType<typeof setTimeout> | undefined;

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && !!s) : []);

function take(answer: Record<string, Answer> | null | undefined) {
  if (!answer) return;
  const next = new Map(known);
  for (const [k, v] of Object.entries(answer)) {
    if (Array.isArray(v)) next.set(Number(k), { series: strings(v), steam: [] });
    else if (v && typeof v === "object") next.set(Number(k), { series: strings(v.series), steam: strings(v.steam) });
  }
  known = next;
  version++;
  listeners.forEach((l) => l(version));
}

export async function initSeries() {
  try {
    take(await getSeries());
  } catch (e) {
    console.error("[Home Shelf] could not read the series cache", e);
  }
}

/** Ask Wikidata (via the backend) about games we don't know yet; batched, once per session each. */
export function wantSeries(appids: number[]) {
  for (const id of appids) if (!known.has(id) && !asked.has(id)) waiting.add(id);
  if (!waiting.size) return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const ids = [...waiting];
    waiting = new Set();
    ids.forEach((id) => asked.add(id));
    try {
      take(await lookupSeries(ids));
    } catch (e) {
      console.error("[Home Shelf] series lookup failed", e);
    }
  }, 1500);
}

/** Re-render when new series answers arrive. */
export function useSeriesVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    listeners.add(setV);
    setV(version);
    return () => {
      listeners.delete(setV);
    };
  }, []);
  return v;
}

export const wikidataSeries = (appid: number): string[] => known.get(appid)?.series ?? [];

/** Steam's franchise for a game: from Steam's store (via the backend), or the Steam client. */
export function steamFranchises(appid: number): string[] {
  const out = [...(known.get(appid)?.steam ?? [])];
  try {
    const assoc = (window as any).appDetailsStore?.GetAssociations?.(appid);
    for (const f of assoc?.rgFranchises ?? []) if (typeof f?.strName === "string" && f.strName && !out.includes(f.strName)) out.push(f.strName);
  } catch {
    /* not loaded */
  }
  return out;
}

const EDITION =
  /\s*[-–—:]?\s*\b(game of the year( edition)?|goty( edition)?|definitive edition|complete edition|remastered|remaster(ed)? edition|pixel remaster|enhanced edition|deluxe edition|ultimate edition|anniversary edition|director'?s cut|special edition|gold edition|hd remaster|hd)\s*$/i;

/**
 * The series part of a title, and whether the title itself says it's part of one:
 * "FINAL FANTASY IV" -> "FINAL FANTASY" (numbered), "DARK SOULS: REMASTERED" -> "DARK SOULS"
 * (the base game itself), "Warhammer 40,000: Darktide" -> "Warhammer 40,000" (neither).
 */
export function titleParts(name: string): { base: string; numbered: boolean; exact: boolean } {
  let s = name.replace(/[™®©]/g, "").trim();
  for (let i = 0; i < 2; i++) s = s.replace(EDITION, "").trim();
  s = s.replace(/\s*\((19|20)\d\d\)\s*$/, "");
  const whole = s;
  const head = s.split(/\s*[:–—]\s+|\s+-\s+/)[0];
  const base = head.replace(/\s+(\d+|[IVXLC]+)$/, "").trim(); // sequel number; capital roman numerals only
  return { base, numbered: base !== head, exact: whole === base };
}

export const titleBase = (name: string): string => titleParts(name).base;

/** Comparable form of a series name: "FINAL FANTASY", "Final Fantasy (series)" -> "final fantasy". */
export function seriesKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[™®©]/g, "")
    .replace(/\((video game )?(series|franchise)\)/g, "")
    .replace(/\b(video game series|series|franchise)\b/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** "FINAL FANTASY" -> "Final Fantasy" for names that are all capitals. */
export const niceName = (name: string) =>
  name === name.toUpperCase() && /[A-Z]/.test(name) ? name.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()) : name;

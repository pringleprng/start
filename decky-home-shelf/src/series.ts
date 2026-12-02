import { callable } from "@decky/api";
import { useEffect, useState } from "react";

/**
 * Which series a game belongs to (Halo, Final Fantasy, ...), from three places, best first:
 *  1. Wikidata ("part of the series" / "media franchise"), looked up by Steam app ID through the
 *     Python backend and kept in series.json, so each game is asked about once.
 *  2. Steam's own franchise data, when the Steam client already has it for that game.
 *  3. The title itself: "FINAL FANTASY IV" and "FINAL FANTASY II" both come down to "Final Fantasy".
 */

const getSeries = callable<[], Record<string, string[]>>("get_series");
const lookupSeries = callable<[appids: number[]], Record<string, string[]>>("lookup_series");

let known = new Map<number, string[]>();
let version = 0;
const listeners = new Set<(v: number) => void>();
const asked = new Set<number>();
let waiting = new Set<number>();
let timer: ReturnType<typeof setTimeout> | undefined;

function take(answer: Record<string, string[]> | null | undefined) {
  if (!answer) return;
  const next = new Map(known);
  for (const [k, v] of Object.entries(answer)) if (Array.isArray(v)) next.set(Number(k), v.filter((s) => typeof s === "string"));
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

export const wikidataSeries = (appid: number): string[] => known.get(appid) ?? [];

export function steamFranchises(appid: number): string[] {
  try {
    const assoc = (window as any).appDetailsStore?.GetAssociations?.(appid);
    return (assoc?.rgFranchises ?? []).map((f: any) => f?.strName).filter((s: unknown) => typeof s === "string" && s);
  } catch {
    return [];
  }
}

const EDITION =
  /\s*[-–—:]?\s*\b(game of the year( edition)?|goty( edition)?|definitive edition|complete edition|remastered|remaster(ed)? edition|pixel remaster|enhanced edition|deluxe edition|ultimate edition|anniversary edition|director'?s cut|special edition|gold edition|hd remaster|hd)\s*$/i;

/** The series part of a title: "FINAL FANTASY IV" -> "FINAL FANTASY", "Halo: Reach" -> "Halo", "Left 4 Dead 2" -> "Left 4 Dead". */
export function titleBase(name: string): string {
  let s = name.replace(/[™®©]/g, "").trim();
  for (let i = 0; i < 2; i++) s = s.replace(EDITION, "").trim();
  s = s.replace(/\s*\((19|20)\d\d\)\s*$/, "");
  s = s.split(/\s*[:–—]\s+|\s+-\s+/)[0];
  s = s.replace(/\s+(\d+|[IVXLC]+)$/, "").trim(); // sequel number; capital roman numerals only
  return s;
}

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

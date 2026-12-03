import { Navigation } from "@decky/ui";
import type { Settings } from "./settings";
import { niceName, seriesKey, steamFranchises, titleParts, wikidataSeries } from "./series";

const APP_TYPE_GAME = 1;
const APP_TYPE_SHORTCUT = 1073741824; // non-Steam games added to Steam

/** The fields of Steam's app overview that Home Shelf reads. */
export interface AppOverview {
  appid: number;
  display_name: string;
  app_type: number;
  visible_in_game_list?: boolean;
  rt_last_time_played?: number;
  rt_last_time_locally_played?: number;
  rt_purchased_time?: number;
  owner_account_id?: number;
  rt_original_release_date?: number;
  rt_steam_release_date?: number;
  minutes_playtime_forever?: number;
  local_per_client_data?: { installed?: boolean };
  GetGameID?: () => string;
}

export interface Game {
  appid: number;
  name: string;
  /** Unix seconds. */
  lastPlayed: number;
  /** Unix seconds; 0 for non-Steam games and anything without a purchase date. */
  purchased: number;
  /** Account ID of the family member this game is borrowed from; null if it's yours. */
  lender: number | null;
  /** Release date (unix seconds), 0 if unknown. */
  released: number;
  minutes: number;
  isShortcut: boolean;
  installed: boolean;
  overview: AppOverview;
}

const store = (): any => (window as any).appStore;

const STEAMID64_BASE = 76561197960265728n;

/** Your own Steam account ID (the short form), or null if Steam hasn't said yet. */
export function myAccountId(): number | null {
  try {
    const sid = (window as any).App?.m_CurrentUser?.strSteamID;
    return sid ? Number(BigInt(sid) - STEAMID64_BASE) : null;
  } catch {
    return null;
  }
}

/** The family member a game is borrowed from (Steam Families / Family Sharing), or null if it's yours. */
export function lenderOf(a: AppOverview): number | null {
  const owner = a.owner_account_id;
  if (!owner) return null;
  const me = myAccountId();
  if (me != null) return owner !== me ? owner : null;
  try {
    return (a as any).BIsBorrowed?.() ? owner : null;
  } catch {
    return null;
  }
}

/** A Steam account's display name, from the friends list. */
export function accountName(accountId: number): string | null {
  const fs = (window as any).friendStore;
  const name = (p: any) => p?.display_name || p?.persona?.m_strPlayerName || p?.m_persona?.m_strPlayerName || null;
  for (const get of [
    () => fs?.m_FriendsUIFriendStore?.GetPlayer?.(accountId),
    () => fs?.GetFriendState?.(accountId),
    () => fs?.m_mapPlayerCache?.get?.(accountId),
  ]) {
    try {
      const n = name(get());
      if (n) return n;
    } catch {
      /* try the next */
    }
  }
  return null;
}

function allApps(): AppOverview[] {
  const s = store();
  try {
    const apps = s?.allApps;
    if (Array.isArray(apps) && apps.length) return apps;
  } catch {
    /* fall through */
  }
  try {
    if (s?.m_mapApps?.values) return Array.from(s.m_mapApps.values());
  } catch {
    /* fall through */
  }
  return [];
}

const lastPlayedOf = (a: AppOverview) => Math.max(a.rt_last_time_played ?? 0, a.rt_last_time_locally_played ?? 0);

function toGame(a: AppOverview): Game {
  const isShortcut = a.app_type === APP_TYPE_SHORTCUT;
  return {
    appid: a.appid,
    name: a.display_name || `App ${a.appid}`,
    lastPlayed: lastPlayedOf(a),
    purchased: a.rt_purchased_time ?? 0,
    lender: lenderOf(a),
    released: a.rt_original_release_date || a.rt_steam_release_date || 0,
    minutes: a.minutes_playtime_forever ?? 0,
    isShortcut,
    installed: isShortcut || a.local_per_client_data?.installed !== false,
    overview: a,
  };
}

const sortName = (a: AppOverview) => ((a as any).sort_as || a.display_name || "").toLowerCase();
const byName = (a: AppOverview, b: AppOverview) => sortName(a).localeCompare(sortName(b));

const isGame = (a: AppOverview, settings: Settings) =>
  a && (a.app_type === APP_TYPE_GAME || (settings.includeNonSteam && a.app_type === APP_TYPE_SHORTCUT)) && a.visible_in_game_list !== false; // respects Steam's own "Hide this game"

/**
 * Games (and non-Steam games, if wanted) in the library, minus Steam-hidden ones, ones hidden
 * from Home, and ones borrowed from family accounts you've hidden.
 */
function libraryGames(settings: Settings, includeHidden = false): AppOverview[] {
  const hidden = new Set(settings.hidden);
  const lenders = new Set(settings.hiddenLenders);
  return allApps().filter((a) => {
    if (!isGame(a, settings)) return false;
    if (includeHidden) return true;
    if (hidden.has(a.appid)) return false;
    const lender = lenders.size ? lenderOf(a) : null;
    return !(lender != null && lenders.has(lender));
  });
}

export interface FamilyAccount {
  accountId: number;
  name: string;
  /** Games of theirs you can borrow (that would show on Home). */
  games: number;
}

/** Family members who share their library with you, with how many of their games you can see. */
export function getFamilyAccounts(settings: Settings): FamilyAccount[] {
  const me = myAccountId();
  const counts = new Map<number, number>();
  try {
    for (const id of store()?.sharedLibraryAccountIds ?? []) if (typeof id === "number" && id !== me) counts.set(id, 0);
  } catch {
    /* older Steam */
  }
  for (const a of allApps()) {
    if (!isGame(a, settings)) continue;
    const lender = lenderOf(a);
    if (lender != null) counts.set(lender, (counts.get(lender) ?? 0) + 1);
  }
  return Array.from(counts, ([accountId, games]) => ({
    accountId,
    games,
    name: accountName(accountId) ?? `Family member ${accountId}`,
  })).sort((x, y) => x.name.localeCompare(y.name));
}

/** Every game you've played, newest first (or just the first `limit`). */
export function getRecent(settings: Settings, opts: { includeHidden?: boolean; limit?: number } = {}): Game[] {
  return libraryGames(settings, opts.includeHidden)
    .filter((a) => lastPlayedOf(a) > 0)
    .sort((a, b) => lastPlayedOf(b) - lastPlayedOf(a))
    .slice(0, opts.limit ?? Infinity)
    .map(toGame);
}

/** Every game in the library, most recently bought first; ones without a purchase date (non-Steam) last, A-Z. */
export function getLibrary(settings: Settings, opts: { includeHidden?: boolean } = {}): Game[] {
  const games = libraryGames(settings, opts.includeHidden);
  const bought = games.filter((a) => (a.rt_purchased_time ?? 0) > 0);
  const other = games.filter((a) => !((a.rt_purchased_time ?? 0) > 0));
  bought.sort((a, b) => (b.rt_purchased_time ?? 0) - (a.rt_purchased_time ?? 0) || byName(a, b));
  other.sort(byName);
  return bought.concat(other).map(toGame);
}

export function getGame(appid: number): Game | null {
  try {
    const a = store()?.GetAppOverviewByAppID?.(appid);
    return a ? toGame(a) : null;
  } catch {
    return null;
  }
}

export type ArtKind = "portrait" | "hero" | "logo" | "landscape";

const STEAM_CDN = "https://cdn.cloudflare.steamstatic.com/steam/apps";

/**
 * Every place the artwork might be, best first. Steam's own lookups come first, so custom
 * artwork (e.g. from SteamGridDB) wins; the image element walks down the list until one loads.
 */
export function artUrls(game: Game, kind: ArtKind): string[] {
  const s = store();
  const urls: string[] = [];
  const add = (v: unknown) => {
    if (typeof v === "string" && v) urls.push(v);
    else if (Array.isArray(v)) v.forEach(add);
  };
  const fromStore = (method: string, ...args: unknown[]) => {
    try {
      const fn = s?.[method];
      if (typeof fn === "function") add(fn.call(s, game.overview, ...args));
    } catch {
      /* method missing in this Steam build */
    }
  };
  const id = game.appid;
  const local = (shortcutFile: string, steamFile: string) => {
    if (game.isShortcut) {
      add(`/customimages/${id}${shortcutFile}.png`);
      add(`/customimages/${id}${shortcutFile}.jpg`);
    } else {
      add(`/assets/${id}/${steamFile}`);
      add(`${STEAM_CDN}/${id}/${steamFile}`);
    }
  };

  switch (kind) {
    case "portrait":
      fromStore("GetCustomVerticalCapsuleURLs");
      fromStore("GetVerticalCapsuleURLForApp");
      fromStore("GetCachedVerticalCapsuleURL");
      local("p", "library_600x900_2x.jpg");
      if (!game.isShortcut) add(`${STEAM_CDN}/${id}/library_600x900.jpg`);
      break;
    case "hero":
      fromStore("GetCustomHeroImageURLs");
      local("_hero", "library_hero.jpg");
      break;
    case "logo":
      fromStore("GetCustomLogoImageURLs");
      local("_logo", "logo.png");
      break;
    case "landscape":
      fromStore("GetCustomLandcapeImageURLs"); // sic: Steam's own spelling
      local("", "header.jpg");
      break;
  }
  return Array.from(new Set(urls));
}

let lastOpen = 0;
/** Straight to the game's page in your Library (where you launch it). */
export function openGame(game: Game) {
  const now = Date.now();
  if (now - lastOpen < 600) return; // A press and click can both arrive for one tap
  lastOpen = now;
  Navigation.Navigate(`/library/app/${game.appid}`);
}

export function timeAgo(unixSeconds: number): string {
  if (!unixSeconds) return "Never played";
  const then = new Date(unixSeconds * 1000);
  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(then)) / 86400000);
  if (days <= 0) {
    const mins = Math.max(0, Math.round((now.getTime() - then.getTime()) / 60000));
    if (mins < 2) return "Played just now";
    if (mins < 60) return `Played ${mins} minutes ago`;
    const hrs = Math.round(mins / 60);
    return `Played ${hrs} hour${hrs === 1 ? "" : "s"} ago`;
  }
  if (days === 1) return "Played yesterday";
  if (days < 7) return `Played ${days} days ago`;
  if (days < 28) {
    const weeks = Math.round(days / 7);
    return `Played ${weeks} week${weeks === 1 ? "" : "s"} ago`;
  }
  return `Last played ${then.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: then.getFullYear() === now.getFullYear() ? undefined : "numeric",
  })}`;
}

/** A Steam collection you've made (or a dynamic one), with the apps in it. */
export interface SteamCollectionInfo {
  id: string;
  name: string;
  appids: Set<number>;
}

export function getCollections(): SteamCollectionInfo[] {
  try {
    const list = (window as any).collectionStore?.userCollections ?? [];
    return list
      .map((c: any) => {
        const ids: Set<number> = c?.apps instanceof Set ? c.apps : new Set<number>(c?.m_rgApps ?? (c?.allApps ?? []).map((a: any) => a?.appid));
        return { id: String(c?.id ?? c?.m_strId ?? ""), name: String(c?.displayName ?? c?.m_strName ?? ""), appids: ids };
      })
      .filter((c: SteamCollectionInfo) => c.id && c.name)
      .sort((a: SteamCollectionInfo, b: SteamCollectionInfo) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

/**
 * One thing on Home: a game, or a group (a Steam collection, or a game series) shown as a single
 * cover. For a group, `game` is its first member in the list's order (for the background) and
 * `group.games` all its members in that order.
 */
export interface Entry {
  key: string;
  game: Game;
  group?: { kind: GroupKind; id: string; name: string; games: Game[] };
}
/** A keyword group you made, a Steam collection you combined, or a game series found automatically. */
export type GroupKind = "keyword" | "collection" | "series";
/** Where a series was found. */
export type SeriesSource = "wikidata" | "steam" | "title";

/** A name made comparable: lower case, no accents or ™, punctuation as spaces. */
export const plain = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[™®©]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Whether a game's own name says it's part of a series: "Halo" in "Halo: Reach", "Final Fantasy"
 * in "FINAL FANTASY VII". A publisher's franchise that isn't in the name ("Kagura Games") isn't.
 */
function nameCarries(gameName: string, series: string): boolean {
  const s = seriesKey(series).replace(/^the /, "");
  if (s.length < 2) return false;
  return ` ${plain(gameName).replace(/^the /, "")} `.includes(` ${s} `);
}

/**
 * Which series each game belongs to, among `games`. Each game's possible series, most precise
 * first: Wikidata's series, Steam's franchise, then its title (only when one of the games with that
 * title is numbered or is the base game itself). A game joins the most precise one that it shares
 * with at least one other game. Games you took out of their series, and non-Steam games' store
 * data, are left out.
 *
 * To keep unrelated games apart: a Steam franchise only counts when the game's own name carries
 * it (publishers often use "franchise" for everything they sell, "Kagura Games" and the like), and
 * a game that Wikidata puts in a series never falls back to a broader Steam franchise (two
 * different Tom Clancy's series don't become one "Tom Clancy's" cover).
 */
export function seriesOf(
  games: Game[],
  skip: Set<string> = new Set(),
  ungrouped: Set<number> = new Set(),
): { of: Map<number, string>; names: Map<string, string>; sources: Map<string, SeriesSource> } {
  const pool = games.filter((g) => !ungrouped.has(g.appid));
  const names = new Map<string, string>();
  const sources = new Map<string, SeriesSource>();
  const note = (k: string, n: string, source: SeriesSource) => {
    if (!names.has(k)) names.set(k, niceName(n));
    if (!sources.has(k)) sources.set(k, source);
  };
  // Title groups: only real series (a numbered game or the base game itself among them).
  const titles = new Map<number, { key: string; name: string }>();
  const titleStrong = new Map<string, boolean>();
  for (const g of pool) {
    const t = titleParts(g.name);
    const k = seriesKey(t.base);
    if (k.length < 3) continue;
    titles.set(g.appid, { key: k, name: t.base });
    titleStrong.set(k, (titleStrong.get(k) ?? false) || t.numbered || t.exact);
  }
  const cands = new Map<number, string[]>();
  const members = new Map<string, Set<number>>();
  for (const g of pool) {
    const keys: string[] = [];
    const add = (n: string, source: SeriesSource) => {
      const k = seriesKey(n);
      if (!k || keys.includes(k)) return;
      keys.push(k);
      note(k, n, source);
    };
    if (!g.isShortcut) {
      const wd = wikidataSeries(g.appid);
      wd.forEach((n) => add(n, "wikidata"));
      if (!wd.length) steamFranchises(g.appid).filter((n) => nameCarries(g.name, n)).forEach((n) => add(n, "steam"));
    }
    const t = titles.get(g.appid);
    if (t && titleStrong.get(t.key)) add(t.name, "title");
    cands.set(g.appid, keys);
    for (const k of keys) {
      if (!members.has(k)) members.set(k, new Set());
      members.get(k)!.add(g.appid);
    }
  }
  // Most precise shared series first; then make sure nobody is left alone in one.
  const of = new Map<number, string>();
  for (const g of pool) {
    // If the most precise series is one you split, the game stays on its own (it doesn't fall
    // back into something broader).
    const k = (cands.get(g.appid) ?? []).find((c) => members.get(c)!.size >= 2);
    if (k && !skip.has(k)) of.set(g.appid, k);
  }
  for (let pass = 0; pass < 2; pass++) {
    const sizes = new Map<string, number>();
    for (const k of of.values()) sizes.set(k, (sizes.get(k) ?? 0) + 1);
    for (const [id, k] of of) {
      if ((sizes.get(k) ?? 0) >= 2) continue;
      of.delete(id);
      const other = (cands.get(id) ?? []).find((c) => c !== k && !skip.has(c) && (sizes.get(c) ?? 0) >= 1);
      if (other) of.set(id, other);
    }
  }
  const sizes = new Map<string, number>();
  for (const k of of.values()) sizes.set(k, (sizes.get(k) ?? 0) + 1);
  for (const [id, k] of of) if ((sizes.get(k) ?? 0) < 2) of.delete(id);
  return { of, names, sources };
}

/** Series found in the library (for Quick Access), biggest first, with where each was found. */
export function detectSeries(settings: Settings): { key: string; name: string; games: number; source: SeriesSource }[] {
  // Games already in one of your keyword groups aren't part of a series cover.
  const inKeyword = keywordHome(getLibrary(settings), settings);
  const { of, names, sources } = seriesOf(
    getLibrary(settings).filter((g) => !inKeyword.has(g.appid)),
    new Set(),
    new Set(settings.ungrouped),
  );
  const counts = new Map<string, number>();
  for (const k of of.values()) counts.set(k, (counts.get(k) ?? 0) + 1);
  return Array.from(counts, ([key, games]) => ({ key, games, name: names.get(key) ?? key, source: sources.get(key) ?? "title" })).sort(
    (a, b) => b.games - a.games || a.name.localeCompare(b.name),
  );
}

/** Scripts written without spaces between words: there, a keyword is found anywhere in the name. */
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

/** What identifies a keyword group: "Futanari", "futanari" and "FUTANARI" are the same group. */
export const keywordId = (word: string) => plain(word.replace(/\*+\s*$/, "")) + (/\*\s*$/.test(word) ? "*" : "");

/**
 * Matches names with `word` in them as a whole word: "futanari" finds "Futanari Lovers",
 * "FUTANARI ISLAND 2", "Futanari's Day" and "FutanariQuest", but "run" doesn't find "Ruin Runner"
 * and "art" doesn't find "Smart". A plain plural counts ("futanaris"). Ending the word with *
 * matches the start of words instead ("futa*" finds "Futanari"). Case and accents don't matter.
 */
export function keywordMatcher(word: string): (name: string) => boolean {
  const id = keywordId(word);
  const prefix = id.endsWith("*");
  const w = prefix ? id.slice(0, -1) : id;
  if (!w) return () => false;
  if (NO_SPACES.test(w)) {
    const bare = w.replace(/ /g, "");
    return (name: string) => plain(name).replace(/ /g, "").includes(bare);
  }
  const pattern = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(^| )${pattern}${prefix ? "" : "(s|es)?( |$)"}`);
  // Also try the name with joined-up words split apart: "FutanariQuest" -> "Futanari Quest".
  return (name: string) => re.test(plain(name)) || re.test(plain(name.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")));
}

/** Which keyword group each game goes in (the first of your words its name has). */
function keywordHome(games: Game[], settings: Settings): Map<number, string> {
  const home = new Map<number, string>();
  if (!settings.keywordGroups.length) return home;
  const ungrouped = new Set(settings.ungrouped);
  const matchers = settings.keywordGroups.map((w) => [w, keywordMatcher(w)] as const);
  for (const g of games) {
    if (ungrouped.has(g.appid)) continue;
    const hit = matchers.find(([, m]) => m(g.name));
    if (hit) home.set(g.appid, hit[0]);
  }
  return home;
}

/** How many library games each of your keywords finds (for Quick Access). */
export function keywordCounts(settings: Settings): Map<string, number> {
  const counts = new Map(settings.keywordGroups.map((w) => [w, 0]));
  for (const w of keywordHome(getLibrary(settings), settings).values()) counts.set(w, (counts.get(w) ?? 0) + 1);
  return counts;
}

const STOP_WORDS = new Set(
  "the and for with from game games edition remastered remaster definitive deluxe complete ultimate collection bundle pack simulator vol volume part chapter episode season of in on to an a".split(" "),
);
/**
 * Words in a game's name worth grouping by ("Futanari" in "Futanari Lovers 2"), with how many
 * library games have each, most first. Only words two or more games share.
 */
export function wordsToGroupBy(name: string, settings: Settings): { word: string; games: number }[] {
  const lib = getLibrary(settings, { includeHidden: true });
  const seen = new Set<string>();
  const out: { word: string; games: number }[] = [];
  for (const raw of name.replace(/[™®©]/g, "").replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2").split(/[^\p{L}\p{N}']+/u)) {
    const word = raw.replace(/^'+|'+$/g, "");
    const key = plain(word);
    if (key.length < 3 || STOP_WORDS.has(key) || /^\d+$/.test(key) || /^[ivxlc]+$/.test(key) || seen.has(key)) continue;
    seen.add(key);
    const m = keywordMatcher(key);
    const games = lib.filter((g) => m(g.name)).length;
    if (games >= 2) out.push({ word: niceName(word), games });
  }
  return out.sort((a, b) => b.games - a.games).slice(0, 8);
}

/**
 * Games whose names match what you typed, best first: names that start with it, then ones with a
 * word that starts with it, then the rest; most recently played first among equals.
 */
export function searchGames(query: string, games: Game[], limit = 48): Game[] {
  const q = plain(query);
  if (!q) return [];
  const words = q.split(" ");
  const scored: { g: Game; score: number }[] = [];
  for (const g of games) {
    const n = plain(g.name);
    if (!words.every((w) => n.includes(w))) continue;
    const padded = ` ${n}`;
    const score = n.startsWith(q) ? 0 : padded.includes(` ${q}`) ? 1 : words.every((w) => padded.includes(` ${w}`)) ? 2 : 3;
    scored.push({ g, score });
  }
  return scored
    .sort((a, b) => a.score - b.score || b.g.lastPlayed - a.g.lastPlayed || a.g.name.localeCompare(b.g.name))
    .slice(0, limit)
    .map((x) => x.g);
}

/**
 * Turns a sorted list of games (the library, newest bought first) into entries, folding each
 * keyword group, combined collection, then game series, into one entry where its first member
 * would have been. (The recently played row doesn't use this: it keeps every game separate.)
 * Your keyword groups come first, then collections (the first one you combined), then series.
 * A group with only one game showing is just that game.
 */
export function combine(games: Game[], settings: Settings): Entry[] {
  const home = new Map<number, { kind: GroupKind; id: string; name: string }>();
  for (const [appid, word] of keywordHome(games, settings)) home.set(appid, { kind: "keyword", id: keywordId(word), name: niceName(word.replace(/\*+\s*$/, "")) });
  if (settings.combined.length) {
    const collections = new Map(getCollections().map((c) => [c.id, c]));
    for (const id of settings.combined) {
      const c = collections.get(id);
      if (!c) continue;
      for (const appid of c.appids) if (!home.has(appid)) home.set(appid, { kind: "collection", id, name: c.name });
    }
  }
  if (settings.groupSeries) {
    const rest = games.filter((g) => !home.has(g.appid));
    const { of, names } = seriesOf(rest, new Set(settings.splitSeries), new Set(settings.ungrouped));
    for (const [appid, k] of of) home.set(appid, { kind: "series", id: k, name: names.get(k) ?? k });
  }
  if (!home.size) return games.map((g) => ({ key: String(g.appid), game: g }));
  const out: Entry[] = [];
  const groups = new Map<string, Entry>();
  for (const g of games) {
    const h = home.get(g.appid);
    if (!h) {
      out.push({ key: String(g.appid), game: g });
      continue;
    }
    const key = `${h.kind === "collection" ? "c" : h.kind === "keyword" ? "k" : "s"}:${h.id}`;
    const existing = groups.get(key);
    if (existing) existing.group!.games.push(g);
    else {
      const e: Entry = { key, game: g, group: { kind: h.kind, id: h.id, name: h.name, games: [g] } };
      groups.set(key, e);
      out.push(e);
    }
  }
  return out.map((e) => (e.group && e.group.games.length === 1 ? { key: String(e.game.appid), game: e.game } : e));
}

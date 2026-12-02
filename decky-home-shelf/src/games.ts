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
  group?: { kind: "collection" | "series"; id: string; name: string; games: Game[] };
}

/**
 * Which series each game belongs to, among `games`. Each game's possible series, most precise
 * first: Wikidata's series, Steam's franchise, then its title (only when one of the games with that
 * title is numbered or is the base game itself). A game joins the most precise one that it shares
 * with at least one other game. Games you took out of their series, and non-Steam games' store
 * data, are left out.
 */
export function seriesOf(
  games: Game[],
  skip: Set<string> = new Set(),
  ungrouped: Set<number> = new Set(),
): { of: Map<number, string>; names: Map<string, string> } {
  const pool = games.filter((g) => !ungrouped.has(g.appid));
  const names = new Map<string, string>();
  const note = (k: string, n: string) => {
    if (!names.has(k)) names.set(k, niceName(n));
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
    const add = (n: string) => {
      const k = seriesKey(n);
      if (!k || keys.includes(k)) return;
      keys.push(k);
      note(k, n);
    };
    if (!g.isShortcut) {
      wikidataSeries(g.appid).forEach(add);
      steamFranchises(g.appid).forEach(add);
    }
    const t = titles.get(g.appid);
    if (t && titleStrong.get(t.key)) add(t.name);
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
  return { of, names };
}

/** Series found in the whole library (for Quick Access), biggest first. */
export function detectSeries(settings: Settings): { key: string; name: string; games: number }[] {
  const { of, names } = seriesOf(getLibrary(settings), new Set(), new Set(settings.ungrouped));
  const counts = new Map<string, number>();
  for (const k of of.values()) counts.set(k, (counts.get(k) ?? 0) + 1);
  return Array.from(counts, ([key, games]) => ({ key, games, name: names.get(key) ?? key })).sort(
    (a, b) => b.games - a.games || a.name.localeCompare(b.name),
  );
}

/**
 * Turns a sorted list of games (the library, newest bought first) into entries, folding each
 * combined collection, then each game series, into one entry where its first member would have
 * been. (The recently played row doesn't use this: it keeps every game separate.)
 * A game in several combined collections goes into the first one you combined; collections win
 * over series. A group with only one game showing is just that game.
 */
export function combine(games: Game[], settings: Settings): Entry[] {
  const home = new Map<number, { kind: "collection" | "series"; id: string; name: string }>();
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
    const key = `${h.kind === "collection" ? "c" : "s"}:${h.id}`;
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

import { Navigation, Router, searchBarClasses } from "@decky/ui";
import { cls, pick } from "./classes";

/** Steam's own navigator for the window Home is in (Library, Downloads, Settings, ...). */
function steamNavigator(): any {
  try {
    const win =
      (window as any).SteamUIStore?.GetFocusedWindowInstance?.() ?? (Router as any)?.WindowStore?.GamepadUIMainWindowInstance;
    return win?.Navigator ?? win?.m_Navigator;
  } catch {
    return undefined;
  }
}

/** Runs the first of `tries` that exists and doesn't throw; returns whether one did. */
function first(...tries: (() => unknown)[]): boolean {
  for (const t of tries) {
    try {
      if (t() !== false) return true;
    } catch {
      /* try the next way */
    }
  }
  return false;
}

/** Calls obj[name](...args) if it's a function; false if there's no such method. */
const call = (obj: any, name: string, ...args: unknown[]) => {
  const fn = obj?.[name];
  if (typeof fn !== "function") return false;
  fn.apply(obj, args);
  return true;
};

export const openLibrary = () =>
  first(
    () => call(steamNavigator(), "LibraryTab", "AllGames"),
    () => Navigation.NavigateToLibraryTab(),
    () => Navigation.Navigate("/library"),
  );

export const openStore = () =>
  first(
    () => call(steamNavigator(), "SteamWeb", "https://store.steampowered.com/"),
    () => Navigation.NavigateToSteamWeb("https://store.steampowered.com/"),
  );

/** The Steam Store's search results for what you typed. */
export const openStoreSearch = (query: string) => {
  const url = `https://store.steampowered.com/search/?term=${encodeURIComponent(query.trim())}`;
  return first(
    () => call(steamNavigator(), "SteamWeb", url),
    () => Navigation.NavigateToSteamWeb(url),
  );
};

export const openMedia = () =>
  first(
    () => {
      return call(steamNavigator()?.Media, "Grid", { state: { filter: { listSource: { type: "recents" }, mediaType: "all" } } });
    },
    () => Navigation.Navigate("/media"),
  );

export const openDownloads = () =>
  first(
    () => call(steamNavigator(), "Downloads"),
    () => Navigation.Navigate("/downloads"),
  );

export const openFriends = () => first(() => Navigation.NavigateToChat());

export const openSettings = () =>
  first(
    () => call(steamNavigator(), "Settings"),
    () => Navigation.Navigate("/settings"),
  );

/** Steam's search: its navigator if it has one, else its own search box in the top bar. */
export const openSearch = (doc: Document) =>
  first(
    () => call(steamNavigator(), "Search"),
    () => {
      const bar = pick(searchBarClasses, (m) => m.SearchAndTitleContainer);
      const sel = [cls(bar, "SearchBox"), cls(bar, "SearchFieldBackground"), cls(bar, "SearchIconRight"), cls(bar, "SearchIconLeft")]
        .filter(Boolean)
        .join(",");
      const el = sel ? doc.querySelector<HTMLElement>(sel) : null;
      if (!el) return false;
      el.click();
      return true;
    },
    () => Navigation.Navigate("/search"),
  );

/** Your own Steam ID (64-bit, as text), if Steam has it. */
const mySteamId = (): string | null => {
  try {
    return (window as any).App?.m_CurrentUser?.strSteamID ?? null;
  } catch {
    return null;
  }
};

/** Your Steam Community profile, in Steam's own browser. */
export const openProfile = () => {
  const id = mySteamId();
  const url = id ? `https://steamcommunity.com/profiles/${id}/` : "https://steamcommunity.com/my/";
  return first(
    () => call(steamNavigator(), "SteamWeb", url),
    () => Navigation.NavigateToSteamWeb(url),
  );
};

/** Quick Access, open on the notifications tab. */
export const openNotifications = () => first(() => Navigation.OpenQuickAccessMenu(0 /* QuickAccessTab.Notifications */));

/** Your avatar picture, if the friends list has it. */
export function myAvatarUrl(): string | null {
  try {
    const id = mySteamId();
    if (!id) return null;
    const accountId = Number(BigInt(id) - 76561197960265728n);
    const fs = (window as any).friendStore;
    const p = fs?.m_FriendsUIFriendStore?.GetPlayer?.(accountId) ?? fs?.GetFriendState?.(accountId);
    return p?.avatar_url_medium || p?.persona?.avatar_url_medium || p?.m_persona?.avatar_url_medium || null;
  } catch {
    return null;
  }
}

/** The Quick Access menu, open on Decky's tab (where Home Shelf's settings are). */
export const openQuickAccess = () =>
  first(
    () => Navigation.OpenQuickAccessMenu(999 /* QuickAccessTab.Decky */),
    () => Navigation.OpenQuickAccessMenu(),
  );

/** A Steam collection's page in your Library. */
export const openCollection = (id: string) =>
  first(
    () => call(steamNavigator(), "Collection", id),
    () => Navigation.Navigate(`/library/collection/${encodeURIComponent(id)}`),
  );

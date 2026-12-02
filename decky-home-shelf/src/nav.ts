import { Navigation, Router, searchBarClasses } from "@decky/ui";
import { cls } from "./classes";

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
      const sel = [cls(searchBarClasses as any, "SearchBox"), cls(searchBarClasses as any, "SearchFieldBackground"), cls(searchBarClasses as any, "SearchIconRight"), cls(searchBarClasses as any, "SearchIconLeft")]
        .filter(Boolean)
        .join(",");
      const el = sel ? doc.querySelector<HTMLElement>(sel) : null;
      if (!el) return false;
      el.click();
      return true;
    },
    () => Navigation.Navigate("/search"),
  );

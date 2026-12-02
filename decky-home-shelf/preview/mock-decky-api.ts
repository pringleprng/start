// Browser stand-in for @decky/api. Settings live in localStorage instead of the Python backend.
const KEY = "home-shelf-preview-settings";
const PREVIEW_DEFAULTS = { hidden: [1013, 1014] }; // two "finished" games already hidden

// Stand-in for the Wikidata answers the Python backend would get (series by Steam app ID).
const WIKIDATA: Record<number, string[]> = { 1001: ["Lantern Saga"], 1008: ["Lantern Saga"] };
(window as any).__seriesLookups = [];
const seriesAnswer = (ids?: number[]) => {
  if (ids) (window as any).__seriesLookups.push(ids);
  const out: Record<string, string[]> = {};
  for (const id of ids ?? Object.keys(WIKIDATA).map(Number)) out[id] = WIKIDATA[id] ?? [];
  return out;
};

const backend: Record<string, (...args: any[]) => any> = {
  get_series: () => ({}),
  lookup_series: (ids: number[]) => seriesAnswer(ids),
  get_settings: () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? "null") ?? PREVIEW_DEFAULTS;
    } catch {
      return PREVIEW_DEFAULTS;
    }
  },
  save_settings: (s: unknown) => {
    localStorage.setItem(KEY, JSON.stringify(s));
    return true;
  },
};

export const callable =
  <Args extends any[] = [], Ret = void>(name: string) =>
  async (...args: Args): Promise<Ret> =>
    backend[name](...args);

export const toaster = {
  toast: (t: { title: string; body: string }) => window.dispatchEvent(new CustomEvent("mock-toast", { detail: t })),
};

export const routerHook = { addPatch: (_p: string, f: unknown) => f, removePatch() {} };
export const definePlugin = (f: unknown) => f;

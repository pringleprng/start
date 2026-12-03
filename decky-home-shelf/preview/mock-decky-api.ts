// Browser stand-in for @decky/api. Settings live in localStorage instead of the Python backend.
const KEY = "home-shelf-preview-settings";
const PREVIEW_DEFAULTS = { hidden: [1013, 1014] }; // two "finished" games already hidden

// Stand-in for what the Python backend would get: Wikidata series and Steam store franchises.
// Lantern Saga: a Wikidata series. Cinder Vale: a Steam franchise that's in the games' names.
// Storm Coast: a publisher's brand used as "franchise" for unrelated games (not in their names).
// Hollow Kings: Wikidata puts Ashes in its own series, so it doesn't fall back into the franchise.
const WIKIDATA: Record<number, string[]> = { 1001: ["Lantern Saga"], 1008: ["Lantern Saga"], 1303: ["Hollow Kings: Ashes"] };
const STEAM_FRANCHISE: Record<number, string[]> = {
  1003: ["STORM COAST"],
  1012: ["STORM COAST"],
  1305: ["CINDER VALE"],
  1306: ["CINDER VALE"],
  1303: ["Hollow Kings"],
  1304: ["Hollow Kings"],
};
(window as any).__seriesLookups = [];
const seriesAnswer = (ids?: number[]) => {
  if (ids) (window as any).__seriesLookups.push(ids);
  const out: Record<string, { series: string[]; steam: string[] }> = {};
  for (const id of ids ?? [...new Set([...Object.keys(WIKIDATA), ...Object.keys(STEAM_FRANCHISE)].map(Number))]) out[id] = { series: WIKIDATA[id] ?? [], steam: STEAM_FRANCHISE[id] ?? [] };
  return out;
};

const backend: Record<string, (...args: any[]) => any> = {
  get_series: () => ({}),
  // Tests can set window.__temps to try other machines.
  get_temps: () => (window as any).__temps ?? { cpu: 58.4, gpu: 63.1, apu: null, from: { cpu: "k10temp Tctl", gpu: "amdgpu edge" } },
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

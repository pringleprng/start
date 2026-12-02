// Preview harness: renders the real HomeShelf + Panel components in a 1280x800 mock of
// Steam's gamepad UI (header, footer button hints, Quick Access), with a made-up library.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
// @ts-ignore plain JS data file
import { GAMES } from "./games.mjs";

const nowSec = Math.floor(Date.now() / 1000);
const byId = new Map<number, any>();
const overviews = GAMES.map((g: any) => {
  const o = {
    appid: g.appid,
    display_name: g.name,
    app_type: g.shortcut ? 1073741824 : 1,
    visible_in_game_list: true,
    rt_last_time_played: g.hoursAgo == null ? 0 : nowSec - g.hoursAgo * 3600,
    // Bought: the never-played ones most recently, the rest in an order unrelated to play order.
    rt_purchased_time: g.shortcut ? 0 : nowSec - 86400 * (g.hoursAgo == null ? 2 + (g.appid % 7) : 10 + ((g.appid * 37) % 900)),
    minutes_playtime_forever: g.minutes,
    local_per_client_data: { installed: true },
  };
  byId.set(g.appid, g);
  return o;
});
// ?many: a 600-game library (reusing the art above) to test that big libraries stay quick.
if (new URLSearchParams(location.search).has("many")) {
  const base = GAMES.filter((g: any) => !g.noPortrait);
  for (let i = 0; i < 600; i++) {
    const art = base[i % base.length];
    overviews.push({
      appid: 5000 + i,
      display_name: `${art.name} ${i}`,
      app_type: 1,
      visible_in_game_list: true,
      rt_last_time_played: i % 2 === 0 ? nowSec - (3000 + i) * 3600 : 0, // half of them played
      rt_purchased_time: nowSec - 86400 * (1000 + i),
      minutes_playtime_forever: 0,
      local_per_client_data: { installed: false },
    });
    byId.set(5000 + i, { ...art, artId: art.appid });
  }
}
const artId = (o: any) => byId.get(o.appid)?.artId ?? o.appid;

(window as any).appStore = {
  allApps: overviews,
  GetAppOverviewByAppID: (id: number) => overviews.find((o: any) => o.appid === id) ?? null,
  GetCustomVerticalCapsuleURLs: (o: any) => (byId.get(o.appid)?.noPortrait ? [] : [`art/${artId(o)}_p.svg`]),
  GetCustomLandcapeImageURLs: (o: any) => [`art/${artId(o)}_header.svg`],
  GetCustomHeroImageURLs: (o: any) => (byId.get(o.appid)?.noHero ? [] : [`art/${artId(o)}_hero.svg`]),
  GetCustomLogoImageURLs: (o: any) => (byId.get(o.appid)?.noLogo ? [] : [`art/${artId(o)}_logo.svg`]),
};

const { HomeShelf } = await import("../src/HomeShelf");
const { Panel } = await import("../src/Panel");
const { initSettings, watchSettings } = await import("../src/settings");
const { OledTheme } = await import("../src/theme");
const ui = await import("./mock-decky-ui");
await initSettings();

// The plugin's real OLED theme, applied to this mock exactly as index.tsx does on the Deck.
const theme = new OledTheme();
let themeOn = false;
watchSettings((s) => {
  if (s.oledTheme && !themeOn) theme.start();
  if (!s.oledTheme && themeOn) theme.stop();
  themeOn = s.oledTheme;
});

const Glyph = ({ k }: { k: string }) => <span className={`glyph glyph-${k}`}>{k === "menu" ? "☰" : k.toUpperCase()}</span>;

function Footer() {
  const [legend, setLegend] = useState<any>({});
  useEffect(() => {
    const update = () => {
      const el = (document.activeElement as HTMLElement | null)?.closest?.("[data-legend]") as HTMLElement | null;
      setLegend(el ? JSON.parse(el.dataset.legend ?? "{}") : {});
    };
    document.addEventListener("focusin", update);
    update();
    return () => document.removeEventListener("focusin", update);
  }, []);
  return (
    <div className={`steam-footer ${ui.footerClasses.BasicFooter}`}>
      {legend.menu && (
        <span>
          <Glyph k="menu" /> {legend.menu}
        </span>
      )}
      {legend.x && (
        <span>
          <Glyph k="x" /> {legend.x}
        </span>
      )}
      <span>
        <Glyph k="a" /> {legend.a ?? "Select"}
      </span>
      <span>
        <Glyph k="b" /> Back
      </span>
    </div>
  );
}

function Header() {
  return (
    <div className={`steam-header ${ui.headerClasses.Header}`}>
      <div className="steam-header-right">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2">
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="M15.5 15.5 21 21" />
        </svg>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="#fff">
          <path d="M12 22a2.5 2.5 0 0 0 2.4-2h-4.8a2.5 2.5 0 0 0 2.4 2Zm7-6V11a7 7 0 0 0-5.5-6.8V3a1.5 1.5 0 0 0-3 0v1.2A7 7 0 0 0 5 11v5l-2 2v1h18v-1Z" />
        </svg>
        <span className="steam-clock">7:41 PM</span>
        <svg width="30" height="16" viewBox="0 0 30 16">
          <rect x="1" y="1" width="25" height="14" rx="3" fill="none" stroke="#fff" strokeWidth="2" />
          <rect x="4" y="4" width="15" height="8" rx="1" fill="#fff" />
          <rect x="27" y="5" width="2.5" height="6" rx="1" fill="#fff" />
        </svg>
      </div>
    </div>
  );
}

function Toasts() {
  const [toast, setToast] = useState<{ title: string; body: string } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setToast((e as CustomEvent).detail);
    window.addEventListener("mock-toast", on);
    return () => window.removeEventListener("mock-toast", on);
  }, []);
  if (!toast) return null;
  return (
    <div className={`steam-toast ${ui.toastClasses.StandardTemplateContainer}`}>
      <div className="steam-toast-icon">▦</div>
      <div>
        <div className="steam-toast-title">{toast.title}</div>
        <div className="steam-toast-body">{toast.body}</div>
      </div>
    </div>
  );
}

function QuickAccess() {
  return (
    <>
      <div className="qam-dim" />
      <div className={`qam ${ui.quickAccessMenuClasses.QuickAccessMenu}`}>
        <div className="qam-content">
          <div className="qam-title">Home Shelf</div>
          <Panel />
        </div>
        <div className="qam-tabs">
          {["🔔", "⚡", "⚙", "🔊", "🔌"].map((t, i) => (
            <div key={i} className={`qam-tab ${ui.quickAccessMenuClasses.Tab}${i === 4 ? ` active ${ui.quickAccessMenuClasses.Selected}` : ""}`}>
              <span className="qam-tab-icon">{t}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

const showQam = new URLSearchParams(location.search).has("qam");

/**
 * Stand-in for Steam's own game page in the Library (where Navigation.Navigate("/library/app/ID")
 * goes). It's a rough mock of Steam's page, only here to show where selecting a game takes you
 * and how the theme colours Steam's Play button and page.
 */
function GamePage({ appid, onBack }: { appid: number; onBack: () => void }) {
  const g = byId.get(appid);
  useEffect(() => {
    (document.querySelector(".mock-play") as HTMLElement | null)?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onBack();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [appid]);
  return (
    <div className={`mock-app ${ui.basicAppDetailsSectionStylerClasses.AppDetailsRoot}`}>
      <div className="mock-app-hero">
        <img src={g?.noHero ? `art/${appid}_p.svg` : `art/${appid}_hero.svg`} alt="" />
        {!g?.noLogo && <img className="mock-app-logo" src={`art/${appid}_logo.svg`} alt="" />}
      </div>
      <div className="mock-app-bar">
        <div className={`mock-play-wrap ${ui.appActionButtonClasses.PlayButton} ${ui.appActionButtonClasses.Green}`}>
          <div className={`mock-play ${ui.appActionButtonClasses.ButtonChild}`} tabIndex={0}>
            ▶&nbsp;&nbsp;Play
          </div>
        </div>
        <div className="mock-app-stats">
          <div>
            <span>Last played</span>
            {!g ? "" : g.hoursAgo == null ? "Never" : new Date(Date.now() - g.hoursAgo * 3600e3).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
          </div>
          <div>
            <span>Play time</span>
            {g ? `${(g.minutes / 60).toFixed(1)} hours` : ""}
          </div>
        </div>
      </div>
      <div className={`mock-app-tabs ${ui.gamepadTabbedPageClasses.TabHeaderRowWrapper}`}>
        {["Activity", "Your stuff", "Community", "Game info"].map((t, i) => (
          <span key={t} className={`mock-app-tab ${ui.gamepadTabbedPageClasses.Tab}${i === 0 ? ` ${ui.gamepadTabbedPageClasses.Selected}` : ""}`}>
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}

function App() {
  const [app, setApp] = useState<number | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const m = /^\/library\/app\/(\d+)/.exec((e as CustomEvent).detail);
      if (m) setApp(Number(m[1]));
    };
    window.addEventListener("mock-navigate", on);
    return () => window.removeEventListener("mock-navigate", on);
  }, []);
  return (
    <div className={`steam-screen ${ui.gamepadUIClasses.BasicUiRoot}`}>
      <div className="steam-route">{app == null ? <HomeShelf /> : <GamePage appid={app} onBack={() => setApp(null)} />}</div>
      <Header />
      {showQam && <QuickAccess />}
      <Toasts />
      <Footer />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);

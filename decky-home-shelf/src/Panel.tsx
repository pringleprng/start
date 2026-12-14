import { ButtonItem, PanelSection, PanelSectionRow, SliderField, TextField, ToggleField } from "@decky/ui";
import { useEffect, useMemo, useState } from "react";
import { SeriesSource, detectSeries, getCollections, getFamilyAccounts, getGame, getLibrary, getRecent, keywordCounts, keywordId, keywordMatcher, timeAgo } from "./games";
import { useSeriesVersion } from "./series";
import { hideFromHome, showOnHome, updateSettings, useSettings } from "./settings";
import { formatTemp, tempItems, useTemps } from "./temps";
import { ThemeStatus, theme } from "./theme";

const note = { fontSize: 12, lineHeight: 1.4, color: "#b9a7d1", padding: "2px 0 6px" } as const;

const IDLE_STEPS = [0, 30, 60, 120, 300];
const SOURCE: Record<SeriesSource, string> = { wikidata: "from Wikidata", steam: "Steam franchise", title: "numbered titles" };
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const idleLabel = (s: number) => (s === 0 ? "Never" : s < 60 ? `${s}s` : `${s / 60} min`);

/** The Quick Access (⋯) panel: settings, and the list of games hidden from Home. */
function useThemeStatus(): ThemeStatus {
  const [status, setStatus] = useState(() => theme.status());
  useEffect(() => {
    setStatus(theme.status());
    return theme.onStatus(setStatus);
  }, []);
  return status;
}

/** One line that says whether the theme reached Steam, for checking it after Steam or Decky updates. */
export function themeStatusText(t: ThemeStatus): string {
  if (t.error) return `Theme error: ${t.error}`;
  if (!t.on) return "Starting…";
  if (!t.rules) return "Waiting for Steam's styles…";
  if (!t.windows) return `Waiting for Steam's windows… (${t.rules} rules ready)`;
  const where = `Active: ${t.rules} rules in ${t.windows} window${t.windows === 1 ? "" : "s"}`;
  return t.missing.length ? `${where}. Not found: ${t.missing.join(", ")}` : where;
}

export function Panel() {
  const s = useSettings();

  const hidden = useMemo(
    () =>
      s.hidden
        .map((appid) => ({ appid, game: getGame(appid) }))
        .sort((a, b) => (a.game?.name ?? "").localeCompare(b.game?.name ?? "")),
    [s.hidden],
  );
  const recent = useMemo(() => getRecent(s, { limit: 12 }), [s]);
  const family = useMemo(() => getFamilyAccounts(s), [s]);
  const collections = useMemo(() => getCollections(), [s]);
  const seriesVersion = useSeriesVersion();
  const series = useMemo(() => (s.groupSeries ? detectSeries(s) : []), [s, seriesVersion]);
  const setSeriesCombined = (key: string, on: boolean) =>
    updateSettings({ splitSeries: on ? s.splitSeries.filter((k) => k !== key) : [...s.splitSeries, key] });
  const setCombined = (id: string, on: boolean) =>
    updateSettings({ combined: on ? [...s.combined.filter((x) => x !== id), id] : s.combined.filter((x) => x !== id) });
  const setLenderShown = (accountId: number, shown: boolean) =>
    updateSettings({
      hiddenLenders: shown ? s.hiddenLenders.filter((id) => id !== accountId) : [...s.hiddenLenders, accountId],
    });
  const idleIndex = Math.max(0, IDLE_STEPS.indexOf(s.idleSeconds));
  // Keyword groups: the word being typed, how many games it would group, and each group's size.
  const [word, setWord] = useState("");
  const themeStatus = useThemeStatus();
  const library = useMemo(() => getLibrary(s), [s]);
  const wordMatches = useMemo(() => {
    const m = keywordMatcher(word);
    return word.trim() ? library.filter((g) => m(g.name)).length : 0;
  }, [word, library]);
  const counts = useMemo(() => keywordCounts(s), [s]);
  const haveWord = !!keywordId(word) && s.keywordGroups.some((w) => keywordId(w) === keywordId(word));
  const addWord = () => {
    const w = word.replace(/\s+/g, " ").trim();
    if (!w || haveWord) return;
    updateSettings({ keywordGroups: [...s.keywordGroups, w] });
    setWord("");
  };
  // What the top bar shows, and which sensor each number comes from.
  const temps = useTemps(s.showTemps);
  const tempNote = !s.showTemps
    ? "CPU and GPU temperatures next to the clock."
    : !temps
      ? "Reading the sensors..."
      : tempItems(temps).length
        ? tempItems(temps)
            .map(([label, c]) => `${label} ${formatTemp(c, s.fahrenheit)} (${temps.from?.[label.toLowerCase() as "cpu" | "gpu" | "apu"] ?? "sensor"})`)
            .join(" · ")
        : "No temperature sensors found on this machine.";

  return (
    <>
      <PanelSection title="Home">
        <PanelSectionRow>
          <ToggleField
            label="Home Shelf"
            description="Your played games in a small row, then your whole library, newest bought first. Select a game to go to its page in your Library."
            checked={s.enabled}
            onChange={(enabled) => updateSettings({ enabled })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField
            label="Library box art per row"
            value={s.perRow}
            min={3}
            max={8}
            step={1}
            showValue
            onChange={(perRow) => updateSettings({ perRow })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Recently played row"
            description="The small row at the top: every game you've played, newest first."
            checked={s.showRecent}
            onChange={(showRecent) => updateSettings({ showRecent })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Include non-Steam games"
            checked={s.includeNonSteam}
            onChange={(includeNonSteam) => updateSettings({ includeNonSteam })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Auto-hide top and bottom bars"
            description="On Home they slide away. Press up from the top row, or touch the top or bottom edge, to bring them back."
            checked={s.autoHideBars}
            onChange={(autoHideBars) => updateSettings({ autoHideBars })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Temperatures in the top bar"
            description={tempNote}
            checked={s.showTemps}
            onChange={(showTemps) => updateSettings({ showTemps })}
          />
        </PanelSectionRow>
        {s.showTemps && (
          <PanelSectionRow>
            <ToggleField label="Show in °F" checked={s.fahrenheit} onChange={(fahrenheit) => updateSettings({ fahrenheit })} />
          </PanelSectionRow>
        )}
      </PanelSection>

      <PanelSection title="Background and OLED">
        <PanelSectionRow>
          <ToggleField
            label="OLED black theme for all of Steam"
            description={
              <>
                Black backgrounds and purple highlights in menus, Quick Access, the Library and game pages. Off: Steam's normal colours.
                {s.oledTheme && <div style={{ marginTop: 4, opacity: 0.8 }}>{themeStatusText(themeStatus)}</div>}
              </>
            }
            checked={s.oledTheme}
            onChange={(oledTheme) => updateSettings({ oledTheme })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Game art background"
            description="Off: pure black."
            checked={s.backdrop}
            onChange={(backdrop) => updateSettings({ backdrop })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Follow the selected game"
            description="Off: always the game you played last."
            checked={s.followFocus}
            onChange={(followFocus) => updateSettings({ followFocus })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField label="Darken" value={s.dim} min={0} max={95} step={5} showValue valueSuffix="%" onChange={(dim) => updateSettings({ dim })} />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField label="Blur" value={s.blur} min={0} max={30} step={1} showValue valueSuffix="px" onChange={(blur) => updateSettings({ blur })} />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField
            label="Dim Home when idle"
            description="Fades the background to black and darkens the box art until you press something."
            value={idleIndex}
            min={0}
            max={IDLE_STEPS.length - 1}
            step={1}
            notchCount={IDLE_STEPS.length}
            notchLabels={IDLE_STEPS.map((v, i) => ({ notchIndex: i, label: idleLabel(v), value: i }))}
            notchTicksVisible
            onChange={(i) => updateSettings({ idleSeconds: IDLE_STEPS[i] ?? 60 })}
          />
        </PanelSectionRow>
      </PanelSection>

      <PanelSection title="Keyword groups">
        <PanelSectionRow>
          <div style={note}>
            Every game with your word in its name shows as one cover in your library: for example, all games with "Futanari". Whole
            words only, so "Run" doesn't catch "Runner"; end it with * to match the start of words ("Futa*"). You can also make one from
            a game's ☰ menu on Home (Group by a word in this name).
          </div>
        </PanelSectionRow>
        <PanelSectionRow>
          <TextField label="Word to group by" value={word} onChange={(e) => setWord(e.currentTarget.value)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" disabled={!word.trim() || haveWord} onClick={addWord}>
            {!word.trim() ? "Type a word, then add it" : haveWord ? "Already a group" : `Add group (${plural(wordMatches, "game")})`}
          </ButtonItem>
        </PanelSectionRow>
        {s.keywordGroups.map((w) => (
          <PanelSectionRow key={w}>
            <ButtonItem
              layout="below"
              label={w}
              description={plural(counts.get(w) ?? 0, "game")}
              onClick={() => updateSettings({ keywordGroups: s.keywordGroups.filter((x) => x !== w) })}
            >
              Remove group
            </ButtonItem>
          </PanelSectionRow>
        ))}
      </PanelSection>

      <PanelSection title="Combine games">
        <PanelSectionRow>
          <ToggleField
            label="Group game series"
            description="In your library (the bottom part of Home), Halo, Final Fantasy and other series each show as one cover. The recently played row keeps every game separate. Series come from Wikidata, numbered titles, and Steam store franchises (only when the franchise name is in the game's own name, so a publisher's label doesn't lump unrelated games together). Each one below says where it came from."
            checked={s.groupSeries}
            onChange={(groupSeries) => updateSettings({ groupSeries })}
          />
        </PanelSectionRow>
        {s.groupSeries && series.length > 0 && (
          <>
            <PanelSectionRow>
              <div style={note}>Series found in your library. Switch one off to show its games separately.</div>
            </PanelSectionRow>
            {series.map((x) => (
              <PanelSectionRow key={x.key}>
                <ToggleField
                  label={x.name}
                  description={`${x.games} games · ${SOURCE[x.source]}`}
                  checked={!s.splitSeries.includes(x.key)}
                  onChange={(on) => setSeriesCombined(x.key, on)}
                />
              </PanelSectionRow>
            ))}
          </>
        )}
        {s.ungrouped.length > 0 && (
          <>
            <PanelSectionRow>
              <div style={note}>Games you took out of a series or keyword group (☰ on a game inside an opened one):</div>
            </PanelSectionRow>
            {s.ungrouped.map((appid) => (
              <PanelSectionRow key={appid}>
                <ButtonItem
                  layout="below"
                  label={getGame(appid)?.name ?? `App ${appid}`}
                  onClick={() => updateSettings({ ungrouped: s.ungrouped.filter((x) => x !== appid) })}
                >
                  Put back
                </ButtonItem>
              </PanelSectionRow>
            ))}
          </>
        )}
        {collections.length > 0 && (
          <>
            <PanelSectionRow>
              <div style={note}>Your Steam collections: switch one on to show it as one cover in your library too. Selecting it opens the collection.</div>
            </PanelSectionRow>
            {collections.map((c) => (
              <PanelSectionRow key={c.id}>
                <ToggleField
                  label={c.name}
                  description={`${c.appids.size} game${c.appids.size === 1 ? "" : "s"}`}
                  checked={s.combined.includes(c.id)}
                  onChange={(on) => setCombined(c.id, on)}
                />
              </PanelSectionRow>
            ))}
          </>
        )}
      </PanelSection>

      <PanelSection title="Family libraries">
        {family.length === 0 ? (
          <PanelSectionRow>
            <div style={note}>No family members are sharing games with you.</div>
          </PanelSectionRow>
        ) : (
          <>
            <PanelSectionRow>
              <div style={note}>Switch someone off to keep the games you borrow from them off Home. They stay in your Library.</div>
            </PanelSectionRow>
            {family.map((f) => (
              <PanelSectionRow key={f.accountId}>
                <ToggleField
                  label={f.name}
                  description={`${f.games} game${f.games === 1 ? "" : "s"} you can borrow`}
                  checked={!s.hiddenLenders.includes(f.accountId)}
                  onChange={(shown) => setLenderShown(f.accountId, shown)}
                />
              </PanelSectionRow>
            ))}
          </>
        )}
      </PanelSection>

      <PanelSection title={`Hidden from Home (${hidden.length})`}>
        {hidden.length === 0 ? (
          <PanelSectionRow>
            <div style={note}>
              Nothing hidden. On Home, press X on a game you've finished (or ☰ › Hide from Home). It stays in your Library.
            </div>
          </PanelSectionRow>
        ) : (
          <>
            <PanelSectionRow>
              <div style={note}>Hidden only from Home. They're still in your Library and collections.</div>
            </PanelSectionRow>
            {hidden.map(({ appid, game }) => (
              <PanelSectionRow key={appid}>
                <ButtonItem
                  layout="below"
                  label={game?.name ?? `App ${appid}`}
                  description={game ? timeAgo(game.lastPlayed) : "No longer in your library"}
                  onClick={() => showOnHome(appid)}
                >
                  Show on Home again
                </ButtonItem>
              </PanelSectionRow>
            ))}
            {hidden.length > 1 && (
              <PanelSectionRow>
                <ButtonItem layout="below" onClick={() => updateSettings({ hidden: [] })}>
                  Show all on Home again
                </ButtonItem>
              </PanelSectionRow>
            )}
          </>
        )}
      </PanelSection>

      <PanelSection title="Last played">
        {recent.length === 0 ? (
          <PanelSectionRow>
            <div style={note}>No games to show.</div>
          </PanelSectionRow>
        ) : (
          recent.map((g) => (
            <PanelSectionRow key={g.appid}>
              <ButtonItem layout="below" label={g.name} description={timeAgo(g.lastPlayed)} onClick={() => hideFromHome(g.appid)}>
                Hide from Home
              </ButtonItem>
            </PanelSectionRow>
          ))
        )}
      </PanelSection>
    </>
  );
}

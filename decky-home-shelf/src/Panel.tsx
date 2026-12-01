import { ButtonItem, PanelSection, PanelSectionRow, SliderField, ToggleField } from "@decky/ui";
import { useMemo } from "react";
import { getGame, getRecentGames, timeAgo } from "./games";
import { hideFromHome, showOnHome, updateSettings, useSettings } from "./settings";

const note = { fontSize: 12, lineHeight: 1.4, color: "#9aa4b1", padding: "2px 0 6px" } as const;

/** The Quick Access (⋯) panel: settings, and the list of games hidden from Home. */
export function Panel() {
  const s = useSettings();
  const hidden = useMemo(
    () =>
      s.hidden
        .map((appid) => ({ appid, game: getGame(appid) }))
        .sort((a, b) => (a.game?.name ?? "").localeCompare(b.game?.name ?? "")),
    [s.hidden],
  );
  const recent = useMemo(() => getRecentGames(s, { limit: 12 }), [s]);

  return (
    <>
      <PanelSection title="Home">
        <PanelSectionRow>
          <ToggleField
            label="Home Shelf"
            description="Your games, last played first, over the game's own art."
            checked={s.enabled}
            onChange={(enabled) => updateSettings({ enabled })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField
            label="Games on the shelf"
            value={s.maxGames}
            min={5}
            max={40}
            step={1}
            showValue
            onChange={(maxGames) => updateSettings({ maxGames })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField
            label="Cover size"
            value={s.tileSize}
            min={0}
            max={2}
            step={1}
            notchCount={3}
            notchLabels={[
              { notchIndex: 0, label: "Small", value: 0 },
              { notchIndex: 1, label: "Medium", value: 1 },
              { notchIndex: 2, label: "Large", value: 2 },
            ]}
            notchTicksVisible
            onChange={(v) => updateSettings({ tileSize: v as 0 | 1 | 2 })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Include non-Steam games"
            checked={s.includeNonSteam}
            onChange={(includeNonSteam) => updateSettings({ includeNonSteam })}
          />
        </PanelSectionRow>
      </PanelSection>

      <PanelSection title="Background">
        <PanelSectionRow>
          <ToggleField
            label="Follow the selected game"
            description="Off: always the game you played last."
            checked={s.followFocus}
            onChange={(followFocus) => updateSettings({ followFocus })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField label="Blur" value={s.blur} min={0} max={30} step={1} showValue valueSuffix="px" onChange={(blur) => updateSettings({ blur })} />
        </PanelSectionRow>
        <PanelSectionRow>
          <SliderField label="Darken" value={s.dim} min={0} max={90} step={5} showValue valueSuffix="%" onChange={(dim) => updateSettings({ dim })} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Keep Steam's Home below"
            description="Adds Steam's own Home sections under the shelf. Steam's Recent Games row there doesn't know about hidden games."
            checked={s.showStockHome}
            onChange={(showStockHome) => updateSettings({ showStockHome })}
          />
        </PanelSectionRow>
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

      <PanelSection title="On Home now">
        {recent.length === 0 ? (
          <PanelSectionRow>
            <div style={note}>No played games to show.</div>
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

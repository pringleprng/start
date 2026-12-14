# Home Shelf (Decky Loader plugin for Bazzite / SteamOS)

Replaces Steam's **Home** page (Game Mode) with a library-folder view, like a Jellyfin folder, and
themes Steam's whole Game Mode UI black with purple highlights:

- **A small row of every game you've played**, newest first. It keeps going to the right, all the
  way back to the first game you ever played.
- **Below it, your whole library as box art, most recently bought first** (non-Steam games, which
  have no purchase date, come last, A to Z). No headings, titles or buttons: just covers. Select a
  game (A, or tap it) and you go straight to its page in your Library, where you launch it. Come back
  and you're on the same game again. Moving between rows is a smooth scroll: each press glides the page by exactly one row (easing in
  and out, about half a second), keeping the row you're on at the same height on screen. The page
  moves as one GPU layer, so the motion stays smooth even while Steam is busy loading covers, and
  nothing can snap it into place. Holding a direction (or pressing quickly) scrolls continuously:
  each press carries on at the speed the page is already going instead of starting again from a
  standstill, so it never stutters or falls behind and then rushes to catch up. The background art
  changes the moment you move (the art for the games around you is loaded ahead of time); while
  you hold a direction it waits until you stop instead of flashing every game you pass.
  Touchscreen and mouse wheel scroll it too. Big libraries stay quick: only the covers near the screen are
  built.
- **Game series as one cover, automatically, in your library** (the bottom part of Home; the
  recently played row keeps every game separate). Halo, Halo 2 and Halo 3, or Final Fantasy I–IV,
  show as a single cover (their box art two by two) where the series' most recently bought game
  would be. Selecting it opens the series: its games oldest first; A goes to a game's page, B
  closes. Series come from these places, most precise first (a game joins the most precise one it
  shares with another game):
  1. **Wikidata**, the free, open database behind Wikipedia ("part of the series", by Steam app ID).
  2. **Steam's own "Franchise"**, set by each game's publisher, from Steam's store. Only used when
     the franchise name is in the game's own name and Wikidata doesn't place the game in a series,
     so a publisher's catch-all label doesn't lump unrelated games together.
  3. **Numbered titles**: "FINAL FANTASY", "FINAL FANTASY II" … or "Portal" and "Portal 2". Games
     that only share a prefix ("Warhammer 40,000: …", "STAR WARS™: …") aren't grouped by title.
  1 and 2 are looked up once per game from your machine, no account or key, sending only Steam app
  IDs; answers are kept in `~/homebrew/settings/home-shelf/series.json` and refreshed after 30
  days. You stay in charge: Quick Access lists every series found with a switch and where it came
  from (from Wikidata, Steam franchise, numbered titles), ☰ › "Show these
  games separately" on a series cover splits it, and ☰ › "Take out of this series" on a game inside
  an opened series takes just that one out (Quick Access can put it back).
- **Combine collections into one cover.** Pick any of your Steam collections in Quick Access ›
  Home Shelf › **Combine games** and its games show as a single cover in your library (the bottom
  part of Home). Selecting it opens the collection in your Library. The recently played row keeps
  every game separate.
- **Group every game with a word in its name.** Quick Access › Home Shelf › **Keyword groups**: type
  a word (for example "Futanari") and every game with that word in its name shows as one cover in
  your library, opening like a series. Or press ☰ on a game › **Group by a word in this name...**
  and pick one of its words (it shows how many games share each), no typing needed. Whole words
  only, ignoring capitals and accents, plurals and joined-up names count ("Futanari's",
  "FutanariQuest"); "Run" doesn't catch "Runner". End the word with `*` to match the start of words
  instead ("Futa*"). The recently played row keeps every game separate. ☰ › "Remove this group" on
  the cover undoes it, and ☰ › "Take out of this group" on a game inside takes just that one out.
- **Go all the way up for a slim one-line top bar**: icons for the Library, Store, Media, Downloads,
  Friends and Settings, a search bar (press A on it and Steam's on-screen keyboard comes up; your
  games show under it as you type, best match first, with a "Search the Steam Store" button at the
  end; down goes into the results, B clears), a Quick Access button (opens straight to Decky, where Home
  Shelf's settings are), then your profile (your avatar), notifications, the CPU and GPU
  temperatures, the clock and the battery on the right. It replaces Steam's own top bar on Home
  and is out of sight until you go up to it.
- **CPU and GPU temperatures** in the top bar, read from Linux's hardware sensors (AMD and Intel
  processors; AMD, NVIDIA and Intel graphics). A number turns amber at 80 °C and red at 90 °C. On a
  handheld where one chip is both (a Steam Deck, for example) it shows once, as APU. With a
  separate graphics card it shows the card; a sleeping NVIDIA card in a laptop is left asleep.
  °C or °F.
- **Hide family members' games.** If family members share their library with you, Quick Access ›
  Home Shelf › **Family libraries** lists them; switch someone off and the games you borrow from
  them stay off Home (they're still in your Library).
- **OLED black theme for all of Steam** (on by default): true black backgrounds and purple
  highlights in Quick Access, the main menu, context menus, the Library, game pages (the Play button
  turns purple), settings, the top and bottom bars and notifications. Steam's bright white icons
  (top bar, button hints, Quick Access tabs, main menu) become a dim purple that still reads clearly
  on black (about 5.7:1), and the text beside them a soft lavender. Switch it off in Quick Access
  to get Steam's normal colours back.
- **Steam's top and bottom bars slide away** on Home. Home's own slim top bar stands in for Steam's;
  the bottom bar (button hints) comes back while you're on it, when you touch the bottom edge, open
  Quick Access or a menu, or leave Home.
- **OLED safe Home.** True black (#000, pixels off) everywhere there isn't game art, purple focus
  outline. Nothing bright stays put: no text, no clock or battery bar. After a minute without input
  the background fades to black and the covers dim. The grid also shifts by a pixel or two every
  couple of minutes.
- **The game itself as the background**, kept dark: the selected game's art behind the grid,
  crossfading as you move.
- **Hide games you've finished, from Home only.** Press **X** on a game (or **☰ › Hide from Home**).
  It stays in your Library, your collections and everywhere else in Steam. Bring it back from Quick
  Access.

Custom artwork (e.g. from the SteamGridDB plugin) is used when you have it, so non-Steam games look
right too. A game with no box art shows its wide header art instead.

![Home](screenshots/home.jpg)

| Select a game: straight to its Library page | Quick Access, themed |
|---|---|
| ![](screenshots/game-page.jpg) | ![](screenshots/quick-access.jpg) |
| **Down into the library: the background follows** | **All the way up: the slim top bar** |
| ![](screenshots/home-selected.jpg) | ![](screenshots/top-bar.jpg) |
| **Idle: art fades to black, covers dim** | **☰ Options on a game** |
| ![](screenshots/idle.jpg) | ![](screenshots/options-menu.jpg) |
| **Search: your games as you type, then the Store** | |
| ![](screenshots/search.jpg) | |

Combine games, Family libraries and the hidden list, further down in Quick Access:

![](screenshots/quick-access-hidden.jpg)

> The screenshots come from a browser preview (`npm run preview`). It renders the plugin's real
> components and applies the plugin's real theme, with a made-up library and stand-in art. The words
> on the covers are painted into that stand-in art, the way real covers have their logos; the plugin
> adds no text to Home. The header, footer, menu, Quick Access and game page are rough mock-ups of
> Steam's, drawn in Steam's default grey and blue so you can see what the theme changes. On your
> machine you'll see your own games, their real artwork and Steam's real screens.

### How the theme works

Steam's class names are scrambled and change between Steam updates, so the theme builds its CSS when
it loads, from Decky's up-to-date map of Steam's classes. Where Decky has no entry (Decky versions
differ in which maps they carry), it finds the same list in Steam's own modules. Anything it can't find
is simply left in Steam's colours. It never paints the windows themselves, because Quick Access and the
main menu float over your game. The theme lives only while the plugin runs: switch it off, or
uninstall, and Steam looks exactly as before.

It keeps checking while it's on: if Steam rebuilds a window (a Decky update can do that without
restarting the plugin) the theme goes back in within seconds, and lists Steam still hasn't loaded are
looked for again.

**If the theme seems gone** (after a Steam or Decky update): open Quick Access › Home Shelf and read the
line under **OLED black theme for all of Steam**. "Active: N rules in N windows" means it's working;
"Not found: …" names the parts of Steam it couldn't find; "Waiting for Steam's windows" means it hasn't
reached Steam's UI. Switching the toggle off and on rebuilds it from scratch.

## Install over SSH

You need [Decky Loader](https://decky.xyz) on the machine. On Bazzite: `ujust setup-decky install`.

1. On the Bazzite machine, turn on SSH once (Desktop Mode › Konsole):
   ```bash
   ujust ssh enable        # same as: sudo systemctl enable --now sshd
   ```
   If you've never set a password for your user, run `passwd` first.
2. On your PC (Linux, macOS, or Windows with WSL / Git Bash), from this folder:
   ```bash
   ./install.sh YOUR_USER@bazzite.local      # or the machine's IP address
   ```
   It copies the plugin to `~/homebrew/plugins/home-shelf`, then restarts Decky. You'll be asked for
   your password, because Decky's plugin folder belongs to root.
3. Go to Home in Game Mode.

To update, run the same command again. Your hidden games are kept.

Or, from an SSH session on the machine itself (`ssh YOUR_USER@bazzite.local`), paste this. It needs
only `curl`, downloads the plugin from this branch, and asks for your password for `sudo`:
```bash
if [ -d ~/homebrew/plugins ]; then
  B=https://raw.githubusercontent.com/pringleprng/start/ccr-3b2f806d-hzuobv/decky-home-shelf
  T=$(mktemp -d); mkdir -p "$T/home-shelf/dist"; ok=1
  for f in plugin.json package.json main.py LICENSE README.md dist/index.js; do
    curl -fsSL "$B/$f" -o "$T/home-shelf/$f" || { echo "Download failed: $f"; ok=0; }
  done
  if [ "$ok" = 1 ]; then
    sudo rm -rf ~/homebrew/plugins/home-shelf
    sudo cp -r "$T/home-shelf" ~/homebrew/plugins/
    sudo systemctl restart plugin_loader
    echo "Home Shelf installed. Go to Home in Game Mode."
  fi
  rm -rf "$T"
else
  echo "Decky Loader isn't installed. Run: ujust setup-decky install"
fi
```
Run the same block again to update.

### If Decky itself doesn't show up

Decky's v4 prereleases only work on Steam's new beta interface. On regular Steam they install but never
appear in Game Mode. To put the stable release (v3.3.1) back exactly, keeping your plugins and
settings, run this from an SSH session on the machine:
```bash
curl -fsSL https://raw.githubusercontent.com/pringleprng/start/ccr-3b2f806d-hzuobv/decky-home-shelf/tools/install-decky-stable.sh | bash
```
To see why Decky isn't loading (it changes nothing; run it while Steam is open in Game Mode):
```bash
curl -fsSL https://raw.githubusercontent.com/pringleprng/start/ccr-3b2f806d-hzuobv/decky-home-shelf/tools/decky-check.sh | bash
```

Without SSH: copy `home-shelf.zip` (prebuilt in this folder; `./install.sh --zip` rebuilds it) to the machine and use
**Decky › ⚙ › Developer › Install Plugin from ZIP** (turn on Developer mode first).

## Using it

| On a game | Does |
|---|---|
| **A** / tap | Goes straight to the game's page in your Library (launch it from there) |
| **D-pad** | Box to box. The recent row goes right all the way back to the oldest game you've played. In the library, left/right carry on onto the row above/below and up/down keep the column. Up from the library goes to the recent row, up from there to the top bar |
| **X** | Hides it from Home |
| **☰** | Menu: Game page, Group by a word in this name, Hide from Home (on a series, word group or collection: Open, Show these games separately / Remove this group) |
| **Up** on the recent row | The top bar: Library, Store, Media, Downloads, Friends, Settings, search, Quick Access, profile, notifications |

**Quick Access (⋯) › Decky › Home Shelf** has:
- Home Shelf on/off (off = Steam's normal Home)
- **Keyword groups**: type a word to group every game with it in its name; each group listed with
  its size and **Remove group**
- **Combine games** (library only): group game series on/off, one switch per series found (with
  where it came from), one switch per Steam collection
- **Family libraries**: one switch per family member sharing games with you
- the recently played row on/off, library box art per row (3 to 8, 5 by default), non-Steam games
- auto-hide the top and bottom bars
- **Temperatures in the top bar** on/off (it also says which sensors it reads), and °F
- **OLED black theme for all of Steam** on/off
- background: game art or pure black, follow the selected game, darken, blur
- dim Home when idle: never, 30 s, 1, 2 or 5 min
- **Hidden from Home**: every hidden game with **Show on Home again** (or **Show all**)
- **Last played**: hide games from here too (hidden games disappear from both the row and the library)

Hidden games and settings are saved in `~/homebrew/settings/home-shelf/settings.json`.

## Uninstall

```bash
ssh -t YOUR_USER@bazzite.local 'sudo rm -rf ~/homebrew/plugins/home-shelf && sudo systemctl restart plugin_loader'
```
Add `~/homebrew/settings/home-shelf` to the `rm` to forget your hidden games too.

## Develop

```bash
npm install
npm run build      # -> dist/index.js (committed, so installing needs no Node.js)
npm run preview    # browser preview + screenshots/
```

- `src/index.tsx`: patches Steam's `/library/home` route and adds the Quick Access panel
- `src/HomeShelf.tsx`: the Home page (top bar, recent row, library grid, D-pad, background, idle dim, hiding)
- `src/bars.ts`: slides Steam's top and bottom bars away and back
- `src/nav.ts`: what the top bar's icons open (Steam's own navigator, with fallbacks)
- `src/theme.ts`: the black and purple theme for Steam's whole UI (built from Decky's class maps, with its own lookup as a fallback)
- `src/classes.ts`: finds Steam's class lists (Decky's, else Steam's own modules) and turns them into selectors
- `src/games.ts`: recently played and recently bought lists from Steam's app store, artwork lookup with fallbacks
- `src/settings.ts` + `main.py`: settings and the hidden list, saved by the Python backend
- `src/series.ts` + `main.py`: game series (Wikidata lookups through the backend, Steam franchises, titles)
- `preview/`: the browser preview (mock Decky/Steam, made-up games, procedural art)

If Home ever breaks after a Steam update, the plugin falls back to Steam's own Home. You can also
switch it off in Quick Access.

# Home Shelf (Decky Loader plugin for Bazzite / SteamOS)

Replaces Steam's **Home** page (Game Mode) with a library-folder view, like a Jellyfin folder:

- **Every game you've played, as box art, newest played first.** A grid of covers and nothing else:
  no headings, titles or buttons. Select a game (A, or tap it) to go to its page in your Library.
- **Steam's top and bottom bars slide away** on Home. Press **up** from the top row, or touch the
  top or bottom edge of the screen, and they come back. They also come back while Quick Access or a
  menu is open, and as soon as you leave Home.
- **OLED safe.** True black (#000, pixels off) everywhere there isn't game art. Nothing bright stays
  put: no text, no clock or battery bar. After a minute without input, the background fades to
  black and the covers dim. The grid also shifts by a pixel or two every couple of minutes.
- **The game itself as the background**, kept dark: the selected game's art behind the grid,
  crossfading as you move.
- **Hide games you've finished, from Home only.** Press **X** on a game (or **☰ › Hide from Home**).
  It stays in your Library, your collections and everywhere else in Steam. Bring it back from Quick
  Access.

Custom artwork (e.g. from the SteamGridDB plugin) is used when you have it, so non-Steam games look
right too. A game with no box art shows its wide header art instead.

![Home](screenshots/home.jpg)

| Moving down the grid: the background follows | Up from the top row: the bars come back |
|---|---|
| ![](screenshots/home-selected.jpg) | ![](screenshots/bars-shown.jpg) |
| **Idle: art fades to black, covers dim** | **☰ Options on a game** |
| ![](screenshots/idle.jpg) | ![](screenshots/options-menu.jpg) |
| **Quick Access › Home Shelf** | **The hidden list, further down** |
| ![](screenshots/quick-access.jpg) | ![](screenshots/quick-access-hidden.jpg) |

> The screenshots come from a browser preview (`npm run preview`). It renders the plugin's real
> components with a made-up library and stand-in art. The words you see are painted into that
> stand-in box art, the way real covers have their logos; the plugin adds no text. The header,
> footer, menu and Quick Access are mock-ups of Steam's. On your machine you'll see your own games
> and their real artwork.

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

Without SSH: copy `home-shelf.zip` (prebuilt in this folder; `./install.sh --zip` rebuilds it) to the machine and use
**Decky › ⚙ › Developer › Install Plugin from ZIP** (turn on Developer mode first).

## Using it

| On a game | Does |
|---|---|
| **A** / tap | Opens the game's page in your Library |
| **X** | Hides it from Home |
| **☰** | Menu: Play, Game page, Hide from Home |
| **Up** on the top row | Brings back Steam's top and bottom bars |

**Quick Access (⋯) › Decky › Home Shelf** has:
- Home Shelf on/off (off = Steam's normal Home)
- box art per row (4 to 10), games you haven't played (added at the end, A to Z), non-Steam games
- auto-hide the top and bottom bars
- background: game art or pure black, follow the selected game, darken, blur
- dim Home when idle: never, 30 s, 1, 2 or 5 min
- **Hidden from Home**: every hidden game with **Show on Home again** (or **Show all**)
- **Last played**: hide games from here too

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
- `src/HomeShelf.tsx`: the Home page (grid, background, idle dim, hiding)
- `src/bars.ts`: slides Steam's top and bottom bars away and back
- `src/games.ts`: recently played games from Steam's app store, artwork lookup with fallbacks
- `src/settings.ts` + `main.py`: settings and the hidden list, saved by the Python backend
- `preview/`: the browser preview (mock Decky/Steam, made-up games, procedural art)

If Home ever breaks after a Steam update, the plugin falls back to Steam's own Home. You can also
switch it off in Quick Access.

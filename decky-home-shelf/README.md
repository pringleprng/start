# Home Shelf (Decky Loader plugin for Bazzite / SteamOS)

Replaces the top of Steam's **Home** page (Game Mode) with:

- **Your games, last played first**: a full-width shelf of covers, newest on the left.
- **The game itself as the background**: the selected game's hero art fills the screen and crossfades as you move along the shelf. If a game has no hero art, its cover is used, blurred.
- **Hide games you've finished, from Home only.** Press **X** on a game (or **☰ › Hide from Home**). It disappears from this Home page but stays in your Library, your collections and everywhere else in Steam. Bring it back any time from Quick Access.

Custom artwork (e.g. from the SteamGridDB plugin) is used when you have it, so non-Steam games look right too.

![Home](screenshots/home.jpg)

| Background follows the selected game | ☰ Options on a game |
|---|---|
| ![](screenshots/home-selected.jpg) | ![](screenshots/options-menu.jpg) |
| **After pressing X: hidden, with Undo** | **Quick Access › Home Shelf** |
| ![](screenshots/after-hide.jpg) | ![](screenshots/quick-access.jpg) |

The hidden list, further down in Quick Access:

![](screenshots/quick-access-hidden.jpg)

> The screenshots come from a browser preview (`npm run preview`). It renders the plugin's real
> components with a made-up library and stand-in art. The header, footer, menu and Quick Access
> chrome are mock-ups of Steam's. On your machine you'll see your own games and their real artwork.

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

| On a game on the shelf | Does |
|---|---|
| **A** | Opens the game's page |
| **X** | Hides it from Home (an **Undo** button appears) |
| **☰** | Menu: Play, Game page, Hide from Home |

Below the shelf: **Play**, **Game page** and **Hide from Home** for the selected game.

**Quick Access (⋯) › Decky › Home Shelf** has:
- Home Shelf on/off (off = Steam's normal Home)
- how many games, cover size, include non-Steam games
- background: follow the selected game or always the last played one, blur, darken
- **Hidden from Home**: every hidden game with **Show on Home again** (or **Show all**)
- **On Home now**: hide games from here too

Hidden games and settings are saved in `~/homebrew/settings/home-shelf/settings.json`.

### Steam's own Home sections
By default the shelf replaces the whole Home page. **Keep Steam's Home below** puts Steam's own Home
(What's New, recommendations and so on) underneath it. Steam's own Recent Games row in there doesn't
know about hidden games, so they can show up there.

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
- `src/HomeShelf.tsx`: the Home page (shelf, background, details, hiding)
- `src/games.ts`: recently played games from Steam's app store, artwork lookup with fallbacks
- `src/settings.ts` + `main.py`: settings and the hidden list, saved by the Python backend
- `preview/`: the browser preview (mock Decky/Steam, made-up games, procedural art)

If Home ever breaks after a Steam update, the plugin falls back to Steam's own Home. You can also
switch it off in Quick Access.

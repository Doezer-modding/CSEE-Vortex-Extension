# S.T.A.L.K.E.R.: Clear Sky Enhanced Edition support for Vortex

Lets Vortex detect the game and install its mods.

**Preview: the installer is tested offline but not yet confirmed in Vortex or in-game.**

## Features

- Detects the GOG or Steam release (only a GOG install has been seen so far).
- Strips whatever folder wraps `gamedata` or `bin` in a mod archive.
- Places a bare `configs`, `scripts`, `textures`, etc. inside `gamedata`.
- Installs packed `.db`/`.xdb` mods into `patches` (not yet confirmed in-game).
- Skips a mod's `fsgame_cs.ltx` when it only repeats the game's own.
- Warns after deployment when mods edit the same `.ltx` or `.script` file. It
  does not merge them; no dedicated merge tool was found for this game.
- Accepts mods from the original Clear Sky Nexus page, with a warning.
- Warns about files in `gamedata` that Vortex did not install.
- Opens the game's logs and saves from the Mods page.
- Leaves FOMOD, multi-variant and unrecognised archives to Vortex's own installers.

## Installation

In Vortex, open **Extensions**, drop `StalkerClearSkyEE-Vortex-<version>.zip`
on the drop area, then restart Vortex.

Manually: extract the ZIP to `%APPDATA%\Vortex\plugins\stalker-clear-sky-ee`.

Mods installed with an earlier version must be reinstalled and redeployed.

## Uninstall

Remove the extension from Vortex's **Extensions** page and restart.

## Troubleshooting

Report the store, the mod's name and its archive layout.

[MIT licensed](LICENSE). Game imagery belongs to its respective owners.

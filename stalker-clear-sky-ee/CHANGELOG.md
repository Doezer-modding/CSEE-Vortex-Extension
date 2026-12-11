# Changelog

## 0.3.0

- Accepts downloads from the original Clear Sky Nexus page, and warns that they may not work.
- Warns when `gamedata` holds files Vortex did not install.
- Adds a button on the Mods page to open the game's logs and saves.

## 0.2.0

- Packed mods (`.db`, `.xdb`) are installed into `patches` (not yet confirmed in-game).
- A mod's `fsgame_cs.ltx` is skipped when it matches the game's own.
- After deployment, warns when several mods edit the same `.ltx` or `.script` file.

## 0.1.0

- Rewrote the mod installer: wrapper folders are stripped and extensionless files are kept.
- Fixed the GOG product ID.
- Archives with an unknown layout now go to Vortex's own installers.

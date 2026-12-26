# S.T.A.L.K.E.R.: Call of Prypiat - Enhanced Edition with Vortex

Detects the game (GOG or Steam), installs `gamedata` and packed (`.db`/`.xdb`) mods, shows where mods conflict,
can merge `.ltx` and `.script` changes, and warns when `fsgame_cop.ltx` does not load the `gamedata` folder.

It includes the same Load Order tab, Unmanaged files page, classic-mod assessment, logs/saves
shortcut and Assistant as Clear Sky. See the [feature parity and compatibility notes](https://github.com/Doezer-modding/CSEE-Vortex-Extension#feature-parity-and-game-specific-differences).
Config and script comparisons use Call of Prypiat's own vanilla data, not Clear Sky's.

Build it from the repository root:

```
python stalker-clear-sky-ee/tools/package.py --game stalker-cop-ee
```

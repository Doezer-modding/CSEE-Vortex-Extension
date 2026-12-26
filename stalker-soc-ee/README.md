# S.T.A.L.K.E.R.: Shadow of Chornobyl - Enhanced Edition with Vortex

Detects the game (GOG or Steam), installs `gamedata` and packed (`.db`/`.xdb`) mods, shows where mods conflict,
can merge `.ltx` and `.script` changes, and warns when `fsgame_soc.ltx` does not load the `gamedata` folder.

It includes the same Load Order tab, Unmanaged files page, classic-mod assessment, logs/saves
shortcut and Assistant as Clear Sky. See the [feature parity and compatibility notes](https://github.com/Doezer-modding/CSEE-Vortex-Extension#feature-parity-and-game-specific-differences).
Bare configuration folders use `config` (singular); a mod made for Clear Sky does not become
compatible just by changing that folder name.

Build it from the repository root:

```
python stalker-clear-sky-ee/tools/package.py --game stalker-soc-ee
```

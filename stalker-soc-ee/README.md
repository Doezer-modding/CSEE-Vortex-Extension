# S.T.A.L.K.E.R.: Shadow of Chornobyl - Enhanced Edition with Vortex

Detects the game (GOG or Steam), installs `gamedata` and packed (`.db`/`.xdb`) mods, shows where mods conflict,
can merge `.ltx` and `.script` changes, and warns when `fsgame_soc.ltx` does not load the `gamedata` folder.

It shares its code with the [Clear Sky Enhanced Edition extension](../stalker-clear-sky-ee/README.md).
Build it from the repository root:

```
python stalker-clear-sky-ee/tools/package.py --game stalker-soc-ee
```

# S.T.A.L.K.E.R.: Shadow of Chornobyl - Enhanced Edition with Vortex

Detects the game (GOG or Steam), installs `gamedata` and packed (`.db`/`.xdb`) mods, shows where mods conflict,
can merge `.ltx` and `.script` changes, and warns when `fsgame_soc.ltx` does not load the `gamedata` folder.

It includes the same Load Order tab, Unmanaged files page, classic-mod assessment, logs/saves
shortcut and Assistant as Clear Sky. See the [feature parity and compatibility notes](https://github.com/Doezer-modding/CSEE-Vortex-Extension#feature-parity-and-game-specific-differences).
Bare configuration folders use `config` (singular); a mod made for Clear Sky does not become
compatible just by changing that folder name.

As of 1.1.3, patch-only archives can be installed like other mods, without an
external patch tool. The extension reads the originals from the installed
game's `resources/configs.db` and generates patched files in Vortex staging.
Deployment and script merging work as for other mods.

### Patch-only archives

Put `xray-script-patches.json` at the archive root with `format: 1` and a
`patches` array. Each entry supplies `file` (a lowercase `.script` basename),
`sha256` (the lowercase SHA-256 of the exact original file), `offset` (a
zero-based byte position in the original), and `insert` (ASCII text, including
line endings). Each script may be patched once. If the stock file does not
match, installation stops without changing the game.

An optional flat `payload/` folder may hold original `.script` and `.xml`
files. These go to `gamedata/scripts` and `gamedata/config/ui`, respectively.
Use lowercase letters, digits, underscores, or hyphens in file names. An
optional root `README.txt` is not deployed.

From 1.1.4, SoC also accepts `format: 2`. Replace each entry's `offset` and
`insert` with an `inserts` array of `{ "offset": ..., "insert": ... }`
objects, ordered by strictly increasing offset. Every offset still refers
to the unpatched script. Format 2 also accepts
`payload/text/<language>/<name>.xml`, written to
`gamedata/config/text/<language>/<name>.xml`.

### Building the extension

Build it from the repository root:

```
python stalker-clear-sky-ee/tools/package.py --game stalker-soc-ee
```

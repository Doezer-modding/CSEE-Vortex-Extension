# S.T.A.L.K.E.R. Enhanced Editions: Vortex extensions

Manage mods for Clear Sky, Shadow of Chornobyl and Call of Prypiat Enhanced Edition.
Get the ZIP for your game from the [releases page](https://github.com/Doezer-modding/CSEE-Vortex-Extension/releases);
the repository's source archive is not an installer.

## Feature parity and game-specific differences

All three ZIPs ship the same extension code. Each game has its own package version, store and
Nexus IDs, save/log folder, classic-game fingerprints and game configuration:

| Game | Loose configuration folder | Root configuration |
| --- | --- | --- |
| [Clear Sky](stalker-clear-sky-ee/README.md) | `gamedata/configs` | `fsgame_cs.ltx` |
| [Shadow of Chornobyl](stalker-soc-ee/README.md) | `gamedata/config` | `fsgame_soc.ltx` |
| [Call of Prypiat](stalker-cop-ee/README.md) | `gamedata/configs` | `fsgame_cop.ltx` |

| Feature | Impact across games |
| --- | --- |
| Discovery, loose/packed mod installation, `gamedata` checks and unmanaged-file reporting | Shared behavior using the target game's paths. Placing a packed mod in `patches` does not prove the game loads it. |
| Mod conflicts and classic-mod assessment | Uses the target game's vanilla files, original Nexus domain and fingerprints, never Clear Sky's for another game. XML is assessed but not merged; packed contents are not merged. |
| Optional `.ltx` and `.script` merging | Both switches are off by default. Root `.ltx` merging uses the matching `fsgame_*.ltx`. Scripts without a vanilla base or with overlapping changes fall back to mod order. A successful text merge does not validate gameplay. |
| Load Order, logs/saves shortcut and Assistant | Available for all three. Load order and merge choices are game-specific. The Assistant uses the active game's context and shares provider settings across the three extensions. |

No extension feature needs to be disabled for another Enhanced Edition. This is **Vortex
feature parity**, not cross-game compatibility for gameplay mods, packed archives, scripts,
classic mods or engine plugins. Port those separately against the target game's assets and APIs.
CI checks the shared payload and per-game registrations offline; this does not replace a
Vortex deploy/purge and launch test for each game.

## Repository layout and development

```text
stalker-clear-sky-ee/  Shared extension code, tests, packaging tool and ZIPs; Clear Sky's own files
stalker-soc-ee/        Shadow of Chornobyl EE: game.js, art, docs and original-game data
stalker-cop-ee/        Call of Prypiat EE: the same
```

Build one with `python tools/package.py --game stalker-soc-ee` (or `stalker-cop-ee`) from the
`stalker-clear-sky-ee` folder.

The extension folder is its own development root. From that folder:

```sh
node tests/test_installer.js
node tests/test_games.js
python -m unittest discover -s tests -q
python tools/package.py
```

On Windows, `deploy-extension.ps1` at the repository root copies the working
copy into Vortex. Restart Vortex afterwards.

Original code is [MIT licensed](LICENSE). Game files are not bundled.

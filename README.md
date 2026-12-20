# Clear Sky Enhanced Edition: Vortex Extension

Manage mods for **S.T.A.L.K.E.R.: Clear Sky - Enhanced Edition** with Vortex.

**Version 1.2.0**

- [Download ZIP](stalker-clear-sky-ee/dist/StalkerClearSkyEE-Vortex-1.2.0.zip) · [Checksum](stalker-clear-sky-ee/dist/StalkerClearSkyEE-Vortex-1.2.0.zip.sha256)
- [Installation and compatibility](stalker-clear-sky-ee/README.md)
- [Changelog](stalker-clear-sky-ee/CHANGELOG.md)

Use the ZIP; the repository's source archive is not an installer.

## Repository layout and development

```text
stalker-clear-sky-ee/  Shared extension code, tests, packaging tool and ZIPs; Clear Sky's own files
stalker-soc-ee/        Shadow of Chornobyl EE: game.js, art, docs and original-game data
stalker-cop-ee/        Call of Prypiat EE: the same
```

The Shadow of Chornobyl and Call of Prypiat extensions are early versions, downloaded from the
[releases page](https://github.com/Doezer-modding/CSEE-Vortex-Extension/releases).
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

# Clear Sky Enhanced Edition: Vortex Extension

Manage mods for **S.T.A.L.K.E.R.: Clear Sky - Enhanced Edition** with Vortex.

**Version 1.1.1 preview: installer tested offline, not yet confirmed in Vortex or in-game.**

- [Download ZIP](stalker-clear-sky-ee/dist/StalkerClearSkyEE-Vortex-1.1.1.zip) · [Checksum](stalker-clear-sky-ee/dist/StalkerClearSkyEE-Vortex-1.1.1.zip.sha256)
- [Installation and compatibility](stalker-clear-sky-ee/README.md)
- [Changelog](stalker-clear-sky-ee/CHANGELOG.md)

Use the ZIP; the repository's source archive is not an installer.

## Repository layout and development

```text
stalker-clear-sky-ee/  Extension files, docs, tests, packaging tool and ZIPs
```

The extension folder is its own development root. From that folder:

```sh
node tests/test_installer.js
python -m unittest discover -s tests -q
python tools/package.py
```

On Windows, `deploy-extension.ps1` at the repository root copies the working
copy into Vortex. Restart Vortex afterwards.

Original code is [MIT licensed](LICENSE). Game files are not bundled.

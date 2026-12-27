#!/usr/bin/env python3
"""Build the extension ZIP from an explicit public-file allowlist."""
import argparse
import hashlib
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PAYLOAD = ('info.json', 'index.js', 'game.js', 'lib/assistant.js', 'lib/assistantPage.js', 'lib/classic.js', 'lib/classic-data.json.gz', 'lib/conflicts.js', 'lib/loadOrder.js', 'lib/ltx.js', 'lib/manual.js', 'lib/markdown.js', 'lib/merge.js', 'lib/page.js', 'lib/script.js', 'lib/scriptPatch.js', 'lib/xrdb.js', 'gameart.png', 'README.md', 'CHANGELOG.md', 'LICENSE')


# folder of each game -> ZIP name. A file in that folder replaces the shared one.
GAMES = {
    'stalker-clear-sky-ee': 'StalkerClearSkyEE',
    'stalker-soc-ee': 'StalkerShadowOfChornobylEE',
    'stalker-cop-ee': 'StalkerCallOfPrypiatEE',
}
# never shared: another game's copy would be wrong rather than a fallback
OWN = ('game.js', 'info.json', 'gameart.png', 'README.md', 'CHANGELOG.md', 'lib/classic-data.json.gz')


def source(name, game):
    if name == 'LICENSE':
        return ROOT / '../LICENSE'
    own = ROOT.parent / game / name
    return own if name in OWN or own.exists() else ROOT / name


def build(output, game=ROOT.name):
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    version = (ROOT.parent / game / 'VERSION').read_text().strip()
    archive = output / f'{GAMES[game]}-Vortex-{version}.zip'
    with zipfile.ZipFile(archive, 'w') as z:
        for name in sorted(PAYLOAD):
            if game == 'stalker-cop-ee' and name == 'gameart.png':
                continue
            # a game may have no fingerprints of its original
            if name.endswith('classic-data.json.gz') and not source(name, game).exists():
                continue
            entry = zipfile.ZipInfo(name, date_time=(2026, 12, 11, 0, 0, 0))
            entry.compress_type = zipfile.ZIP_DEFLATED
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            z.writestr(entry, source(name, game).read_bytes())
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    archive.with_suffix('.zip.sha256').write_text(f'{digest}  {archive.name}\n', newline='\n')
    return archive


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / 'dist')
    parser.add_argument('--game', choices=GAMES, default=ROOT.name)
    args = parser.parse_args()
    print(build(args.output, args.game))

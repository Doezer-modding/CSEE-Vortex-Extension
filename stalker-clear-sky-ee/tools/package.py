#!/usr/bin/env python3
"""Build the extension ZIP from an explicit public-file allowlist."""
import argparse
import hashlib
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PAYLOAD = ('info.json', 'index.js', 'lib/assistant.js', 'lib/assistantPage.js', 'lib/classic.js', 'lib/classic-data.json.gz', 'lib/conflicts.js', 'lib/ltx.js', 'lib/manual.js', 'lib/markdown.js', 'lib/merge.js', 'lib/page.js', 'lib/xrdb.js', 'gameart.png', 'README.md', 'CHANGELOG.md', 'LICENSE')


def source(name):
    return ROOT / ('../LICENSE' if name == 'LICENSE' else name)


def build(output):
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    version = (ROOT / 'VERSION').read_text().strip()
    archive = output / f'StalkerClearSkyEE-Vortex-{version}.zip'
    with zipfile.ZipFile(archive, 'w') as z:
        for name in sorted(PAYLOAD):
            entry = zipfile.ZipInfo(name, date_time=(2026, 12, 11, 0, 0, 0))
            entry.compress_type = zipfile.ZIP_DEFLATED
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            z.writestr(entry, source(name).read_bytes())
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    archive.with_suffix('.zip.sha256').write_text(f'{digest}  {archive.name}\n', newline='\n')
    return archive


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / 'dist')
    args = parser.parse_args()
    print(build(args.output))

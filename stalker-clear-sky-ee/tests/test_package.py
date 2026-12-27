import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('package', ROOT / 'tools/package.py')
package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)


class PackageTests(unittest.TestCase):
    def test_versions_match(self):
        for game in package.GAMES:
            with self.subTest(game=game):
                own = ROOT.parent / game
                version = (own / 'VERSION').read_text().strip()
                self.assertEqual(json.loads((own / 'info.json').read_text())['version'], version)
                self.assertIn(f'## {version}', (own / 'CHANGELOG.md').read_text())

    def test_archive_is_reproducible_and_holds_only_the_payload(self):
        with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
            first, second = package.build(a), package.build(b)
            self.assertEqual(first.read_bytes(), second.read_bytes())
            with zipfile.ZipFile(first) as z:
                self.assertEqual(set(z.namelist()), set(package.PAYLOAD))

    def test_sibling_archives_share_executable_code_but_use_their_own_game_files(self):
        with tempfile.TemporaryDirectory() as output:
            with zipfile.ZipFile(package.build(output)) as clear_sky:
                for game in package.GAMES.keys() - {ROOT.name}:
                    with self.subTest(game=game), zipfile.ZipFile(package.build(output, game)) as sibling:
                        expected = set(clear_sky.namelist())
                        if game == 'stalker-cop-ee':
                            expected.remove('gameart.png')
                        self.assertEqual(set(sibling.namelist()), expected)
                        for name in sibling.namelist():
                            if name in package.OWN:
                                self.assertEqual(sibling.read(name), (ROOT.parent / game / name).read_bytes(), name)
                            else:
                                self.assertEqual(sibling.read(name), clear_sky.read(name), name)

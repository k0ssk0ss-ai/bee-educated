import pathlib
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent


class PreviewTest(unittest.TestCase):
    def test_preview_draws_pins_and_covers(self):
        r = subprocess.run([sys.executable, 'tools/pdf_grid.py', '--preview', 'packages/example', 'p-pic:2'],
                           cwd=ROOT, capture_output=True, text=True, encoding='utf-8', env={'PYTHONIOENCODING': 'utf-8', **__import__('os').environ})
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('точек: 3, закрытых зон: 2', r.stdout)
        out = ROOT / 'results/preview/example-01.p-pic.2.png'
        self.assertTrue(out.exists())
        out.unlink()


if __name__ == '__main__':
    unittest.main()

"""Build failure paths and deterministic configuration generation."""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from build_standalone import SCRIPT_ASSETS, build, render_config, replace_required_once


class BuildTests(unittest.TestCase):
    def test_required_assets_cannot_disappear_or_repeat(self) -> None:
        marker = '<script src="app.js"></script>'
        for html in ("", marker + marker):
            with self.assertRaisesRegex(ValueError, "Expected one asset marker"):
                replace_required_once(html, marker, "inline")
        self.assertEqual(replace_required_once(marker, marker, "inline"), "inline")

    def test_build_failure_does_not_replace_existing_output(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "config").mkdir()
            (root / "config/domain.json").write_text(
                (ROOT / "config/domain.json").read_text(encoding="utf-8"), encoding="utf-8",
            )
            (root / "index.html").write_text("<html></html>", encoding="utf-8")
            (root / "styles.css").write_text("", encoding="utf-8")
            (root / "standalone.html").write_text("previous build", encoding="utf-8")
            with self.assertRaises(ValueError):
                build(root)
            self.assertEqual((root / "standalone.html").read_text(), "previous build")
            self.assertFalse((root / "config.js").exists())

    def test_config_output_matches_canonical_data(self) -> None:
        source = ROOT / "config/domain.json"
        rendered = render_config(source)
        self.assertEqual(rendered, render_config(source))
        self.assertEqual(rendered, (ROOT / "config.js").read_text(encoding="utf-8"))
        data = json.loads(source.read_text(encoding="utf-8"))
        for feature in data["features"]:
            self.assertIn(json.dumps(feature), rendered)

    def test_build_inlines_every_script(self) -> None:
        html = (ROOT / "standalone.html").read_text(encoding="utf-8")
        for filename in SCRIPT_ASSETS:
            self.assertIn((ROOT / filename).read_text(encoding="utf-8"), html)
        self.assertNotIn('<script src=', html)
        self.assertNotIn('href="styles.css"', html)
        self.assertIn('href="data:image/svg+xml;base64,', html)


if __name__ == "__main__":
    unittest.main()

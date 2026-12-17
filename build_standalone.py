#!/usr/bin/env python3
"""Generate browser configuration and a self-contained HTML file."""
from __future__ import annotations

import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SCRIPT_ASSETS = (
    "config.js", "model.js", "decision.js", "content.js", "diagnostics.js",
    "url-state.js", "result-view.js", "sharing.js", "app.js",
)


def replace_required_once(text: str, marker: str, replacement: str) -> str:
    count = text.count(marker)
    if count != 1:
        raise ValueError(f"Expected one asset marker {marker!r}; found {count}.")
    return text.replace(marker, replacement, 1)


def render_config(source: Path) -> str:
    data = json.loads(source.read_text(encoding="utf-8"))

    def encode(value: object) -> str:
        return json.dumps(value, indent=2, ensure_ascii=False)

    return (
        "// @ts-check\n// Generated from config/domain.json.\n"
        "(function () {\n  'use strict';\n"
        "  /** @type {import('./contracts').FeatureName[]} */\n"
        f"  const features = {encode(data['features'])};\n"
        "  /** @type {import('./contracts').Config} */\n"
        "  const config = Object.freeze({\n"
        "    FEATURES: Object.freeze(features),\n"
        f"    LABELS: Object.freeze({encode(data['labels'])}),\n"
        f"    ANSWER_SCALE: Object.freeze({encode(data['answer_scale'])}),\n"
        f"    DEFAULT_POLICY: Object.freeze({encode(data['policy']['defaults'])}),\n"
        f"    POLICY_VERSION: {encode(data['policy']['version'])}\n"
        "  });\n"
        "  if (typeof module === 'object' && module) module.exports = config;\n"
        "  globalThis.ML_CONFIG = config;\n"
        "})();\n"
    )


def render_standalone(root: Path, config_source: str) -> str:
    html = (root / "index.html").read_text(encoding="utf-8")
    css = (root / "styles.css").read_text(encoding="utf-8")
    html = replace_required_once(
        html, '<link rel="stylesheet" href="styles.css" />',
        "<style>\n" + css + "\n</style>",
    )
    for filename in SCRIPT_ASSETS:
        source = config_source if filename == "config.js" else (root / filename).read_text(encoding="utf-8")
        html = replace_required_once(
            html, f'<script src="{filename}"></script>',
            "<script>\n" + source + "\n</script>",
        )
    icon = base64.b64encode((root / "favicon.svg").read_bytes()).decode("ascii")
    return replace_required_once(
        html, 'href="favicon.svg"', f'href="data:image/svg+xml;base64,{icon}"',
    )


def build(root: Path = ROOT) -> Path:
    config_source = render_config(root / "config/domain.json")
    html = render_standalone(root, config_source)
    (root / "config.js").write_text(config_source, encoding="utf-8")
    output = root / "standalone.html"
    output.write_text(html, encoding="utf-8")
    return output


if __name__ == "__main__":
    print(build())

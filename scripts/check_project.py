#!/usr/bin/env python3
"""Check offline assets, schema consistency, and editorial conventions."""
from __future__ import annotations

import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from build_standalone import SCRIPT_ASSETS, render_config

REMOTE = re.compile(r"^(?:https?:)?//", re.IGNORECASE)
NETWORK_API = re.compile(r"\b(?:fetch|WebSocket|EventSource)\s*\(|\bXMLHttpRequest\b|\.sendBeacon\s*\(")
REMOTE_IMPORT = re.compile(r"\b(?:import|require)\s*\(?\s*['\"](?:https?:)?//|\bfrom\s*['\"](?:https?:)?//")
AUTHOR_LABEL = re.compile(r"^\s*(?:(?:<!--|//|\*)\s*)?(?:generated|written|authored|produced) by\b", re.IGNORECASE | re.MULTILINE)
SELF_REFERENCE = re.compile(r"\bI\b|(?i:\b(?:me|my|we|our|user|users|assistant)\b)")
CONTRAST = re.compile(r"\b(?:not|isn['’]t)\b[^.\n]{0,100}\bbut\b", re.IGNORECASE)


class AssetParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.assets: list[str] = []
        self.scripts: list[str] = []
        self.answers: dict[str, list[str]] = {}

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = dict(attrs)
        if tag in {"script", "img", "iframe", "source", "audio", "video", "embed"}:
            source = attributes.get("src")
            if source:
                self.assets.append(source)
                if tag == "script":
                    self.scripts.append(source)
        if tag == "link" and attributes.get("rel") in {"stylesheet", "icon", "preload", "modulepreload"}:
            source = attributes.get("href")
            if source:
                self.assets.append(source)
        if tag == "input" and attributes.get("type") == "radio":
            name, value = attributes.get("name"), attributes.get("value")
            if name is not None and value is not None:
                self.answers.setdefault(name, []).append(value)


def prose_fragments(path: Path, text: str) -> str:
    if path.suffix in {".md", ".html", ".svg"}:
        return re.sub(r"<[^>]+>", " ", text)
    if path.suffix == ".py":
        return "\n".join(
            part for groups in re.findall(r"(?m)^\s*#(.*)$|\"\"\"([\s\S]*?)\"\"\"", text) for part in groups if part
        )
    comments = re.findall(r"/\*[\s\S]*?\*/|(?m:^\s*//[^\n]*)", text)
    if path.suffix == ".js":
        literals = re.findall(r"'((?:\\.|[^'\\])*)'|\"((?:\\.|[^\"\\])*)\"", text)
        comments.extend(part for groups in literals for part in groups if part)
    return "\n".join(comments)


def check_project(root: Path = ROOT) -> list[str]:
    errors: list[str] = []
    schema = json.loads((root / "config/domain.json").read_text(encoding="utf-8"))
    expected_values = [str(value) for value in range(schema["answer_scale"]["min"], schema["answer_scale"]["max"] + 1)]
    for name in ("index.html", "standalone.html"):
        parser = AssetParser()
        parser.feed((root / name).read_text(encoding="utf-8"))
        for source in parser.assets:
            if REMOTE.match(source):
                errors.append(f"{name}: remote asset {source}")
            elif name == "standalone.html" and not source.startswith("data:"):
                errors.append(f"{name}: external asset {source}")
        if name == "index.html" and parser.scripts != list(SCRIPT_ASSETS):
            errors.append("index.html: script order differs from the build manifest")
        if set(parser.answers) != set(schema["features"]):
            errors.append(f"{name}: questionnaire fields differ from the schema")
        for feature, values in parser.answers.items():
            if values != expected_values:
                errors.append(f"{name}: invalid answer options for {feature}")
    if (root / "config.js").read_text(encoding="utf-8") != render_config(root / "config/domain.json"):
        errors.append("config.js: generated configuration is stale")
    for name in SCRIPT_ASSETS:
        source = (root / name).read_text(encoding="utf-8")
        if NETWORK_API.search(source) or REMOTE_IMPORT.search(source):
            errors.append(f"{name}: runtime network access or URL import")
    css = (root / "styles.css").read_text(encoding="utf-8")
    if re.search(r"@import\b|url\(\s*['\"]?(?:https?:)?//", css, re.IGNORECASE):
        errors.append("styles.css: external stylesheet or remote asset")
    authored = [
        *[root / name for name in SCRIPT_ASSETS if name not in {"model.js", "config.js"}],
        *root.glob("*.md"), *root.glob("*.py"), root / "styles.css",
        root / "index.html", root / "preview.svg", root / "tests/README.md",
    ]
    for path in authored:
        text = path.read_text(encoding="utf-8")
        if "\u2014" in text:
            errors.append(f"{path.relative_to(root)}: em dash")
        if AUTHOR_LABEL.search(text):
            errors.append(f"{path.relative_to(root)}: author label")
        prose = prose_fragments(path, text)
        if SELF_REFERENCE.search(prose):
            errors.append(f"{path.relative_to(root)}: self-reference or role label in prose")
        if CONTRAST.search(prose):
            errors.append(f"{path.relative_to(root)}: contrastive filler in prose")
    return errors


def main() -> None:
    errors = check_project()
    if errors:
        raise SystemExit("\n".join(errors))
    print("Offline assets, schema, generated configuration, and editorial checks passed.")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Build the self-contained, offline version of the site."""
from pathlib import Path


def build() -> Path:
    root = Path(__file__).resolve().parent
    html = (root / "index.html").read_text(encoding="utf-8")
    css = (root / "styles.css").read_text(encoding="utf-8")
    html = html.replace(
        '<link rel="stylesheet" href="styles.css" />',
        "<style>\n" + css + "\n</style>",
    )
    for filename in ("model.js", "decision.js", "app.js"):
        source = (root / filename).read_text(encoding="utf-8")
        html = html.replace(
            '<script src="' + filename + '"></script>',
            "<script>\n" + source + "\n</script>",
        )
    icon = (root / "favicon.svg").read_bytes()
    import base64
    html = html.replace(
        'href="favicon.svg"',
        'href="data:image/svg+xml;base64,' + base64.b64encode(icon).decode("ascii") + '"',
    )
    output = root / "standalone.html"
    output.write_text(html, encoding="utf-8")
    return output


if __name__ == "__main__":
    print(build())

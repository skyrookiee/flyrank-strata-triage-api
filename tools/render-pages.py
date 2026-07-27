"""The tool that turns the sample report into page images.

A PDF is what the service hands out, but a person reads a page faster than
they read a file format, so the pages of the sample are turned into images
once and looked at.

    python tools/render-pages.py tmp/reports/usage.pdf

The tool needs PyMuPDF, which is a tool of the machine and not of the
service: the service draws its document and never looks at it as an image.
The document itself is the artefact that is tracked; the images are taken
from it by hand whenever the layout changes.
"""

import sys
from pathlib import Path

try:
    import pymupdf
except ImportError:  # pragma: no cover - the tool is run by hand
    print("this tool needs PyMuPDF: pip install pymupdf")
    raise SystemExit(1)


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print("usage: python tools/render-pages.py <the pdf>")
        return 1

    source = Path(argv[1])
    out = source.parent / "pages"
    out.mkdir(parents=True, exist_ok=True)

    document = pymupdf.open(source)
    print(f"{source.name}: {document.page_count} pages")

    for index, page in enumerate(document):
        pixmap = page.get_pixmap(dpi=110)
        path = out / f"{source.stem}-{index + 1:02d}.png"
        pixmap.save(path)
        print(path)

    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))

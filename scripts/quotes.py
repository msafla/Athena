"""Checks every quotation of content/more against the document it comes from.

Usage: python3 -I scripts/quotes.py <folder>
The folder keeps the downloaded documents, so that a second run is quick. PDF files need the pypdf package.
"""
import html
import pathlib
import re
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
KEPT = pathlib.Path(sys.argv[1])


def text(ident, url):
    kept = KEPT / f"{ident}.txt"
    if kept.exists():
        return kept.read_text()
    raw = KEPT / f"{ident}.raw"
    if not raw.exists():
        call = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        raw.write_bytes(urllib.request.urlopen(call, timeout=60).read())
    data = raw.read_bytes()
    if data[:4] == b"%PDF":
        from pypdf import PdfReader
        t = "\n".join(p.extract_text() or "" for p in PdfReader(raw).pages)
    else:
        t = data.decode("utf8", "replace")
        if "<html" in t[:3000].lower() or "<!doctype" in t[:200].lower():
            t = re.sub(r"(?is)<(script|style|nav)\b.*?</\1>", " ", t)
            t = html.unescape(re.sub(r"(?s)<[^>]+>", " ", t))
    t = re.sub(r"-\n(?=[a-z])", "-", t)
    t = re.sub(r"\s+", " ", t).replace("\u2019", "'").replace("\u201c", '"').replace("\u201d", '"')
    kept.write_text(t)
    return t


KEPT.mkdir(parents=True, exist_ok=True)
urls = {p[0]: p[3] for p in (l.split(" | ") for l in (ROOT / "content/sources.md").read_text().splitlines())}
total, missing = 0, 0
for file in sorted((ROOT / "content/more").glob("*.md")):
    lesson = ""
    for line in file.read_text().splitlines():
        if line.startswith("# "):
            lesson = line[2:]
        if line.startswith("S "):
            ident, quote = line[2:].split(" | ", 1)
            total += 1
            if quote not in text(ident, urls[ident]):
                missing += 1
                print(f"{lesson}: not found in {ident}: {quote}")
print(f"{total} quotations, {missing} not found")
sys.exit(missing > 0)

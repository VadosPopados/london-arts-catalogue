#!/usr/bin/env python3
"""Import a Southbank Centre classical season guide (PDF) into southbank_guide.json.

Southbank's website blocks automated readers, but each season it publishes a
classical music guide as a PDF. Its diary pages list every concert as:
    <date heading>  <title (larger type)>  <performers / works>  <Hall, time>
in three columns. Usage:
    pip install pdfplumber
    python scraper/import_southbank.py GUIDE.pdf [GUIDE2.pdf ...] --year-from 2026
Existing entries for dates covered by the new guides are replaced; older ones
are kept until they pass. Re-run when a new season guide comes out.
"""
import argparse
import datetime as dt
import json
import re
from pathlib import Path

import pdfplumber

OUT = Path(__file__).parent / "southbank_guide.json"
URL = "https://www.southbankcentre.co.uk/whats-on/classical-music"
MONTHS = {m: i for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july",
                                       "august", "september", "october", "november", "december"], 1)}
RE_DATE = re.compile(r"^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) (\d{1,2}) ([A-Z][a-z]+)(?: (20\d\d))?$")
RE_VENUE = re.compile(r"^(?P<hall>[^,]*(Hall|Room|Foyer|Level|Clore|Studio|Ballroom|Centre)[^,]*), (?P<times>\d{1,2}(\.\d{2})?(am|pm)( & \d{1,2}(\.\d{2})?(am|pm))*)")
RE_TIME = re.compile(r"(\d{1,2})(?:\.(\d{2}))?(am|pm)")


def lines_of(pdf_path):
    """Yield (text, is_title) per line, column by column, page by page."""
    with pdfplumber.open(pdf_path) as pdf:
        for page in pdf.pages:
            w, h = page.width, page.height
            for a, b in [(0, 165), (165, 310), (310, w)]:
                words = page.crop((a, 0, b, h)).extract_words(extra_attrs=["size"])
                rows = {}
                for x in words:
                    rows.setdefault(round(x["top"]), []).append(x)
                merged = []
                for top in sorted(rows):
                    if merged and abs(top - merged[-1][0]) <= 2:
                        merged[-1][1].extend(rows[top])
                    else:
                        merged.append([top, list(rows[top])])
                for _, ws in merged:
                    ws.sort(key=lambda x: x["x0"])
                    text = " ".join(x["text"] for x in ws).strip()
                    size = max(x["size"] for x in ws)
                    yield text, size >= 8.6


def to24(t):
    m = RE_TIME.fullmatch(t.strip())
    h, mi = int(m.group(1)) % 12 + (12 if m.group(3) == "pm" else 0), int(m.group(2) or 0)
    return f"{h:02d}:{mi:02d}"


def parse(pdf_path, year_from):
    events, date, title, body = [], None, [], []
    last_month = None
    year = year_from
    for text, is_title in lines_of(pdf_path):
        m = RE_DATE.match(text)
        if m:
            mon = MONTHS.get(m.group(3).lower())
            if not mon:
                continue
            if m.group(4):
                year = int(m.group(4))
            elif last_month and mon < last_month:
                year += 1  # guide runs into the new year
            last_month = mon
            date = dt.date(year, mon, int(m.group(2)))
            title, body = [], []
            continue
        if date is None or text.isdigit():
            continue
        v = RE_VENUE.match(text)
        if v and title:
            t = re.sub(r"\s+", " ", " ".join(title)).strip()
            desc = re.sub(r"\s+", " ", " ".join(body)).strip()
            desc = re.sub(r"(\w)- (\w)", r"\1\2", desc)
            for tm in re.findall(r"\d{1,2}(?:\.\d{2})?(?:am|pm)", v.group("times")):
                events.append({
                    "venue_id": "southbank", "venue": f"Southbank Centre · {v.group('hall').strip()}",
                    "category": "concerts", "title": t, "start": date.isoformat(), "end": None,
                    "time": to24(tm), "url": URL, "description": desc[:400],
                })
            title, body = [], []
            continue
        if is_title and not body:
            title.append(text)
        elif is_title and body:  # a new title after body text without a venue line: start over
            title, body = [text], []
        elif title:
            body.append(text)
    return events


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdfs", nargs="+")
    ap.add_argument("--year-from", type=int, required=True, help="year of the guide's first month")
    args = ap.parse_args()
    new = []
    for p in args.pdfs:
        new += parse(p, args.year_from)
    seen, uniq = set(), []
    for e in sorted(new, key=lambda e: (e["start"], e["time"], e["title"])):
        k = (e["start"], e["time"], e["title"].lower())
        if k not in seen:
            seen.add(k)
            uniq.append(e)
    dates = {e["start"] for e in uniq}
    old = json.loads(OUT.read_text())["events"] if OUT.exists() else []
    keep = [e for e in old if e["start"] not in dates]
    data = {
        "_about": "Southbank Centre classical concerts imported from its season guide PDFs by scraper/import_southbank.py. Merged into events.json by the daily scrape; LPO/Philharmonia listings of the same concert win.",
        "imported": dt.date.today().isoformat(),
        "events": sorted(keep + uniq, key=lambda e: (e["start"], e["time"] or "")),
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1))
    print(f"{len(uniq)} concerts imported, {len(keep)} kept from before -> {OUT}")


if __name__ == "__main__":
    main()

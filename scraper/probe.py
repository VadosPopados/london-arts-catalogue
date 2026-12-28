#!/usr/bin/env python3
"""Debug helper: print status and same-site links of each venue's listing pages.
Usage: python scraper/probe.py venue-id[,venue-id] | URL ..."""
import re, sys
from pathlib import Path
from urllib.parse import urljoin, urlparse
from bs4 import BeautifulSoup
sys.path.insert(0, str(Path(__file__).parent))
from venues import VENUES
from scrape import session

targets = []
for a in sys.argv[1:]:
    for x in a.split(","):
        if x.startswith("http"):
            targets.append(x)
        else:
            targets += [u for v in VENUES if v["id"] == x for u in v["listings"]]
for url in targets:
    try:
        r = session.get(url, timeout=25)
    except Exception as e:
        print(f"=== {url} ERROR {e}"); continue
    print(f"=== {url} -> {r.status_code} {r.url} len={len(r.text)}")
    dump = Path("probe-dump"); dump.mkdir(exist_ok=True)
    name = re.sub(r"[^a-z0-9]+", "_", url.lower())[8:90]
    if "pdf" in r.headers.get("content-type", "") or url.lower().endswith(".pdf"):
        (dump / (name + ".pdf")).write_bytes(r.content)
        continue
    (dump / (name + ".html")).write_text(r.text)
    soup = BeautifulSoup(r.text, "html.parser")
    host = urlparse(r.url).netloc
    seen = []
    for a in soup.find_all("a", href=True):
        u = urljoin(r.url, a["href"]).split("#")[0]
        if urlparse(u).netloc == host and u not in seen:
            seen.append(u)
    for u in seen[:150]:
        print("   ", u)
    print("    jsonld:", len(soup.find_all("script", type=re.compile("ld\\+json"))),
          "next-data:", bool(soup.find(id="__NEXT_DATA__")), "title:", soup.title.get_text().strip()[:80] if soup.title else "")

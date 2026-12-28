#!/usr/bin/env python3
"""Scrape London venues into public/data/events.json.

Usage: python scraper/scrape.py [--only venue-id,venue-id] [--debug]

Strategy per venue:
  1. fetch listing page(s), collect links matching the venue's `link` regex
  2. fetch each event page and extract title / dates / image / description:
       JSON-LD Event data  >  <time datetime> / itemprop  >  dates in visible text
  3. merge with the previous events.json, keeping `first_seen` so the site can
     flag newly announced events, and keeping a venue's old (still upcoming)
     events if that venue fails this run.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import datetime as dt
import hashlib
import html as html_lib
import json
import re
import sys
import time
from pathlib import Path
from urllib.parse import urljoin, urldefrag

import requests
from zoneinfo import ZoneInfo
from bs4 import BeautifulSoup
from dateutil import parser as dparser

sys.path.insert(0, str(Path(__file__).parent))
from venues import VENUES  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "events.json"
REPORT = ROOT / "public" / "data" / "report.json"

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")
LONDON = ZoneInfo("Europe/London")
TODAY = dt.date.today()
HORIZON = TODAY + dt.timedelta(days=550)

MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}
MON = r"(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?"
DAY = r"(\d{1,2})(?:st|nd|rd|th)?"
YEAR = r"(20\d\d)"
DASH = r"\s*(?:-|–|—|to|until)\s*"
WD = r"(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?"

RE_RANGE = re.compile(
    WD + DAY + r"(?:\s+" + MON + r")?(?:\s+" + YEAR + r")?" + DASH + WD + DAY + r"\s+" + MON + r"(?:\s+" + YEAR + r")?",
    re.I)
RE_UNTIL = re.compile(r"\b(?:until|ends?|closes?|runs? until|to)\s+" + WD + DAY + r"\s+" + MON + r"(?:\s+" + YEAR + r")?", re.I)
RE_DATE = re.compile(r"\b" + WD + DAY + r"\s+" + MON + r"(?:,?\s+" + YEAR + r")?\b", re.I)
RE_TIME = re.compile(r"\b(\d{1,2})(?:[.:](\d{2}))?\s*(am|pm)\b|\b([01]?\d|2[0-3]):([0-5]\d)\b", re.I)

GLOBAL_EXCLUDE = re.compile(r"\b(tours?|rehearsal|members.? (view|event|evening)|early morning view|private view|workshop|relaxed|family|kids|toddler|study day|for my business|registered designs|self-publishing)\b", re.I)
GENERIC_TITLES = {"what's on", "whats on", "exhibitions", "events", "main navigation", "menu", "home", ""}
EVENT_TYPES = ("Event", "ExhibitionEvent", "MusicEvent", "TheaterEvent",
               "EducationEvent", "VisualArtsEvent", "SocialEvent", "LiteraryEvent")

session = requests.Session()
session.headers.update({"User-Agent": UA, "Accept-Language": "en-GB,en;q=0.9",
                        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"})


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def fetch(url: str) -> str | None:
    for attempt in range(2):
        try:
            r = session.get(url, timeout=25)
            if r.status_code == 200:
                return r.text
            log(f"  HTTP {r.status_code} {url}")
            if r.status_code in (403, 404, 410):
                return None
        except requests.RequestException as e:
            log(f"  ERR {e.__class__.__name__} {url}")
        time.sleep(2)
    return None


# ------------------------------------------------------------------ date helpers
def mk_date(day, mon, year, ref: dt.date | None = None) -> dt.date | None:
    try:
        m = MONTHS[mon[:3].lower()]
        d = int(day)
        if year:
            return dt.date(int(year), m, d)
        # no year: choose the occurrence closest after (ref or 2 months ago)
        base = ref or (TODAY - dt.timedelta(days=60))
        cand = dt.date(base.year, m, d)
        if cand < base:
            cand = dt.date(base.year + 1, m, d)
        return cand
    except (ValueError, KeyError, TypeError):
        return None


def parse_iso(s) -> tuple[dt.date | None, str | None]:
    if not s or not isinstance(s, str):
        return None, None
    try:
        v = dparser.isoparse(s.strip())
    except (ValueError, OverflowError):
        try:
            v = dparser.parse(s.strip(), dayfirst=True, fuzzy=True)
        except (ValueError, OverflowError):
            return None, None
    has_time = "T" in s and not re.search(r"T00:00(:00)?", s)
    if v.tzinfo is not None:
        v = v.astimezone(LONDON)
    return v.date(), (v.strftime("%H:%M") if has_time else None)


def find_time(text: str) -> str | None:
    m = RE_TIME.search(text)
    if not m:
        return None
    if m.group(3):
        h = int(m.group(1)) % 12 + (12 if m.group(3).lower() == "pm" else 0)
        mi = int(m.group(2) or 0)
    else:
        h, mi = int(m.group(4)), int(m.group(5))
    if not (0 <= h < 24):
        return None
    return f"{h:02d}:{mi:02d}"


def dates_from_text(text: str, want_range: bool):
    """Return (start, end, time) from free text, or (None, None, None)."""
    text = re.sub(r"\s+", " ", text)
    if want_range:
        m = RE_RANGE.search(text)
        if m:
            d1, m1, y1, d2, m2, y2 = m.groups()
            end = mk_date(d2, m2, y2)
            start = mk_date(d1, m1 or m2, y1 or (y2 if (m1 or m2) and end and
                            MONTHS[(m1 or m2)[:3].lower()] <= end.month else (int(y2) - 1 if y2 else None)))
            if start and end and start <= end and (end - start).days < 900:
                return start, end, None
        m = RE_UNTIL.search(text)
        if m:
            end = mk_date(*m.groups())
            if end:
                return None, end, None
    m = RE_DATE.search(text)
    if m:
        d = mk_date(*m.groups())
        if d:
            tail = text[m.end(): m.end() + 60]
            return d, None, find_time(tail) or find_time(text[max(0, m.start() - 40): m.start()])
    return None, None, None


# ------------------------------------------------------------------ extraction
def iter_jsonld(soup):
    for tag in soup.find_all("script", type=re.compile("ld\\+json", re.I)):
        try:
            data = json.loads(tag.string or tag.get_text() or "")
        except (json.JSONDecodeError, TypeError):
            continue
        stack = [data]
        while stack:
            x = stack.pop()
            if isinstance(x, list):
                stack.extend(x)
            elif isinstance(x, dict):
                yield x
                for k in ("@graph", "subEvent", "event", "events", "itemListElement", "item"):
                    if k in x:
                        stack.append(x[k])


def is_event(obj) -> bool:
    t = obj.get("@type")
    ts = t if isinstance(t, list) else [t]
    return any(isinstance(x, str) and x in EVENT_TYPES for x in ts) and "startDate" in obj


def first(v):
    if isinstance(v, list):
        v = v[0] if v else None
    if isinstance(v, dict):
        v = v.get("url") or v.get("contentUrl") or v.get("name")
    return v


def meta(soup, *names):
    for n in names:
        tag = soup.find("meta", attrs={"property": n}) or soup.find("meta", attrs={"name": n})
        if tag and tag.get("content"):
            return tag["content"].strip()
    return None


def clean(s, n=None):
    if not s:
        return ""
    s = BeautifulSoup(s, "html.parser").get_text(" ") if "<" in s else s
    s = html_lib.unescape(html_lib.unescape(s))
    s = re.sub(r"\s+", " ", s).strip()
    if n and len(s) > n:
        s = s[: n - 1].rsplit(" ", 1)[0] + "…"
    return s


def strip_site(title: str, venue_name: str) -> str:
    title = re.split(r"\s+[|–—]\s+|\s+-\s+(?=[A-Z][^-]*$)", title)[0]
    return title.strip()


def extract(html: str, url: str, venue: dict) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    want_range = venue["category"] in ("exhibitions", "auto")
    title = meta(soup, "og:title", "twitter:title") or (soup.h1.get_text(" ") if soup.h1 else "") \
        or (soup.title.get_text() if soup.title else "")
    title = strip_site(clean(title), venue["name"])
    h1s = [clean(h.get_text(" ")) for h in soup.find_all("h1")]
    h1s = [h for h in h1s if 3 < len(h) < 160 and h.lower() not in GENERIC_TITLES]
    if h1s and (not title or title.lower() in GENERIC_TITLES or title.lower() == venue["name"].lower()):
        title = h1s[0]
    desc = clean(meta(soup, "og:description", "description", "twitter:description"), 400)
    image = meta(soup, "og:image", "twitter:image")
    out = []

    # 1. JSON-LD
    for obj in iter_jsonld(soup):
        if not is_event(obj):
            continue
        s, st = parse_iso(obj.get("startDate"))
        e, _ = parse_iso(obj.get("endDate"))
        if not s:
            continue
        if not want_range and e and e != s and (e - s).days > 1:
            e = None  # concert with a sale window etc.
        if not want_range and e == s:
            e = None
        loc = obj.get("location")
        loc = loc[0] if isinstance(loc, list) and loc else loc
        loc_name = clean(" ".join(str(loc.get(k) or "") for k in ("name", "address")) if isinstance(loc, dict) else str(loc or ""))
        if venue.get("require_location") and loc_name and not re.search(venue["require_location"], loc_name, re.I):
            continue
        out.append(dict(title=clean(obj.get("name")) or title, start=s, end=e, time=st,
                        image=first(obj.get("image")) or image,
                        description=clean(obj.get("description"), 400) or desc))
    if out:
        return dedupe_perf(out, url)

    # 2. machine-readable dates in the markup
    times = [t.get("datetime") for t in soup.find_all("time") if t.get("datetime")]
    times += [t.get("content") for t in soup.find_all(attrs={"itemprop": "startDate"}) if t.get("content")]
    ends = [t.get("content") for t in soup.find_all(attrs={"itemprop": "endDate"}) if t.get("content")]

    for tag in soup(["script", "style", "noscript", "header", "footer", "nav"]):
        tag.decompose()
    # 3. text: date-ish elements first, then the area around the h1, then main
    dateish = " | ".join(clean(el.get_text(" ")) for el in soup.find_all(
        class_=re.compile(r"date|when|time|duration|period", re.I))[:12])
    main = soup.find("main") or soup.find("article") or soup.body or soup
    main_text = clean(main.get_text(" "))[:6000]
    if soup.h1:
        i = main_text.find(clean(soup.h1.get_text(" ")))
        near = main_text[max(0, i): max(0, i) + 1500] if i >= 0 else main_text[:1500]
    else:
        near = main_text[:1500]

    if venue.get("require_location") and not re.search(venue["require_location"], near + " " + dateish, re.I):
        return [dict(skip="location")]
    s = e = tm = None
    for chunk in (dateish, near, main_text):
        if not chunk:
            continue
        s, e, tm = dates_from_text(chunk, want_range)
        if s or e:
            break
    if not (s or e) and times:
        parsed = sorted(filter(None, (parse_iso(t) for t in times)), key=lambda x: x[0] or dt.date.max)
        if parsed and parsed[0][0]:
            s, tm = parsed[0]
            if want_range and len(parsed) > 1:
                e = parsed[-1][0]
            if ends:
                e = parse_iso(ends[0])[0] or e
    if not (s or e):
        return []
    return [dict(title=title, start=s, end=e, time=tm, image=image, description=desc)]


def dedupe_perf(items, url):
    seen, res = set(), []
    for it in sorted(items, key=lambda x: (x["start"], x["time"] or "")):
        k = (it["title"], it["start"], it["time"])
        if k not in seen:
            seen.add(k)
            res.append(it)
    return res[:40]


# ------------------------------------------------------------------ per venue
def discover(venue) -> list[str]:
    pat = re.compile(venue["link"], re.I)
    exc = re.compile(venue["exclude"], re.I) if venue.get("exclude") else None
    links: list[str] = []
    listings = list(venue["listings"])
    if venue.get("sublink"):  # two-level sites: listing -> series pages -> events
        sub = re.compile(venue["sublink"], re.I)
        for lurl in venue["listings"]:
            html = fetch(lurl)
            if html:
                for a in BeautifulSoup(html, "html.parser").find_all("a", href=True):
                    u = urldefrag(urljoin(lurl, a["href"].strip()))[0].split("?")[0]
                    if sub.search(u) and u not in listings:
                        listings.append(u)
        listings = listings[: venue.get("max_sublistings", 40)]
    if venue.get("json_links"):  # e.g. WordPress REST API: [{"link": ...}, ...]
        for jurl in venue["json_links"]:
            try:
                r = session.get(jurl, timeout=30)
                r.raise_for_status()
                for item in r.json():
                    u = item.get("link") if isinstance(item, dict) else None
                    if u and pat.search(u) and not (exc and exc.search(u)) and u not in links:
                        links.append(u)
            except (requests.RequestException, ValueError) as e:
                log(f"  JSON ERR {e.__class__.__name__} {jurl}")
    for lurl in listings:
        html = fetch(lurl)
        if not html:
            continue
        soup = BeautifulSoup(html, "html.parser")
        for a in soup.find_all("a", href=True):
            u = urldefrag(urljoin(lurl, a["href"].strip()))[0].split("?")[0]
            if pat.search(u) and not (exc and exc.search(u)) and u.rstrip("/") != lurl.rstrip("/"):
                if u not in links:
                    links.append(u)
    return links[: venue.get("max_events", 120)]


def classify(ev, venue):
    """For category "auto": long-running items are exhibitions, short ones use `short_as`."""
    if venue["category"] != "auto":
        return venue["category"]
    if ev["start"] and ev["end"] and (ev["end"] - ev["start"]).days >= venue.get("min_days", 14):
        return "exhibitions"
    if ev["end"] and not ev["start"]:
        return "exhibitions"
    ev["end"] = None if ev["end"] == ev["start"] else ev["end"]
    return venue.get("short_as", "lectures")


def keep(ev, venue, explain=False):
    def no(reason):
        return reason if explain else False
    end = ev["end"] or ev["start"]
    if end and end < TODAY:
        return no("past")
    if ev["start"] and ev["start"] > HORIZON:
        return no("too far ahead")
    if ev["category"] == "exhibitions" and venue["category"] == "exhibitions" and venue.get("min_days") and ev["start"] and ev["end"]:
        if (ev["end"] - ev["start"]).days < venue["min_days"]:
            return no("too short for exhibition")
    if ev["category"] != "exhibitions" and GLOBAL_EXCLUDE.search(ev["title"]):
        return no("excluded title")
    if ev["category"] != "exhibitions" and ev["end"] and ev["start"] and (ev["end"] - ev["start"]).days > 3:
        return no("multi-day talk")  # a "talk" spanning weeks is really a display/course
    if venue.get("keywords") and ev["category"] != "exhibitions":
        hay = f"{ev['title']} {ev['description']}".lower()
        if not any(re.search(r"\b" + re.escape(k) + r"\w{0,3}\b", hay) for k in venue["keywords"]):
            return no("no keyword")
    return True


def scrape_spektrix(venue, rep):
    """Venues whose box office runs on Spektrix expose a public events API."""
    base = venue["spektrix"].rstrip("/")
    r = session.get(f"{base}/api/v3/events", timeout=30)
    r.raise_for_status()
    events = []
    for e in r.json():
        if not e.get("isOnSale", True) and not e.get("firstInstanceDateTime"):
            continue
        rep["links"] += 1
        s, tm = parse_iso(e.get("firstInstanceDateTime"))
        last, _ = parse_iso(e.get("lastInstanceDateTime"))
        if not s:
            continue
        url = venue.get("event_url", "").format(id=e.get("id"), slug=e.get("webEventId") or e.get("id")) or venue["listings"][0]
        if any(str(e.get(k, "")).lower() != str(v).lower() for k, v in venue.get("spektrix_filter", {}).items()):
            continue
        ev = dict(title=clean(e.get("name")), start=s, end=last if last and last != s else None, time=tm,
                  image=e.get("imageUrl") or e.get("thumbnailUrl"),
                  description=clean(e.get("htmlDescription") or e.get("description"), 400),
                  url=e.get("webUrl") or url, venue=venue["name"], venue_id=venue["id"])
        if venue.get("exclude_title") and re.search(venue["exclude_title"], ev["title"], re.I):
            continue
        ev["category"] = classify(ev, venue)
        if ev["category"] != "exhibitions" and ev["end"]:
            ev["end"] = None  # multi-date run: list it on its first date
        if keep(ev, venue):
            events.append(ev)
    rep["pages_ok"] = rep["links"]
    return events


def scrape_venue(venue, debug=False):
    t0 = time.time()
    rep = dict(venue=venue["id"], links=0, pages_ok=0, no_date=0, kept=0, error=None, dropped={}, samples=[])
    events = []
    try:
        if venue.get("spektrix"):
            events = scrape_spektrix(venue, rep)
            links = []
        else:
            links = discover(venue)
        rep["links"] = len(links)
        for u in links:
            html = fetch(u)
            if not html:
                continue
            rep["pages_ok"] += 1
            if venue.get("require_text") and not re.search(venue["require_text"], html, re.I):
                continue
            items = extract(html, u, venue)
            if not items:
                rep["no_date"] += 1
                if len(rep["samples"]) < 3:
                    rep["samples"].append(f"NODATE {u}")
            for it in items:
                if it.get("skip"):
                    rep["dropped"][it["skip"]] = rep["dropped"].get(it["skip"], 0) + 1
                    continue
                ev = dict(it, url=u, venue=venue["name"], venue_id=venue["id"])
                ev["category"] = classify(ev, venue)
                if venue.get("exclude_title") and re.search(venue["exclude_title"], ev["title"], re.I):
                    continue
                why = keep(ev, venue, explain=True)
                if why is True:
                    events.append(ev)
                else:
                    rep["dropped"][why] = rep["dropped"].get(why, 0) + 1
            time.sleep(0.5)
    except Exception as e:  # never let one venue kill the run
        rep["error"] = f"{e.__class__.__name__}: {e}"
    rep["kept"] = len(events)
    rep["seconds"] = round(time.time() - t0)
    if debug:
        for ev in events[:5]:
            rep["samples"].append(f"{ev['start']}..{ev['end']} {ev['time'] or ''} {ev['title'][:70]}")
    log(f"[{venue['id']}] links={rep['links']} ok={rep['pages_ok']} nodate={rep['no_date']} kept={rep['kept']} {rep['error'] or ''}")
    return venue, events, rep


def ev_id(ev):
    return hashlib.sha1(f"{ev['url']}|{ev['start']}|{ev.get('time') or ''}".encode()).hexdigest()[:12]


def fix_time(t, category):
    """Evening events published as '5:30' without pm show up as 05:30: assume pm."""
    if t and category != "exhibitions":
        h, m = map(int, t.split(":"))
        if 1 <= h <= 7:
            return f"{h + 12:02d}:{m:02d}"
    return t


def to_json(ev):
    ev["time"] = fix_time(ev.get("time"), ev["category"])
    ev["title"] = re.sub(r"\s*\(\d{1,2} [A-Z][a-z]{2} \d{2,4}\)$", "", ev["title"])
    return {
        "id": ev_id(ev), "category": ev["category"], "venue": ev["venue"], "venue_id": ev["venue_id"],
        "title": ev["title"], "url": ev["url"],
        "start": ev["start"].isoformat() if ev["start"] else None,
        "end": ev["end"].isoformat() if ev["end"] else None,
        "time": ev.get("time"), "image": ev.get("image"), "description": ev.get("description") or "",
    }


MANUAL_FILES = [Path(__file__).parent / "manual_events.json",   # weekly web-searched exhibitions
                Path(__file__).parent / "southbank_guide.json"]  # Southbank season guide import


def apply_manual(merged, old_by_id, old_venues, now):
    """Merge hand-curated / web-searched exhibitions for venues that block scrapers."""
    for k in [k for k, e in merged.items() if e.get("source") == "manual"]:
        del merged[k]  # the files are the source of truth for their entries
    for f in MANUAL_FILES:
        if f.exists():
            _apply_manual_file(json.loads(f.read_text()), merged, old_by_id, old_venues, now)


def _apply_manual_file(data, merged, old_by_id, old_venues, now):
    for m in data.get("events", []):
        ev = dict(m, time=m.get("time"), image=m.get("image"), description=m.get("description") or "")
        ev["start"] = dt.date.fromisoformat(m["start"]) if m.get("start") else None
        ev["end"] = dt.date.fromisoformat(m["end"]) if m.get("end") else None
        if not (ev["start"] or ev["end"]) or not keep(ev, {"category": ev["category"]}):
            continue
        j = to_json(ev)
        j["source"] = "manual"
        j["checked"] = data.get("checked") or data.get("imported")
        fallback = now if ev["venue_id"] in old_venues else "initial"
        j["first_seen"] = old_by_id.get(j["id"], {}).get("first_seen", fallback)
        merged[j["id"]] = j


def _tokens(t):
    return set(re.findall(r"[a-z]{3,}", t.lower())) - {"the", "and", "with", "concert", "orchestra", "london"}


def dedupe_cross_venue(merged):
    """Orchestra sites (LSO, LPO, Philharmonia) repeat hall listings: drop the copy."""
    by_slot = {}
    for e in merged.values():
        if e["category"] == "concerts":
            by_slot.setdefault(e["start"], []).append(e)
    drop = set()
    for items in by_slot.values():
        for i, a in enumerate(items):
            for b in items[i + 1:]:
                if a["venue_id"] == b["venue_id"] or b["id"] in drop or a["id"] in drop:
                    continue
                if a.get("time") and b.get("time") and a["time"] != b["time"]:
                    continue
                ta, tb = _tokens(a["title"]), _tokens(b["title"])
                if ta and tb and len(ta & tb) / min(len(ta), len(tb)) >= 0.5:
                    # keep the listing with a real event page: drop guide imports first, then orchestra copies
                    if a.get("source") == "manual" or b.get("source") == "manual":
                        drop.add(a["id"] if a.get("source") == "manual" else b["id"])
                    else:
                        drop.add(b["id"] if b["venue_id"] in ORCHESTRAS else a["id"])
    return {k: v for k, v in merged.items() if k not in drop}


ORCHESTRAS = {"lso", "lpo", "philharmonia"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="comma separated venue ids")
    ap.add_argument("--debug", action="store_true")
    args = ap.parse_args()
    venues = [v for v in VENUES if not v.get("disabled")]
    if args.only:
        ids = set(args.only.split(","))
        venues = [v for v in venues if v["id"] in ids]

    old = []
    if OUT.exists():
        old = json.loads(OUT.read_text()).get("events", [])
    old_by_id = {e["id"]: e for e in old}
    old_venues = {e["venue_id"] for e in old}
    now = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")

    results, reports = {}, []
    with cf.ThreadPoolExecutor(max_workers=6) as pool:
        for venue, events, rep in pool.map(lambda v: scrape_venue(v, args.debug), venues):
            results[venue["id"]] = events
            reports.append(rep)

    merged = {}
    scraped_ids = set(results)
    for vid, events in results.items():
        if not events:  # venue failed or empty: keep previous upcoming events
            for e in old:
                if e["venue_id"] == vid and (e.get("end") or e.get("start") or "9") >= TODAY.isoformat():
                    merged[e["id"]] = e
            continue
        for ev in events:
            j = to_json(ev)
            # a venue scraped for the first time shouldn't flag its whole programme as new
            fallback = now if vid in old_venues else "initial"
            j["first_seen"] = old_by_id.get(j["id"], {}).get("first_seen", fallback)
            merged[j["id"]] = j
    for e in old:  # venues not scraped this run (--only)
        if e["venue_id"] not in scraped_ids and (e.get("end") or e.get("start") or "9") >= TODAY.isoformat():
            merged[e["id"]] = e

    apply_manual(merged, old_by_id, old_venues, now)

    # first ever run: don't flag everything as new
    if not old:
        for e in merged.values():
            e["first_seen"] = "initial"

    merged = dedupe_cross_venue(merged)
    events = sorted(merged.values(), key=lambda e: (e["start"] or "", e.get("time") or "", e["title"]))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"updated": now, "events": events}, ensure_ascii=False, indent=1))
    reports += [dict(venue=v["id"], disabled=v["disabled"]) for v in VENUES if v.get("disabled")]
    REPORT.write_text(json.dumps({"updated": now, "venues": sorted(reports, key=lambda r: r["venue"])}, indent=1))
    log(f"wrote {len(events)} events")


if __name__ == "__main__":
    main()

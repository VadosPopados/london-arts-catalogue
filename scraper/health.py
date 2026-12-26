#!/usr/bin/env python3
"""Compare this run's report.json with the previous one and list broken venues.

Usage: python scraper/health.py PREVIOUS_REPORT CURRENT_REPORT > alert.md
Exit code 1 (and a markdown summary on stdout) when something needs attention.

A venue counts as broken when it is enabled and
  - raised an error, or
  - found no event links / kept no events at all, or
  - kept less than 30% of what it kept last run (when that was 5 or more).
"""
import json
import sys
from pathlib import Path


def load(p):
    try:
        return {v["venue"]: v for v in json.loads(Path(p).read_text())["venues"] if not v.get("disabled")}
    except (OSError, ValueError, KeyError):
        return {}


def main():
    prev, cur = load(sys.argv[1]), load(sys.argv[2])
    problems = []
    for vid, v in sorted(cur.items()):
        before = prev.get(vid, {}).get("kept")
        if v.get("error"):
            problems.append(f"- **{vid}**: error `{v['error'][:200]}`")
        elif not v.get("links") and not v.get("pages_ok"):
            problems.append(f"- **{vid}**: found no event links on its listing page (site changed or blocked?)")
        elif not v.get("kept"):
            problems.append(f"- **{vid}**: read {v.get('pages_ok', 0)} pages but kept no events (dropped: {v.get('dropped') or {}})")
        elif before and before >= 5 and v["kept"] < 0.3 * before:
            problems.append(f"- **{vid}**: kept {v['kept']} events, down from {before} last run")
    if problems:
        print("The daily scrape finished, but these venues look broken. Their previous events stay on the site "
              "until they end, so nothing disappears straight away.\n")
        print("\n".join(problems))
        print("\nPer-venue details are in `public/data/report.json`. This issue closes itself once every venue works again.")
        sys.exit(1)


if __name__ == "__main__":
    main()

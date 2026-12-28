"""Venue configuration.

Each venue lists one or more "listing" pages and a regex that picks out links to
individual event pages. The generic extractor in scrape.py then reads each event
page (JSON-LD first, then meta tags, then visible text) to get title and dates.

Fields:
  id          short unique id
  name        display name
  category    exhibitions | lectures | concerts
  listings    list of listing page URLs
  link        regex matched against the absolute URL of each <a href>
  exclude     optional regex; links matching it are skipped
  keywords    optional list; event kept only if title/description mentions one
              (used for general lecture series to keep art-related talks)
  min_days    optional; for exhibitions, drop items shorter than this (filters
              out one-off talks that share the same URL space)
  max_events  optional cap on event pages fetched per run (default 120)

URLs and link patterns are best guesses checked against the live sites by the
GitHub Actions run; see data/report.json after each run for per-venue counts.
"""

# Halls that also host pop/tribute/film nights: keep only classical-looking titles.
CLASSICAL_KEYWORDS = [
    "orchestra", "symphony", "symphonic", "philharmonic", "sinfonia", "quartet", "quintet", "trio",
    "piano", "pianist", "violin", "cello", "viola", "harpsichord", "organ", "choir", "choral", "chamber",
    "recital", "concerto", "sonata", "requiem", "mass", "oratorio", "messiah", "baroque", "opera",
    "soprano", "mezzo", "tenor", "baritone", "consort", "ensemble", "bach", "mozart", "beethoven",
    "handel", "haydn", "schubert", "brahms", "vivaldi", "tchaikovsky", "mahler", "chopin", "rachmaninov",
    "rachmaninoff", "elgar", "debussy", "ravel", "strauss", "dvořák", "dvorak", "sibelius", "shostakovich",
    "prokofiev", "stravinsky", "verdi", "puccini", "monteverdi", "purcell", "britten", "vaughan williams",
    "holst", "planets", "four seasons", "candlelit", "carols", "lunchtime concert", "classical",
    # jazz is included too
    "jazz", "big band", "bebop", "swing", "saxophon", "trumpet", "blues",
]

ART_KEYWORDS = [
    "art", "artist", "painting", "painter", "sculpture", "drawing", "print",
    "gallery", "museum", "exhibition", "curator", "portrait", "architecture",
    "renaissance", "baroque", "impressionis", "modernis", "medieval", "icon",
    "photograph", "masterpiece", "fresco", "old master", "art history",
    "turner", "rembrandt", "van gogh", "michelangelo", "leonardo", "titian",
]

VENUES = [
    # ---------------------------------------------------------------- exhibitions
    dict(id="national-gallery", name="National Gallery", category="exhibitions",
         listings=["https://www.nationalgallery.org.uk/exhibitions"],
         link=r"nationalgallery\.org\.uk/exhibitions/[a-z0-9-]+/?$",
         exclude=r"/exhibitions/(past|future|current)"),
    dict(id="tate-modern", name="Tate Modern", category="auto", short_as="lectures",
         listings=["https://www.tate.org.uk/whats-on", "https://www.tate.org.uk/whats-on/tate-modern"],
         link=r"tate\.org\.uk/whats-on/tate-modern/[a-z0-9-]+/?$",
         keywords=ART_KEYWORDS + ["talk", "lecture", "conversation"],
         exclude=r"/(late|lates|family|kids|tour)[a-z-]*/?$"),
    dict(id="tate-britain", name="Tate Britain", category="auto", short_as="lectures",
         listings=["https://www.tate.org.uk/whats-on", "https://www.tate.org.uk/whats-on/tate-britain"],
         link=r"tate\.org\.uk/whats-on/tate-britain/[a-z0-9-]+/?$",
         keywords=ART_KEYWORDS + ["talk", "lecture", "conversation"],
         exclude=r"/(late|lates|family|kids|tour)[a-z-]*/?$"),
    dict(id="royal-academy", name="Royal Academy of Arts", category="auto", short_as="lectures",
         listings=["https://www.royalacademy.org.uk/exhibitions-and-events"],
         link=r"royalacademy\.org\.uk/(exhibition|event)/[a-z0-9-]+/?$"),
    dict(id="va", name="V&A South Kensington", category="exhibitions",
         listings=["https://www.vam.ac.uk/exhibitions"],
         link=r"vam\.ac\.uk/exhibitions/[a-z0-9-]+/?$",
         min_days=14),
    dict(id="british-museum", disabled="blocked by Cloudflare bot check", name="British Museum", category="exhibitions",
         listings=["https://www.britishmuseum.org/exhibitions-events"],
         link=r"britishmuseum\.org/exhibitions/[a-z0-9-]+/?$"),
    dict(id="npg", disabled="blocked by Cloudflare bot check", name="National Portrait Gallery", category="exhibitions",
         listings=["https://www.npg.org.uk/whats-on/exhibitions"],
         link=r"npg\.org\.uk/whats-on/exhibitions/[a-z0-9-]+/?$|npg\.org\.uk/whats-on/[a-z0-9-]+-exhibition/?$",
         min_days=14),
    dict(id="courtauld", name="The Courtauld", category="auto", short_as="lectures",
         listings=["https://courtauld.ac.uk/whats-on/"],
         link=r"courtauld\.ac\.uk/whats-on/(exhibitions/)?[a-z0-9-]+/?$",
         exclude=r"/whats-on/(exhibitions|events|talks|courses)/?$",
         min_days=14),
    dict(id="serpentine", name="Serpentine", category="exhibitions",
         listings=["https://www.serpentinegalleries.org/whats-on/"],
         link=r"serpentinegalleries\.org/whats-on/[a-z0-9-]+/?$",
         exclude=r"podcast|radio|newsletter|park-nights|support",
         min_days=14),
    dict(id="hayward", disabled="blocked by Cloudflare bot check", name="Hayward Gallery", category="exhibitions",
         listings=["https://www.southbankcentre.co.uk/whats-on/art-exhibitions"],
         link=r"southbankcentre\.co\.uk/whats-on/art-exhibitions/[a-z0-9-]+/?$",
         min_days=14),
    dict(id="whitechapel", name="Whitechapel Gallery", category="exhibitions",
         listings=["https://www.whitechapelgallery.org/exhibitions/"],
         link=r"whitechapelgallery\.org/exhibitions/[a-z0-9-]+/?$",
         min_days=14),
    dict(id="barbican-art", name="Barbican Art Gallery", category="exhibitions",
         listings=["https://www.barbican.org.uk/whats-on/art-design"],
         link=r"barbican\.org\.uk/whats-on/20\d\d/event/[a-z0-9-]+/?$",
         exclude=r"conservatory|tour|cinema|film",
         min_days=14),
    dict(id="dulwich", disabled="blocked by Cloudflare bot check", name="Dulwich Picture Gallery", category="exhibitions",
         listings=["https://www.dulwichpicturegallery.org.uk/whats-on/exhibitions/"],
         link=r"dulwichpicturegallery\.org\.uk/whats-on/exhibitions/[a-z0-9-/]+$",
         exclude=r"/exhibitions/(past|archive)",
         min_days=14),
    dict(id="wallace", name="The Wallace Collection", category="auto", short_as="lectures",
         listings=["https://www.wallacecollection.org/whats-on/events/"],
         link=r"wallacecollection\.org/whats-on/events/[a-z0-9-]+/?$",
         keywords=ART_KEYWORDS + ["talk", "lecture", "conversation", "concert"]),
    dict(id="design-museum", name="Design Museum", category="exhibitions",
         listings=["https://designmuseum.org/exhibitions-and-displays"],
         link=r"designmuseum\.org/exhibitions-and-displays/[a-z0-9-]+/?$",
         exclude=r"/(future|past|touring)-exhibitions",
         min_days=14),
    dict(id="kings-gallery", disabled="blocked by Cloudflare bot check", name="The King's Gallery", category="exhibitions",
         listings=["https://www.rct.uk/visit/the-kings-gallery-buckingham-palace"],
         link=r"rct\.uk/visit/the-kings-gallery-buckingham-palace/[a-z0-9-]+/?$",
         min_days=14),

    # ------------------------------------------------------------------ concerts
    dict(id="wigmore", name="Wigmore Hall", category="concerts",
         listings=["https://www.wigmore-hall.org.uk/whats-on"] + [f"https://www.wigmore-hall.org.uk/whats-on?page={i}" for i in range(2, 9)],
         link=r"wigmore-hall\.org\.uk/whats-on/\d{8,}", max_events=250),
    dict(id="barbican-music", name="Barbican", category="concerts",
         listings=["https://www.barbican.org.uk/whats-on/classical-music"],
         link=r"barbican\.org\.uk/whats-on/20\d\d/event/[a-z0-9-]+/?$", max_events=150),
    dict(id="southbank", disabled="blocked by Cloudflare bot check", name="Southbank Centre", category="concerts",
         listings=["https://www.southbankcentre.co.uk/whats-on/classical-music"],
         link=r"southbankcentre\.co\.uk/whats-on/[a-z-]*(classical|music|concert)[a-z-]*/[a-z0-9-]+/?$", max_events=150),
    dict(id="royal-albert-hall", disabled="blocked by Cloudflare bot check", name="Royal Albert Hall", category="concerts",
         listings=["https://www.royalalberthall.com/tickets/genres/classical-music/"],
         link=r"royalalberthall\.com/tickets/events/20\d\d/[a-z0-9-]+/?$"),
    dict(id="kings-place", disabled="blocked by Cloudflare bot check", name="Kings Place", category="concerts",
         listings=["https://www.kingsplace.co.uk/whats-on/classical/"],
         link=r"kingsplace\.co\.uk/whats-on/classical/[a-z0-9-]+/?$"),
    dict(id="cadogan", name="Cadogan Hall", category="concerts",
         listings=["https://cadoganhall.com/whats-on/"],
         link=r"cadoganhall\.com/(whats-on|events?)/[a-z0-9-]+/?$",
         keywords=CLASSICAL_KEYWORDS,
         exclude=r"/whats-on/(page|category)/"),
    dict(id="smitf", name="St Martin-in-the-Fields", category="concerts",
         listings=["https://www.stmartin-in-the-fields.org/whats-on/"],
         spektrix="https://tickets.stmartin-in-the-fields.org/stmartininthefields",
         spektrix_filter={"attribute_Category": "Music"},
         exclude_title=r"\b(service|eucharist|evensong|worship|mass|tour|workshop|quiz|cafe|crypt club)\b"),
    dict(id="sjss", name="Sinfonia Smith Square", category="concerts",
         listings=["https://www.sinfoniasmithsq.org.uk/", "https://www.sinfoniasmithsq.org.uk/whats-on/",
                   "https://www.sinfoniasmithsq.org.uk/whats-on/lunchtime-concerts/",
                   "https://www.sinfoniasmithsq.org.uk/whats-on/christmas-festival/"],
         link=r"sinfoniasmithsq\.org\.uk/event/[a-z0-9-]+/?$"),
    dict(id="sjp", name="St James's Piccadilly", category="concerts",
         listings=["https://www.sjp.org.uk/whats-on/", "https://www.sjp.org.uk/whats-on/?_filter=concerts"],
         link=r"sjp\.org\.uk/whats-on/[a-z0-9-]+/?$",
         keywords=CLASSICAL_KEYWORDS,
         exclude_title=r"\b(service|eucharist|evensong|worship|mass|prayer|market|annunciation|advent|christmas day|carol service|market|marketplace|forum|liturgy)\b"),
    dict(id="lso", name="LSO (Barbican)", category="concerts",
         listings=["https://www.lso.co.uk/whats-on/"] + [f"https://www.lso.co.uk/whats-on/page/{i}/" for i in range(2, 6)],
         link=r"lso\.co\.uk/whats-on/[a-z0-9-]+/?$",
         exclude=r"/whats-on/(page|category)",
         require_text=r"Barbican|LSO St Luke", max_events=150),
    dict(id="lpo", name="LPO (Royal Festival Hall)", category="concerts",
         listings=["https://www.lpo.org.uk/whats-on/"],
         link=r"lpo\.org\.uk/event/[a-z0-9-]+/?$",
         require_location=r"Royal Festival Hall|Queen Elizabeth Hall|Southbank Centre|Purcell Room", max_events=150),
    dict(id="philharmonia", name="Philharmonia (Royal Festival Hall)", category="concerts",
         listings=["https://philharmonia.co.uk/whats-on/"] + [f"https://philharmonia.co.uk/whats-on/page/{i}/" for i in range(2, 5)],
         link=r"philharmonia\.co\.uk/whats-on/[a-z0-9-]+/?$",
         exclude=r"/whats-on/(page|category|20\d\d)",
         require_location=r"Royal Festival Hall|Queen Elizabeth Hall|Southbank Centre|Purcell Room", max_events=120),

    # -------------------------------------------------------------- jazz (concerts tab)
    dict(id="vortex", name="Vortex Jazz Club", category="concerts",
         listings=["https://www.vortexjazz.co.uk/", "https://www.vortexjazz.co.uk/events/list/",
                   "https://www.vortexjazz.co.uk/events/list/page/2/", "https://www.vortexjazz.co.uk/events/list/page/3/"],
         link=r"vortexjazz\.co\.uk/event/[a-z0-9-]+/?$", max_events=120),
    dict(id="606", name="606 Club", category="concerts",
         listings=["https://www.606club.co.uk/whats-on/", "https://www.606club.co.uk/"],
         link=r"606club\.co\.uk/(events|whats-on)/[a-z0-9-]+/?$",
         exclude=r"/whats-on/(page|category)|fulham-palace", max_events=120),
    dict(id="barbican-jazz", name="Barbican", category="concerts",
         listings=["https://www.barbican.org.uk/whats-on/contemporary-music"],
         link=r"barbican\.org\.uk/whats-on/20\d\d/event/[a-z0-9-]+/?$",
         keywords=["jazz", "big band", "bebop", "saxophon", "trumpet"]),

    # ------------------------------------------------------------------ lectures
    dict(id="gresham", name="Gresham College", category="lectures",
         disabled="listing is built by JavaScript; series pages only list past lectures",
         listings=["https://www.gresham.ac.uk/whats-on/venues/lecture-series-2026-27"],
         sublink=r"gresham\.ac\.uk/watch-now/series/[a-z0-9-]+/?$",
         link=r"gresham\.ac\.uk/watch-now/[a-z0-9-]+/?$",
         exclude=r"/watch-now/(series|browse-all|topics?)/?",
         keywords=ART_KEYWORDS),
    dict(id="bm-events", disabled="blocked by Cloudflare bot check", name="British Museum", category="lectures",
         listings=["https://www.britishmuseum.org/events"],
         link=r"britishmuseum\.org/events/[a-z0-9-]+/?$"),
    dict(id="ng-talks", name="National Gallery", category="lectures",
         # the events page loads its cards from this endpoint with JavaScript
         listings=["https://www.nationalgallery.org.uk/umbraco/Surface/Events/EventsCards?"],
         link=r"nationalgallery\.org\.uk/events/[a-z0-9-]+/?$",
         exclude=r"family|tour|workshop|course|drawing|sketch|mindful|yoga|baby|toddler|kids|relaxed|sensory|bsl|audio|late",
         max_events=150),
    dict(id="courtauld-talks", name="The Courtauld", category="auto", short_as="lectures",
         listings=[],
         json_links=["https://courtauld.ac.uk/wp-json/wp/v2/events?per_page=100&orderby=date&order=desc"],
         link=r"courtauld\.ac\.uk/",
         exclude=r"course|summer-school|short-course|workshop|family",
         max_events=100),
    dict(id="british-library", name="British Library", category="auto", short_as="lectures",
         listings=["https://events.bl.uk/", "https://events.bl.uk/?page=2", "https://events.bl.uk/?page=3"],
         link=r"events\.bl\.uk/(events|exhibitions)/[a-z0-9-]+/?$",
         exclude=r"relaxed|accessible|family|tour",
         keywords=ART_KEYWORDS + ["manuscript", "illuminat"]),
    dict(id="paul-mellon", name="Paul Mellon Centre", category="lectures",
         listings=["https://www.paul-mellon-centre.ac.uk/whats-on"],
         link=r"paul-mellon-centre\.ac\.uk/whats-on/[a-z0-9-]+/[a-z0-9-]+/?$"),
    dict(id="warburg", disabled="blocked by Cloudflare bot check", name="Warburg Institute", category="lectures",
         listings=["https://warburg.sas.ac.uk/events"],
         link=r"warburg\.sas\.ac\.uk/events/[a-z0-9-]+/?$"),
]

# Venues are skipped (and their events kept from earlier runs) when `disabled`
# is set; most of these sit behind a Cloudflare "are you a robot" check that a
# scheduled scraper can't (and shouldn't) get past.

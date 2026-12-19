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

ART_KEYWORDS = [
    "art", "artist", "painting", "painter", "sculpture", "drawing", "print",
    "gallery", "museum", "exhibition", "curator", "portrait", "architecture",
    "renaissance", "baroque", "impressionis", "modernis", "medieval", "icon",
    "photograph", "design", "craft", "collection", "masterpiece", "fresco",
    "turner", "rembrandt", "van gogh", "michelangelo", "leonardo", "titian",
]

VENUES = [
    # ---------------------------------------------------------------- exhibitions
    dict(id="national-gallery", name="National Gallery", category="exhibitions",
         listings=["https://www.nationalgallery.org.uk/exhibitions"],
         link=r"nationalgallery\.org\.uk/exhibitions/[a-z0-9-]+/?$",
         exclude=r"/exhibitions/(past|future|current)"),
    dict(id="tate-modern", name="Tate Modern", category="exhibitions",
         listings=["https://www.tate.org.uk/whats-on/tate-modern"],
         link=r"tate\.org\.uk/whats-on/tate-modern/[a-z0-9-]+/?$",
         min_days=14),
    dict(id="tate-britain", name="Tate Britain", category="exhibitions",
         listings=["https://www.tate.org.uk/whats-on/tate-britain"],
         link=r"tate\.org\.uk/whats-on/tate-britain/[a-z0-9-]+/?$",
         min_days=14),
    dict(id="royal-academy", name="Royal Academy of Arts", category="exhibitions",
         listings=["https://www.royalacademy.org.uk/exhibitions-and-events/exhibitions"],
         link=r"royalacademy\.org\.uk/exhibition/[a-z0-9-]+/?$"),
    dict(id="va", name="V&A South Kensington", category="exhibitions",
         listings=["https://www.vam.ac.uk/exhibitions"],
         link=r"vam\.ac\.uk/exhibitions/[a-z0-9-]+/?$",
         min_days=14),
    dict(id="british-museum", name="British Museum", category="exhibitions",
         listings=["https://www.britishmuseum.org/exhibitions-events"],
         link=r"britishmuseum\.org/exhibitions/[a-z0-9-]+/?$"),
    dict(id="npg", name="National Portrait Gallery", category="exhibitions",
         listings=["https://www.npg.org.uk/whats-on/exhibitions"],
         link=r"npg\.org\.uk/whats-on/exhibitions/[a-z0-9-]+/?$|npg\.org\.uk/whats-on/[a-z0-9-]+-exhibition/?$",
         min_days=14),
    dict(id="courtauld", name="The Courtauld Gallery", category="exhibitions",
         listings=["https://courtauld.ac.uk/whats-on/exhibitions/"],
         link=r"courtauld\.ac\.uk/whats-on/(exhibitions/)?[a-z0-9-]+/?$",
         exclude=r"/whats-on/(exhibitions|events|talks|courses)/?$",
         min_days=14),
    dict(id="serpentine", name="Serpentine", category="exhibitions",
         listings=["https://www.serpentinegalleries.org/whats-on/"],
         link=r"serpentinegalleries\.org/whats-on/[a-z0-9-]+/?$",
         min_days=14),
    dict(id="hayward", name="Hayward Gallery", category="exhibitions",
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
         min_days=14),
    dict(id="dulwich", name="Dulwich Picture Gallery", category="exhibitions",
         listings=["https://www.dulwichpicturegallery.org.uk/whats-on/exhibitions/"],
         link=r"dulwichpicturegallery\.org\.uk/whats-on/exhibitions/[a-z0-9-/]+$",
         exclude=r"/exhibitions/(past|archive)",
         min_days=14),
    dict(id="wallace", name="The Wallace Collection", category="exhibitions",
         listings=["https://www.wallacecollection.org/explore/exhibitions/"],
         link=r"wallacecollection\.org/explore/exhibitions/[a-z0-9-]+/?$",
         min_days=14),
    dict(id="design-museum", name="Design Museum", category="exhibitions",
         listings=["https://designmuseum.org/exhibitions"],
         link=r"designmuseum\.org/exhibitions/[a-z0-9-]+/?$",
         min_days=14),
    dict(id="kings-gallery", name="The King's Gallery", category="exhibitions",
         listings=["https://www.rct.uk/visit/the-kings-gallery-buckingham-palace"],
         link=r"rct\.uk/visit/the-kings-gallery-buckingham-palace/[a-z0-9-]+/?$",
         min_days=14),

    # ------------------------------------------------------------------ concerts
    dict(id="wigmore", name="Wigmore Hall", category="concerts",
         listings=["https://www.wigmore-hall.org.uk/whats-on"],
         link=r"wigmore-hall\.org\.uk/whats-on/\d{8,}", max_events=200),
    dict(id="barbican-music", name="Barbican", category="concerts",
         listings=["https://www.barbican.org.uk/whats-on/classical-music"],
         link=r"barbican\.org\.uk/whats-on/20\d\d/event/[a-z0-9-]+/?$", max_events=150),
    dict(id="southbank", name="Southbank Centre", category="concerts",
         listings=["https://www.southbankcentre.co.uk/whats-on/classical-music"],
         link=r"southbankcentre\.co\.uk/whats-on/[a-z-]*(classical|music|concert)[a-z-]*/[a-z0-9-]+/?$", max_events=150),
    dict(id="royal-albert-hall", name="Royal Albert Hall", category="concerts",
         listings=["https://www.royalalberthall.com/tickets/genres/classical-music/"],
         link=r"royalalberthall\.com/tickets/events/20\d\d/[a-z0-9-]+/?$"),
    dict(id="kings-place", name="Kings Place", category="concerts",
         listings=["https://www.kingsplace.co.uk/whats-on/classical/"],
         link=r"kingsplace\.co\.uk/whats-on/classical/[a-z0-9-]+/?$"),
    dict(id="cadogan", name="Cadogan Hall", category="concerts",
         listings=["https://cadoganhall.com/whats-on/"],
         link=r"cadoganhall\.com/(whats-on|events?)/[a-z0-9-]+/?$",
         exclude=r"/whats-on/(page|category)/"),
    dict(id="smitf", name="St Martin-in-the-Fields", category="concerts",
         listings=["https://www.stmartin-in-the-fields.org/whats-on/"],
         link=r"stmartin-in-the-fields\.org/(whats-on|event)/[a-z0-9-]+/?$",
         exclude=r"/whats-on/(page|category)/"),
    dict(id="sjss", name="St John's Smith Square", category="concerts",
         listings=["https://www.sjss.org.uk/whats-on"],
         link=r"sjss\.org\.uk/(whats-on|events)/[a-z0-9-]+/?$"),

    # ------------------------------------------------------------------ lectures
    dict(id="gresham", name="Gresham College", category="lectures",
         listings=["https://www.gresham.ac.uk/whats-on"],
         link=r"gresham\.ac\.uk/watch-now/[a-z0-9-]+/?$|gresham\.ac\.uk/whats-on/[a-z0-9-]+/?$",
         keywords=ART_KEYWORDS),
    dict(id="ng-talks", name="National Gallery", category="lectures",
         listings=["https://www.nationalgallery.org.uk/events/talks-and-lectures"],
         link=r"nationalgallery\.org\.uk/events/[a-z0-9-]+/?$",
         exclude=r"/events/(talks-and-lectures|courses|family|tours)/?$"),
    dict(id="courtauld-talks", name="The Courtauld", category="lectures",
         listings=["https://courtauld.ac.uk/whats-on/events/"],
         link=r"courtauld\.ac\.uk/whats-on/(events/)?[a-z0-9-]+/?$",
         exclude=r"/whats-on/(exhibitions|events|talks|courses)/?$"),
    dict(id="bm-events", name="British Museum", category="lectures",
         listings=["https://www.britishmuseum.org/events"],
         link=r"britishmuseum\.org/events/[a-z0-9-]+/?$"),
    dict(id="wallace-events", name="The Wallace Collection", category="lectures",
         listings=["https://www.wallacecollection.org/whats-on/"],
         link=r"wallacecollection\.org/whats-on/[a-z0-9-]+/?$"),
    dict(id="paul-mellon", name="Paul Mellon Centre", category="lectures",
         listings=["https://www.paul-mellon-centre.ac.uk/whats-on"],
         link=r"paul-mellon-centre\.ac\.uk/whats-on/[a-z0-9-]+/[a-z0-9-]+/?$"),
    dict(id="warburg", name="Warburg Institute", category="lectures",
         listings=["https://warburg.sas.ac.uk/events"],
         link=r"warburg\.sas\.ac\.uk/events/[a-z0-9-]+/?$"),
    dict(id="ra-talks", name="Royal Academy of Arts", category="lectures",
         listings=["https://www.royalacademy.org.uk/exhibitions-and-events/talks-and-lectures"],
         link=r"royalacademy\.org\.uk/event/[a-z0-9-]+/?$"),
]

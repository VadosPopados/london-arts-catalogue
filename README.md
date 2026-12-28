# London Arts catalogue

A private catalogue of London art exhibitions, art and art-history lectures, and
classical concerts, for a small group of friends.

- **Scrapers** (`scraper/`) run every morning on GitHub Actions and write
  `public/data/events.json`. Items first seen in the last 7 days get a **New** badge.
- **Site** (`public/`) is plain HTML/JS: three tabs, list and calendar views,
  per-event *Google Calendar* and *Apple/Outlook (.ics)* links.
- **"I'm interested" tags** (`functions/api/`) are Cloudflare Pages Functions
  storing tags in a Cloudflare D1 database, keyed by the email each friend signs
  in with through Cloudflare Access.

Everything runs on free tiers: GitHub Actions (private repo: 2,000 min/month,
a run takes about 10 min), Cloudflare Pages, D1, and Cloudflare Access
(free for up to 50 users).

## One-time Cloudflare setup (about 20 minutes)

You need a free Cloudflare account: <https://dash.cloudflare.com/sign-up>.
Nothing below requires a paid plan.

### 1. Create the site (Cloudflare Pages)

1. Dashboard → **Workers & Pages** → **Create** → **Pages** tab →
   **Import an existing Git repository** (connect GitHub when asked and allow
   access to `london-arts-catalogue` only).
2. Pick the repo. Build settings:
   - Framework preset: **None**
   - Build command: *(leave empty)*
   - Build output directory: **`public`**
3. **Save and Deploy**. You get an address like
   `https://london-arts-catalogue.pages.dev`. The catalogue already works there,
   but is public until step 3, so do step 3 straight away.

Every time the scraper commits new data, Cloudflare redeploys automatically.

### 2. Create the database for interest tags (D1)

1. Dashboard → **Storage & Databases** → **D1 SQL Database** → **Create**,
   name it `london-arts`.
2. Open it → **Console**, paste the whole of [`schema.sql`](schema.sql) and run it.
3. Back in **Workers & Pages** → your project → **Settings** → **Bindings** →
   **Add** → **D1 database**: variable name **`DB`**, database `london-arts`.
4. **Deployments** → on the latest deployment, **⋯ → Retry deployment** so the
   binding takes effect.

### 3. Lock it to your friends (Cloudflare Access)

1. Dashboard → **Zero Trust**. First time: choose a team name (e.g. `vadim-arts`)
   and the **Free** plan (Cloudflare may ask for a card for the $0 plan; Free
   is never charged).
2. **Access → Applications → Add an application → Self-hosted**.
   - Name: `London Arts`
   - Add **two** public hostnames / destinations:
     `london-arts-catalogue.pages.dev` and `*.london-arts-catalogue.pages.dev`
     (the second covers preview links).
   - Session duration: e.g. **1 month**, so friends rarely have to log in again.
3. Add a policy: Action **Allow**, rule **Emails** → list your friends'
   email addresses (or **Emails ending in** for a whole domain).
4. Login method: the default **One-time PIN** is fine (Cloudflare emails a
   code; no passwords to manage).
5. Save. Opening the site now asks for an email and sends a code.

To add or remove friends later, edit that policy's email list.

### 4. (Recommended) let the API verify the login token

In the Access application's **Overview**, copy the **Application Audience
(AUD) Tag**. Then in Pages → your project → **Settings** → **Variables and
Secrets**, add:

| Name | Value |
| --- | --- |
| `ACCESS_TEAM_DOMAIN` | `<your-team-name>.cloudflareaccess.com` |
| `ACCESS_AUD` | the AUD tag |

Redeploy once more. Without these the API trusts the email header Access adds,
which is fine as long as step 3 covers every hostname.

## Day to day

- **Data refresh**: daily at 05:15 UTC. To run it now: GitHub → **Actions** →
  **Scrape events** → **Run workflow**.
- **Per-venue health**: `public/data/report.json` lists links found, pages read
  and events kept for every venue after each run.
- **Scraper alerts**: when a venue stops returning events (or drops by more than
  70%), the daily job opens a GitHub issue labelled `scraper-alert`; GitHub emails
  you about it if you watch the repo (the default for your own repos). It adds a
  comment only when the list of broken venues changes, and closes itself once
  every venue works again.
- **Friends going**: a fourth tab (visible once signed in) gathers everyone's
  "I'm interested" tags by date, with Join and Add-to-calendar buttons.
- **Shortlist / Booked / Hide** are personal and saved in each browser
  (localStorage), so they don't sync between devices.
- **Usernames**: friends still sign in with their email (Cloudflare's one-time
  code), but on first visit they pick a username. Only usernames are ever shown
  or sent to the browser; emails stay on the server.

## Venues

See `scraper/venues.py`. Some venues (British Museum, National Portrait Gallery,
Southbank Centre/Hayward, Royal Albert Hall, Kings Place, Dulwich, The King's
Gallery, Warburg Institute) sit behind a Cloudflare "are you human" check, so a
scheduled scraper can't read them; they're marked `disabled`. Their exhibitions come instead from
`scraper/manual_events.json`, which a weekly Claude task refreshes from the
venues' own pages (press coverage as a fallback); you can edit it by hand too. National Gallery talks come from the endpoint its
events page loads with JavaScript, and Courtauld events from its WordPress API.
Gresham College is paused: its listing is built in the browser from a source we
haven't found, and its series pages only list past lectures. Southbank's
classical programme comes from its season guide PDFs, imported with
`scraper/import_southbank.py` into `scraper/southbank_guide.json` (re-run it when
a new guide comes out); LPO and Philharmonia listings of the same concert win
because they link to the real event page.

## Local development

```bash
pip install -r scraper/requirements.txt
python scraper/scrape.py --only wigmore,tate-modern --debug   # scrape a few venues
python scraper/probe.py royal-academy                          # list links on a listing page

npm i -g wrangler
wrangler d1 execute london-arts --local --file=schema.sql
wrangler pages dev public --d1 DB=london-arts --binding DEV_EMAIL=you@example.com
```

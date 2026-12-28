"use strict";
/* London Arts catalogue: static front end ("Archival Broadsheet" design).
 * Data:    data/events.json, written daily by the GitHub Actions scraper.
 * Social:  /api/state, /api/interest, /api/me (Cloudflare Pages Functions + D1).
 *          Without the API (e.g. before Cloudflare Access is set up) the site
 *          still works as a plain catalogue.
 * Triage:  Shortlist / Booked / Hide are personal and kept in localStorage.
 */

const S = {
  tab: "exhibitions", view: "list", q: "", area: "", status: "active", when: "all", free: false,
  onlyGoing: false, exhSort: "closing", exhLayout: "grid", genre: "all",
  events: [], me: null, interests: [], api: false,
  month: null, selDay: null, open: new Set(),
  triage: JSON.parse(localStorage.getItem("la-triage") || "{}"),
};
const NEW_DAYS = 7, URGENT_DAYS = 21;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* ------------------------------------------------------------------ venue facts */
// Neighbourhood per venue, so nearby galleries can be paired up.
const AREA = {
  "national-gallery": "Trafalgar Square", npg: "Trafalgar Square", smitf: "Trafalgar Square",
  "tate-modern": "Bankside", "tate-britain": "Pimlico", "royal-academy": "Piccadilly", sjp: "Piccadilly",
  va: "South Kensington", "design-museum": "Kensington", "royal-albert-hall": "South Kensington",
  "british-museum": "Bloomsbury", "bm-events": "Bloomsbury", "paul-mellon": "Bloomsbury", warburg: "Bloomsbury",
  "british-library": "King's Cross", "kings-place": "King's Cross", courtauld: "Strand",
  serpentine: "Hyde Park", hayward: "South Bank", southbank: "South Bank", lpo: "South Bank", philharmonia: "South Bank",
  whitechapel: "Whitechapel", "barbican-art": "Barbican", "barbican-music": "Barbican", lso: "Barbican",
  wallace: "Marylebone", wigmore: "Marylebone", dulwich: "Dulwich", "kings-gallery": "Westminster",
  cadogan: "Chelsea", sjss: "Westminster", gresham: "Holborn",
  vortex: "Dalston", "606": "Chelsea", "barbican-jazz": "Barbican", "ronnie-scotts": "Soho",
};
const GENRES = [
  ["jazz", "Jazz", /\b(jazz|bebop|big band|swing|blues|ronnie scott|vortex jazz|606 club|pizza ?express)/i],
  ["orchestral", "Orchestral", /\b(orchestra|symphon|philharmon|concerto|sinfonia|lso|lpo|conductor)/i],
  ["opera", "Opera", /\b(opera|aria|libretto|semi-staged)/i],
  ["baroque", "Baroque", /\b(baroque|bach|handel|vivaldi|monteverdi|purcell|telemann|consort|harpsichord|messiah|corelli|rameau)/i],
  ["chamber", "Chamber", /\b(quartet|quintet|trio|sextet|octet|chamber|ensemble)\b/i],
  ["recital", "Recital", /\b(recital|piano|pianist|violin|cello|viola|guitar|soprano|mezzo|tenor|baritone|organ)\b/i],
];
const genreOf = (e) => (GENRES.find(([, , re]) => re.test(`${e.title} ${e.description} ${e.venue}`)) || [null])[0];
const isFree = (e) => /\bfree\b(?![- ]?(standing|flow))/i.test(`${e.title} ${e.description}`);

/* ------------------------------------------------------------------ dates */
const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parseISO = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return isoDate(d); };
const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
const todayISO = () => isoDate(new Date());
const fmt = (s, o) => parseISO(s).toLocaleDateString("en-GB", o);
const fmtShort = (s) => fmt(s, { day: "numeric", month: "short" });
const fmtLong = (s) => fmt(s, { day: "numeric", month: "short", year: "numeric" });
const fmtDow = (s) => fmt(s, { weekday: "short", day: "numeric", month: "short" });
const safeUrl = (u) => (typeof u === "string" && /^https:\/\//i.test(u) ? u : null);
const firstSentence = (t) => { const m = (t || "").match(/^.{20,220}?[.!?](?=\s|$)/); return m ? m[0] : (t || "").slice(0, 180); };

function timeframe() {
  const t = todayISO();
  if (S.when === "14") return [t, addDays(t, 13)];
  if (S.when === "weekend") {
    const dow = new Date().getDay(); // 0 Sun .. 6 Sat
    if (dow === 0) return [t, t];
    if (dow === 6) return [t, addDays(t, 1)];
    return [addDays(t, 6 - dow), addDays(t, 7 - dow)];
  }
  return [t, "9999-12-31"];
}

/* ------------------------------------------------------------------ loading */
async function load() {
  const [data] = await Promise.all([
    fetch("data/events.json", { cache: "no-cache" }).then((r) => r.json()).catch(() => ({ events: [] })),
    loadState(),
  ]);
  S.events = (data.events || []).map((e) => ({ ...e, area: AREA[e.venue_id] || "", genre: e.category === "concerts" ? genreOf(e) : null, free: isFree(e) }));
  if (data.updated) $("#updated").textContent = "Updated " + new Date(data.updated).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  readHash();
  render();
}

async function loadState() {
  try {
    const r = await fetch("api/state", { credentials: "same-origin" });
    if (!r.ok) throw new Error(r.status);
    const st = await r.json();
    S.api = true; S.me = st.me; S.interests = st.interests || [];
    $("#me").hidden = false; $("#goingwrap").hidden = false; $("#tab-friends").hidden = false;
    $("#myname").value = S.me.username || "";
    $("#userbar").hidden = !!S.me.username;
  } catch { S.api = false; }
}

async function toggleInterest(ev, date, on) {
  if (on && !S.me?.username) { askUsername(); return; }
  const r = await fetch("api/interest", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ event_id: ev.id, date, on, title: ev.title }),
  });
  if (r.status === 409) { askUsername(); return; }
  if (!r.ok) { toast("Couldn't save, please try again."); return; }
  S.interests = (await r.json()).interests;
  render();
}

function toast(msg) {
  let b = $("#toast"); if (!b) { b = el("div", "toast"); b.id = "toast"; b.setAttribute("role", "status"); document.body.append(b); }
  b.textContent = msg; b.classList.add("show"); setTimeout(() => b.classList.remove("show"), 2600);
}

/* ------------------------------------------------------------------ triage */
const statusOf = (e) => S.triage[e.id] || "active";
function setStatus(e, st) {
  if (statusOf(e) === st) delete S.triage[e.id]; else S.triage[e.id] = st;
  localStorage.setItem("la-triage", JSON.stringify(S.triage));
  render();
}

/* ------------------------------------------------------------------ filtering */
function isNew(e) {
  if (!e.first_seen || e.first_seen === "initial") return false;
  return (Date.now() - new Date(e.first_seen)) / 864e5 <= NEW_DAYS;
}
const peopleFor = (id, date) => S.interests.filter((i) => i.event_id === id && (!date || i.date === date));

function filtered({ ignoreWhen = false } = {}) {
  const q = S.q.trim().toLowerCase();
  const [from, to] = timeframe();
  return S.events.filter((e) => {
    if (e.category !== S.tab) return false;
    const st = statusOf(e);
    if (S.status === "active" ? st === "hidden" : st !== S.status) return false;
    if (S.area && e.area !== S.area) return false;
    if (S.free && !e.free) return false;
    if (S.onlyGoing && !peopleFor(e.id).length) return false;
    if (S.tab === "concerts" && S.genre !== "all" && e.genre !== S.genre) return false;
    if (q && !`${e.title} ${e.venue} ${e.area} ${e.description}`.toLowerCase().includes(q)) return false;
    if (!ignoreWhen) {
      if (e.category === "exhibitions") { if ((e.start || "0000") > to || (e.end || "9999") < from) return false; }
      else if (e.start < from || e.start > to) return false;
    }
    return true;
  });
}

function resetFilters() {
  Object.assign(S, { q: "", area: "", status: "active", when: "all", free: false, onlyGoing: false, genre: "all" });
  $("#q").value = ""; $("#free").checked = false; $("#onlygoing").checked = false;
  render();
}

/* ------------------------------------------------------------------ dom helpers */
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function link(text, href, cls) {
  const a = el("a", cls, text);
  const u = safeUrl(href);
  if (u) { a.href = u; a.target = "_blank"; a.rel = "noopener"; }
  return a;
}
function badge(text, kind) { return el("span", "badge badge-" + kind, text); }

/* ------------------------------------------------------------------ render */
function render() {
  $$("[data-tab]").forEach((b) => { const on = b.dataset.tab === S.tab; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
  $("#panel").setAttribute("aria-labelledby", "tab-" + S.tab);
  $$("[data-view]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.view === S.view));
  $$("[data-when]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.when === S.when));
  $("#status").value = S.status;
  // "New" counts on tabs
  for (const t of ["exhibitions", "lectures", "concerts"]) {
    const n = S.events.filter((e) => e.category === t && isNew(e)).length;
    const c = $(`[data-tab="${t}"] .tabcount`);
    c.hidden = !n; c.textContent = n ? `${n} new` : "";
  }
  const plans = new Set(S.interests.map((i) => i.event_id + i.date)).size;
  const fc = $('[data-tab="friends"] .tabcount'); fc.hidden = !plans; fc.textContent = plans || "";
  $("#filterbar").hidden = S.tab === "friends";
  fillAreas();
  writeHash();

  const panel = $("#panel");
  const frag = document.createDocumentFragment();
  if (S.tab === "friends") {
    frag.append(renderFriends());
  } else if (S.view === "calendar") {
    frag.append(renderCalendar(filtered({ ignoreWhen: true })));
  } else {
    const list = filtered();
    if (S.tab === "exhibitions") frag.append(exhToolbar(list.length), renderExhibitions(list));
    else if (S.tab === "lectures") frag.append(listHeader(list.length, "lectures"), renderLectures(list));
    else frag.append(concertToolbar(list.length), renderConcerts(list));
  }
  panel.replaceChildren(frag);
}

function fillAreas() {
  const sel = $("#area");
  const areas = [...new Set(S.events.filter((e) => e.category === S.tab && e.area).map((e) => e.area))].sort();
  if (S.area && !areas.includes(S.area)) S.area = "";
  sel.replaceChildren(new Option("All areas", ""), ...areas.map((a) => new Option(a, a)));
  sel.value = S.area;
}

function emptyState() {
  const box = el("div", "empty");
  box.append(el("p", null, "Nothing matches these filters."));
  const b = el("button", "linkbtn", "Reset filters");
  b.addEventListener("click", resetFilters);
  box.append(b);
  return box;
}

function listHeader(n, noun) {
  const h = el("div", "listhead");
  h.append(el("span", "count num", `${n} ${noun}`));
  return h;
}

/* ------------------------------------------------------------------ shared controls */
function triageBar(e) {
  const st = statusOf(e);
  const box = el("div", "triage");
  const mk = (key, label, onLabel, icon) => {
    const b = el("button", "tri tri-" + key);
    const on = st === key;
    b.setAttribute("aria-pressed", on);
    b.append(el("span", "tri-icon", icon), document.createTextNode(on ? onLabel : label));
    b.title = on ? `Undo ${label.toLowerCase()}` : label;
    b.addEventListener("click", (ev) => { ev.stopPropagation(); setStatus(e, key); });
    return b;
  };
  box.append(mk("shortlisted", "Shortlist", "Shortlisted", st === "shortlisted" ? "★" : "☆"),
    mk("booked", "Booked", "Booked", "✓"),
    mk("hidden", "Hide", "Hidden", "–"));
  return box;
}

// Date used for calendar links / interest: fixed for talks & concerts, chosen for exhibitions.
function defaultDay(e, day) {
  if (e.category !== "exhibitions") return e.start;
  const min = [e.start, todayISO()].filter(Boolean).sort().pop();
  return day && day >= min && (!e.end || day <= e.end) ? day : min;
}

function calMenu(e, getDate) {
  const d = el("details", "calmenu");
  const s = el("summary", null, "Add to calendar");
  d.append(s);
  const box = el("div", "calmenu-body");
  const g = el("a", null, "Google Calendar"); g.target = "_blank"; g.rel = "noopener";
  const i = el("a", null, "Apple / Outlook (.ics)"); i.href = "#";
  s.addEventListener("click", () => { g.href = googleUrl(e, getDate()); });
  g.addEventListener("click", () => { g.href = googleUrl(e, getDate()); });
  i.addEventListener("click", (ev) => { ev.preventDefault(); downloadIcs(e, getDate()); });
  box.append(g, i);
  d.append(box);
  d.addEventListener("click", (ev) => ev.stopPropagation());
  return d;
}

function interestBox(e, state) {
  const wrap = el("div", "interest");
  const ppl = peopleFor(e.id).sort((a, b) => a.date.localeCompare(b.date));
  if (ppl.length) {
    const p = el("div", "people");
    const byDate = new Map();
    ppl.forEach((x) => { if (!byDate.has(x.date)) byDate.set(x.date, []); byDate.get(x.date).push(x); });
    for (const [d, ps] of byDate) {
      const line = el("div", "pline");
      if (e.category === "exhibitions") line.append(el("span", "pdate num", fmtDow(d) + " "));
      line.append(document.createTextNode(ps.map((x) => (x.mine ? "You" : x.name)).join(", ") + " interested"));
      p.append(line);
    }
    wrap.append(p);
  }
  if (!S.api) return wrap;
  const ctl = el("div", "interest-ctl");
  if (e.category === "exhibitions") {
    const inp = el("input", "num");
    inp.type = "date"; inp.value = state.day; inp.min = defaultDay(e); if (e.end) inp.max = e.end;
    inp.setAttribute("aria-label", "Day you'd go");
    inp.addEventListener("click", (ev) => ev.stopPropagation());
    inp.addEventListener("change", () => { if (inp.value) { state.day = inp.value; sync(); } });
    ctl.append(inp);
  }
  const btn = el("button", "btn-primary");
  const sync = () => {
    const mine = S.interests.some((i) => i.event_id === e.id && i.date === state.day && i.mine);
    btn.textContent = mine ? "✓ Interested" : "I'm interested";
    btn.classList.toggle("is-on", mine);
    btn.setAttribute("aria-pressed", mine);
    btn.onclick = (ev) => { ev.stopPropagation(); toggleInterest(e, state.day, !mine); };
  };
  sync();
  ctl.append(btn);
  wrap.append(ctl);
  return wrap;
}

function friendsCount(e) {
  const n = peopleFor(e.id).length;
  return n ? el("span", "friends num", `${n} friend${n > 1 ? "s" : ""} interested`) : null;
}

/* ------------------------------------------------------------------ exhibitions */
function exhToolbar(n) {
  const bar = el("div", "listhead");
  bar.append(el("span", "count num", `${n} exhibition${n === 1 ? "" : "s"}`));
  const right = el("div", "listhead-ctl");
  const sort = el("select"); sort.setAttribute("aria-label", "Sort exhibitions");
  [["closing", "Closing soonest"], ["new", "Newly opened"], ["opening", "Opening soon"], ["az", "A–Z"]].forEach(([v, t]) => sort.append(new Option(t, v)));
  sort.value = S.exhSort;
  sort.addEventListener("change", () => { S.exhSort = sort.value; render(); });
  const seg = el("div", "seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Layout");
  [["grid", "Cards"], ["list", "Compact"]].forEach(([v, t]) => {
    const b = el("button", null, t); b.setAttribute("aria-pressed", S.exhLayout === v);
    b.addEventListener("click", () => { S.exhLayout = v; render(); });
    seg.append(b);
  });
  right.append(sort, seg);
  bar.append(right);
  return bar;
}

function sortExhibitions(list) {
  const t = todayISO();
  const open = (e) => (!e.start || e.start <= t ? 1 : 0);
  const by = {
    closing: (a, b) => (open(b) - open(a)) || (open(a) ? (a.end || "9").localeCompare(b.end || "9") : (a.start || "").localeCompare(b.start || "")),
    new: (a, b) => (open(b) - open(a)) || (b.start || "").localeCompare(a.start || ""),
    opening: (a, b) => (open(a) - open(b)) || (a.start || "").localeCompare(b.start || "") || (a.end || "9").localeCompare(b.end || "9"),
    az: (a, b) => a.title.localeCompare(b.title),
  }[S.exhSort];
  return list.slice().sort(by);
}

function renderExhibitions(list) {
  if (!list.length) return emptyState();
  const box = el("div", S.exhLayout === "grid" ? "exh-grid" : "exh-list");
  sortExhibitions(list).forEach((e) => box.append(S.exhLayout === "grid" ? exhCard(e) : exhRow(e)));
  return box;
}

function exhStatus(e) {
  const t = todayISO();
  const left = e.end ? daysBetween(t, e.end) : null;
  const urgent = left != null && left >= 0 && left <= URGENT_DAYS && (!e.start || e.start <= t);
  return { left, urgent, upcoming: !!(e.start && e.start > t) };
}

function exhBadges(e) {
  const { left, urgent, upcoming } = exhStatus(e);
  const out = [];
  if (urgent) out.push(badge(left <= 0 ? "Last day" : left <= 14 ? "Final 2 weeks" : "Closing soon", "urgent"));
  else if (isNew(e)) out.push(badge("New", "new"));
  else if (upcoming && daysBetween(todayISO(), e.start) <= 14) out.push(badge("Opening soon", "quiet"));
  if (e.free && out.length < 2) out.push(badge("Free", "free"));
  return out;
}

function runDates(e) {
  if (e.start && e.end) return `${fmtShort(e.start)} – ${fmtLong(e.end)}`;
  if (e.end) return `Until ${fmtLong(e.end)}`;
  if (e.start) return `From ${fmtLong(e.start)}`;
  return "";
}

function progressBar(e) {
  if (!e.start || !e.end) return null;
  const total = daysBetween(e.start, e.end);
  if (total <= 0) return null;
  const t = todayISO();
  const pct = Math.max(0, Math.min(100, (daysBetween(e.start, t) / total) * 100));
  const { left, urgent, upcoming } = exhStatus(e);
  const wrap = el("div", "run");
  const bar = el("div", "run-bar" + (urgent ? " is-urgent" : ""));
  const fill = el("span", "run-fill"); fill.style.width = pct + "%";
  bar.append(fill);
  const label = upcoming ? `Opens in ${daysBetween(t, e.start)} days` : left === 0 ? "Final day" : `${left} days left`;
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", label);
  wrap.append(bar, el("span", "run-label num", label));
  return wrap;
}

function monogram(e) {
  const m = el("div", "monogram");
  const initials = e.venue.replace(/^(The|LSO|LPO)\s+/i, "").split(/[\s&]+/).filter((w) => /^[A-Z]/.test(w)).slice(0, 2).map((w) => w[0]).join("");
  m.append(el("span", "mono-letters", initials || e.venue[0]), el("span", "mono-venue", e.venue));
  return m;
}

function exhImage(e) {
  const url = safeUrl(e.image);
  if (!url) return monogram(e);
  const fig = el("div", "card-img");
  const img = el("img"); img.alt = ""; img.loading = "lazy"; img.decoding = "async"; img.src = url;
  const fallback = () => { if (fig.isConnected || fig.parentNode) fig.replaceWith(monogram(e)); };
  img.addEventListener("error", fallback);
  img.addEventListener("load", () => { if (img.naturalWidth && img.naturalWidth < 240) fallback(); });
  fig.append(img);
  return fig;
}

function exhCard(e, day) {
  const { urgent } = exhStatus(e);
  const st = statusOf(e);
  const card = el("article", "card" + (urgent ? " is-urgent" : "") + (st !== "active" ? " is-" + st : ""));
  card.append(exhImage(e));
  const body = el("div", "card-body");
  const badges = exhBadges(e);
  if (badges.length) { const b = el("div", "badges"); b.append(...badges); body.append(b); }
  const h = el("h3", "title"); h.append(link(e.title, e.url)); body.append(h);
  const meta = el("p", "venue");
  meta.append(el("span", null, e.venue));
  if (e.area) meta.append(el("span", "sep", " · "), el("span", "area", e.area));
  body.append(meta);
  body.append(el("p", "dates num", runDates(e)));
  if (e.source === "manual") body.append(el("p", "checked", `From the venue's site, checked ${e.checked ? fmtShort(e.checked) : "weekly"}`));
  const pb = progressBar(e); if (pb) body.append(pb);
  if (e.description) body.append(el("p", "hook", firstSentence(e.description)));
  const state = { day: defaultDay(e, day) };
  body.append(interestBox(e, state));
  const foot = el("div", "card-foot");
  const links = el("div", "card-links");
  links.append(link("Book / details ↗", e.url, "booklink"), calMenu(e, () => state.day));
  foot.append(links, triageBar(e));
  body.append(foot);
  card.append(body);
  return card;
}

function exhRow(e) {
  const { urgent } = exhStatus(e);
  const st = statusOf(e);
  const row = el("article", "row exh-row" + (urgent ? " is-urgent" : "") + (st !== "active" ? " is-" + st : ""));
  const when = el("div", "row-when num");
  when.append(el("span", "row-date", e.end ? `until ${fmtShort(e.end)}` : runDates(e)));
  const main = el("div", "row-main");
  const h = el("h3", "title"); h.append(link(e.title, e.url)); main.append(h);
  main.append(el("p", "sub", [e.venue, e.area].filter(Boolean).join(" · ")));
  const pb = progressBar(e); if (pb) main.append(pb);
  const side = el("div", "row-side");
  const b = exhBadges(e); if (b.length) { const bb = el("div", "badges"); bb.append(...b); side.append(bb); }
  const fc = friendsCount(e); if (fc) side.append(fc);
  side.append(triageBar(e));
  row.append(when, main, side);
  return row;
}

/* ------------------------------------------------------------------ lectures */
function groupBy(list, keyFn) {
  const m = new Map();
  list.forEach((e) => { const k = keyFn(e); if (!m.has(k)) m.set(k, []); m.get(k).push(e); });
  return m;
}
const byDateTime = (a, b) => (a.start + (a.time || "99")).localeCompare(b.start + (b.time || "99"));

function weekLabel(d) {
  const mon = (s) => addDays(s, -((parseISO(s).getDay() + 6) % 7));
  const w = mon(d), tw = mon(todayISO());
  if (w === tw) return "This week";
  if (w === addDays(tw, 7)) return "Next week";
  return "Week of " + fmt(w, { day: "numeric", month: "long" });
}

function renderLectures(list) {
  if (!list.length) return emptyState();
  const box = el("div", "agenda");
  for (const [wk, items] of groupBy(list.slice().sort(byDateTime), (e) => weekLabel(e.start))) {
    const sec = el("section", "agenda-group");
    sec.append(el("h2", "group-head", wk));
    items.forEach((e) => sec.append(lectureRow(e)));
    box.append(sec);
  }
  return box;
}

function lectureRow(e) {
  const st = statusOf(e);
  const open = S.open.has(e.id);
  const row = el("article", "row lec-row" + (open ? " is-open" : "") + (st !== "active" ? " is-" + st : ""));
  const when = el("div", "row-when num");
  when.append(el("span", "row-dow", fmt(e.start, { weekday: "short" })), el("span", "row-date", fmtShort(e.start)));
  if (e.time) when.append(el("span", "row-time", e.time));
  const main = el("div", "row-main");
  const h = el("h3", "title");
  const tbtn = el("button", "rowtoggle", e.title);
  tbtn.setAttribute("aria-expanded", open);
  tbtn.setAttribute("aria-controls", "d-" + e.id);
  h.append(tbtn);
  main.append(h);
  const hook = firstSentence(e.description);
  if (hook) main.append(el("p", "sub", hook));
  const side = el("div", "row-side");
  side.append(el("span", "row-venue", e.venue));
  const notes = [e.free ? "Free" : null, e.area].filter(Boolean).join(" · ");
  if (notes) side.append(el("span", "row-note", notes));
  const fc = friendsCount(e); if (fc) side.append(fc);
  side.append(triageBar(e));
  row.append(when, main, side);

  const drawer = el("div", "drawer"); drawer.id = "d-" + e.id; drawer.hidden = !open;
  if (open) fillDrawer(drawer, e);
  row.append(drawer);
  const toggle = () => {
    const now = !S.open.has(e.id);
    if (now) S.open.add(e.id); else S.open.delete(e.id);
    row.classList.toggle("is-open", now);
    tbtn.setAttribute("aria-expanded", now);
    if (now && !drawer.childElementCount) fillDrawer(drawer, e);
    drawer.hidden = !now;
  };
  tbtn.addEventListener("click", (ev) => { ev.stopPropagation(); toggle(); });
  row.addEventListener("click", (ev) => { if (!ev.target.closest("a,button,input,details,.drawer")) toggle(); });
  return row;
}

function fillDrawer(d, e) {
  if (e.description) d.append(el("p", "abstract", e.description));
  const state = { day: defaultDay(e) };
  const acts = el("div", "drawer-acts");
  acts.append(link("Book / RSVP ↗", e.url, "booklink"), calMenu(e, () => state.day));
  d.append(acts, interestBox(e, state));
}

/* ------------------------------------------------------------------ concerts */
function concertToolbar(n) {
  const bar = el("div", "listhead");
  bar.append(el("span", "count num", `${n} concert${n === 1 ? "" : "s"}`));
  const pills = el("div", "pills"); pills.setAttribute("role", "group"); pills.setAttribute("aria-label", "Genre");
  [["all", "All"], ...GENRES.map(([k, l]) => [k, l])].forEach(([k, l]) => {
    const b = el("button", "pill", l); b.setAttribute("aria-pressed", S.genre === k);
    b.addEventListener("click", () => { S.genre = k; render(); });
    pills.append(b);
  });
  bar.append(pills);
  return bar;
}

function renderConcerts(list) {
  if (!list.length) return emptyState();
  const box = el("div", "bill");
  for (const [d, items] of groupBy(list.slice().sort(byDateTime), (e) => e.start)) {
    const sec = el("section", "bill-day");
    const h = el("h2", "bill-date num");
    h.append(el("span", "bd-dow", fmt(d, { weekday: "long" })), document.createTextNode(" " + fmt(d, { day: "numeric", month: "long" })));
    if (d === todayISO()) h.append(el("span", "bd-today", "Today"));
    sec.append(h);
    items.forEach((e) => sec.append(concertRow(e)));
    box.append(sec);
  }
  return box;
}

function concertRow(e) {
  const st = statusOf(e);
  const row = el("article", "row con-row" + (st !== "active" ? " is-" + st : ""));
  const when = el("div", "row-when num");
  when.append(el("span", "row-time", e.time || "—"));
  const main = el("div", "row-main");
  const h = el("h3", "title"); h.append(link(e.title, e.url)); main.append(h);
  const sub = firstSentence(e.description);
  if (sub && sub.toLowerCase() !== e.title.toLowerCase()) main.append(el("p", "sub", sub));
  const venue = el("div", "row-venue-col");
  venue.append(el("span", "row-venue", e.venue));
  if (e.area) venue.append(el("span", "row-note", e.area));
  const side = el("div", "row-side");
  const tags = el("div", "row-tags");
  if (isNew(e)) tags.append(badge("New", "new"));
  if (e.free) tags.append(badge("Free", "free"));
  const g = GENRES.find(([k]) => k === e.genre);
  if (g) tags.append(el("span", "genre", g[1]));
  if (tags.childElementCount) side.append(tags);
  const acts = el("div", "row-acts");
  const state = { day: e.start };
  acts.append(link("Book ↗", e.url, "booklink"), calMenu(e, () => state.day));
  const ib = interestBox(e, state);
  const ctl = ib.querySelector(".interest-ctl"); if (ctl) acts.append(ctl);
  const ppl = ib.querySelector(".people"); if (ppl) main.append(ppl);
  side.append(acts, triageBar(e));
  row.append(when, main, venue, side);
  return row;
}

/* ------------------------------------------------------------------ friends going */
const CATEGORY_LABEL = { exhibitions: "Exhibition", lectures: "Lecture", concerts: "Concert" };

function renderFriends() {
  const wrap = el("div", "friendsview");
  if (!S.api) { wrap.append(el("p", "empty", "Sign in to see where friends are going.")); return wrap; }
  const byId = new Map(S.events.map((e) => [e.id, e]));
  // one entry per event + day, with everyone interested in it
  const plans = new Map();
  S.interests.forEach((i) => {
    const k = i.date + "|" + i.event_id;
    if (!plans.has(k)) plans.set(k, { date: i.date, id: i.event_id, title: i.title, people: [] });
    plans.get(k).people.push(i);
  });
  const head = el("div", "listhead");
  head.append(el("span", "count num", `${plans.size} plan${plans.size === 1 ? "" : "s"} from friends`));
  wrap.append(head);
  if (!plans.size) {
    wrap.append(el("p", "empty", "No one has tagged anything yet. Press “I'm interested” on an event and it will appear here for everyone."));
    return wrap;
  }
  const sorted = [...plans.values()].sort((a, b) => a.date.localeCompare(b.date) || (byId.get(a.id)?.time || "99").localeCompare(byId.get(b.id)?.time || "99"));
  for (const [d, items] of groupBy(sorted, (p) => p.date)) {
    const sec = el("section", "bill-day");
    const h = el("h2", "bill-date num");
    h.append(el("span", "bd-dow", fmt(d, { weekday: "long" })), document.createTextNode(" " + fmt(d, { day: "numeric", month: "long" })));
    if (d === todayISO()) h.append(el("span", "bd-today", "Today"));
    sec.append(h);
    items.forEach((p) => sec.append(friendRow(p, byId.get(p.id))));
    wrap.append(sec);
  }
  return wrap;
}

function friendRow(p, e) {
  const row = el("article", "row fr-row");
  const when = el("div", "row-when num");
  when.append(el("span", "row-time", e && e.category !== "exhibitions" && e.time ? e.time : ""));
  const main = el("div", "row-main");
  const h = el("h3", "title");
  h.append(e ? link(e.title, e.url) : el("span", null, p.title || "An event no longer listed"));
  main.append(h);
  if (e) main.append(el("p", "sub", [CATEGORY_LABEL[e.category], e.venue, e.area].filter(Boolean).join(" · ")));
  const names = p.people.slice().sort((a, b) => b.mine - a.mine).map((x) => (x.mine ? "You" : x.name));
  const who = el("p", "who");
  who.append(el("strong", null, names.join(", ")), document.createTextNode(names.length === 1 && names[0] !== "You" ? " is interested" : " interested"));
  main.append(who);
  const side = el("div", "row-side");
  if (e) {
    const mine = p.people.some((x) => x.mine);
    const btn = el("button", "btn-primary" + (mine ? " is-on" : ""), mine ? "✓ You're in" : "Join");
    btn.setAttribute("aria-pressed", mine);
    btn.addEventListener("click", () => toggleInterest(e, p.date, !mine));
    const acts = el("div", "row-acts");
    acts.append(btn, calMenu(e, () => p.date));
    side.append(acts);
  }
  row.append(when, main, side);
  return row;
}

/* ------------------------------------------------------------------ calendar view */
function renderCalendar(list) {
  const wrap = el("div", "calendar");
  const today = todayISO();
  if (!S.month) S.month = today.slice(0, 7);
  const first = parseISO(S.month + "-01");
  const head = el("div", "calhead");
  const prev = el("button", "calnav", "‹"); prev.setAttribute("aria-label", "Previous month");
  const next = el("button", "calnav", "›"); next.setAttribute("aria-label", "Next month");
  const title = el("h2", null, fmt(S.month + "-01", { month: "long", year: "numeric" }));
  const shift = (n) => { const d = new Date(first); d.setMonth(d.getMonth() + n); S.month = isoDate(d).slice(0, 7); render(); };
  prev.addEventListener("click", () => shift(-1)); next.addEventListener("click", () => shift(1));
  head.append(prev, title, next);
  wrap.append(head);

  const grid = el("div", "calgrid");
  ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d) => grid.append(el("div", "dow", d)));
  const offset = (first.getDay() + 6) % 7;
  const start = isoDate(new Date(first.getFullYear(), first.getMonth(), 1 - offset));
  const isExh = S.tab === "exhibitions";
  const ids = new Set(list.map((e) => e.id));
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i);
    const cell = el("button", "day" + (d.slice(0, 7) !== S.month ? " other" : "") + (d === today ? " today" : "") + (d === S.selDay ? " sel" : "") + (d < today ? " past" : ""));
    cell.setAttribute("aria-label", fmt(d, { weekday: "long", day: "numeric", month: "long" }));
    cell.append(el("span", "num daynum", parseISO(d).getDate()));
    const going = S.interests.filter((p) => p.date === d && ids.has(p.event_id)).length;
    let n;
    if (isExh) {
      const opens = list.filter((e) => e.start === d), closes = list.filter((e) => e.end === d);
      n = opens.length + closes.length;
      opens.slice(0, 2).forEach((e) => cell.append(el("span", "cchip open", "Opens · " + e.title)));
      closes.slice(0, 2).forEach((e) => cell.append(el("span", "cchip close", "Closes · " + e.title)));
      const more = n - Math.min(2, opens.length) - Math.min(2, closes.length);
      if (more > 0) cell.append(el("span", "cchip more", `+${more} more`));
    } else {
      const evs = list.filter((e) => e.start === d).sort(byDateTime);
      n = evs.length;
      evs.slice(0, 3).forEach((e) => cell.append(el("span", "cchip", (e.time ? e.time + " " : "") + e.title)));
      if (evs.length > 3) cell.append(el("span", "cchip more", `+${evs.length - 3} more`));
    }
    if (n) cell.append(el("span", "cnt num", n));
    if (going) { const g = el("span", "going num", `${going}`); g.title = `${going} friend${going > 1 ? "s" : ""} interested`; cell.append(g); }
    cell.addEventListener("click", () => { S.selDay = S.selDay === d ? null : d; render(); });
    grid.append(cell);
  }
  wrap.append(grid);
  wrap.append(el("p", "calnote", isExh ? "Openings and closings are marked. Choose a day to see everything on view." : "Choose a day to see its full listing."));

  if (S.selDay) {
    const d = S.selDay;
    const sec = el("section", "calday");
    if (isExh) {
      const items = list.filter((e) => (!e.start || e.start <= d) && (!e.end || e.end >= d))
        .sort((a, b) => peopleFor(b.id, d).length - peopleFor(a.id, d).length || (a.end || "9").localeCompare(b.end || "9"));
      sec.append(el("h2", "group-head", `${fmt(d, { weekday: "long", day: "numeric", month: "long" })} · ${items.length} on view`));
      const g = el("div", "exh-grid"); items.forEach((e) => g.append(exhCard(e, d))); sec.append(g);
    } else {
      const items = list.filter((e) => e.start === d).sort(byDateTime);
      sec.append(el("h2", "group-head", `${fmt(d, { weekday: "long", day: "numeric", month: "long" })} · ${items.length}`));
      items.forEach((e) => sec.append(S.tab === "lectures" ? lectureRow(e) : concertRow(e)));
    }
    wrap.append(sec);
  }
  return wrap;
}

/* ------------------------------------------------------------------ add to calendar */
const DURATION_MIN = { concerts: 120, lectures: 60 };

// Convert a London wall-clock time to a UTC Date (handles GMT/BST).
function londonToUTC(date, time) {
  const [y, m, d] = date.split("-").map(Number), [hh, mm] = time.split(":").map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
    guess += Date.UTC(y, m - 1, d, hh, mm) - Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  }
  return new Date(guess);
}
const utcStamp = (dte) => dte.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
function calTimes(e, date) {
  if (e.time && e.category !== "exhibitions") {
    const s = londonToUTC(date, e.time);
    const en = new Date(s.getTime() + (DURATION_MIN[e.category] || 90) * 60000);
    return { allDay: false, s: utcStamp(s), e: utcStamp(en) };
  }
  return { allDay: true, s: date.replace(/-/g, ""), e: addDays(date, 1).replace(/-/g, "") };
}
const calDetails = (e) => [e.description, e.url].filter(Boolean).join("\n\n");
function googleUrl(e, date) {
  const t = calTimes(e, date);
  const p = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${t.s}/${t.e}`, details: calDetails(e), location: e.venue + ", London", ctz: "Europe/London" });
  return "https://calendar.google.com/calendar/render?" + p.toString();
}
const icsEscape = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");
function downloadIcs(e, date) {
  const t = calTimes(e, date);
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//London Arts//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.id}-${date}@london-arts`,
    `DTSTAMP:${utcStamp(new Date())}`,
    t.allDay ? `DTSTART;VALUE=DATE:${t.s}` : `DTSTART:${t.s}`,
    t.allDay ? `DTEND;VALUE=DATE:${t.e}` : `DTEND:${t.e}`,
    `SUMMARY:${icsEscape(e.title)}`,
    `LOCATION:${icsEscape(e.venue + ", London")}`,
    `DESCRIPTION:${icsEscape(calDetails(e))}`,
    safeUrl(e.url) ? `URL:${e.url}` : null,
    "END:VEVENT", "END:VCALENDAR",
  ].filter(Boolean);
  const blob = new Blob([lines.join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = (e.title.replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "event") + ".ics";
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ------------------------------------------------------------------ state <-> URL hash */
function writeHash() {
  const p = new URLSearchParams({ tab: S.tab, view: S.view });
  if (S.view === "calendar" && S.month) p.set("m", S.month);
  history.replaceState(null, "", "#" + p.toString());
}
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (["exhibitions", "lectures", "concerts", "friends"].includes(p.get("tab"))) S.tab = p.get("tab");
  if (["list", "calendar"].includes(p.get("view"))) S.view = p.get("view");
  if (/^\d{4}-\d\d$/.test(p.get("m") || "")) S.month = p.get("m");
}

/* ------------------------------------------------------------------ wiring */
const tabs = $$("[data-tab]");
tabs.forEach((b, i) => {
  b.addEventListener("click", () => { S.tab = b.dataset.tab; S.selDay = null; S.genre = "all"; render(); });
  b.addEventListener("keydown", (ev) => {
    const d = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const nb = tabs[(i + d + tabs.length) % tabs.length];
    nb.focus(); nb.click();
  });
});
$$("[data-view]").forEach((b) => b.addEventListener("click", () => { S.view = b.dataset.view; render(); }));
$$("[data-when]").forEach((b) => b.addEventListener("click", () => { S.when = b.dataset.when; render(); }));
$("#q").addEventListener("input", (e) => { S.q = e.target.value; render(); });
$("#area").addEventListener("change", (e) => { S.area = e.target.value; render(); });
$("#status").addEventListener("change", (e) => { S.status = e.target.value; render(); });
$("#free").addEventListener("change", (e) => { S.free = e.target.checked; render(); });
$("#onlygoing").addEventListener("change", (e) => { S.onlyGoing = e.target.checked; render(); });
$("#filtersToggle").addEventListener("click", (e) => {
  const open = e.currentTarget.getAttribute("aria-expanded") !== "true";
  e.currentTarget.setAttribute("aria-expanded", open);
  $("#filters").classList.toggle("is-open", open);
});
function askUsername() {
  $("#userbar").hidden = false;
  $("#userbar").scrollIntoView({ block: "nearest" });
  $("#newname").focus();
  toast("Choose a username first");
}
async function saveUsername(name) {
  const r = await fetch("api/me", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: name.trim() }) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) return body.error || "Couldn't save username";
  S.me = body.me; S.interests = body.interests || S.interests;
  $("#myname").value = S.me.username; $("#userbar").hidden = true;
  render(); toast("Username saved");
  return null;
}
$("#myname").addEventListener("change", async (e) => {
  const err = await saveUsername(e.target.value);
  if (err) { toast(err); e.target.value = S.me?.username || ""; }
});
$("#userform").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = await saveUsername($("#newname").value);
  $("#usererr").textContent = err || "";
});
// keep sticky concert date headers just under the sticky masthead
const setSticky = () => document.documentElement.style.setProperty("--sticky-top", $(".masthead").offsetHeight + "px");
window.addEventListener("resize", setSticky); setSticky();
load();

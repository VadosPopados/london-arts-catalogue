"use strict";
/* London Arts catalogue: static front end.
 * Data:   data/events.json (written daily by the GitHub Actions scraper)
 * Social: /api/state, /api/interest, /api/me (Cloudflare Pages Functions + D1).
 *         If the API is unavailable the site still works as a plain catalogue.
 */

const S = {
  tab: "exhibitions", view: "list", q: "", venue: "", onlyNew: false, onlyGoing: false,
  events: [], byId: new Map(), me: null, interests: [], api: false,
  month: null, selDay: null,
};
const NEW_DAYS = 7, CLOSING_DAYS = 14;
const $ = (s, el = document) => el.querySelector(s);
const todayISO = () => isoDate(new Date());

function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function parseISO(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
function addDays(s, n) { const d = parseISO(s); d.setDate(d.getDate() + n); return isoDate(d); }
const fmtDay = (s, opts = {}) => parseISO(s).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...opts });
const safeUrl = (u) => (typeof u === "string" && /^https:\/\//i.test(u) ? u : null);

/* ------------------------------------------------------------------ loading */
async function load() {
  const [data] = await Promise.all([
    fetch("data/events.json", { cache: "no-cache" }).then((r) => r.json()).catch(() => ({ events: [] })),
    loadState(),
  ]);
  S.events = data.events || [];
  S.byId = new Map(S.events.map((e) => [e.id, e]));
  if (data.updated) $("#updated").textContent = "Updated " + new Date(data.updated).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  readHash();
  fillVenues();
  render();
}

async function loadState() {
  try {
    const r = await fetch("api/state", { credentials: "same-origin" });
    if (!r.ok) throw new Error(r.status);
    const st = await r.json();
    S.api = true; S.me = st.me; S.interests = st.interests || [];
    $("#me").hidden = false; $("#goingwrap").hidden = false;
    $("#myname").value = S.me.name || "";
  } catch { S.api = false; }
}

async function toggleInterest(ev, date, on) {
  const r = await fetch("api/interest", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ event_id: ev.id, date, on, title: ev.title }),
  });
  if (!r.ok) { alertBar("Couldn't save, please try again."); return; }
  S.interests = (await r.json()).interests;
  render();
}

function alertBar(msg) {
  let b = $("#bar"); if (!b) { b = document.createElement("div"); b.id = "bar"; document.body.append(b); }
  b.textContent = msg; b.classList.add("show"); setTimeout(() => b.classList.remove("show"), 3000);
}

/* ------------------------------------------------------------------ filters */
function isNew(e) {
  if (!e.first_seen || e.first_seen === "initial") return false;
  return (Date.now() - new Date(e.first_seen)) / 864e5 <= NEW_DAYS;
}
function peopleFor(id, date) { return S.interests.filter((i) => i.event_id === id && (!date || i.date === date)); }
function filtered() {
  const q = S.q.toLowerCase();
  return S.events.filter((e) => e.category === S.tab
    && (!S.venue || e.venue_id === S.venue)
    && (!S.onlyNew || isNew(e))
    && (!S.onlyGoing || peopleFor(e.id).length)
    && (!q || `${e.title} ${e.venue} ${e.description}`.toLowerCase().includes(q)));
}
function fillVenues() {
  const sel = $("#venue"), cur = S.venue;
  const vs = [...new Map(S.events.filter((e) => e.category === S.tab).map((e) => [e.venue_id, e.venue])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]));
  sel.replaceChildren(new Option("All venues", ""), ...vs.map(([id, n]) => new Option(n, id)));
  sel.value = vs.some(([id]) => id === cur) ? cur : (S.venue = "");
}

/* ------------------------------------------------------------------ rendering */
function render() {
  document.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === S.tab));
  document.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.view === S.view));
  writeHash();
  const list = filtered();
  const main = $("#main");
  main.replaceChildren(S.view === "list" ? renderList(list) : renderCalendar(list));
}

function section(title, items, opts = {}) {
  const sec = document.createElement("section");
  sec.className = "group";
  const h = document.createElement("h2"); h.textContent = title; sec.append(h);
  const grid = document.createElement("div"); grid.className = "cards";
  items.forEach((e) => grid.append(card(e, opts)));
  sec.append(grid);
  return sec;
}

function renderList(list) {
  const frag = document.createDocumentFragment();
  if (!list.length) { const p = document.createElement("p"); p.className = "muted"; p.textContent = "Nothing here yet."; return p; }
  const today = todayISO();
  if (S.tab === "exhibitions") {
    const on = list.filter((e) => !e.start || e.start <= today).sort((a, b) => (a.end || "9").localeCompare(b.end || "9"));
    const soon = list.filter((e) => e.start && e.start > today).sort((a, b) => a.start.localeCompare(b.start));
    if (on.length) frag.append(section(`On now (${on.length})`, on));
    if (soon.length) frag.append(section(`Coming up (${soon.length})`, soon));
  } else {
    const by = new Map();
    list.slice().sort((a, b) => (a.start + (a.time || "")).localeCompare(b.start + (b.time || ""))).forEach((e) => {
      const k = e.start.slice(0, 7); if (!by.has(k)) by.set(k, []); by.get(k).push(e);
    });
    for (const [k, items] of by) frag.append(section(parseISO(k + "-01").toLocaleDateString("en-GB", { month: "long", year: "numeric" }), items));
  }
  return frag;
}

function whenText(e) {
  if (S.tab === "exhibitions" || e.category === "exhibitions") {
    if (e.start && e.end) return `${fmtDay(e.start, { weekday: undefined })} – ${fmtDay(e.end, { weekday: undefined, year: "numeric" })}`;
    if (e.end) return `Until ${fmtDay(e.end, { weekday: undefined, year: "numeric" })}`;
    return `From ${fmtDay(e.start, { weekday: undefined, year: "numeric" })}`;
  }
  return fmtDay(e.start) + (e.time ? `, ${e.time}` : "");
}

function card(e, { day } = {}) {
  const el = $("#card-tpl").content.firstElementChild.cloneNode(true);
  const url = safeUrl(e.url);
  const img = safeUrl(e.image);
  if (img) { $("img", el).src = img; if (url) $(".thumb", el).href = url; } else $(".thumb", el).remove();
  const t = $(".title", el); t.textContent = e.title; if (url) t.href = url;
  $(".venue", el).textContent = e.venue;
  $(".when", el).textContent = whenText(e);
  $(".desc", el).textContent = e.description || "";
  const badges = $(".badges", el);
  const today = todayISO();
  if (isNew(e)) badges.append(badge("New", "new"));
  if (e.category === "exhibitions" && e.end && e.end >= today && e.end <= addDays(today, CLOSING_DAYS)) badges.append(badge("Closing soon", "closing"));
  if (e.category === "exhibitions" && e.start && e.start > today && e.start <= addDays(today, 14)) badges.append(badge("Opening soon", "opening"));

  // date used for calendar links and interest: fixed for concerts/lectures, chosen for exhibitions
  const isExh = e.category === "exhibitions";
  const minD = isExh ? [e.start, today].filter(Boolean).sort().pop() : e.start;
  let chosen = isExh ? (day && day >= minD ? day : minD) : e.start;
  const cal = $(".cal", el);
  const refreshCal = () => {
    $(".gcal", el).href = googleUrl(e, chosen);
    $(".ics", el).onclick = (ev) => { ev.preventDefault(); downloadIcs(e, chosen); };
  };

  // people interested
  const people = $(".people", el);
  const ppl = peopleFor(e.id).sort((a, b) => a.date.localeCompare(b.date));
  if (ppl.length) {
    const byDate = new Map();
    ppl.forEach((p) => { if (!byDate.has(p.date)) byDate.set(p.date, []); byDate.get(p.date).push(p); });
    for (const [d, ps] of byDate) {
      const line = document.createElement("div");
      line.className = "pline";
      const strong = document.createElement("strong");
      strong.textContent = isExh ? fmtDay(d) + ": " : "";
      line.append(strong, document.createTextNode(ps.map((p) => p.mine ? "you" : p.name).join(", ") + " interested"));
      people.append(line);
    }
  }

  const box = $(".interest", el);
  if (S.api) {
    if (isExh) {
      const inp = document.createElement("input");
      inp.type = "date"; inp.value = chosen; inp.min = minD; if (e.end) inp.max = e.end;
      inp.setAttribute("aria-label", "Date you'd go");
      box.append(inp);
      inp.addEventListener("change", () => { if (inp.value) { chosen = inp.value; refreshCal(); setBtn(); } });
    }
    const btn = document.createElement("button");
    btn.className = "go";
    const setBtn = () => {
      const mine = S.interests.some((i) => i.event_id === e.id && i.date === chosen && i.mine);
      btn.textContent = mine ? "✓ I'm interested" : "I'm interested";
      btn.classList.toggle("on", mine);
      btn.onclick = () => toggleInterest(e, chosen, !mine);
    };
    setBtn();
    box.append(btn);
  }
  refreshCal();
  return el;
}
function badge(t, cls) { const b = document.createElement("span"); b.className = "badge " + cls; b.textContent = t; return b; }

/* ------------------------------------------------------------------ calendar view */
function renderCalendar(list) {
  const wrap = document.createElement("div");
  const today = todayISO();
  if (!S.month) S.month = today.slice(0, 7);
  const first = parseISO(S.month + "-01");
  const head = document.createElement("div"); head.className = "calhead";
  const prev = document.createElement("button"); prev.textContent = "‹"; prev.setAttribute("aria-label", "Previous month");
  const next = document.createElement("button"); next.textContent = "›"; next.setAttribute("aria-label", "Next month");
  const title = document.createElement("h2"); title.textContent = first.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const shift = (n) => { const d = new Date(first); d.setMonth(d.getMonth() + n); S.month = isoDate(d).slice(0, 7); render(); };
  prev.onclick = () => shift(-1); next.onclick = () => shift(1);
  head.append(prev, title, next);
  wrap.append(head);

  const grid = document.createElement("div"); grid.className = "calgrid";
  ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d) => { const h = document.createElement("div"); h.className = "dow"; h.textContent = d; grid.append(h); });
  const offset = (first.getDay() + 6) % 7;
  const start = isoDate(new Date(first.getFullYear(), first.getMonth(), 1 - offset));
  const isExh = S.tab === "exhibitions";
  const ids = new Set(list.map((e) => e.id));
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i);
    const cell = document.createElement("button");
    cell.className = "day" + (d.slice(0, 7) !== S.month ? " other" : "") + (d === today ? " today" : "") + (d === S.selDay ? " sel" : "") + (d < today ? " past" : "");
    const num = document.createElement("span"); num.className = "num"; num.textContent = parseISO(d).getDate(); cell.append(num);
    const going = S.interests.filter((p) => p.date === d && ids.has(p.event_id)).length;
    if (isExh) {
      const opens = list.filter((e) => e.start === d), closes = list.filter((e) => e.end === d);
      opens.slice(0, 2).forEach((e) => cell.append(chip("▸ " + e.title, "open")));
      closes.slice(0, 2).forEach((e) => cell.append(chip("◂ " + e.title, "close")));
      const more = opens.length + closes.length - Math.min(2, opens.length) - Math.min(2, closes.length);
      if (more > 0) cell.append(chip(`+${more} more`, "more"));
    } else {
      const evs = list.filter((e) => e.start === d);
      evs.slice(0, 3).forEach((e) => cell.append(chip((e.time ? e.time + " " : "") + e.title)));
      if (evs.length > 3) cell.append(chip(`+${evs.length - 3} more`, "more"));
    }
    const nAll = isExh ? list.filter((e) => e.start === d || e.end === d).length : list.filter((e) => e.start === d).length;
    if (nAll) { const c = document.createElement("span"); c.className = "cnt"; c.textContent = nAll; cell.append(c); }
    if (going) { const g = document.createElement("span"); g.className = "going"; g.textContent = `👥 ${going}`; g.title = `${going} interested`; cell.append(g); }
    cell.onclick = () => { S.selDay = S.selDay === d ? null : d; render(); };
    grid.append(cell);
  }
  wrap.append(grid);
  if (isExh) { const n = document.createElement("p"); n.className = "muted small"; n.textContent = "▸ opens  ◂ closes. Click a day to see everything on that day."; wrap.append(n); }

  if (S.selDay) {
    const d = S.selDay;
    const items = isExh
      ? list.filter((e) => (!e.start || e.start <= d) && (!e.end || e.end >= d))
          .sort((a, b) => peopleFor(b.id, d).length - peopleFor(a.id, d).length || (a.end || "9").localeCompare(b.end || "9"))
      : list.filter((e) => e.start === d).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
    wrap.append(section(`${fmtDay(d, { weekday: "long", year: "numeric" })} (${items.length})`, items, { day: d }));
  }
  return wrap;
}
function chip(t, cls = "") { const c = document.createElement("span"); c.className = "chip " + cls; c.textContent = t; return c; }

/* ------------------------------------------------------------------ add to calendar */
const DURATION_MIN = { concerts: 120, lectures: 60 };

// Convert a London wall-clock time to a UTC Date (handles GMT/BST).
function londonToUTC(date, time) {
  const [y, m, d] = date.split("-").map(Number), [hh, mm] = time.split(":").map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
    const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
    guess += Date.UTC(y, m - 1, d, hh, mm) - shown;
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
function calDetails(e) {
  return [e.description, e.url].filter(Boolean).join("\n\n");
}
function googleUrl(e, date) {
  const t = calTimes(e, date);
  const p = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${t.s}/${t.e}`, details: calDetails(e), location: e.venue + ", London", ctz: "Europe/London" });
  return "https://calendar.google.com/calendar/render?" + p.toString();
}
function icsEscape(s) { return String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1"); }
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
  if (["exhibitions", "lectures", "concerts"].includes(p.get("tab"))) S.tab = p.get("tab");
  if (["list", "calendar"].includes(p.get("view"))) S.view = p.get("view");
  if (/^\d{4}-\d\d$/.test(p.get("m") || "")) S.month = p.get("m");
}

/* ------------------------------------------------------------------ wiring */
document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { S.tab = b.dataset.tab; S.selDay = null; fillVenues(); render(); }));
document.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => { S.view = b.dataset.view; render(); }));
$("#q").addEventListener("input", (e) => { S.q = e.target.value; render(); });
$("#venue").addEventListener("change", (e) => { S.venue = e.target.value; render(); });
$("#onlynew").addEventListener("change", (e) => { S.onlyNew = e.target.checked; render(); });
$("#onlygoing").addEventListener("change", (e) => { S.onlyGoing = e.target.checked; render(); });
$("#myname").addEventListener("change", async (e) => {
  const r = await fetch("api/me", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: e.target.value }) });
  if (r.ok) { await loadState(); render(); alertBar("Name saved"); } else alertBar("Couldn't save name");
});
load();

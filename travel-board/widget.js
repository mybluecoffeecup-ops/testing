// Travel Board: upcoming trips from Google Calendar on a split-flap departure board.
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const draw = (d, w, h, paint) => Path({ d, width: w, height: h, ...paint });
const DAY = 86400000, HOUR = 3600000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const daysUntil = (when, now, zone) => dayOf(when, zone) - dayOf(now, zone);
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });
const flap = (c, w, h, size, face, ink, seam) => { const s = Math.max(1, h * 0.02) / h, n = Math.min(0.06, 3 / w), r = (a, b, e, f) => [["M", a, b], ["L", e, b], ["L", e, f], ["L", a, f], ["Z"]];
  return ZStack({ width: w, height: h }, RoundedRectangle({ radius: Math.min(8, w * 0.14), fill: face, width: w, height: h }), draw([...r(0, 0.5 - s / 2, 1, 0.5 + s / 2), ...r(0, 0.5 - s * 2.5, n, 0.5 + s * 2.5), ...r(1 - n, 0.5 - s * 2.5, 1, 0.5 + s * 2.5)], w, h, { fill: seam, opacity: h < 50 ? 0.6 : 1 }), Text(String(c), { font: size, weight: "bold", design: "monospaced", color: ink, lineLimit: 1, fixedSize: true })); };
const flaps = (text, w, h, size, face, ink, seam, gap = 4) => HStack({ spacing: gap }, String(text).toUpperCase().split("").map(c => flap(c, w, h, size, face, ink, seam)));

const BOARD = "#0E0F11", FACE = "#22242A", INK = "#F4F4F4", GRAY = "#F4F4F4B3", AMBER = "#FFB627";
const LEFT = { maxWidth: "infinity", frameAlign: "leading" }, MONO = { design: "monospaced" };
const root = { containerBackground: { linear: [BOARD, BOARD] }, tint: AMBER, color: INK, lineGap: 3, padding: 4, ...FULL };
const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });
const gray = (s, font = 13, o = {}) => t(s, font, "regular", { color: GRAY, ...o });
const LINK = "https://www.google.com/";
const ICONS = { hotel: "bed", train: "train", trip: "suitcase", flight: "airplane" };
const NAMES = { hotel: "Hotel", train: "Train", trip: "Trip", flight: "Flight" };

const pad = n => String(n).padStart(2, "0");
const localIso = (ms, zone) => { const p = {}; for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", hourCycle: "h23" }).formatToParts(new Date(ms))) p[type] = +value; return p.year + "-" + pad(p.month) + "-" + pad(p.day) + "T" + pad(p.hour % 24) + ":00:00"; };
const when = x => { if (!x) return NaN; if (x.dateTime) return Date.parse(x.dateTime); if (x.date) { const [y, m, d] = x.date.split("-").map(Number); return new Date(y, m - 1, d).getTime(); } return NaN; };
const TRAVEL = /\b(flight|fly|flying|airport|airlines?|airways|hotel|hostel|resort|motel|airbnb|check-?in|train|rail|ferry|cruise|trip|travel|vacation|holiday)\b|\([A-Z]{3}\)/i;
const FLIGHTNO = /\b([A-Z][A-Z0-9]|[A-Z0-9][A-Z]) ?(\d{1,4})\b/;

function parse(ev) {
  const title = String(ev.summary ?? "").trim(), loc = String(ev.location ?? ""), text = title + " " + loc;
  if (!title || ev.status === "cancelled") return null;
  if (ev.eventType && String(ev.eventType).toLowerCase() !== "default") return null;
  const no = title.match(FLIGHTNO);
  if (!TRAVEL.test(text) && !no) return null;
  const codes = [...loc.matchAll(/\(([A-Z]{3})\)/g)].map(m => m[1]);
  const k = /flight|airport|airlines?|airways|\([A-Z]{3}\)/i.test(text) || no ? "flight" : /hotel|hostel|resort|motel|airbnb|check-?in/i.test(text) ? "hotel" : /train|rail/i.test(text) ? "train" : "trip";
  const s = when(ev.start), e = when(ev.end);
  if (isNaN(s)) return null;
  let dest = title;
  const to = title.match(/\bto ([^(,]+)/i);
  if (to) dest = to[1];
  else if (k === "hotel" && title.includes(",")) dest = title.split(",").pop();
  dest = dest.replace(/\([^)]*\)/g, "").trim() || title;
  const link = typeof ev.htmlLink === "string" && ev.htmlLink.startsWith(LINK) ? ev.htmlLink : null;
  return { id: String(ev.id ?? s), k, dest: dest.slice(0, 40), no: no && k === "flight" ? no[1] + " " + no[2] : null, from: codes.length > 1 ? codes[0] : null, to: codes.length ? codes[codes.length - 1] : null,
    s, e: isNaN(e) ? s + HOUR : e, z: ev.start?.timeZone ?? null, allDay: !ev.start?.dateTime, link };
}

const upcoming = ctx => (ctx.state.items ?? []).filter(it => it.e > ctx.now).sort((a, b) => a.s - b.s);
const zoneOf = (it, ctx) => it.z || ctx.timeZone;
const hm = (ctx, it, ms = it.s) => formatOf(ctx.locale, { hour: "numeric", minute: "2-digit", hour12: ctx.units.hours === 12, timeZone: zoneOf(it, ctx) }).format(new Date(ms));
const dmy = (ctx, it, ms = it.s) => formatOf(ctx.locale, { day: "numeric", month: "short", timeZone: zoneOf(it, ctx) }).format(new Date(ms));
const status = (ctx, it) => {
  if (ctx.now >= it.s) return it.k === "flight" ? "DEPARTED" : it.k === "hotel" ? "STAYING" : "NOW";
  const n = daysUntil(it.s, ctx.now, ctx.timeZone);
  return n <= 0 ? "TODAY" : n === 1 ? "TOMORROW" : "IN " + n + " DAYS";
};
const meta = (ctx, it) => (it.k === "flight" ? (it.no ? it.no + " · " : "") : it.k === "hotel" ? "Check-in " : "") + dmy(ctx, it) + (it.allDay ? "" : " " + hm(ctx, it));

const iconTile = (it, w, h) => ZStack({ width: w, height: h }, RoundedRectangle({ radius: 6, fill: FACE, width: w, height: h }),
  Rectangle({ fill: BOARD, opacity: 0.6, width: w, height: 1 }), Icon(ICONS[it.k], { font: 17, style: "fill", color: AMBER, label: NAMES[it.k] }));
const tiles = (it, w, h, size, gap) => it.k === "flight" && it.to ? flaps(it.to, w, h, size, FACE, INK, BOARD, gap) : iconTile(it, w * 3 + gap * 2, h);
const wrap = (it, node) => it.link ? Link(it.link, node) : node;

const row = (ctx, it, h) => wrap(it, HStack({ spacing: 12, height: h, ...LEFT },
  tiles(it, 20, 28, 13, 3),
  VStack({ align: "leading", spacing: 4, ...LEFT },
    HStack({ spacing: 8 }, t(it.dest.toUpperCase(), 13, "bold", { ...MONO, ...LEFT }), t(status(ctx, it), 13, "bold", { ...MONO, color: AMBER, fixedSize: true })),
    gray(meta(ctx, it), 13, { ...MONO, ...LEFT }))));

const smallRow = (ctx, it, h) => {
  const n = daysUntil(it.s, ctx.now, ctx.timeZone), soon = ctx.now >= it.s ? (it.k === "hotel" ? "Staying" : "Now") : n <= 0 ? "Today" : n === 1 ? "Tmrw" : "in " + n + "d";
  return wrap(it, VStack({ align: "leading", spacing: 4, height: h, ...LEFT },
    t(it.dest.toUpperCase(), 13, "bold", { ...MONO, ...LEFT }),
    t((it.no || (it.k === "hotel" ? "Check-in" : NAMES[it.k])) + " · " + soon, 13, "bold", { color: AMBER, ...LEFT })));
};

const refreshBtn = Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: GRAY, width: 32, height: 32, frameAlign: "trailing" }));
const header = (title, font = 15) => Header({ height: 32, padding: { trailing: 32 } }, t(title, font, "semibold", { ...MONO, color: AMBER, ...LEFT }));

const empty = (ctx, big) => VStack({ align: "leading", spacing: 8, ...FULL, frameAlign: "topLeading" },
  flaps(ctx.state.items ? "---" : "   ", big ? 36 : 30, big ? 44 : 38, 28, FACE, GRAY, BOARD, 4),
  t(ctx.state.items ? "No trips yet" : "Loading trips", 15, "bold"),
  gray("Flights & stays", 13));

const hero = (ctx, it, btn = true) => {
  const word = it.dest.length <= 9 ? it.dest : it.to || it.dest.slice(0, 9), n = word.length, w = Math.min(32, Math.floor((ctx.width - 40 - (n - 1) * 4) / n));
  const live = ctx.now < it.s && it.s - ctx.now < DAY;
  return VStack({ align: "leading", spacing: 6, ...LEFT },
    HStack({ spacing: 8, height: 32 }, gray("Next departure", 15, LEFT), btn ? refreshBtn : null),
    flaps(word, w, 44, 28, FACE, INK, BOARD, 4),
    gray([it.no, it.from && it.to ? it.from + " → " + it.to : null, it.k === "hotel" ? "Check-in" : null].filter(Boolean).join(" · ") || NAMES[it.k], 15, LEFT),
    gray(dmy(ctx, it) + (it.allDay ? "" : ", " + hm(ctx, it) + " local"), 15, LEFT),
    live ? HStack({ spacing: 6 }, t("Leaves in", 17, "bold", { color: AMBER, fixedSize: true }), Text({ date: it.s, style: "timer" }, { font: 17, weight: "bold", color: AMBER, monospacedDigit: true, accentable: true }))
      : t(status(ctx, it).replace(/^IN /, "In ").replace(" DAYS", " days").replace("TOMORROW", "Tomorrow").replace("DEPARTED", "Departed").replace("STAYING", "Staying now").replace("NOW", "Now"), 17, "bold", { color: AMBER, accentable: true, ...LEFT }));
};

const month = (ctx, list, cols, weeks, w) => {
  const today = dayOf(ctx.now, ctx.timeZone), busy = new Set(), n = weeks * 7;
  for (const it of list) for (let d = dayOf(it.s, ctx.timeZone); d <= dayOf(it.e - 1, ctx.timeZone) && d < today + n; d++) busy.add(d);
  return VStack({ align: "leading", spacing: 6, ...LEFT }, gray("Travel days, next " + weeks + " weeks", 13),
    Dots({ data: Array.from({ length: n }, (_, i) => busy.has(today + i) ? 1 : 0), columns: cols, gap: 0.3, shape: "rounded", color: AMBER, empty: "#F4F4F42E", today: 0, width: w, height: Math.floor(w / cols * n / cols) }));
};

const laterList = (ctx, rest, h, room = 0) => rest.length
  ? List({ id: "later", spacing: 0 }, Header({ height: 32, padding: { trailing: room } }, t("Later", 15, "semibold", { ...MONO, color: AMBER, ...LEFT })), rest.map(it => row(ctx, it, h)))
  : VStack({ ...FULL, frameAlign: "topLeading", spacing: 4 }, t("Later", 15, "semibold", { ...MONO, color: AMBER }), gray("Nothing else planned yet", 13));

widget = {
  layout: 2,
  initialState: { items: null, at: 0 },
  refreshMinutes: 60,
  leftOut: { small: ["refresh"] },
  async load(ctx) {
    const zone = ctx.timeZone, r = await connector.call("list_events", { startTime: localIso(ctx.now - DAY, zone), endTime: localIso(ctx.now + 120 * DAY, zone), orderBy: "startTime", pageSize: 100 });
    const d = r.data;
    if (!d || typeof d !== "object") throw new Error("Calendar gave no list");
    let events;
    if (d.timeZone && d.events === undefined && !d.nextPageToken) events = [];
    else if (Array.isArray(d.events)) events = d.events;
    else throw new Error("Calendar list has another shape");
    const seen = new Set();
    ctx.state.items = events.map(parse).filter(it => it && it.e > ctx.now && !seen.has(it.id) && seen.add(it.id)).slice(0, 16);
    ctx.state.at = ctx.now;
  },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  timeline(ctx) {
    const at = [];
    for (const it of upcoming(ctx)) at.push(it.s - DAY, it.s, it.e);
    return [...midnights(ctx.now), ...at.filter(x => x > ctx.now && x < ctx.now + 3 * DAY).map(x => ({ at: x, state: {} }))].sort((a, b) => a.at - b.at).slice(0, 30);
  },
  relevantNow(ctx) { return upcoming(ctx).some(it => ctx.now >= it.s - 3 * HOUR && ctx.now < (it.k === "flight" ? it.e : it.s + HOUR)); },
  render(ctx) {
    const f = ctx.family, list = upcoming(ctx);
    if (f === "small") return VStack(root, list.length ? List({ id: "board", spacing: 0 }, Header({ height: 32 }, t("Departs", 15, "semibold", { ...MONO, color: AMBER, ...LEFT })), list.map(it => smallRow(ctx, it, 44))) : empty(ctx, false));
    if (f === "medium") return VStack(root, list.length ? ZStack({ align: "topTrailing", ...FULL }, List({ id: "board", spacing: 0 }, header("Departures"), list.map(it => row(ctx, it, 45))), refreshBtn) : ZStack({ align: "topTrailing", ...FULL }, empty(ctx, false), refreshBtn));
    if (!list.length) return VStack(root, ZStack({ align: "topTrailing", ...FULL }, empty(ctx, true), refreshBtn));
    const [next, ...rest] = list;
    if (f === "extraWide") return HStack({ ...root, align: "top", spacing: 32 }, VStack({ spacing: 16, ...FULL, frameAlign: "topLeading" }, hero(ctx, next, false), month(ctx, list, 14, 8, Math.floor((ctx.width - 72) / 2))), ZStack({ align: "topTrailing", ...FULL }, laterList(ctx, rest, 52, 32), refreshBtn));
    if (f === "extraLarge") return VStack({ ...root, spacing: 16 }, hero(ctx, next), month(ctx, list, 7, 4, ctx.width - 40), laterList(ctx, rest, Math.floor((ctx.height - 40 - 382 - 32) / 2)));
    return VStack({ ...root, spacing: 16 }, hero(ctx, next), laterList(ctx, rest, 48));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const it = upcoming(ctx)[0], n = it ? daysUntil(it.s, ctx.now, ctx.timeZone) : null;
      return VStack({ spacing: 0 }, Icon("airplane", { font: 17, style: "fill", label: "Next trip" }), Text(it ? (ctx.now >= it.s ? "Now" : n <= 0 ? "Today" : n + "d") : "—", { font: 15, weight: "semibold", lineLimit: 1, minScale: 0.6 })); },
    rectangular: ctx => { const it = upcoming(ctx)[0];
      return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" }, Text("Next departure", { font: 15, weight: "semibold", lineLimit: 1 }),
        Text(it ? it.dest : "No trips ahead", { font: 15, lineLimit: 1 }), Text(it ? dmy(ctx, it) + (it.allDay ? "" : " " + hm(ctx, it)) : "", { font: 15, lineLimit: 1, color: "secondary" })); },
    inline: ctx => { const it = upcoming(ctx)[0], n = it ? daysUntil(it.s, ctx.now, ctx.timeZone) : 0;
      return Text(it ? (it.dest.slice(0, 12) + (ctx.now >= it.s ? " now" : n <= 0 ? " today" : n === 1 ? " tomorrow" : " in " + n + "d")) : "No trips ahead", { lineLimit: 1 }); },
  },
};

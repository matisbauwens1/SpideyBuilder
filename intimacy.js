import { add, days, monday, weekday } from "./model.js";

// Records are [Brussels date, activity ID, position, own count, partner count, local time].
// IDs 0–2 are already stored in existing vaults. Never reinterpret old oral entries.
export const activities = [
  "Partnered sex",
  "Oral · unspecified",
  "Masturbation",
  "Giving blowjob",
  "Receiving blowjob",
];
export const positions = ["Bottom", "Top", "Vers"];
export const clock = (instant = new Date()) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Brussels",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).format(instant);
export function validEntry(e) {
  if (!Array.isArray(e) || ![5, 6].includes(e.length)) return false;
  const [date, kind, pos, mine, theirs, time] = e;
  return (
    typeof date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    add(date, 0) === date &&
    Number.isInteger(kind) &&
    !!activities[kind] &&
    ["", ...positions].includes(pos) &&
    [mine, theirs].every((x) => Number.isSafeInteger(x) && x >= 0) &&
    (time == null ||
      time === "" ||
      (typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time))) &&
    (kind !== 2 || (!pos && theirs === 0 && (mine === 1 || e.length === 5)))
  );
}
// Legacy oral entries without a direction keep both previously recorded counts.
export function entryFields(kind) {
  return {
    position: kind === 0,
    mine: kind !== 2 && kind !== 3,
    partner: kind !== 2 && kind !== 4,
  };
}
export function makeEntry(date, kind, pos, mine, theirs, time) {
  const fields = entryFields(kind);
  const e = [
    date,
    kind,
    fields.position ? pos : "",
    kind === 2 ? 1 : fields.mine ? mine : 0,
    fields.partner ? theirs : 0,
    time,
  ];
  if (!validEntry(e)) throw Error("Check the date, time and counts.");
  return e;
}
export const newest = (a, b) =>
  b[0].localeCompare(a[0]) || (b[5] || "").localeCompare(a[5] || "");
export function shiftMonth(date, n) {
  const d = new Date(date.slice(0, 7) + "-01");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
export function periodBounds(mode, anchor) {
  if (mode === "Week") return [monday(anchor), add(monday(anchor), 6)];
  if (mode === "Month")
    return [anchor.slice(0, 7) + "-01", add(shiftMonth(anchor, 1), -1)];
  if (mode === "Year")
    return [anchor.slice(0, 4) + "-01-01", anchor.slice(0, 4) + "-12-31"];
  return ["0001-01-01", "9999-12-31"];
}
export function summarize(records, mode, anchor) {
  const [first, last] = periodBounds(mode, anchor);
  const list = records
    .filter((e) => e[0] >= first && e[0] <= last)
    .sort(newest);
  const partnered = list.filter((e) => e[1] !== 2),
    solo = list.filter((e) => e[1] === 2);
  const sum = (rows, i) => rows.reduce((a, e) => a + e[i], 0);
  const ownEntries = partnered.filter((e) => entryFields(e[1]).mine);
  const partnerEntries = partnered.filter((e) => entryFields(e[1]).partner);
  const mine = sum(ownEntries, 3),
    theirs = sum(partnerEntries, 4),
    alone = sum(solo, 3);
  const counts = activities.map(
    (_, k) => list.filter((e) => e[1] === k).length,
  );
  const dist = positions.map(
    (p) =>
      partnered.filter((e) => entryFields(e[1]).position && e[2] === p).length,
  );
  const known = dist.reduce((a, b) => a + b, 0);
  const avg = (total, n) => (n ? Number((total / n).toFixed(2)) : null);
  return {
    first,
    last,
    list,
    counts,
    dist,
    known,
    partnered: partnered.length,
    solo: solo.length,
    mine,
    theirs,
    alone,
    avgMine: avg(mine, ownEntries.length),
    avgPartner: avg(theirs, partnerEntries.length),
    avgSolo: avg(alone, solo.length),
  };
}
export function frequency(stats, mode) {
  const { first, last, list } = stats;
  const buckets = [];
  function push(start, end, label) {
    buckets.push({ start, end, label, partnered: 0, solo: 0 });
  }
  if (mode === "Week")
    days(first, 7).forEach((date, i) =>
      push(date, date, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i]),
    );
  else if (mode === "Month") {
    for (let d = first; d <= last;) {
      const sun = add(d, 6 - weekday(d)),
        end = sun < last ? sun : last;
      push(d, end, d === end ? d.slice(-2) : d.slice(-2) + "–" + end.slice(-2));
      d = add(end, 1);
    }
  } else {
    const year = mode === "Year";
    const oldest = list.at(-1)?.[0].slice(0, 4),
      latest = list[0]?.[0].slice(0, 4);
    if (year || oldest === latest) {
      const jan = year ? first : (oldest || "2000") + "-01-01";
      for (let i = 0; i < 12; i++) {
        const d = shiftMonth(jan, i);
        push(
          d,
          add(shiftMonth(d, 1), -1),
          new Date(d).toLocaleDateString("en-GB", {
            timeZone: "UTC",
            month: "short",
          }),
        );
      }
    } else {
      for (let y = +oldest; y <= +latest; y++)
        push(y + "-01-01", y + "-12-31", String(y));
    }
  }
  for (const e of list) {
    const b = buckets.find((b) => e[0] >= b.start && e[0] <= b.end);
    if (b) b[e[1] === 2 ? "solo" : "partnered"]++;
  }
  return buckets;
}

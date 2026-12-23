const tz = "Europe/Brussels";
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: tz }).format(new Date());
export const hour = () =>
  Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  );
export const add = (date, n) =>
  new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
export const weekday = (d) => (new Date(d).getUTCDay() + 6) % 7;
export const monday = (d) => add(d, -weekday(d));
export const days = (d, n) => Array.from({ length: n }, (_, i) => add(d, i));
export function initial() {
  const names = [
    "Wake by 05:00",
    "Morning vitamins",
    "Morning skincare",
    "Shower",
    "Gym",
    "Watch rings",
    "Steps",
    "Diet followed",
    "Reading",
    "Night skincare",
    "Bed by 21:00",
    "Sleep duration",
  ];
  const cats = ["Morning", "Fitness", "Nutrition", "Development", "Recovery"];
  return {
    version: 1,
    habits: names.map((name, i) => ({
      name,
      id: "h" + i,
      cat: cats[[0, 0, 0, 0, 1, 1, 1, 2, 3, 4, 4, 4][i]],
      kind:
        {
          0: "Time",
          4: "Weekly",
          6: "Number",
          8: "Number",
          10: "Time",
          11: "Hours",
        }[i] || "Check",
      target: { 0: "05:00", 4: 5, 6: 10000, 8: 2, 10: "21:00", 11: 8 }[i] || 1,
      unit: { 6: "steps", 8: "chapters", 11: "h" }[i] || "",
      start: today(),
      days: "0123456",
    })),
    logs: {},
    metrics: [
      "Weight",
      "Waist",
      "Narrow waist",
      "Chest",
      "Hips",
      "Left relaxed arm",
      "Right relaxed arm",
      "Left flexed arm",
      "Right flexed arm",
      "Left thigh",
      "Right thigh",
    ],
    measure: {},
    checks: [],
    photos: [],
    goals: [],
    hidden: [],
    collapse: true,
    light: false,
  };
}
export const val = (d, h, date) => d.logs[date]?.[h.id];
export const skip = (x) => x === "Rest" || x === "Skip";
export const due = (h, date) =>
  date >= h.start && (!h.end || date < h.end) && h.days.includes(weekday(date));
export function hit(d, h, date) {
  const x = val(d, h, date);
  return (
    x != null &&
    !skip(x) &&
    (h.kind === "Time"
      ? x <= h.target
      : h.kind === "Weekly"
        ? x >= 1
        : x >= h.target)
  );
}
export function score(d, dates, subset = d.habits) {
  let n = 0,
    total = 0;
  for (const date of dates)
    for (const h of subset) {
      if (h.kind === "Weekly" || !due(h, date) || skip(val(d, h, date)))
        continue;
      total++;
      if (hit(d, h, date)) n++;
    }
  return { n, total, pct: total ? Math.round((100 * n) / total) : null };
}
export const sessions = (d, h, date) =>
  days(monday(date), 7).filter((x) => hit(d, h, x)).length;

// Sleep is logged against the morning the user wakes up in Brussels.
export function habitGoals(data, date = today()) {
  return data.habits
    .filter(
      (h) => !h.end && (h.kind === "Weekly" || h.id === "h8" || h.id === "h11"),
    )
    .map((h) => {
      const weekly = h.kind === "Weekly",
        night = h.id === "h11";
      return {
        title: h.name,
        target: h.target,
        linked: true,
        now: weekly ? sessions(data, h, date) : Number(val(data, h, date)) || 0,
        period: weekly
          ? "per week · Mon–Sun"
          : night
            ? "per night · last night"
            : "per day · today",
        unit: weekly
          ? h.target === 1
            ? "visit"
            : "visits"
          : h.unit === "h"
            ? "hours"
            : h.unit,
      };
    });
}
export function validDeadline(date) {
  return (
    date == null ||
    date === "" ||
    (typeof date === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      Number.isFinite(Date.parse(date)) &&
      add(date, 0) === date)
  );
}
export function deadlineLabel(g, date = today()) {
  if (!g.deadline || !validDeadline(g.deadline)) return "";
  const formatted = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(g.deadline));
  if (g.now >= g.target) return "Deadline · " + formatted;
  if (g.deadline === date) return "Due today";
  if (g.deadline < date) return "Overdue · " + formatted;
  return "Due " + formatted;
}

// Start the history of active habits today. Keep future schedules and archives.
export function freshHealth(current, date = today()) {
  const clean = initial();
  clean.habits = current.habits.map((h) => ({
    ...h,
    start: h.start > date ? h.start : date,
    ...(h.end ? { end: date } : {}),
  }));
  clean.goals = current.goals.map((g) => ({ ...g, now: 0 }));
  clean.metrics = [...current.metrics];
  clean.hidden = [...current.hidden];
  clean.collapse = current.collapse;
  clean.light = current.light;
  return clean;
}
export function recordVerification(preferences, kind, health, date = today()) {
  const verified = (preferences.verified ??= {});
  verified[kind] = date;
  if (kind === "all")
    preferences.includesSunday =
      weekday(date) === 6 && health.checks.includes(date);
}
export function sundayReminder(
  health,
  preferences,
  date = today(),
  time = hour(),
) {
  if (weekday(date) !== 6) return false;
  const checked = health.checks.includes(date);
  if (!checked && time < 9) return false;
  return (
    preferences.verified?.all !== date ||
    (checked && !preferences.includesSunday)
  );
}

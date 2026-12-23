import { add, days, monday, today, score, due, hit, val } from "./model.js";

// Use the same weekdays for both periods, even while the week is in progress.
export function weeklyInsights(data, selected, asOf = today()) {
  const period = days(monday(selected), 7).filter((day) => day <= asOf);
  const previous = period.map((day) => add(day, -7));
  const current = score(data, period),
    prior = score(data, previous);
  const delta = current.total && prior.total ? current.pct - prior.pct : null;
  const daily = period.map((day) => score(data, [day])).filter((s) => s.total);
  const perfect = daily.filter((s) => s.n === s.total).length;
  const rankings = data.habits
    .filter((h) => h.kind !== "Weekly")
    .map((h) => ({ name: h.name, ...score(data, period, [h]) }))
    .filter((s) => s.total);
  rankings.sort((a, b) => b.pct - a.pct);
  const tied = rankings.length > 0 && rankings[0].pct === rankings.at(-1).pct;
  const best = rankings.filter((s) => s.pct === rankings[0].pct);
  const lowest = tied
    ? []
    : rankings.filter((s) => s.pct === rankings.at(-1).pct);
  // Stable habit IDs keep renames and reordering from changing the source.
  function series(id) {
    const h = data.habits.find((h) => h.id === id);
    const values = h
      ? period.map((day) => val(data, h, day)).filter(Number.isFinite)
      : [];
    const sum = values.reduce((a, b) => a + b, 0);
    return {
      count: values.length,
      sum: values.length ? sum : null,
      average: values.length ? sum / values.length : null,
    };
  }
  const gym = data.habits.find((h) => h.id === "h4");
  const gymCount =
    gym && period.some((day) => due(gym, day) || hit(data, gym, day))
      ? period.filter((day) => hit(data, gym, day)).length
      : null;
  return {
    period,
    previous,
    current,
    prior,
    delta,
    perfect,
    eligible: daily.length,
    best,
    lowest,
    tied,
    chapters: series("h8"),
    steps: series("h6"),
    sleep: series("h11"),
    gymCount,
  };
}

import { read, photo, commit } from "./storage.js";
import { archive, recover, portableBackup } from "./archive.js";
let pendingImages = new Map();
import {
  modes,
  MANUAL,
  expired,
  trustedOrigin,
  deviceRecord,
  confirmedKey,
} from "./security.js";
import {
  activities,
  entryFields,
  positions,
  clock,
  validEntry,
  makeEntry,
  newest,
  shiftMonth,
  summarize,
  frequency,
} from "./intimacy.js";
import { weeklyInsights } from "./insights.js";
import { isAppleMobile, asPhotoFile, copyPhoto } from "./photo-copy.js";
const photoFiles = new WeakMap();
import { camera } from "./camera.js";
import { grouped, place, enableSorting } from "./reorder.js";
const $ = (s) => document.querySelector(s),
  tabs = ["Today", "Habits", "Progress", "Goals", "Review", "Intimacy"],
  icons = [
    "M3 11 12 3 21 11V21H3Z M9 21V14H15V21",
    "M3 6L5 8 9 3M12 6H21M3 16L5 18 9 13M12 16H21",
    "M3 19L10 11 14 15 21 5M15 5H21V11",
    "M12 2A10 10 0 1 0 12.01 2M12 7A5 5 0 1 0 12.01 7",
    "M4 20V12M12 20V4M20 20V8",
    "M13 6C11 6 10 8 9 10C7.5 13 3 12 2.5 16.5C2 20 5.3 22 8.5 21.3C14 20 18 15 18.5 10.5 M13 6Q15 2.5 18.5 5Q22 7 20 12L16.5 9.5L13 10L13 6Z M18.5 5Q19 3 21.5 2",
  ];
import {
  today,
  hour,
  add,
  weekday,
  monday,
  days,
  initial,
  freshHealth,
  recordVerification,
  sundayReminder,
  val,
  skip,
  due,
  hit,
  score,
  sessions,
  habitGoals,
  validDeadline,
  deadlineLabel,
} from "./model.js";
import {
  id,
  derive,
  seal,
  open as decrypt,
  decode,
  encode,
  pack,
  unpack,
} from "./vault.js";
if (window.top !== window.self || !window.isSecureContext) {
  document.body.textContent =
    "Open SpideyBuilder directly over HTTPS or in the local Mac preview.";
  throw new Error("Vault requires a secure top-level window.");
}
const app = $("#app"),
  modal = $("#modal"),
  nav = $("nav");
let page = 0,
  data,
  entries = [],
  vault,
  revs = {},
  actions = [],
  busy = false,
  focusDay = today(),
  metric = 0,
  from = "",
  to = "",
  photoPose = 0,
  last = Date.now(),
  urls = [],
  indicator;
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const button = (s, fn, c = "") =>
  `<button type="button" class="${c}" data-act="${actions.push(fn) - 1}">${s}</button>`;
const row = (a, b) => "<div class=row>" + a + b + "</div>";
const num = (id, x, step = 1) =>
  `<input required type=number min=0 step="${step}" id="${id}" value="${x}">`;
const field = (label, key, value = "", type = "text", attrs = "") =>
  `<label>${label}<input id="${key}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
const select = (key, opts, chosen) =>
  `<select id="${key}">${opts.map((x, i) => '<option value="' + i + '" ' + (i === chosen ? "selected" : "") + ">" + esc(x) + "</option>").join("")}</select>`;
const get = (k) => $("#" + k).value;
const pct = (n) => (n == null ? "—" : n + "%");
const frame = (a, b) =>
  "<div class=grid><section>" +
  a +
  "</section><section>" +
  b +
  "</section></div>";
const card = (s) => "<article>" + s + "</article>";
const heading = (s) => "<h2>" + s + "</h2>";
const toast = (s) => {
  clearTimeout(indicator);
  $("#notice").textContent = s;
  indicator = setTimeout(() => ($("#notice").textContent = ""), 6000);
};
async function run(fn) {
  if (busy || locking) return;
  busy = true;
  document.body.classList.add("busy");
  try {
    await fn();
  } catch (e) {
    if (modal.open) modal.close();
    toast(e.message || "Unable to save. Try again.");
  } finally {
    busy = false;
    document.body.classList.remove("busy");
  }
}
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-act]");
  if (btn) run(actions[btn.dataset.act]);
});
modal.addEventListener("close", () => {
  if (!modal.open)
    modal
      .querySelectorAll('input[type="password"]')
      .forEach((el) => (el.value = ""));
});
function popup(title, body, save, label = "Save", persist = true) {
  modal.innerHTML =
    "<form>" +
    row(
      heading(esc(title)),
      button("×", () => modal.close()),
    ) +
    body +
    '<button class=primary style="width:100%">' +
    label +
    "</button></form>";
  modal.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    run(async () => {
      if (persist) await change(save);
      else await save();
      modal.close();
    });
  };
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
let device = { mode: 1 },
  deviceId,
  locking = false,
  storageReady = false;
let unlocked = false;
const channel =
  typeof BroadcastChannel === "function"
    ? new BroadcastChannel("sb-lock-v1")
    : null;
if (channel)
  channel.onmessage = (e) => {
    if (!deviceId || e.data?.id !== deviceId) return;
    if (e.data.lock) lock(false);
    else if (e.data.settings) location.reload();
  };
async function lock(announce = true) {
  if (locking) return;
  locking = true;
  unlocked = false;
  vault = null;
  data = null;
  entries = [];
  actions = [];
  urls.forEach((url) => URL.revokeObjectURL(url));
  urls = [];
  document
    .querySelectorAll("video")
    .forEach((v) => v.srcObject?.getTracks().forEach((t) => t.stop()));
  document.querySelectorAll("dialog").forEach((d) => {
    d.close();
    d.innerHTML = "";
  });
  document.body.replaceChildren();
  document.body.textContent = "Locking…";
  if (announce && storageReady) {
    try {
      await deviceRecord(deviceId, (d) => {
        delete d.resume;
      });
    } catch {
      if (device.mode === MANUAL && trustedOrigin(location)) {
        document.body.textContent =
          "Could not clear the remembered key. Close the app and secure this device. Do not clear storage without a backup.";
        return;
      }
    }
  }
  if (announce) channel?.postMessage({ id: deviceId, lock: true });
  location.reload();
}
function checkTime(leaving = false) {
  if (!unlocked || locking) return;
  if (expired(device.mode, last, Date.now(), leaving)) {
    lock();
    return true;
  }
}
for (const type of ["pointerdown", "keydown", "input"]) {
  document.addEventListener(
    type,
    (e) => {
      if (checkTime()) {
        e.preventDefault();
        e.stopImmediatePropagation();
      } else if (!document.hidden) last = Date.now();
    },
    true,
  );
}
setInterval(() => checkTime(), 1000);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    document.documentElement.classList.add("covered");
    checkTime(true);
  } else if (!checkTime() && !locking)
    document.documentElement.classList.remove("covered");
});
window.addEventListener("pagehide", () => {
  document.documentElement.classList.add("covered");
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted) {
    location.reload();
    return;
  }
  if (!document.hidden && !locking)
    document.documentElement.classList.remove("covered");
});
async function preferences(salt) {
  deviceId = encode(salt);
  try {
    device = await deviceRecord(deviceId);
    storageReady = true;
  } catch {
    device = { mode: 1 };
    storageReady = false;
  }
}
async function enterVault(v, remember = false) {
  if (locking) return;
  vault = v;
  try {
    await load("health");
  } catch {
    vault = null;
    throw Error("Unlock failed. Check your passphrase.");
  }
  if (
    remember &&
    storageReady &&
    trustedOrigin(location) &&
    device.mode === MANUAL
  ) {
    try {
      device = await deviceRecord(deviceId, (d) => {
        if (d.mode === MANUAL) d.resume = v.key;
      });
    } catch {
      toast("This device could not remember your unlock.");
    }
  }
  if (locking) return;
  last = Date.now();
  unlocked = true;
  $("#settings").hidden = nav.hidden = false;
  render();
  scrollTo(0, 0);
  if (document.hidden) checkTime(true);
}
function securityPanel() {
  const stable = trustedOrigin(location);
  popup(
    "Security",
    "<p>Settings apply to this browser only.</p><label>Auto-lock" +
      select("lockMode", modes, device.mode) +
      "</label>" +
      '<div id="manualWarning"><p>Anyone with access to this unlocked device can read all records. ' +
      (stable && storageReady
        ? "A usable encryption key will be kept in this browser until you select Lock now."
        : "This local session stays open until you lock it, close it or reload. Remembering access across launches requires a stable HTTPS site.") +
      "</p>" +
      (device.mode !== MANUAL
        ? field(
            "Confirm vault passphrase",
            "confirmManual",
            "",
            "password",
            'autocomplete="current-password"',
          )
        : "") +
      "</div>" +
      (!storageReady
        ? "<p>Device storage unavailable. Preferences apply only to this tab.</p>"
        : "") +
      "<p>Manual mode skips unlock prompts while remembered. Select Lock now to require verification again.</p>",
    async () => {
      const mode = +get("lockMode");
      if (mode === MANUAL && device.mode !== MANUAL) {
        await confirmedKey(get("confirmManual"), await read("health"));
      }
      if (locking || !vault) return;
      const update = (d) => {
        d.mode = mode;
        delete d.resume;
        if (mode === MANUAL && stable) d.resume = vault.key;
      };
      if (storageReady) device = await deviceRecord(deviceId, update);
      else device.mode = mode;
      last = Date.now();
      channel?.postMessage({ id: deviceId, settings: true });
      toast("Auto-lock · " + modes[mode]);
    },
    "Save security settings",
    false,
  );
  const show = () => {
    const manual = +get("lockMode") === MANUAL;
    $("#manualWarning").hidden = !manual;
    if ($("#confirmManual")) $("#confirmManual").required = manual;
  };
  $("#lockMode").onchange = show;
  show();
}
async function load(n) {
  const res = await read(n);
  const x = res.rev ? await unpack(vault, n, res.body) : [];
  revs[n] = res.rev;
  if (n === "health") data = x;
  else entries = x;
}
async function write(n, removed = []) {
  const body = await pack(vault, n, n === "health" ? data : entries);
  if (locking) throw Error("Locked");
  await commit({ [n]: { body, rev: revs[n] } }, pendingImages, removed);
  revs[n]++;
}
async function change(fn, n = page === 5 ? "intimacy" : "health") {
  const old = structuredClone(n === "health" ? data : entries);
  pendingImages = new Map();
  try {
    await fn();
    if (locking) return;
    const kept = n === "health" ? new Set(data.photos.map((p) => p.key)) : null;
    await write(
      n,
      kept ? old.photos.map((p) => p.key).filter((key) => !kept.has(key)) : [],
    );
  } catch (e) {
    if (!locking) {
      if (n === "health") data = old;
      else entries = old;
      render();
    }
    throw e;
  } finally {
    pendingImages.clear();
  }
  render();
  toast("Saved on this device");
}
async function go(i) {
  if (i === 5) await load("intimacy");
  else {
    await load("health");
    entries = [];
  }
  modal.innerHTML = "";
  page = i;
  if (i !== 5) {
    periodMode = "All time";
    selectedDay = "";
  }
  focusDay = today();
  render();
  scrollTo(0, 0);
}
async function boot() {
  const r = await read("health");
  const first = !r.rev;
  const salt = first ? undefined : decode(r.body).slice(0, 16);
  if (!first) {
    await preferences(salt);
    if (device.mode === MANUAL && trustedOrigin(location) && device.resume) {
      try {
        await enterVault({ salt, key: device.resume });
        return;
      } catch {
        device = await deviceRecord(deviceId, (d) => {
          delete d.resume;
        }).catch(() => ({ mode: 1 }));
      }
    }
  }
  app.innerHTML =
    '<form class="hero panel login"><img src="./192.png" alt=""><br><span class=badge>ON THIS DEVICE</span>' +
    heading(first ? "Create your vault" : "Unlock SpideyBuilder") +
    "<p>" +
    (first
      ? "Choose a unique passphrase. There is no password reset. To restore a backup, create a vault first and open Settings."
      : "Your encrypted records stay on this device.") +
    "</p>" +
    field(
      "Passphrase",
      "pass",
      "",
      "password",
      'required minlength="14" autocomplete="' +
        (first ? "new" : "current") +
        '-password"',
    ) +
    (first
      ? field(
          "Repeat passphrase",
          "again",
          "",
          "password",
          'required autocomplete="new-password"',
        ) + "<small>At least 14 characters</small>"
      : "") +
    "<div class=strip><button class=primary>" +
    (first ? "Create vault" : "Unlock") +
    "</button></div></form>";
  $("form").onsubmit = (e) => {
    e.preventDefault();
    run(async () => {
      if (first) navigator.storage?.persist?.().catch(() => {});
      if (first && get("pass") !== get("again"))
        throw Error("Passphrases must match.");
      const v = await derive(get("pass"), salt);
      $("#pass").value = "";
      if ($("#again")) $("#again").value = "";
      if (first) {
        vault = v;
        revs.health = 0;
        data = initial();
        await write("health");
        await preferences(v.salt);
      }
      await enterVault(v, true);
    });
  };
}
const groupDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const kinds = ["Check", "Weekly", "Number", "Hours", "Time"];
function editHabit(h) {
  const blank = !h;
  h = h || {
    id: id(),
    name: "",
    cat: "Morning",
    start: focusDay,
    kind: "Check",
    days: "0123456",
    unit: "",
    target: 1,
  };
  popup(
    blank ? "New habit" : "Edit habit",
    field("Name", "name", h.name, "text", "required maxlength=50") +
      field("Category", "cat", h.cat, "text", "required maxlength=26") +
      "<label>Tracking" +
      select("kind", kinds, kinds.indexOf(h.kind)) +
      "</label><div id=target></div>" +
      field(
        "Track from",
        "since",
        h.start,
        "date",
        'required max="' + today() + '"',
      ) +
      field("Unit (optional)", "unit", h.unit, "text", "maxlength=14") +
      "<p>Scheduled days</p>" +
      groupDays
        .map(
          (s, i) =>
            '<label style="display:inline-block"><input type=checkbox name=week value="' +
            i +
            '" ' +
            (h.days.includes(i) ? "checked" : "") +
            ">" +
            s +
            "</label>",
        )
        .join("") +
      "<p>Weekly targets count one visit per day. Editing a target recalculates past scores.</p>",
    () => {
      const schedule = Array.from(
        document.querySelectorAll("[name=week]:checked"),
        (x) => x.value,
      ).join("");
      if (!schedule) throw Error("Select at least one day.");
      const kind = kinds[get("kind")];
      const target =
        kind === "Check" ? 1 : kind === "Time" ? get("goal") : +get("goal");
      if (kind === "Weekly" && target > schedule.length)
        throw Error("Choose enough days for that target.");
      Object.assign(h, {
        start: get("since"),
        name: get("name"),
        cat: get("cat"),
        unit: get("unit"),
        kind,
        days: schedule,
        target,
      });
      if (blank) data.habits.push(h);
    },
  );
  const update = () => {
    const k = kinds[get("kind")],
      t = k === h.kind ? h.target : k === "Time" ? "09:00" : 1;
    $("#target").innerHTML =
      k === "Check"
        ? ""
        : k === "Time"
          ? field("By this time", "goal", t, "time", "required")
          : field(
              k === "Weekly" ? "Visits per week" : "Minimum",
              "goal",
              t,
              "number",
              'required min="' +
                (k === "Weekly" ? 1 : 0.01) +
                '" step="' +
                (k === "Weekly" ? 1 : "any") +
                '"',
            );
  };
  $("#kind").onchange = update;
  update();
}
function record(h, date, amount) {
  const logs = (data.logs[date] ??= {});
  if (amount == null) delete logs[h.id];
  else logs[h.id] = amount;
}
function log(h, date) {
  const current = val(data, h, date);
  if (["Check", "Weekly"].includes(h.kind))
    return change(() => record(h, date, current === 1 ? null : 1));
  const time = h.kind === "Time";
  popup(
    h.name,
    (h.id === "h11" ? "<p>Log the night on the date you woke up.</p>" : "") +
      field(
        time ? "Actual time" : esc(h.unit || h.kind),
        "amount",
        skip(current) ? "" : (current ?? ""),
        time ? "time" : "number",
        time ? "required" : "required min=0 step=any",
      ),
    () => record(h, date, time ? get("amount") : +get("amount")),
  );
}
function sortable(h, html, cls = "strip") {
  if (h.end) return '<div class="' + cls + '">' + html + "</div>";
  return (
    '<div class="' +
    cls +
    ' sortable" data-order-id="' +
    esc(h.id) +
    '" data-label="' +
    esc(h.name) +
    '" data-category="' +
    esc(h.cat) +
    '">' +
    '<button type="button" class="grip" aria-label="Move ' +
    esc(h.name) +
    '" title="Drag to reorder or tap to choose position"><svg aria-hidden="true" width="16" height="22" viewBox="0 0 16 22" fill="currentColor">' +
    [4, 11, 18]
      .map(
        (y) =>
          '<circle cx="4" cy="' +
          y +
          '" r="1.8"/><circle cx="12" cy="' +
          y +
          '" r="1.8"/>',
      )
      .join("") +
    "</svg></button>" +
    html +
    "</div>"
  );
}
function moveHabit(source, anchor, after) {
  const open = [...app.querySelectorAll("details[open] [data-order-id]")].map(
    (el) => el.dataset.category,
  );
  return change(() => {
    data.habits = place(data.habits, source, anchor, after);
  }).then(() => {
    for (const el of app.querySelectorAll("details [data-order-id]")) {
      if (open.includes(el.dataset.category) || el.dataset.orderId === source)
        el.closest("details").open = true;
    }
  });
}
function pickPosition(source) {
  const h = data.habits.find((x) => x.id === source);
  const others = grouped(data.habits.filter((x) => !x.end && x !== h));
  if (!others.length) return toast("Add another habit to reorder.");
  popup(
    "Move " + h.name,
    "<p>Moving to a different category updates this habit’s category everywhere.</p><label>Place " +
      select("side", ["Before", "After"], 0) +
      "</label><label>Habit " +
      select(
        "anchor",
        others.map((x) => x.cat + " · " + x.name),
        0,
      ) +
      "</label>",
    () => moveHabit(source, others[+get("anchor")].id, get("side") === "1"),
    "Move",
    false,
  );
}
enableSorting(
  app,
  () => !busy && !modal.open,
  (...args) => run(() => moveHabit(...args)),
  (id) => run(() => pickPosition(id)),
);
function more(h, date) {
  const update = (x) => () => {
    modal.close();
    return change(() => record(h, date, x));
  };
  const peers = data.habits.filter(
    (x) => !x.end && x.cat === h.cat && due(x, date),
  );
  const move = (by) => {
    const other = peers[peers.indexOf(h) + by];
    return !h.end && other
      ? button(by < 0 ? "Move ↑" : "Move ↓", () => {
          modal.close();
          return moveHabit(h.id, other.id, by > 0);
        })
      : "";
  };
  popup(
    h.name,
    "<div class=strip>" +
      button("Rest", update("Rest")) +
      button("Skip", update("Skip")) +
      button("Clear", update(null)) +
      "</div><div class=strip>" +
      move(-1) +
      move(1) +
      button("Edit", () => editHabit(h)) +
      "</div><p>Archive from today. Earlier entries remain in your history.</p>",
    () => {
      h.end = today();
    },
    "Archive",
  );
}
function habits(date, manage = false) {
  const active = grouped(data.habits).filter((h) => due(h, date));
  const groups = [...new Set(active.map((h) => h.cat))];
  return (
    "<div data-sort-list>" +
    groups
      .map((cat) => {
        const list = active.filter((h) => h.cat === cat),
          finished = list.filter(
            (h) => hit(data, h, date) || skip(val(data, h, date)),
          ).length;
        return (
          "<details " +
          (!data.collapse || finished < list.length ? "open" : "") +
          "><summary>" +
          esc(cat) +
          "<small>" +
          finished +
          " / " +
          list.length +
          "</small></summary>" +
          list
            .map((h) => {
              const x = val(data, h, date),
                ok = hit(data, h, date);
              const text = skip(x)
                ? x
                : h.kind === "Weekly"
                  ? sessions(data, h, date) + " / " + h.target + " week"
                  : h.kind === "Check"
                    ? ok
                      ? "Done"
                      : "Log"
                    : h.kind === "Time"
                      ? x || "Set time"
                      : (x ?? 0) + " / " + h.target + " " + h.unit;
              return sortable(
                h,
                button(
                  '<span class="tick ' +
                    (ok ? "done" : "") +
                    '">' +
                    (ok ? "✓" : "") +
                    "</span><b>" +
                    esc(h.name) +
                    "</b><small class=blue>" +
                    esc(text) +
                    "</small>",
                  () => log(h, date),
                  "row habit",
                ) + button("•••", () => more(h, date), "more"),
              );
            })
            .join("") +
          "</details>"
        );
      })
      .join("") +
    "</div>" +
    (manage
      ? card(
          "<b>Manage habits</b><p>Hold and drag the six dots to reorder. Drop in another category to move there, or tap the dots to choose a position.</p><div data-sort-list>" +
            grouped(data.habits)
              .map((h) =>
                sortable(
                  h,
                  "<p>" +
                    esc(h.name) +
                    "<br><small>" +
                    esc(h.cat) +
                    "</small></p>" +
                    (h.end
                      ? button("Restore", () => change(() => delete h.end))
                      : button("Edit", () => editHabit(h))),
                  "row manage-row",
                ),
              )
              .join("") +
            "</div>",
        )
      : "")
  );
}
function calendar() {
  const start = focusDay.slice(0, 7) + "-01";
  const dates = days(start, 31).filter(
    (d) => d.slice(0, 7) === start.slice(0, 7) && d <= today(),
  );
  const month = score(data, dates);
  return card(
    field(
      "Edit a day",
      "date",
      focusDay,
      "date",
      'max="' + today() + '" required',
    ) +
      row(heading("Month"), "<b>" + pct(month.pct) + "</b>") +
      "<div class=calendar>" +
      groupDays.map((s) => "<small>" + s + "</small>").join("") +
      "<span></span>".repeat(weekday(start)) +
      dates
        .map((date) => {
          const n = score(data, [date]).pct;
          return button(
            date.slice(-2),
            () => {
              focusDay = date;
              render();
            },
            (date === focusDay ? "selected " : "") +
              (n == null ? "rest" : n >= 75 ? "hit" : ""),
          ).replace(
            'type="button"',
            'title="' +
              pct(n) +
              '" style="background-color:' +
              (n == null
                ? "#495469"
                : "rgba(36,116,230," + (0.12 + n * 0.0088) + ")") +
              '" type="button"',
          );
        })
        .join("") +
      "</div><p>Brighter blue means more completed. Grey means no scheduled tasks. Weekly targets are scored separately.</p>",
  );
}
function bars(date) {
  const list = days(monday(date), 7).filter((d) => d <= today());
  return card(
    row(
      "<b>Week of " + list[0] + "</b>",
      "<span class=tag>" + pct(score(data, list).pct) + "</span>",
    ) +
      "<div class=bars>" +
      list
        .map(
          (d, i) =>
            '<div style="height:' +
            Math.max(2, score(data, [d]).pct || 0) +
            '%"><small>' +
            groupDays[i] +
            "</small></div>",
        )
        .join("") +
      "</div>",
  );
}
const historyFor = (i) =>
  Object.keys(data.measure)
    .filter((k) => data.measure[k][i] != null)
    .sort();
const unit = (i) => (i === 0 ? " kg" : " cm");
function chart(i = 0, choose = false) {
  const title = choose
    ? select("metric", data.metrics, i)
    : row(
        "<b>Weight</b>",
        button("+ Weight", () => measure(true), "blue"),
      );
  const dates = historyFor(i);
  if (!dates.length) return card(title + "<p>No readings yet.</p>");
  const values = dates.map((d) => data.measure[d][i]);
  const low = Math.min(...values),
    high = Math.max(...values);
  const points = values.map((v, j) => [
    values.length === 1 ? 152 : 12 + (280 * j) / (values.length - 1),
    high === low ? 54 : 94 - (80 * (v - low)) / (high - low),
  ]);
  return card(
    title +
      `
    <div class="readings">
      <div class="row">
        <div aria-live="polite" aria-atomic="true">
          <div class="big reading-value"></div>
          <small class="reading-date"></small>
        </div>
        <div class="row" ${dates.length === 1 ? "hidden" : ""}>
          <button type="button" aria-label="Previous reading">‹</button>
          <button type="button" aria-label="Next reading">›</button>
        </div>
      </div>
      <div class="plot">
        <svg viewBox="0 0 304 108" role="slider" tabindex="0" aria-label="${esc(data.metrics[i])} history" aria-valuemin="1" aria-valuemax="${dates.length}">
          <polyline fill="none" stroke="#519fff" stroke-width="3" points="${points.join(" ")}"/>
          ${points.map(([x, y], j) => `<circle cx="${x}" cy="${y}" r="3.6" data-date="${dates[j]}" data-value="${values[j]}${unit(i)}"/>`).join("")}
          <circle class="marker" r="6"/>
        </svg>
        <span class="point-label" hidden></span>
      </div>
      ${dates.length > 1 ? row("<small>" + dates[0] + "</small>", "<small>" + dates.at(-1) + "</small>") : ""}
    </div>`,
  );
}
function bindChart(root) {
  const plot = root.querySelector("svg"),
    dots = [...plot.querySelectorAll("[data-date]")],
    last = dots.length - 1;
  const marker = plot.querySelector(".marker"),
    label = root.querySelector(".point-label");
  const [prev, next] = root.querySelectorAll("button");
  let index = last;
  function show(j, inspect = true) {
    index = Math.min(last, Math.max(0, j));
    const dot = dots[index],
      { date, value } = dot.dataset;
    const x = +dot.getAttribute("cx"),
      y = +dot.getAttribute("cy");
    root.querySelector(".reading-value").textContent = value;
    root.querySelector(".reading-date").textContent =
      (index === last ? "Latest · " : "") + date;
    plot.setAttribute("aria-valuenow", index + 1);
    plot.setAttribute("aria-valuetext", date + ", " + value);
    marker.setAttribute("cx", x);
    marker.setAttribute("cy", y);
    label.hidden = !inspect;
    label.textContent = value;
    label.style.left = (100 * x) / 304 + "%";
    label.style.top = (100 * y) / 108 + "%";
    label.style.transform =
      "translate(" +
      (-100 * x) / 304 +
      "%," +
      (y < 54 ? "14px" : "calc(-100% - 14px)") +
      ")";
    prev.disabled = index === 0;
    next.disabled = index === last;
  }
  prev.onclick = () => show(index - 1);
  next.onclick = () => show(index + 1);
  plot.onkeydown = (e) => {
    const dest = {
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      Home: 0,
      End: last,
      Escape: last,
    };
    if (!Object.hasOwn(dest, e.key)) return;
    e.preventDefault();
    show(dest[e.key], e.key !== "Escape");
  };
  // Select by distance so a finger can land near a small dot.
  plot.onclick = (e) => {
    const box = plot.getBoundingClientRect();
    let best = Infinity,
      nearest = 0;
    dots.forEach((dot, j) => {
      const dx =
        e.clientX -
        box.left -
        (box.width * Number(dot.getAttribute("cx"))) / 304;
      const dy =
        e.clientY -
        box.top -
        (box.height * Number(dot.getAttribute("cy"))) / 108;
      const distance = dx * dx + dy * dy;
      if (distance < best) {
        best = distance;
        nearest = j;
      }
    });
    show(nearest);
  };
  show(last, false);
}
function measure(weight = false) {
  const list = weight ? ["Weight"] : data.metrics;
  popup(
    weight ? "Log weight" : "Measurements",
    (!weight && weekday(today()) === 6
      ? '<p class="sb-note">After saving your check-in, export and verify a full backup to include today’s measurements.</p>'
      : "") +
      field("Date", "day", today(), "date", 'required max="' + today() + '"') +
      list
        .map((s, i) =>
          field(
            esc(s) + unit(i),
            "m" + i,
            data.measure[today()]?.[i] ?? "",
            "number",
            "min=0.01 step=any " + (weight ? "required" : ""),
          ),
        )
        .join("") +
      (weight
        ? ""
        : "<label><input id=complete type=checkbox checked> Complete weekly check-in</label>"),
    () => {
      const d = get("day"),
        set = (data.measure[d] ??= {});
      list.forEach((s, i) => {
        if (get("m" + i)) set[i] = +get("m" + i);
        else delete set[i];
      });
      if (!Object.keys(set).length) delete data.measure[d];
      if (!weight) {
        data.checks = data.checks.filter((x) => x !== d);
        if ($("#complete").checked) data.checks.push(d);
      }
      from = to = "";
    },
  );
  $("#day").onchange = () => {
    list.forEach(
      (s, i) => ($("#m" + i).value = data.measure[get("day")]?.[i] ?? ""),
    );
  };
}
function compare() {
  const dates = Object.keys(data.measure).sort().reverse();
  if (!dates.length) return card("Log a measurement to compare dates.");
  if (!dates.includes(from)) from = dates[1] || dates[0];
  if (!dates.includes(to)) to = dates[0];
  const b = data.measure[to],
    a = data.measure[from];
  return card(
    heading("Compare dates") +
      row(
        select("from", dates, dates.indexOf(from)),
        select("to", dates, dates.indexOf(to)),
      ) +
      data.metrics
        .map((s, i) =>
          row(
            "<small>" + esc(s) + "</small>",
            "<p>" +
              (a[i] ?? "—") +
              " → " +
              (b[i] ?? "—") +
              (a[i] && b[i]
                ? " <b class=blue>" + signed(b[i] - a[i]) + unit(i) + "</b>"
                : "") +
              "</p>",
          ),
        )
        .join("") +
      heading("Right minus left") +
      [5, 7, 9]
        .map((i) =>
          row(
            "<p>" + esc(data.metrics[i].slice(5)) + "</p>",
            b[i] && b[i + 1] ? signed(b[i + 1] - b[i]) + " cm" : "—",
          ),
        )
        .join(""),
  );
}
const signed = (n) => (n > 0 ? "+" : "") + n.toFixed(2);
function refreshReminder() {
  const note = $("#sundayBackup");
  if (note && unlocked && !locking && data && !document.hidden)
    note.hidden = !sundayReminder(data, device);
}
setInterval(refreshReminder, 30000);
document.addEventListener("visibilitychange", refreshReminder);
function quick() {
  const d = today(),
    done = data.checks.some((x) => x >= monday(d) && x <= d);
  return (
    "<div class=strip>" +
    button("+ Weight", () => measure(true), "primary") +
    button(
      done
        ? "Check-in ✓"
        : weekday(d) === 6 && hour() >= 9
          ? "Check in now"
          : "Sun 09:00 · Check‑in",
      () => measure(),
    ) +
    "</div>" +
    ('<div class="sb-note" id="sundayBackup" ' +
      (sundayReminder(data, device, d, hour()) ? "" : "hidden") +
      "><strong>Sunday backup</strong><p>Save your check-in first, then export and verify a full backup.</p>" +
      button("Backups & export", backupPanel, "blue") +
      "</div>")
  );
}
function goalEdit(g) {
  popup(
    "Goal",
    field("Goal name", "title", g?.title, "text", "required maxlength=60") +
      field(
        "Current",
        "now",
        g?.now ?? 0,
        "number",
        "min=0 required step=any",
      ) +
      field(
        "Target",
        "target",
        g?.target ?? 1,
        "number",
        "min=0.01 required step=any",
      ) +
      field(
        "Deadline (optional)",
        "deadline",
        g?.deadline ?? "",
        "date",
        'max="9999-12-31"',
      ) +
      (g?.deadline
        ? button("Clear deadline", () => {
            $("#deadline").value = "";
          })
        : ""),
    () => {
      if (!validDeadline(get("deadline")))
        throw Error("Choose a valid date or leave the deadline blank.");
      const x = {
        deadline: get("deadline"),
        title: get("title"),
        now: +get("now"),
        target: +get("target"),
      };
      if (g) Object.assign(g, x);
      else data.goals.push(x);
    },
  );
}
function goals(manage = false) {
  const date = today();
  const linked = habitGoals(data, date);
  const n = Object.keys(data.logs).reduce((a, d) => a + score(data, [d]).n, 0);
  return (
    [...linked, ...data.goals]
      .map((g) =>
        card(
          row(
            "<b>" + esc(g.title) + "</b>",
            "<strong class=blue>" + g.now + " / " + g.target + "</strong>",
          ) +
            (g.linked
              ? '<small class="goal-period">' +
                esc([g.unit, g.period].filter(Boolean).join(" ")) +
                "</small>"
              : g.deadline
                ? '<small class="goal-period ' +
                  (g.deadline < date && g.now < g.target ? "overdue" : "") +
                  '">' +
                  esc(deadlineLabel(g, date)) +
                  "</small>"
                : "") +
            '<progress max="' +
            g.target +
            '" value="' +
            g.now +
            '"></progress><small>' +
            (g.now >= g.target
              ? "Target reached ✓"
              : Math.round((g.now / g.target) * 100) + "% complete") +
            "</small>" +
            (manage && !g.linked
              ? row(
                  button("Edit", () => goalEdit(g)),
                  button(
                    "Remove",
                    () =>
                      confirm("Remove goal?") &&
                      change(() => data.goals.splice(data.goals.indexOf(g), 1)),
                  ),
                )
              : ""),
        ),
      )
      .join("") +
    card(
      "<span class=tag>Milestones</span>" +
        heading(n + " daily completions") +
        "<small>Next milestone · " +
        ([10, 50, 100, 250, 500, 1000, 2500, 5000, 10000].find((x) => x > n) ??
          (Math.floor(n / 1000) + 1) * 1000) +
        "</small>",
    )
  );
}
function overview() {
  const date = today(),
    s = score(data, [date]),
    w = score(data, days(monday(date), weekday(date) + 1)),
    gym = data.habits.find((h) => h.kind === "Weekly" && !h.end);
  const hero =
    '<article class="hero row"><div class=ring style="--d:' +
    (s.pct || 0) +
    "%;--w:" +
    (w.pct || 0) +
    '%"><div><section><span class=big>' +
    pct(s.pct) +
    "</span><span class=tag>Today</span></section></div></div><div class=stats>" +
    row("<small>Today</small>", "<b>" + s.n + " / " + s.total + "</b>") +
    row("<small>Week</small>", "<b class=blue>" + pct(w.pct) + "</b>") +
    (gym
      ? row(
          "<small>" + esc(gym.name) + "</small>",
          "<b>" + sessions(data, gym, date) + " / " + gym.target + "</b>",
        )
      : "") +
    "</div></article>";
  return frame(
    hero + quick() + heading("Daily habits") + habits(date),
    [bars(date), chart(), heading("Goals") + goals()]
      .filter((_, i) => !data.hidden.includes(i))
      .join(""),
  );
}
function weekSummary(stats) {
  const {
    period,
    prior,
    delta,
    perfect,
    eligible,
    chapters,
    steps,
    sleep,
    gymCount,
    best,
    lowest,
    tied,
  } = stats;
  const count = (n, label) => n + " " + label + (n === 1 ? "" : "s");
  const tile = (label, value, detail) =>
    "<div><small>" +
    label +
    "</small><strong>" +
    value +
    "</strong><small>" +
    detail +
    "</small></div>";
  const mins = Math.round(sleep.average * 60);
  const totals = card(
    heading("Weekly totals & averages") +
      '<div class="week-stats">' +
      tile(
        "Chapters read",
        chapters.sum ?? "—",
        count(chapters.count, "day") + " logged",
      ) +
      tile("Gym sessions", gymCount ?? "—", "Selected week") +
      tile(
        "Average sleep",
        sleep.count
          ? Math.floor(mins / 60) +
              "h " +
              String(mins % 60).padStart(2, "0") +
              "m"
          : "—",
        count(sleep.count, "night") + " logged",
      ) +
      tile(
        "Daily steps",
        steps.count ? Math.round(steps.average).toLocaleString("en-GB") : "—",
        "Avg · " + count(steps.count, "day") + " logged",
      ) +
      "</div><p>Only recorded values count towards averages.</p>",
  );
  const change =
    delta === null
      ? "—"
      : delta === 0
        ? "No change"
        : (delta > 0 ? "+" : "−") +
          Math.abs(delta) +
          (Math.abs(delta) === 1 ? " point" : " points");
  const rank = (label, items) =>
    items.length
      ? '<div class="week-rank">' +
        row(
          "<small>" + label + "</small>",
          '<b class="blue">' + pct(items[0].pct) + "</b>",
        ) +
        "<p>" +
        items.map((x) => esc(x.name)).join(" · ") +
        "</p></div>"
      : "";
  const range =
    period.length === 1 ? "Monday" : "Mon–" + groupDays[period.length - 1];
  const summary = card(
    heading("Weekly insights") +
      '<div class="week-stats">' +
      tile(
        "Week over week",
        change,
        delta === null ? "Not enough history" : "Previous · " + pct(prior.pct),
      ) +
      tile(
        "Perfect days",
        eligible ? perfect + " / " + eligible : "—",
        "Daily habits",
      ) +
      "</div><p>" +
      range +
      " compared with the same days last week. Changes are in percentage points.</p>" +
      (!best.length
        ? "<p>No scheduled daily habits for this week.</p>"
        : tied && best.length > 1
          ? "<p>All " +
            best.length +
            " daily habits are tied at " +
            pct(best[0].pct) +
            ".</p>"
          : rank("Best performing", best) + rank("Needs attention", lowest)) +
      "<small>Daily scores exclude weekly targets, rest days and skips.</small>",
  );
  return { totals, summary };
}
function review() {
  const stats = weeklyInsights(data, focusDay),
    period = stats.period,
    date = period.at(-1);
  const { summary, totals } = weekSummary(stats);
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(date);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - i);
    const start = d.toISOString().slice(0, 10);
    const ds = days(start, 31).filter(
      (day) => day <= date && day.slice(0, 7) === start.slice(0, 7),
    );
    return row(
      "<p>" + start.slice(0, 7) + "</p>",
      "<b>" + pct(score(data, ds).pct) + "</b>",
    );
  }).join("");
  const trends = [7, 30, 90, 365]
    .map((n) =>
      row(
        "<p>Last " + n + " days</p>",
        "<b>" + pct(score(data, days(add(date, 1 - n), n)).pct) + "</b>",
      ),
    )
    .join("");
  return frame(
    field(
      "Week containing",
      "date",
      focusDay,
      "date",
      'max="' + today() + '"',
    ) +
      bars(date) +
      summary +
      totals +
      card(
        heading("Habit breakdown") +
          data.habits
            .map((h) =>
              row(
                "<p>" + esc(h.name) + "</p>",
                "<b>" +
                  (h.kind === "Weekly"
                    ? sessions(data, h, date) + " / " + h.target
                    : pct(score(data, period, [h]).pct)) +
                  "</b>",
              ),
            )
            .join(""),
      ),
    card(heading("Consistency") + trends + heading("Monthly trend") + months) +
      compare(),
  );
}
let periodMode = "All time",
  selectedDay = "";
function encounter(i, dateDefault = today()) {
  const old = entries[i];
  const [date, k, pos, n, partner, time] = old || [
    dateDefault,
    0,
    "",
    1,
    0,
    clock(),
  ];
  const choices = [0, 3, 4, 2];
  if (k === 1) choices.push(1);
  const legacySolo = k === 2 && n !== 1;
  popup(
    old ? "Edit encounter" : "New encounter",
    '<div class="row">' +
      field("Date", "day", date, "date", 'required max="' + today() + '"') +
      field(
        "Time · Brussels",
        "when",
        time || "",
        "time",
        old && !time ? "" : "required",
      ) +
      "</div>" +
      '<label>Activity<select id="kind">' +
      choices
        .map(
          (kind) =>
            '<option value="' +
            kind +
            '" ' +
            (k === kind ? "selected" : "") +
            ">" +
            activities[kind] +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      '<div id="partnerFields"><label>My position<select id="pos"><option value="">Unspecified</option>' +
      positions.map((p) => "<option>" + p + "</option>").join("") +
      "</select></label>" +
      '<div class="row"><label>My orgasms' +
      num("org", k === 2 ? 1 : n) +
      "</label><label>Partner orgasms" +
      num("partner", partner) +
      "</label></div></div>" +
      '<div id="soloCount" hidden><p><b>1 orgasm</b> · Log another entry for each additional session.</p>' +
      (legacySolo
        ? "<p>This older entry has a count of " +
          n +
          ". Saving it as masturbation will change that count to one.</p>"
        : "") +
      "</div>",
    () => {
      const d = get("day");
      entries[i] = makeEntry(
        d,
        +get("kind"),
        get("pos"),
        +get("org"),
        +get("partner"),
        get("when"),
      );
      entries.sort(newest);
      focusDay = d;
      if (selectedDay) selectedDay = d;
    },
  );
  $("#pos").value = pos;
  const toggle = () => {
    const kind = +get("kind");
    const fields = entryFields(kind);
    $("#partnerFields").hidden = kind === 2;
    $("#soloCount").hidden = kind !== 2;
    for (const [selector, visible] of [
      ["#pos", fields.position],
      ["#org", fields.mine],
      ["#partner", fields.partner],
    ]) {
      const input = $(selector);
      input.disabled = !visible;
      input.closest("label").hidden = !visible;
    }
  };
  $("#kind").onchange = toggle;
  toggle();
}
const monthName = (d) =>
  new Date(d).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
function privateControls(stats) {
  const modes = ["Week", "Month", "Year", "All time"];
  function choose(mode, date) {
    periodMode = mode;
    focusDay = date;
    selectedDay = "";
    render();
  }
  const shift = (n) =>
    choose(
      periodMode,
      periodMode === "Week"
        ? add(focusDay, 7 * n)
        : shiftMonth(focusDay, n * (periodMode === "Year" ? 12 : 1)),
    );
  const label =
    periodMode === "Week"
      ? stats.first + " – " + stats.last
      : periodMode === "Month"
        ? monthName(focusDay)
        : focusDay.slice(0, 4);
  return (
    '<div class="private-tools">' +
    button(
      "+ Encounter",
      () => encounter(entries.length, selectedDay || today()),
      "primary",
    ) +
    '<div class="periods">' +
    modes
      .map((m) =>
        button(m, () => choose(m, focusDay), m === periodMode ? "primary" : ""),
      )
      .join("") +
    "</div></div>" +
    (periodMode === "All time"
      ? ""
      : row(
          button("‹", () => shift(-1)).replace(
            'type="button"',
            'aria-label="Previous period" type="button"',
          ),
          "<b>" +
            label +
            "</b>" +
            button("›", () => shift(1)).replace(
              'type="button"',
              'aria-label="Next period" type="button" ' +
                (stats.last >= today() ? "disabled" : ""),
            ),
        ) +
        "<div class=strip>" +
        button("Back to today", () => choose(periodMode, today())) +
        "</div>")
  );
}
function privateCalendar() {
  const start = focusDay.slice(0, 7) + "-01";
  const counts = new Map();
  for (const [d] of entries) counts.set(d, (counts.get(d) || 0) + 1);
  const move = (n) => {
    focusDay = shiftMonth(focusDay, n);
    selectedDay = "";
    render();
  };
  const dates = days(start, 31).filter(
    (d) => d.slice(0, 7) === start.slice(0, 7),
  );
  return card(
    row(
      button("‹", () => move(-1)).replace(
        'type="button"',
        'aria-label="Previous month" type="button"',
      ),
      "<b>" +
        monthName(start) +
        "</b>" +
        button("›", () => move(1)).replace(
          'type="button"',
          'aria-label="Next month" type="button" ' +
            (start.slice(0, 7) >= today().slice(0, 7) ? "disabled" : ""),
        ),
    ) +
      '<div class="calendar private-calendar">' +
      groupDays.map((s) => "<small>" + s + "</small>").join("") +
      "<span></span>".repeat(weekday(start)) +
      dates
        .map((d) => {
          const n = counts.get(d) || 0;
          const click = () => {
            selectedDay = d === selectedDay ? "" : d;
            focusDay = d;
            render();
          };
          return button(
            +d.slice(-2) + (n ? "<span>" + n + "</span>" : ""),
            click,
            (n ? "hit " : "") + (selectedDay === d ? "selected" : ""),
          ).replace(
            'type="button"',
            'aria-label="' +
              d +
              ", " +
              n +
              ' entries" type="button" ' +
              (d > today() ? "disabled" : ""),
          );
        })
        .join("") +
      "</div><small>Count per day · Tap a date to filter the log.</small>",
  );
}
function privateGraph(stats) {
  if (!stats.list.length)
    return card(heading("Frequency") + "<p>No entries in this period.</p>");
  const series = frequency(stats, periodMode),
    max = Math.max(1, ...series.map((b) => b.partnered + b.solo));
  return card(
    heading("Frequency") +
      '<div class="key"><span>Partnered</span><span>Solo</span></div><div class="frequency">' +
      series
        .map((b) => {
          const total = b.partnered + b.solo;
          return (
            '<button type="button" class="freq-bin" aria-label="' +
            b.label +
            ", " +
            b.partnered +
            " partnered, " +
            b.solo +
            ' solo" title="' +
            b.partnered +
            " partnered · " +
            b.solo +
            ' solo"><strong>' +
            total +
            '</strong><span style="height:' +
            (100 * b.solo) / max +
            'px"></span><i style="height:' +
            (100 * b.partnered) / max +
            'px"></i><small>' +
            b.label +
            "</small></button>"
          );
        })
        .join("") +
      '</div><small class="freq-detail" aria-live="polite">Tap a bar for the breakdown.</small>',
  );
}
function privateSummary(s) {
  const stat = (label, n) =>
    row("<small>" + label + "</small>", "<b>" + (n ?? "—") + "</b>");
  const total = (label, n) =>
    row("<b>" + label + "</b>", '<span class="big">' + n + "</span>");
  return (
    card(
      '<span class="tag">' +
        periodMode +
        "</span>" +
        total("Partnered", s.partnered) +
        [0, 3, 4, 1]
          .filter((k) => k !== 1 || s.counts[1])
          .map((k) => stat(activities[k], s.counts[k]))
          .join("") +
        '<div class="private-counts">' +
        stat("My orgasms", s.mine) +
        stat("Partner orgasms", s.theirs) +
        stat("My average per encounter", s.avgMine) +
        stat("Partner average per encounter", s.avgPartner) +
        "<small>Averages only include encounters where that count applies.</small>" +
        "</div>" +
        total("Solo", s.solo) +
        stat("Masturbation", s.solo) +
        stat("My orgasms", s.alone) +
        stat("Average per session", s.avgSolo) +
        '<div class="private-counts">' +
        stat("My orgasms · all activities", s.mine + s.alone) +
        "</div>",
    ) +
    card(
      heading("Position distribution") +
        positions
          .map((p, i) => {
            const rate = s.known ? (s.dist[i] / s.known) * 100 : null;
            return (
              row(
                "<b>" + p + "</b>",
                "<small>" +
                  s.dist[i] +
                  " · " +
                  (rate === null ? "—" : Math.round(rate * 10) / 10 + "%") +
                  "</small>",
              ) +
              '<progress max="100" value="' +
              (rate || 0) +
              '"></progress>'
            );
          })
          .join("") +
        "<small>Based on " +
        s.known +
        " recorded positions. Unspecified entries are excluded.</small>",
    )
  );
}
function intimacy() {
  const stats = summarize(entries, periodMode, focusDay);
  const shown = selectedDay
    ? stats.list.filter((e) => e[0] === selectedDay)
    : stats.list;
  const log =
    row(
      heading(selectedDay || "Activity log"),
      selectedDay
        ? button("Show period", () => {
            selectedDay = "";
            render();
          })
        : "<small>" + shown.length + " entries</small>",
    ) +
    (shown.length
      ? shown
          .map((e) => {
            const [date, k, pos, n, other, time] = e;
            const fields = entryFields(k);
            const details = [
              fields.position && pos && "My position · " + pos,
              k === 2 && n === 1
                ? "1 orgasm"
                : (fields.mine || k === 2) && "My orgasms · " + n,
              fields.partner && "Partner orgasms · " + other,
            ]
              .filter(Boolean)
              .join("<br>");
            return card(
              "<small>" +
                date +
                " · " +
                (time || "Time not recorded") +
                "</small>" +
                heading(activities[k]) +
                "<p>" +
                details +
                "</p>" +
                row(
                  button("Edit", () => encounter(entries.indexOf(e))),
                  button(
                    "Remove",
                    () =>
                      confirm("Remove this entry?") &&
                      change(() => entries.splice(entries.indexOf(e), 1)),
                  ),
                ),
            );
          })
          .join("")
      : "<p>No entries for this selection.</p>");
  return (
    privateControls(stats) +
    frame(privateSummary(stats) + privateGraph(stats), privateCalendar() + log)
  );
}
const poses = [
  "Front relaxed",
  "Front flexed",
  "Back",
  "Left side",
  "Right side",
];
let left = "",
  right = "";
async function storeImage(key, bytes) {
  pendingImages.set(key, await seal(vault, key, bytes));
}
async function imageBytes(key) {
  return decrypt(vault, key, await photo(key));
}
async function savePhoto(canvas, pose, date) {
  const jpg = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.84));
  if (!jpg) throw Error("Could not encode the photo. Try a smaller image.");
  const key = "photo-" + id();
  await storeImage(key, new Uint8Array(await jpg.arrayBuffer()));
  photoPose = pose;
  left = right = "";
  data.photos.push({ date, pose, key });
  return jpg;
}
function takePhoto() {
  camera({
    poses,
    pose: photoPose,
    upload: addPhoto,
    notify: toast,
    save: async (canvas, pose) => {
      let jpg;
      await change(async () => {
        jpg = await savePhoto(canvas, pose, today());
      });
      return jpg;
    },
  });
}
function addPhoto(selected = photoPose) {
  popup(
    "Upload photo",
    field("Date", "day", today(), "date", 'required max="' + today() + '"') +
      select("pose", poses, selected) +
      '<input type=file id=image accept="image/*" required><p>Your photo is resized and encrypted on this device.</p>',
    async () => {
      const file = $("#image").files[0];
      if (!file || file.size > 20000000)
        throw Error("Choose an image under 20 MB.");
      const img = await createImageBitmap(file);
      const canvas = document.createElement("canvas"),
        s = Math.min(1, 1600 / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * s);
      canvas.height = Math.round(img.height * s);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      img.close();
      await savePhoto(canvas, +get("pose"), get("day"));
    },
  );
}
function photos() {
  const list = data.photos
    .filter((x) => x.pose === photoPose)
    .sort((a, b) => b.date.localeCompare(a.date));
  const names = list.map((x) => x.date);
  const side = (key, d) => {
    const i = Math.max(
        0,
        list.findIndex((x) => x.key === d),
      ),
      f = list[i];
    return (
      '<div class="photo-entry">' +
      select(key, names, i) +
      '<img alt="Progress photo" data-photo="' +
      f.key +
      '">' +
      button(
        isAppleMobile() ? "Save to Photos" : "Save a copy",
        () => {
          const img = app.querySelector('[data-photo="' + f.key + '"]');
          const file = photoFiles.get(img);
          if (!file) return toast("Photo is still loading. Try again.");
          return copyPhoto(file, toast);
        },
        "blue copy-action",
      ) +
      button("Delete", async () => {
        if (!confirm("Delete this photo?")) return;
        await change(() => data.photos.splice(data.photos.indexOf(f), 1));
      }) +
      "</div>"
    );
  };
  return card(
    heading("Progress photos") +
      select("filter", poses, photoPose) +
      '<div class="strip photo-actions">' +
      button("Take photo", takePhoto, "primary") +
      button("Upload photo", () => addPhoto()) +
      "</div>" +
      (list.length
        ? "<div class=photos>" +
          side("left", left || list[1]?.key) +
          (list.length > 1 ? side("right", right) : "") +
          "</div>"
        : "<p>No photos for this pose.</p>"),
  );
}
function progress() {
  return frame(
    quick() +
      chart(metric, true) +
      button("+ Custom measurement", () =>
        popup(
          "New measurement",
          field("Name (cm)", "custom", "", "text", "required maxlength=40"),
          () => data.metrics.push(get("custom")),
        ),
      ) +
      photos(),
    compare(),
  );
}
function render() {
  if (locking) return;
  urls.forEach((url) => URL.revokeObjectURL(url));
  urls = [];
  actions = [];
  document.body.classList.toggle("light", data.light);
  nav.innerHTML = tabs
    .map((s, i) =>
      button(
        '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
          icons[i] +
          '"/></svg>' +
          s,
        () => go(i),
        page === i ? "active" : "",
      ),
    )
    .join("");
  app.className = page === 5 ? "private" : "";
  app.innerHTML =
    row(
      "<h1>" + tabs[page] + "</h1>",
      page === 5 ? "" : "<span class=badge>" + today() + "</span>",
    ) +
    [
      overview,
      () =>
        frame(
          calendar() + button("+ Habit", () => editHabit(), "primary"),
          heading(focusDay) +
            "<p>Drag the six dots to reorder or move between categories. Tap them for precise placement.</p>" +
            habits(focusDay, true),
        ),
      progress,
      () => button("+ Goal", () => goalEdit(), "primary") + goals(true),
      review,
      intimacy,
    ][page]();
  app.querySelectorAll(".readings").forEach(bindChart);
  for (const bin of app.querySelectorAll(".freq-bin"))
    bin.onclick = () => {
      $(".freq-detail").textContent = bin.getAttribute("aria-label");
    };
  if ($("#date"))
    $("#date").onchange = (e) => {
      if (e.target.value && e.target.validity.valid) {
        focusDay = e.target.value;
        render();
      }
    };
  if ($("#metric"))
    $("#metric").onchange = () => {
      metric = +get("metric");
      render();
    };
  const dates = Object.keys(data.measure).sort().reverse();
  if ($("#to")) {
    $("#from").onchange = () => {
      from = dates[get("from")];
      render();
    };
    $("#to").onchange = () => {
      to = dates[get("to")];
      render();
    };
  }
  if ($("#filter")) {
    $("#filter").onchange = () => {
      photoPose = +get("filter");
      left = right = "";
      render();
    };
    const list = data.photos
      .filter((x) => x.pose === photoPose)
      .sort((a, b) => b.date.localeCompare(a.date));
    if ($("#left"))
      $("#left").onchange = () => {
        left = list[get("left")].key;
        render();
      };
    if ($("#right"))
      $("#right").onchange = () => {
        right = list[get("right")].key;
        render();
      };
  }
  for (const img of app.querySelectorAll("[data-photo]"))
    imageBytes(img.dataset.photo)
      .then((bytes) => {
        if (!img.isConnected) return;
        const file = asPhotoFile(bytes);
        photoFiles.set(img, file);
        const url = URL.createObjectURL(file);
        urls.push(url);
        img.src = url;
      })
      .catch(() => toast("A photo could not be opened."));
}
const labels = {
  all: "Full vault",
  health: "Health & photos",
  intimacy: "Intimacy",
};
async function snapshot(kind) {
  const result = {};
  for (const n of kind === "all" ? ["health", "intimacy"] : [kind]) {
    const r = await read(n);
    result[n] = {
      rev: r.rev,
      value: r.rev ? await unpack(vault, n, r.body) : [],
    };
  }
  return result;
}
function download(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
async function backup(kind) {
  const state = await snapshot(kind);
  const blob = await archive(
    vault,
    kind,
    state.health?.value,
    state.intimacy?.value,
    photo,
  );
  if (locking) return;
  const filename =
    "SB-" +
    { all: "Full", health: "A", intimacy: "B" }[kind] +
    "-" +
    today() +
    ".sb";
  const mobile = isAppleMobile();
  const file = mobile
    ? await portableBackup(blob, filename)
    : new File([blob], filename, { type: blob.type });
  if (locking) return;
  const summary =
    "<p>" +
    labels[kind] +
    " · Encrypted · " +
    Math.ceil(file.size / 1024) +
    " KB</p><p>" +
    esc(file.name) +
    "</p>";
  if (mobile) {
    // Prepare before the tap. WebKit needs the clipboard call in a user gesture.
    let text = await file.text();
    if (locking) return;
    popup(
      "Backup ready",
      summary +
        "<p>Copy the encrypted backup to save it with Shortcuts. The clipboard may sync to nearby Apple devices. Your passphrase stays out of the copy.</p>" +
        '<button class="primary" type="button" id="copyBackup">Copy encrypted backup</button>' +
        '<p role="status" id="copyStatus">Copying alone does not save a file.</p>' +
        '<textarea readonly hidden id="manualCopy" aria-label="Encrypted backup" wrap="off" style="width:100%;font-size:16px" rows="3"></textarea>' +
        '<a hidden id="runBackup" style="color:var(--blue);text-decoration:underline" href="shortcuts://run-shortcut?name=Save%20SpideyBuilder">Run Save SpideyBuilder</a>' +
        "<details><summary>Set up the shortcut once</summary><p>In Shortcuts, create a shortcut named <b>Save SpideyBuilder</b>. Add Get Clipboard, Set Name (SpideyBuilder.txt), then Save File with Ask Where to Save on. Save the shortcut. Return here and copy the backup again before running it.</p></details>" +
        "<p>Choose On My iPhone and keep older backups until the new one passes Verify. Then copy something harmless to replace the clipboard.</p>",
      () => {},
      "Done",
      false,
    );
    const copy = $("#copyBackup"),
      status = $("#copyStatus"),
      manual = $("#manualCopy"),
      shortcut = $("#runBackup");
    copy.onclick = async () => {
      if (locking || !text) return;
      try {
        await navigator.clipboard.writeText(text);
        if (!modal.open || locking) return;
        status.textContent =
          "Copied. Run your shortcut now before copying anything else. The backup still needs to be saved and verified.";
        shortcut.hidden = false;
      } catch {
        if (!modal.open || locking) return;
        manual.hidden = false;
        manual.value = text;
        manual.focus();
        manual.select();
        status.textContent =
          "Automatic copy unavailable. Select all the backup text and choose Copy, then run your shortcut.";
      }
    };
    modal.addEventListener(
      "close",
      () => {
        copy.onclick = null;
        text = "";
        manual.value = "";
      },
      { once: true },
    );
    return;
  }
  const url = URL.createObjectURL(file);
  popup(
    "Backup ready",
    summary +
      '<a style="display:block;padding:14px 0;color:var(--blue);text-decoration:underline" id="backupLink">Download .sb</a><p>Check Downloads. Choose Done, then use Verify in Backups & export to check the saved file. Keep your passphrase separately.</p>',
    () => {},
    "Done",
    false,
  );
  const anchor = $("#backupLink");
  anchor.href = url;
  anchor.download = file.name;
  modal.addEventListener(
    "close",
    () => {
      URL.revokeObjectURL(url);
      anchor.removeAttribute("href");
    },
    { once: true },
  );
}
function lastVerified(kind = "all") {
  const date = device.verified?.[kind];
  return date
    ? "Last verified on this device · " + esc(date)
    : "No verification date recorded yet";
}
async function rememberVerification(kind, health) {
  const update = (d) => recordVerification(d, kind, health);
  try {
    if (!storageReady) throw Error();
    device = await deviceRecord(deviceId, update);
    return "";
  } catch {
    update(device);
    return " Verification date available for this session only.";
  }
}
function restore(kind, verifyOnly = false) {
  let chosen = null;
  popup(
    (verifyOnly ? "Verify · " : "Restore · ") + labels[kind],
    (isAppleMobile()
      ? "<p>Open Files. Hold your backup and drag it slightly. Keep holding it while you switch back here with another finger, then drop it below.</p>"
      : "") +
      `
     <div id="dropBackup" style="border:2px dashed var(--blue);border-radius:12px;padding:20px 10px;text-align:center;overflow-wrap:anywhere;margin-bottom:12px" role="status">Drop your backup here from Files</div>
     ` +
      (isAppleMobile()
        ? '<details><summary>Other ways to open a backup</summary><div class="sb-inset"><label>Text file<input type="file" id="textBackup" accept=".txt,text/plain"></label>'
        : "") +
      `<label>Choose a backup (.sb or .txt)<input aria-label="All backup files" type="file" id="file"></label><p>Use Health & photos for SB-A, or Intimacy for SB-B.</p><details><summary>Or paste an encrypted backup</summary><textarea id="pastedBackup" aria-label="Paste encrypted backup" rows="3" wrap="off" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" style="width:100%;font-size:16px"></textarea></details>` +
      (isAppleMobile() ? "</div></details>" : "") +
      field(
        "Original passphrase",
        "secret",
        "",
        "password",
        'required autocomplete="off"',
      ),
    async () => {
      const state = verifyOnly ? null : await snapshot(kind);
      const selected = chosen,
        pasted = $("#pastedBackup").value.trim();
      if (!!selected === !!pasted)
        throw Error("Choose one file or paste one encrypted backup.");
      const file = selected || new Blob([pasted]);
      const restored = await recover(file, get("secret"), kind, vault);
      if (locking) return;
      const d = restored.health;
      const details = [
        d && d.habits.length + " habits",
        d && d.photos.length + " photos",
        d && Object.keys(d.measure).length + " measurement dates",
        restored.intimacy && restored.intimacy.length + " private entries",
      ]
        .filter(Boolean)
        .join(", ");
      if (verifyOnly) {
        const note = await rememberVerification(kind, d);
        if (locking) return;
        render();
        alert(
          "Backup verified. " + details + ". No records were changed." + note,
        );
        return;
      }
      if (
        !confirm(
          "Replace " +
            labels[kind] +
            " with this verified backup?\n" +
            details +
            "\nThis replaces the selected local records.",
        )
      )
        return;
      const records = {};
      for (const [name, r] of Object.entries(state))
        records[name] = {
          rev: r.rev,
          body: await pack(vault, name, restored[name]),
        };
      if (locking) return;
      await commit(
        records,
        restored.images,
        state.health?.value.photos.map((p) => p.key) || [],
      );
      const note = await rememberVerification(kind, d);
      if (locking) return;
      await go(page);
      toast("Restored on this device." + note);
    },
    verifyOnly ? "Verify without restoring" : "Verify & review",
    false,
  );
  const pastedField = $("#pastedBackup"),
    zone = $("#dropBackup"),
    pickers = [$("#textBackup"), $("#file")].filter(Boolean);
  const choose = (file) => {
    chosen = file?.size ? file : null;
    pastedField.value = "";
    for (const input of pickers) if (input.files[0] !== file) input.value = "";
    zone.textContent = chosen
      ? chosen.name + " · " + Math.ceil(chosen.size / 1024) + " KB selected"
      : "No readable file. Choose or drop one backup.";
  };
  for (const picker of pickers) picker.onchange = () => choose(picker.files[0]);
  pastedField.oninput = () => {
    for (const input of pickers) input.value = "";
    chosen = null;
    zone.textContent = pastedField.value.trim()
      ? "Using pasted backup"
      : "Drop your backup here from Files";
  };
  zone.ondragover = (event) => {
    event.preventDefault();
    zone.style.borderStyle = "solid";
  };
  zone.ondragleave = () => {
    zone.style.borderStyle = "dashed";
  };
  zone.ondrop = (event) => {
    event.preventDefault();
    zone.style.borderStyle = "dashed";
    const files = event.dataTransfer?.files;
    choose(files?.length === 1 ? files[0] : null);
  };
  modal.addEventListener(
    "close",
    () => {
      chosen = null;
      pastedField.value = "";
    },
    { once: true },
  );
}
async function backupPanel() {
  const estimate = await navigator.storage?.estimate?.().catch(() => null);
  if (locking) return;
  const usage = estimate
    ? Math.ceil(estimate.usage / 1048576) + " MB used on this site. "
    : "";
  const backupCard = (k, description) =>
    card(
      heading(labels[k]) +
        "<p>" +
        description +
        "</p><p class=blue>" +
        lastVerified(k) +
        "</p><div class=strip>" +
        button("Export", () => backup(k), "primary") +
        button("Verify", () => restore(k, true), "blue") +
        button("Restore", () => restore(k)) +
        "</div>",
    );
  popup(
    "Backups & export",
    backupCard("all", "All records, photos and Intimacy.") +
      (isAppleMobile()
        ? "<p>Export with your Save SpideyBuilder shortcut. Drag the saved file into Verify to check it without changing your records.</p>"
        : "<p>Download the encrypted file, then use Verify to check the saved copy.</p>") +
      "<details><summary>Separate backups</summary>" +
      backupCard("health", "Excludes Intimacy.") +
      backupCard("intimacy", "Only private entries.") +
      "</details>" +
      "<details><summary>Readable exports & summary</summary><div class=sb-inset><p>Unencrypted. Excludes photos and Intimacy.</p>" +
      row(
        button("Health JSON", () => exportHealth(false)),
        button("Measurements CSV", () => exportHealth(true)),
      ) +
      button("Preview weekly summary", reviewText, "access-open") +
      "</div></details>" +
      "<p>" +
      usage +
      "Verification dates show when you checked a file. Keep a second encrypted copy off this device.</p>",
    () => {},
    "Done",
    false,
  );
}
async function freshPanel() {
  const state = await snapshot("all");
  if (locking) return;
  const h = state.health.value;
  popup(
    "Fresh start",
    "<p>Clear <b>all history on this device</b>, including any real records. This cannot distinguish test entries.</p>" +
      '<div class="sb-note">' +
      Object.keys(h.logs).length +
      " habit log dates · " +
      Object.keys(h.measure).length +
      " measurement dates · " +
      h.checks.length +
      " check-ins · " +
      h.photos.length +
      " photos · " +
      state.intimacy.value.length +
      " private entries</div>" +
      "<p>Keeps your habits, schedules, archives, measurement names, goals, settings and passphrase. Active habits start today unless scheduled later. Goal progress resets to zero.</p>" +
      "<p>Files and Photos copies stay untouched. Export and verify a full backup first if you need to recover these records.</p>" +
      field(
        "Vault passphrase",
        "resetPass",
        "",
        "password",
        'required autocomplete="current-password"',
      ) +
      field(
        "Type RESET to continue",
        "resetWord",
        "",
        "text",
        'required pattern="RESET" autocapitalize="characters" autocomplete="off"',
      ),
    async () => {
      if (get("resetWord") !== "RESET") throw Error("Type RESET to continue.");
      const current = await read("health");
      if (current.rev !== state.health.rev)
        throw Error("Records changed. Reopen Fresh start to review them.");
      try {
        await confirmedKey(get("resetPass"), current);
      } catch {
        throw Error("Passphrase incorrect. Nothing cleared.");
      }
      if (
        locking ||
        !confirm(
          "Clear all logged records, photos and private entries on this device and reset goal progress? This cannot be undone inside the app.",
        )
      )
        return;
      const clean = freshHealth(h);
      const records = {
        health: {
          body: await pack(vault, "health", clean),
          rev: state.health.rev,
        },
        intimacy: {
          body: await pack(vault, "intimacy", []),
          rev: state.intimacy.rev,
        },
      };
      if (locking) return;
      await commit(
        records,
        new Map(),
        h.photos.map((p) => p.key),
      );
      if (locking) return;
      channel?.postMessage({ id: deviceId, settings: true });
      metric = photoPose = 0;
      from = to = left = right = "";
      await go(0);
      toast("Fresh start complete. Your habits and settings are ready.");
    },
    "Clear all history",
    false,
  );
}
function exportHealth(csv) {
  if (!confirm("Save an unencrypted file? Anyone with the file can read it."))
    return;
  const { photos, ...health } = data;
  const quote = (x) =>
    '"' +
    String(x ?? "")
      .replace(/^[\s]*[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  const content = csv
    ? [
        ["Date", ...data.metrics],
        ...Object.keys(data.measure)
          .sort()
          .map((day) => [
            day,
            ...data.metrics.map((_, i) => data.measure[day][i]),
          ]),
      ]
        .map((r) => r.map(quote).join(","))
        .join("\r\n")
    : JSON.stringify(health, null, 2);
  download(
    new Blob([content], { type: csv ? "text/csv" : "application/json" }),
    "Health-" + today() + (csv ? ".csv" : ".json"),
  );
}
function reviewText() {
  const w = weeklyInsights(data, today());
  const format = (n) => (n == null ? "unlogged" : Math.round(n * 10) / 10);
  const text = [
    "Week of " + w.period[0] + " through " + today(),
    "Daily habit completion: " + pct(w.current.pct),
    "Gym visits: " + format(w.gymCount),
    "Average steps: " + format(w.steps.average),
    "Mean sleep hours: " + format(w.sleep.average),
    "Chapters: " + format(w.chapters.sum),
  ].join("\n");
  popup(
    "Weekly summary",
    "<p>Preview before copying. Paste into ChatGPT only if you want to share these numbers.</p><pre style='white-space:pre-wrap'>" +
      esc(text) +
      "</pre>",
    async () => {
      await navigator.clipboard.writeText(text);
      toast("Copied to clipboard.");
    },
    "Copy summary",
    false,
  );
}
$("#settings").onclick = () => {
  if (busy) return;
  const isolated = page === 5,
    n = isolated ? "intimacy" : "health";
  popup(
    "Settings",
    row(
      button("Lock now", () => lock()),
      button("Security", securityPanel, "blue"),
    ) +
      button("Backups & export", backupPanel, "access-open") +
      "<p>Full vault · " +
      lastVerified() +
      "</p>" +
      "<p>Europe/Brussels · Monday start · Metric</p>" +
      (!isolated
        ? [
            "Light mode",
            "Collapse completed groups",
            "Weekly chart",
            "Weight chart",
            "Goal cards",
          ]
            .map(
              (s, i) =>
                "<label><input type=checkbox id=o" +
                i +
                " " +
                ((
                  i === 0
                    ? data.light
                    : i === 1
                      ? data.collapse
                      : !data.hidden.includes(i - 2)
                )
                  ? "checked"
                  : "") +
                ">" +
                s +
                "</label>",
            )
            .join("")
        : "") +
      (isolated
        ? ""
        : '<details><summary>Manage data</summary><div class="sb-inset">' +
          button("Fresh start", freshPanel, "access-open") +
          "<p>Review what will be cleared before confirming.</p></div></details>") +
      "<p>SpideyBuilder v1.0.0 · " +
      (offlineReady ? "Offline ready" : "Offline setup pending") +
      "</p>",
    () => {
      if (!isolated) {
        data.light = $("#o0").checked;
        data.collapse = $("#o1").checked;
        data.hidden = [0, 1, 2].filter((i) => !$("#o" + (i + 2)).checked);
      }
    },
    isolated ? "Close" : "Save",
    !isolated,
  );
};
let offlineReady = false;
const markReady = () => {
  offlineReady = true;
  $("#status").textContent = "Offline ready";
};
if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .then(() => navigator.serviceWorker.ready)
    .then(markReady)
    .catch(() => toast("Offline setup failed. Reconnect and reopen."));
}
run(async () => {
  try {
    await boot();
  } catch (e) {
    app.textContent =
      "Unable to open local data. Reopen this app. Keep your website data until you have a backup.";
    throw e;
  }
});

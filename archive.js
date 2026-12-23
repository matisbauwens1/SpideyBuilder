import {
  pack,
  unpack,
  derive,
  encode,
  decode,
  seal,
  open,
  id,
} from "./vault.js";
import { validEntry } from "./intimacy.js";
import { validDeadline } from "./model.js";
const date = (x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);
function check(ok) {
  if (!ok)
    throw Error("Incomplete or incompatible backup. No changes were made.");
}
function validate(d) {
  check(
    d?.version === 1 &&
      Array.isArray(d.habits) &&
      Array.isArray(d.photos) &&
      Array.isArray(d.goals) &&
      Array.isArray(d.metrics) &&
      Array.isArray(d.hidden) &&
      Array.isArray(d.checks),
  );
  check(
    d.habits.every(
      (h) =>
        /^([a-f0-9]{32}|h\d+)$/.test(h.id) &&
        typeof h.name === "string" &&
        typeof h.days === "string" &&
        date(h.start) &&
        ["Check", "Number", "Weekly", "Hours", "Time"].includes(h.kind) &&
        (h.kind === "Time"
          ? /^\d\d:\d\d$/.test(h.target)
          : Number.isFinite(h.target)),
    ),
  );
  check(
    d.photos.every(
      (p) =>
        /^photo-[a-f0-9]{32}$/.test(p.key) &&
        date(p.date) &&
        Number.isInteger(p.pose) &&
        p.pose >= 0 &&
        p.pose < 5,
    ),
  );
  check(
    d.metrics.every((m) => typeof m === "string") &&
      d.checks.every(date) &&
      d.goals.every(
        (g) =>
          typeof g.title === "string" &&
          Number.isFinite(g.now) &&
          Number.isFinite(g.target) &&
          validDeadline(g.deadline),
      ),
  );
  check(
    Object.keys(d.measure).every(date) &&
      Object.values(d.measure).every((row) =>
        Object.values(row).every(Number.isFinite),
      ),
  );
  check(
    Object.keys(d.logs).every(date) &&
      Object.values(d.logs).every(
        (row) =>
          row &&
          typeof row === "object" &&
          !Array.isArray(row) &&
          Object.values(row).every(
            (value) =>
              Number.isFinite(value) ||
              value === "Rest" ||
              value === "Skip" ||
              (typeof value === "string" &&
                /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)),
          ),
      ),
  );
}
// Encrypted manifest followed by individually encrypted JPEGs. Avoid encoding
// the full photo library as a single large base64 string on mobile.
export async function archive(v, kind, data, entries, loadPhoto) {
  const manifest = { version: 2, kind, sizes: [] },
    parts = [];
  if (kind !== "health") {
    check(entries.every(validEntry));
    manifest.entries = entries;
  }
  if (kind !== "intimacy") {
    validate(data);
    manifest.data = data;
    for (const p of data.photos) {
      const bytes = await loadPhoto(p.key);
      await open(v, p.key, bytes);
      manifest.sizes.push(bytes.length);
      parts.push(new Blob([bytes]));
    }
  }
  const header = await pack(v, "archive-v2", manifest);
  return new Blob(
    ["SB2\n", String(header.length).padStart(10, "0"), header, ...parts],
    { type: "application/octet-stream" },
  );
}
// Transport only. Everything after the marker is the already encrypted SB2 file.
const prefix = "SB2-TEXT\n";
const block = 192 * 1024;
export async function portableBackup(blob, name) {
  const parts = [prefix];
  for (let i = 0; i < blob.size; i += block) {
    parts.push(
      encode(new Uint8Array(await blob.slice(i, i + block).arrayBuffer())),
    );
  }
  return new File(parts, name + ".txt", { type: "text/plain" });
}
async function fromText(file) {
  const parts = [];
  for (let i = prefix.length; i < file.size; i += (block * 4) / 3) {
    const text = await file.slice(i, i + (block * 4) / 3).text();
    check(/^[A-Za-z0-9+/]+={0,2}$/.test(text) && text.length % 4 === 0);
    parts.push(new Blob([decode(text)]));
  }
  return new Blob(parts);
}
export async function recover(file, password, kind, v) {
  const start = await file.slice(0, 32).text();
  if (/^\s*SB2-TEXT\s/.test(start)) {
    // A clipboard or text editor may add CRLFs, line wraps or a final newline.
    const normalized = (await file.text())
      .trim()
      .replace(/^SB2-TEXT\s+/, "")
      .replace(/\s/g, "");
    file = await fromText(new Blob([prefix, normalized]));
  }
  const marker = await file.slice(0, 14).text();
  const modern = marker.startsWith("SB2\n");
  const size = modern ? Number(marker.slice(4)) : file.size;
  check(
    Number.isSafeInteger(size) &&
      size > 64 &&
      (modern ? size <= file.size - 14 : size === file.size),
  );
  let offset = modern ? 14 + size : file.size;
  const header = modern
    ? await file.slice(14, offset).text()
    : await file.text();
  const source = await derive(
    password,
    decode(header.slice(0, 24)).slice(0, 16),
  );
  let saved;
  try {
    saved = await unpack(
      source,
      modern ? "archive-v2" : "backup-" + kind,
      header,
    );
  } catch {
    throw Error(
      "Check the original passphrase, backup type and file. Nothing was replaced.",
    );
  }
  if (modern) check(saved.version === 2 && saved.kind === kind);
  else check(kind !== "all");
  const result = { images: new Map() };
  if (kind !== "health") {
    check(Array.isArray(saved.entries) && saved.entries.every(validEntry));
    result.intimacy = saved.entries;
  }
  if (kind !== "intimacy") {
    validate(saved.data);
    if (modern) check(saved.sizes.length === saved.data.photos.length);
    for (const [i, p] of saved.data.photos.entries()) {
      let bytes;
      if (modern) {
        const n = saved.sizes[i];
        check(Number.isSafeInteger(n) && n >= 44 && offset + n <= file.size);
        bytes = await open(
          source,
          p.key,
          new Uint8Array(await file.slice(offset, offset + n).arrayBuffer()),
        );
        offset += n;
      } else bytes = decode(saved.images[p.key]);
      check(bytes[0] === 255 && bytes[1] === 216);
      p.key = "photo-" + id();
      result.images.set(p.key, await seal(v, p.key, bytes));
    }
    result.health = saved.data;
  }
  check(offset === file.size);
  return result;
}

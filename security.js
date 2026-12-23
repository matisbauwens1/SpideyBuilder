import { encode, decode, derive, unpack } from "./vault.js";

export const modes = [
  "Immediately on leaving",
  "5 minutes",
  "30 minutes",
  "1 hour",
  "24 hours",
  "Until I lock manually",
];
const minutes = [0, 5, 30, 60, 1440, Infinity];
export const MANUAL = 5;
export const modeIndex = (n) =>
  Number.isInteger(n) && n >= 0 && n < modes.length ? n : 1;
export function expired(mode, last, now, leaving = false) {
  const limit = minutes[modeIndex(mode)];
  return limit === 0
    ? leaving
    : limit !== Infinity && (now < last || now - last >= limit * 60000);
}
export function trustedOrigin(location) {
  // Never leave a vault key
  // on an HTTP origin a different local process could later reuse.
  return (
    location.protocol === "https:" &&
    !/^([\d.]+|\[.*\]|localhost)$/.test(location.hostname)
  );
}
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("spidey-offline-preferences-v1", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("devices");
    req.onsuccess = () => resolve(req.result);
    req.onerror = req.onblocked = () =>
      reject(Error("Device storage unavailable."));
  });
}
// Atomic changes merge with preferences from other tabs. No remote sync or backup.
export async function deviceRecord(id, update) {
  const db = await openDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("devices", update ? "readwrite" : "readonly");
      const store = tx.objectStore("devices");
      const request = store.get(id);
      let value;
      request.onsuccess = () => {
        value = request.result || { mode: 1 };
        value.mode = modeIndex(value.mode);
        if (update) {
          try {
            update(value);
            store.put(value, id);
          } catch (e) {
            tx.abort();
            reject(e);
          }
        }
      };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () =>
        reject(Error("Could not save device settings. Check browser storage."));
    });
  } finally {
    db.close();
  }
}
export async function confirmedKey(password, record) {
  const v = await derive(password, decode(record.body).slice(0, 16));
  try {
    await unpack(v, "health", record.body);
  } catch {
    throw Error("Incorrect passphrase. Security settings unchanged.");
  }
  return v.key;
}

// One atomic transaction for ciphertext, revisions and photo changes.
let connection;
function database() {
  if (!connection)
    connection = new Promise((resolve, reject) => {
      const req = indexedDB.open("spideybuilder-offline-v1", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("records");
      req.onsuccess = () => {
        req.result.onversionchange = () => {
          req.result.close();
          connection = null;
        };
        resolve(req.result);
      };
      req.onerror = req.onblocked = () =>
        reject(
          Error(
            "Local storage unavailable. Open the installed app and allow website storage.",
          ),
        );
    });
  return connection;
}
export async function read(name) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const req = db.transaction("records").objectStore("records").get(name);
    req.onsuccess = () => resolve(req.result ?? { rev: 0 });
    req.onerror = () => reject(Error("Cannot read this device’s storage."));
  });
}
export async function photo(key) {
  const result = await read(key);
  if (!(result instanceof Uint8Array))
    throw Error("Missing photo. Check your backup.");
  return result;
}
export async function commit(records, images = new Map(), removed = []) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("records", "readwrite"),
      store = tx.objectStore("records");
    let conflict = false;
    tx.oncomplete = () => resolve();
    tx.onabort = () =>
      reject(
        Error(
          conflict
            ? "Another window saved changes. Reopen this app and try again."
            : "Nothing saved. Check free space and try again.",
        ),
      );
    for (const [name, { body, rev }] of Object.entries(records)) {
      const check = store.get(name);
      check.onsuccess = () => {
        if ((check.result?.rev ?? 0) !== rev) {
          conflict = true;
          tx.abort();
          return;
        }
        store.put({ body, rev: rev + 1 }, name);
      };
    }
    for (const [key, bytes] of images) store.add(bytes, key);
    for (const key of removed) store.delete(key);
  });
}

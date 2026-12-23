const enc = new TextEncoder(),
  dec = new TextDecoder();
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
export const id = () =>
  Array.from(random(16), (b) => b.toString(16).padStart(2, "0")).join("");
export function encode(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 16000)
    s += String.fromCharCode(...bytes.slice(i, i + 16000));
  return btoa(s);
}
export const decode = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
export async function derive(password, salt = random(16)) {
  const material = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  return { key, salt };
}
export async function seal(v, name, data) {
  const iv = random(12);
  const body = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: enc.encode("SB1/" + name) },
      v.key,
      data,
    ),
  );
  const out = new Uint8Array(28 + body.length);
  out.set(v.salt);
  out.set(iv, 16);
  out.set(body, 28);
  return out;
}
export async function open(v, name, data) {
  return new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: data.slice(16, 28),
        additionalData: enc.encode("SB1/" + name),
      },
      v.key,
      data.slice(28),
    ),
  );
}
export const pack = async (v, n, x) =>
  encode(await seal(v, n, enc.encode(JSON.stringify(x))));
export const unpack = async (v, n, s) =>
  JSON.parse(dec.decode(await open(v, n, decode(s))));

// Local password hashing + sha256 helpers using WebCrypto.
const enc = new TextEncoder();

function bufToHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function getBrowserCrypto(): Crypto | undefined {
  return typeof globalThis !== "undefined" && typeof globalThis.crypto !== "undefined"
    ? (globalThis.crypto as Crypto)
    : undefined;
}

function getSecureRandomBytes(bytes: number): Uint8Array {
  const browserCrypto = getBrowserCrypto();
  if (browserCrypto?.getRandomValues) {
    const arr = new Uint8Array(bytes);
    browserCrypto.getRandomValues(arr);
    return arr;
  }

  if (typeof process !== "undefined" && typeof process.versions?.node !== "undefined") {
    const { randomBytes } = require("crypto");
    return randomBytes(bytes);
  }

  throw new Error("Secure random values are unavailable in this environment");
}

export function randomSalt(bytes = 16): string {
  const arr = getSecureRandomBytes(bytes);
  return bufToHex(arr.buffer);
}

export function randomId(): string {
  const browserCrypto = getBrowserCrypto();
  if (browserCrypto && typeof browserCrypto.randomUUID === "function") {
    return browserCrypto.randomUUID();
  }

  const arr = getSecureRandomBytes(16);
  return bufToHex(arr.buffer);
}

async function getSubtleCrypto(): Promise<SubtleCrypto> {
  const browserCrypto = getBrowserCrypto();
  if (browserCrypto?.subtle) return browserCrypto.subtle;

  if (typeof process !== "undefined" && typeof process.versions?.node !== "undefined") {
    const nodeCrypto = await import("crypto");
    return nodeCrypto.webcrypto.subtle;
  }

  throw new Error("Web Crypto API is unavailable in this environment");
}

export async function hashPassword(
  password: string,
  saltHex: string,
  iterations = 200_000,
): Promise<string> {
  const salt = new Uint8Array(
    saltHex.match(/.{2}/g)!.map((b) => parseInt(b, 16)),
  );
  const subtle = await getSubtleCrypto();
  const keyMaterial = await subtle.importKey(
    "raw",
    enc.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const bits = await subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    keyMaterial,
    256,
  );
  return bufToHex(bits);
}

export async function verifyPassword(
  password: string,
  saltHex: string,
  hash: string,
): Promise<boolean> {
  const test = await hashPassword(password, saltHex);
  if (test.length !== hash.length) return false;
  let diff = 0;
  for (let i = 0; i < test.length; i++) diff |= test.charCodeAt(i) ^ hash.charCodeAt(i);
  return diff === 0;
}

export async function sha256Blob(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const subtle = await getSubtleCrypto();
  const digest = await subtle.digest("SHA-256", buf);
  return bufToHex(digest);
}

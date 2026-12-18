import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { isAdminPassword, MIN_PASSWORD_LENGTH } from "./auth";
import { InputError } from "./records";
import type { StoreBackend } from "./store/backend";

const KEY = "settings/password.json";
const MAX_PASSWORD_LENGTH = 200;
const READ_TIMEOUT_MS = 4000;
const HASH_BYTES = 32;
const COST = { N: 2 ** 15, r: 8, p: 3 };

/** The password that was chosen in the app. Only a salted hash is stored, never the password. */
export interface OwnPassword {
  algorithm: "scrypt";
  N: number;
  r: number;
  p: number;
  salt: string;
  hash: string;
  /** Random and part of every session signature, so a new password ends all earlier sessions. */
  epoch: string;
  changedAt: string;
}

function derive(password: string, salt: Buffer, { N, r, p }: typeof COST): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password.normalize("NFC"), salt, HASH_BYTES, { N, r, p, maxmem: 256 * N * r }, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );
}

function isOwnPassword(value: unknown): value is OwnPassword {
  const record = value as OwnPassword | undefined;
  return (
    record?.algorithm === "scrypt" && [record.N, record.r, record.p].every(Number.isInteger) &&
    [record.salt, record.hash, record.epoch].every((text) => typeof text === "string" && text !== "")
  );
}

/** Returns null if no own password is set. Throws if that is unknown, so callers can stay closed. */
export async function readOwnPassword(store: StoreBackend): Promise<OwnPassword | null> {
  const signal = AbortSignal.timeout(READ_TIMEOUT_MS);
  const record = await store.read(KEY, { signal });
  if (record === null) return null;
  if (!isOwnPassword(record)) throw new Error("The stored password record is damaged");
  return record;
}

/** ADMIN_PASSWORD always works, as a way back in for someone who forgot their own password. */
export async function isPasswordCorrect(input: string, own: OwnPassword | null): Promise<boolean> {
  if (isAdminPassword(input)) return true;
  if (!own || input.length > MAX_PASSWORD_LENGTH) return false;
  const expected = Buffer.from(own.hash, "base64");
  const actual = await derive(input, Buffer.from(own.salt, "base64"), own);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function parseNewPassword(next: unknown, repeated: unknown): string {
  if (typeof next !== "string" || next.length < MIN_PASSWORD_LENGTH) {
    throw new InputError(`Use at least ${MIN_PASSWORD_LENGTH} characters for the new password.`);
  }
  if (next.length > MAX_PASSWORD_LENGTH) throw new InputError(`Use at most ${MAX_PASSWORD_LENGTH} characters for the new password.`);
  if (next !== repeated) throw new InputError("The two new passwords do not match.");
  return next;
}

/** Saves the hash and returns the record, whose epoch is needed for a new session. */
export async function saveOwnPassword(store: StoreBackend, password: string): Promise<OwnPassword> {
  const salt = randomBytes(16);
  const record: OwnPassword = {
    algorithm: "scrypt",
    ...COST,
    salt: salt.toString("base64"),
    hash: (await derive(password, salt, COST)).toString("base64"),
    epoch: randomBytes(16).toString("hex"),
    changedAt: new Date().toISOString(),
  };
  await store.write(KEY, record);
  return record;
}

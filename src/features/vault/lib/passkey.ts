/** Unlocking with a fingerprint, face or device PIN. The passkey's secret output (WebAuthn PRF) wraps the vault key on this device. */
import { type Bytes, fromB64, openBytes, random, seal, strongKey, toB64 } from "./crypto";

type Saved = { id: string; input: string; iv: string; ciphertext: string };
const slot = (userId: string) => `kryptes.passkey.${userId}`;
const context = (userId: string) => `${userId}:vault-key:passkey`;

export const savedPasskey = (userId: string) => localStorage.getItem(slot(userId)) !== null;
export const forgetPasskey = (userId: string) => localStorage.removeItem(slot(userId));
export const passkeysPossible = async () =>
  !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false));

const prfOutput = (c: Credential | null) =>
  ((c as PublicKeyCredential | null)?.getClientExtensionResults() as { prf?: { results?: { first?: ArrayBuffer } } })?.prf?.results?.first;

async function ask(id: Bytes, input: Bytes) {
  const cred = await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      allowCredentials: [{ id, type: "public-key" }],
      userVerification: "required",
      extensions: { prf: { eval: { first: input } } } as AuthenticationExtensionsClientInputs,
    },
  });
  return prfOutput(cred);
}

export async function addPasskey(userId: string, label: string, vaultKey: Bytes) {
  const input = random(32);
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: "Kryptes" },
      user: { id: random(16), name: label, displayName: label },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "required" },
      extensions: { prf: { eval: { first: input } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("No passkey was created.");
  const id = new Uint8Array(cred.rawId);
  const secret = prfOutput(cred) ?? (await ask(id, input));
  if (!secret) throw new Error("This device or browser cannot unlock a vault with a passkey yet. Keep using your master password.");
  const box = await seal(await strongKey(new Uint8Array(secret), "passkey"), vaultKey, context(userId));
  localStorage.setItem(slot(userId), JSON.stringify({ id: toB64(id), input: toB64(input), ...box } satisfies Saved));
}

export async function unlockWithPasskey(userId: string): Promise<Bytes> {
  const saved = JSON.parse(localStorage.getItem(slot(userId))!) as Saved;
  const secret = await ask(fromB64(saved.id), fromB64(saved.input));
  if (!secret) throw new Error("The passkey did not answer. Use your master password.");
  return openBytes(await strongKey(new Uint8Array(secret), "passkey"), saved, context(userId));
}

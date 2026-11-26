// The two authenticated ciphers, behind one small interface.
// Both are AEAD ciphers: they encrypt AND produce a tag, so any bit flipped by the server
// (or anyone else) makes decryption fail instead of producing a wrong picture.

import sodium from "libsodium-wrappers";
import type { CipherName } from "./protocol";
import { NONCE_BYTES } from "./frameFormat";

export interface KeyMaterial {
  raw: Uint8Array; // 32 bytes, used by libsodium
  aes: CryptoKey; //  same bytes imported into WebCrypto (non-extractable)
}

export async function importKey(raw: ArrayBuffer): Promise<KeyMaterial> {
  const bytes = new Uint8Array(raw);
  if (bytes.length !== 32) throw new Error(`Key must be 32 bytes, got ${bytes.length}`);
  const aes = await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
  return { raw: bytes, aes };
}

// ----- nonces -----
// A nonce must never repeat under the same key. AES-GCM's nonce is only 12 bytes, so we
// build it as 4 random bytes (different for every worker, i.e. every participant)
// followed by an 8-byte counter that increases with every frame.
const aesNoncePrefix = crypto.getRandomValues(new Uint8Array(4));
let aesCounter = BigInt(0);

function nextAesNonce(): Uint8Array<ArrayBuffer> {
  const nonce = new Uint8Array(NONCE_BYTES["aes-gcm"]);
  nonce.set(aesNoncePrefix, 0);
  new DataView(nonce.buffer).setBigUint64(4, aesCounter++);
  return nonce;
}

// ----- libsodium (WebAssembly) -----
let sodiumReady: Promise<void> | null = null;
export function loadSodium(): Promise<void> {
  sodiumReady ??= sodium.ready;
  return sodiumReady;
}

export interface Sealed {
  ciphertext: Uint8Array; // includes the 16-byte tag
  nonce: Uint8Array;
}

export async function encrypt(
  cipher: CipherName,
  key: KeyMaterial,
  plaintext: Uint8Array<ArrayBuffer>,
  aad: Uint8Array<ArrayBuffer>,
): Promise<Sealed> {
  if (cipher === "aes-gcm") {
    const nonce = nextAesNonce();
    const ct = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce, additionalData: aad },
      key.aes,
      plaintext,
    );
    return { ciphertext: new Uint8Array(ct), nonce };
  }
  // XChaCha20's 24-byte nonce is big enough to simply pick at random every time.
  const nonce = sodium.randombytes_buf(NONCE_BYTES.xchacha20);
  const ct = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(plaintext, aad, null, nonce, key.raw);
  return { ciphertext: ct, nonce };
}

/** Throws if the key is wrong or the data was modified. */
export async function decrypt(
  cipher: CipherName,
  key: KeyMaterial,
  ciphertext: Uint8Array<ArrayBuffer>,
  nonce: Uint8Array<ArrayBuffer>,
  aad: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array> {
  if (cipher === "aes-gcm") {
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce, additionalData: aad },
      key.aes,
      ciphertext,
    );
    return new Uint8Array(pt);
  }
  await loadSodium();
  return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, ciphertext, aad, nonce, key.raw);
}

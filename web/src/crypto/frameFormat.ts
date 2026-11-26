// Layout of an encrypted frame on the wire:
//
//   [ header (clear) ][ ciphertext + 16-byte auth tag ][ nonce ][ keyIndex ][ cipherId ]
//
// Why leave a header in the clear? The browser's RTP packetizer and the SFU read the first
// bytes of a VP8 frame (keyframe flag, picture size) to split it into packets and to know
// when a new viewer can start watching. Those bytes reveal nothing about the picture, and
// we still authenticate them (as AAD), so they cannot be tampered with.

import { CIPHER_ID, type CipherName } from "./protocol";

export const TRAILER_BYTES = 2;
export const TAG_BYTES = 16;
export const NONCE_BYTES: Record<CipherName, number> = { "aes-gcm": 12, xchacha20: 24 };

/** How many leading bytes stay unencrypted. Assumes VP8 video and Opus audio. */
export function clearHeaderBytes(kind: "audio" | "video", isKeyFrame: boolean): number {
  if (kind === "audio") return 1; // Opus TOC byte
  return isKeyFrame ? 10 : 3; // VP8 payload header (RFC 6386 section 9.1)
}

export function cipherFromId(id: number): CipherName | undefined {
  return (Object.keys(CIPHER_ID) as CipherName[]).find((name) => CIPHER_ID[name] === id);
}

export interface ParsedFrame {
  header: Uint8Array;
  ciphertext: Uint8Array;
  nonce: Uint8Array;
  keyIndex: number;
  cipher: CipherName;
}

export function packFrame(
  header: Uint8Array,
  ciphertext: Uint8Array,
  nonce: Uint8Array,
  keyIndex: number,
  cipher: CipherName,
): ArrayBuffer {
  const out = new Uint8Array(header.length + ciphertext.length + nonce.length + TRAILER_BYTES);
  let o = 0;
  out.set(header, o);
  o += header.length;
  out.set(ciphertext, o);
  o += ciphertext.length;
  out.set(nonce, o);
  o += nonce.length;
  out[o++] = keyIndex;
  out[o] = CIPHER_ID[cipher];
  return out.buffer;
}

/** Returns undefined when the bytes are not a frame we encrypted. */
export function parseFrame(data: Uint8Array, headerBytes: number): ParsedFrame | undefined {
  if (data.length < TRAILER_BYTES) return undefined;
  const cipher = cipherFromId(data[data.length - 1]);
  if (!cipher) return undefined;
  const keyIndex = data[data.length - 2];
  const nonceLen = NONCE_BYTES[cipher];
  const ctEnd = data.length - TRAILER_BYTES - nonceLen;
  if (ctEnd - headerBytes < TAG_BYTES) return undefined;
  return {
    header: data.subarray(0, headerBytes),
    ciphertext: data.subarray(headerBytes, ctEnd),
    nonce: data.subarray(ctEnd, ctEnd + nonceLen),
    keyIndex,
    cipher,
  };
}

/** Additional authenticated data: the clear header. It isn't secret, but if anyone changes
 *  it (e.g. flips the keyframe bit), the tag check fails and the frame is dropped.
 *  Note: everyone in the room shares one key, so a member could still forge frames that
 *  look like another member's. Per-sender signatures would fix that (future work). */
export function buildAad(header: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(header);
}

export function toHex(bytes: Uint8Array, max = 24): string {
  return Array.from(bytes.subarray(0, max), (b) => b.toString(16).padStart(2, "0")).join(" ");
}

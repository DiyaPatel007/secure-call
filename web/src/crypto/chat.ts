// End-to-end encrypted chat. Messages travel through LiveKit's data channel, but only as
// [12-byte nonce][AES-GCM ciphertext + tag], so the server can't read them either.

export interface ChatPayload {
  text: string;
  ts: number;
}

export async function sealChat(key: CryptoKey, msg: ChatPayload): Promise<Uint8Array<ArrayBuffer>> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(msg));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, plain));
  const out = new Uint8Array(12 + ct.length);
  out.set(nonce, 0);
  out.set(ct, 12);
  return out;
}

/** Returns null when the message can't be decrypted (wrong key or tampered). */
export async function openChat(key: CryptoKey, data: Uint8Array): Promise<ChatPayload | null> {
  if (data.length < 12 + 16) return null;
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: data.slice(0, 12) },
      key,
      data.slice(12),
    );
    const msg = JSON.parse(new TextDecoder().decode(plain));
    if (typeof msg.text !== "string" || typeof msg.ts !== "number") return null;
    return { text: msg.text.slice(0, 2000), ts: msg.ts };
  } catch {
    return null;
  }
}

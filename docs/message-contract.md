# Main Thread ↔ E2EE Worker Message Contract

**Source of Truth:** [`web/src/crypto/protocol.ts`](../web/src/crypto/protocol.ts)

Both the main thread (`E2EEManager.ts`) and the Web Worker (`e2ee.worker.ts`) import these TypeScript types directly, ensuring any protocol change is caught at compile time.

There is **one Web Worker per active call**, shared across all outgoing and incoming audio and video tracks.

---

## 1. Transform Options (Per Track)

Passed once when creating `new RTCRtpScriptTransform(worker, options)`. Received by the worker in its `rtctransform` event (`event.transformer.options`).

| Field | Type | Meaning |
| --- | --- | --- |
| `operation` | `"encrypt" \| "decrypt"` | Outgoing (`RTCRtpSender`) or incoming (`RTCRtpReceiver`) |
| `kind` | `"audio" \| "video"` | Determines clear-header byte length (`1` for Opus audio; `10` for VP8 keyframe, `3` for VP8 delta frame) |
| `participantId` | `string` | Sender's LiveKit participant SID (or `""` for an idle receiver). Used for statistics labeling only |
| `streamId` | `string` | `MediaStreamTrack.id` — unique key for per-stream statistics |

---

## 2. Main Thread → Worker (`postMessage`)

| Message | When Sent | Effect |
| --- | --- | --- |
| `{ type: "init", mode }` | Once, immediately after worker creation | Sets `E2EEMode` (`"off" \| "passthrough" \| "aes-gcm" \| "xchacha20" \| "eavesdropper"`), preloads libsodium WASM if `xchacha20`, replies `{ type: "ready", mode }` |
| `{ type: "setKey", keyIndex, key }` | After PBKDF2 key derivation, before room connection | Imports the 32-byte `ArrayBuffer` copy as a non-extractable WebCrypto `CryptoKey` + raw `Uint8Array` for libsodium |
| `{ type: "label", streamId, participantId }` | On track subscribe / unsubscribe / participant leave | Relabels a reused `RTCRtpReceiver` stream in `StreamStats` |

---

## 3. Worker → Main Thread

| Message | When Sent | Payload |
| --- | --- | --- |
| `{ type: "ready", mode }` | After `init` completes | Confirms worker and WASM (if needed) are initialized |
| `{ type: "stats", streams }` | Every `1000 ms` | Array of `StreamStats` objects (`frames`, `bytes`, `failures`, `cryptoMs`, `maxCryptoMs`, `cipher`, `lastError`, `sampleIn`, `sampleOut`) |
| `{ type: "error", message }` | On worker message handler error | Error string (e.g., invalid key length) |

---

## 4. Invariants

1. **Initialize before connecting:** Create the worker and dispatch `setKey` before connecting to LiveKit.
2. **Attach before negotiation:** Attach sender transforms on `LocalSenderCreated` and receiver transforms inside `mediaTrackAdded` (`track` event). Late attachments are silently ignored by Chrome.
3. **Attach once per transceiver:** LiveKit reuses transceivers when participants join/leave. Never re-assign `endpoint.transform`; send `label` instead.
4. **Fail closed:** In encrypting modes, if no key is loaded, outgoing frames are dropped rather than sent in plaintext. Incoming frames that fail AEAD tag verification are dropped so the decoder requests a keyframe.

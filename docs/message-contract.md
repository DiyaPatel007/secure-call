# Main thread ↔ worker message contract

Source of truth: [`web/src/crypto/protocol.ts`](../web/src/crypto/protocol.ts). Both sides
import those TypeScript types, so a mismatch is a compile error.

There is **one worker per call**, shared by every audio and video stream.

## 1. Transform options (one per track)

Passed when the main thread creates `new RTCRtpScriptTransform(worker, options)`. The worker
receives them in its `rtctransform` event.

| Field | Type | Meaning |
| --- | --- | --- |
| `operation` | `"encrypt" \| "decrypt"` | Outgoing (sender) or incoming (receiver) |
| `kind` | `"audio" \| "video"` | Decides the clear-header size |
| `participantId` | string | Sender's LiveKit participant SID; `""` for an unused receiver. Labels stats only |
| `streamId` | string | `MediaStreamTrack.id`; unique key for statistics |

## 2. Main thread → worker (`postMessage`)

| Message | When | Effect |
| --- | --- | --- |
| `{ type: "init", mode }` | Once, right after creating the worker | Sets the mode; preloads libsodium for `xchacha20`. Worker replies `ready` |
| `{ type: "setKey", keyIndex, key }` | After deriving the room key, before connecting | Imports 32 key bytes; becomes the current encryption key |
| `{ type: "label", streamId, participantId }` | Track subscribed / unsubscribed, participant left | Updates who a (possibly reused) receiver belongs to |

`key` is an `ArrayBuffer` copy. Inside the worker it is imported as a non-extractable WebCrypto key.

## 3. Worker → main thread

| Message | When | Content |
| --- | --- | --- |
| `{ type: "ready", mode }` | After `init` | Worker is ready |
| `{ type: "stats", streams }` | Every second | One `StreamStats` per stream (below) |
| `{ type: "error", message }` | A message handler failed | e.g. invalid key length |

`StreamStats`: `frames`, `bytes`, `failures`, `cryptoMs`, `maxCryptoMs`, `cipher`, `lastError`,
and `sampleIn` / `sampleOut` (first 24 bytes before and after the transform, hex).

## 4. Rules

1. Create the worker and send the key **before** connecting to LiveKit.
2. Attach a sender transform as soon as the `RTCRtpSender` exists, and a receiver transform inside
   the `track` event. Later attachments are ignored by Chrome (see architecture.md §6).
3. Attach **once** per sender/receiver; afterwards only send `label`.
4. The worker never outputs plaintext in an encrypting mode: no key means the frame is dropped.
5. Frames that fail to decrypt are dropped; the decoder then requests a new keyframe.

// The message-passing contract between the main thread (UI) and the E2EE worker.
// Both sides import these types, so a change here is a compile error on the other side
// instead of a silent runtime bug. See docs/message-contract.md for the prose version.

/** What the worker does to each frame. */
export type E2EEMode =
  | "off" //          no worker at all: plain WebRTC (baseline for measurements)
  | "passthrough" //  frames go through the worker unchanged (Stage 4: proves interception)
  | "aes-gcm" //      AES-256-GCM via WebCrypto (Stage 5 default)
  | "xchacha20" //    XChaCha20-Poly1305 via libsodium compiled to WebAssembly
  | "eavesdropper"; // no key: subscribe only and hand encrypted bytes straight to the decoder

/** Cipher IDs written into every encrypted frame's trailer, so receivers auto-detect them. */
export const CIPHER_ID = { "aes-gcm": 1, xchacha20: 2 } as const;
export type CipherName = keyof typeof CIPHER_ID;

/** Passed once per track as RTCRtpScriptTransform options. */
export interface TransformOptions {
  operation: "encrypt" | "decrypt";
  kind: "audio" | "video";
  /** Server-assigned ID (SID) of the participant who SENT this media. Labels statistics. */
  participantId: string;
  /** The MediaStreamTrack id: unique per track, used to label statistics. */
  streamId: string;
}

// ---------- main thread -> worker ----------

export type MainToWorker =
  | { type: "init"; mode: E2EEMode }
  /** 32 raw key bytes. keyIndex lets us rotate keys later without breaking old frames. */
  | { type: "setKey"; keyIndex: number; key: ArrayBuffer }
  /** LiveKit reuses receivers: tell the worker who a stream belongs to now ("" = nobody). */
  | { type: "label"; streamId: string; participantId: string };

// ---------- worker -> main thread ----------

export interface StreamStats {
  streamId: string;
  participantId: string;
  kind: "audio" | "video";
  operation: "encrypt" | "decrypt";
  frames: number; //       frames processed successfully
  bytes: number; //        payload bytes output
  failures: number; //     frames dropped (wrong key, corrupted, no key yet)
  cryptoMs: number; //     total time spent inside encrypt/decrypt
  maxCryptoMs: number; //  slowest single frame
  cipher: CipherName | "none";
  lastError?: string;
  /** First bytes of the most recent frame before and after the transform (hex). */
  sampleIn?: string;
  sampleOut?: string;
}

export type WorkerToMain =
  | { type: "ready"; mode: E2EEMode }
  | { type: "stats"; streams: StreamStats[] }
  | { type: "error"; message: string };

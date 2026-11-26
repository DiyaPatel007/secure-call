// E2EE worker: every encoded audio/video frame passes through here, off the main thread.
//
// The browser gives us one "rtctransform" event per track (RTCRtpScriptTransform). Each
// event carries a readable stream of frames coming out of the encoder (or the network)
// and a writable stream going to the network (or the decoder). We sit in between.

import type {
  E2EEMode,
  MainToWorker,
  StreamStats,
  TransformOptions,
  WorkerToMain,
} from "./protocol";
import { buildAad, clearHeaderBytes, packFrame, parseFrame, toHex } from "./frameFormat";
import { decrypt, encrypt, importKey, loadSodium, type KeyMaterial } from "./ciphers";

// TypeScript's DOM library doesn't describe the worker side of the API, so we name it here.
type EncodedFrame = RTCEncodedVideoFrame | RTCEncodedAudioFrame;
interface ScriptTransformer {
  readable: ReadableStream<EncodedFrame>;
  writable: WritableStream<EncodedFrame>;
  options: TransformOptions;
}
interface TransformEvent extends Event {
  transformer: ScriptTransformer;
}

const post = (msg: WorkerToMain) => postMessage(msg);

let mode: E2EEMode = "passthrough";
const keys = new Map<number, KeyMaterial>();
let currentKeyIndex = -1;
const stats = new Map<string, StreamStats>();

addEventListener("message", async (e: MessageEvent<MainToWorker>) => {
  const msg = e.data;
  try {
    switch (msg.type) {
      case "init":
        mode = msg.mode;
        if (mode === "xchacha20") await loadSodium();
        post({ type: "ready", mode });
        break;
      case "setKey":
        keys.set(msg.keyIndex, await importKey(msg.key));
        currentKeyIndex = msg.keyIndex;
        break;
      case "label": {
        const s = stats.get(msg.streamId);
        if (s) s.participantId = msg.participantId;
        break;
      }
    }
  } catch (err) {
    post({ type: "error", message: String(err) });
  }
});

addEventListener("rtctransform", (event: Event) => {
  const { readable, writable, options } = (event as TransformEvent).transformer;
  const s: StreamStats = {
    streamId: options.streamId,
    participantId: options.participantId,
    kind: options.kind,
    operation: options.operation,
    frames: 0,
    bytes: 0,
    failures: 0,
    cryptoMs: 0,
    maxCryptoMs: 0,
    cipher: mode === "aes-gcm" || mode === "xchacha20" ? mode : "none",
  };
  stats.set(options.streamId, s);

  const transform = new TransformStream<EncodedFrame, EncodedFrame>({
    async transform(frame, controller) {
      const out = await processFrame(frame, options, s);
      if (out) controller.enqueue(out);
    },
  });
  readable
    .pipeThrough(transform)
    .pipeTo(writable)
    .catch((err) => {
      s.lastError = `stream closed: ${err}`;
    });
});

async function processFrame(
  frame: EncodedFrame,
  opt: TransformOptions,
  s: StreamStats,
): Promise<EncodedFrame | null> {
  const data = new Uint8Array(frame.data);
  if (data.length === 0) return frame; // e.g. empty audio (DTX): nothing to protect

  // Stage 4: prove we can see every frame without touching it.
  // Eavesdropper: also passes frames untouched, so the decoder gets ciphertext.
  if (mode === "passthrough" || mode === "eavesdropper" || mode === "off") {
    s.frames++;
    s.bytes += data.length;
    s.sampleIn = s.sampleOut = toHex(data);
    return frame;
  }

  const isKey = "type" in frame && frame.type === "key";
  const headerLen = clearHeaderBytes(opt.kind, isKey);
  const t0 = performance.now();

  try {
    if (opt.operation === "encrypt") {
      const key = keys.get(currentKeyIndex);
      // Never fall back to sending plaintext: no key means no media.
      if (!key) throw new Error("no key yet");
      const header = data.slice(0, headerLen);
      const sealed = await encrypt(mode, key, data.slice(headerLen), buildAad(header));
      frame.data = packFrame(header, sealed.ciphertext, sealed.nonce, currentKeyIndex, mode);
      s.cipher = mode;
    } else {
      const parsed = parseFrame(data, headerLen);
      if (!parsed) throw new Error("not an encrypted frame");
      const key = keys.get(parsed.keyIndex);
      if (!key) throw new Error(`no key with index ${parsed.keyIndex}`);
      const header = parsed.header.slice();
      const plain = await decrypt(
        parsed.cipher,
        key,
        parsed.ciphertext.slice(),
        parsed.nonce.slice(),
        buildAad(header),
      );
      const out = new Uint8Array(header.length + plain.length);
      out.set(header, 0);
      out.set(plain, header.length);
      frame.data = out.buffer;
      s.cipher = parsed.cipher;
    }
  } catch (err) {
    s.failures++;
    s.lastError = err instanceof Error ? err.message || err.name : String(err);
    return null; // drop the frame; the decoder will ask for a new keyframe
  }

  const ms = performance.now() - t0;
  s.cryptoMs += ms;
  s.maxCryptoMs = Math.max(s.maxCryptoMs, ms);
  s.frames++;
  s.bytes += frame.data.byteLength;
  s.sampleIn = toHex(data);
  s.sampleOut = toHex(new Uint8Array(frame.data));
  return frame;
}

// Report statistics once a second (cheap: a few small objects).
setInterval(() => post({ type: "stats", streams: [...stats.values()] }), 1000);

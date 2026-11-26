// Main-thread side of the E2EE pipeline.
// The UI code (useCall) only calls these few methods; everything heavy runs in the worker.

import type { E2EEMode, MainToWorker, StreamStats, TransformOptions, WorkerToMain } from "./protocol";

export class E2EEManager {
  readonly mode: E2EEMode;
  private worker: Worker | null = null;
  private listeners = new Set<(s: StreamStats[]) => void>();
  private ready: Promise<void>;
  lastError: string | null = null;

  constructor(mode: E2EEMode) {
    this.mode = mode;
    if (mode === "off") {
      this.ready = Promise.resolve();
      return;
    }
    if (typeof RTCRtpScriptTransform === "undefined") {
      throw new Error("This browser does not support RTCRtpScriptTransform (needs Chrome 141+, Firefox 117+ or Safari 15.4+).");
    }
    this.worker = new Worker(new URL("./e2ee.worker.ts", import.meta.url), { type: "module" });
    this.ready = new Promise((resolve, reject) => {
      this.worker!.addEventListener("message", (e: MessageEvent<WorkerToMain>) => {
        const msg = e.data;
        if (msg.type === "ready") resolve();
        else if (msg.type === "stats") this.listeners.forEach((fn) => fn(msg.streams));
        else if (msg.type === "error") {
          this.lastError = msg.message;
          reject(new Error(msg.message));
        }
      });
      this.worker!.addEventListener("error", (e) => reject(new Error(e.message)));
    });
    this.send({ type: "init", mode });
  }

  get encrypts(): boolean {
    return this.mode === "aes-gcm" || this.mode === "xchacha20";
  }

  whenReady(): Promise<void> {
    return this.ready;
  }

  /** Hand the worker a 32-byte key. The buffer is copied, never shared. */
  setKey(key: ArrayBuffer, keyIndex = 0) {
    this.send({ type: "setKey", keyIndex, key: key.slice(0) });
  }

  // IMPORTANT (found by testing in Chrome): a transform attached after the connection has
  // been negotiated is silently ignored and frames bypass it, i.e. they'd go out UNENCRYPTED.
  // So attachSender must run as soon as the RTCRtpSender exists, and attachReceiver inside
  // the peer connection's "track" event. useCall wires both to those exact moments.

  // A second, late transform on the same sender/receiver also gets ignored (and replaces the
  // working one), and LiveKit reuses transceivers. So: attach ONCE, then only relabel.
  private attached = new WeakMap<RTCRtpSender | RTCRtpReceiver, string>();

  /** Route an outgoing track through the worker. */
  attachSender(sender: RTCRtpSender, opts: Omit<TransformOptions, "operation">) {
    if (!this.worker || this.mode === "eavesdropper") return;
    this.attachOnce(sender, { ...opts, operation: "encrypt" });
  }

  /** Route an incoming track through the worker. */
  attachReceiver(receiver: RTCRtpReceiver, opts: Omit<TransformOptions, "operation">) {
    if (!this.worker) return;
    this.attachOnce(receiver, { ...opts, operation: "decrypt" });
  }

  /** Record who a receiver currently belongs to ("" = unused). Only affects statistics. */
  label(endpoint: RTCRtpSender | RTCRtpReceiver, participantId: string) {
    const streamId = this.attached.get(endpoint);
    if (streamId) this.send({ type: "label", streamId, participantId });
  }

  private attachOnce(endpoint: RTCRtpSender | RTCRtpReceiver, opts: TransformOptions) {
    const existing = this.attached.get(endpoint);
    if (existing) {
      this.send({ type: "label", streamId: existing, participantId: opts.participantId });
      return;
    }
    this.attached.set(endpoint, opts.streamId);
    endpoint.transform = new RTCRtpScriptTransform(this.worker!, opts);
  }

  onStats(fn: (s: StreamStats[]) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  dispose() {
    this.worker?.terminate();
    this.worker = null;
    this.listeners.clear();
  }

  private send(msg: MainToWorker) {
    this.worker?.postMessage(msg);
  }
}

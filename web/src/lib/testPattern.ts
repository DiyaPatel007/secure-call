// A synthetic "camera": an animated canvas turned into a video track.
// Used when no real webcam is available (automated tests, the in-app browser),
// and later to check that encrypted video still decodes to the exact same picture.

import { LocalVideoTrack } from "livekit-client";

export function createTestPatternTrack(label: string): LocalVideoTrack {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d")!;
  const bars = ["#e6e6e6", "#e6e600", "#00e6e6", "#00e600", "#e600e6", "#e60000", "#0000e6"];
  const start = performance.now();

  let frame = 0;
  const timer = setInterval(() => {
    const w = canvas.width / bars.length;
    bars.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(i * w, 0, w, canvas.height);
    });
    // A moving square proves frames keep flowing (a frozen picture would stop it).
    const x = (frame * 4) % (canvas.width - 60);
    ctx.fillStyle = "#111";
    ctx.fillRect(x, canvas.height - 90, 60, 60);
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(0, 0, canvas.width, 56);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 28px sans-serif";
    const seconds = ((performance.now() - start) / 1000).toFixed(1);
    ctx.fillText(`${label} · test pattern · ${seconds}s`, 16, 38);
    frame++;
  }, 1000 / 30);

  const [mediaTrack] = canvas.captureStream(30).getVideoTracks();
  // Stop drawing once the track is stopped (e.g. on leave).
  mediaTrack.addEventListener("ended", () => clearInterval(timer));
  const originalStop = mediaTrack.stop.bind(mediaTrack);
  mediaTrack.stop = () => {
    clearInterval(timer);
    originalStop();
  };

  return new LocalVideoTrack(mediaTrack, undefined, true);
}

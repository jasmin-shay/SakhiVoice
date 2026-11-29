import { useEffect, useRef, useState } from "react";

// Camera for reading a paper.
// Checks light and shake, guides by voice, and takes the photo by itself when the picture is steady.
// The photo is never saved on the phone.

const DARK = 45; // average brightness below this = too dark
const STEADY = 10; // picture change below this = phone is still
const SHARP = 6; // edge strength above this = paper is in focus

export default function DocCamera({ onCapture, onCancel, onHint, onError, captureLabel, cancelLabel }) {
  const video = useRef(null);
  const small = useRef(null);
  const [ready, setReady] = useState(false);
  const captured = useRef(false);

  const capture = () => {
    const v = video.current;
    if (!v || captured.current || v.readyState < 2) return;
    captured.current = true;
    const scale = Math.min(1, 1400 / v.videoWidth); // smaller photo = faster upload
    const c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
    c.toBlob((blob) => blob && onCapture(blob), "image/jpeg", 0.8);
  };

  useEffect(() => {
    let stream = null;
    let timer = null;
    let prev = null;
    let steadyCount = 0;
    let lastHint = 0;

    const hint = (key) => {
      const now = Date.now();
      if (now - lastHint > 5000) {
        lastHint = now;
        onHint?.(key);
      }
    };

    // Look at a tiny grey copy of the picture: brightness, shake and sharpness
    const check = () => {
      const v = video.current;
      if (captured.current || !v || v.readyState < 2) return;
      const w = 160;
      const h = Math.round((v.videoHeight / v.videoWidth) * w) || 120;
      const c = small.current;
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(v, 0, 0, w, h);
      const px = ctx.getImageData(0, 0, w, h).data;
      const grey = new Float32Array(w * h);
      let sum = 0;
      for (let i = 0; i < w * h; i++) {
        grey[i] = 0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2];
        sum += grey[i];
      }
      const bright = sum / (w * h);
      let edges = 0;
      for (let y = 0; y < h; y++)
        for (let x = 1; x < w; x++) edges += Math.abs(grey[y * w + x] - grey[y * w + x - 1]);
      const sharp = edges / (w * h);
      let move = 0;
      if (prev) for (let i = 0; i < grey.length; i++) move += Math.abs(grey[i] - prev[i]);
      move = prev ? move / grey.length : 99;
      prev = grey;

      if (bright < DARK) {
        steadyCount = 0;
        return hint("docDark");
      }
      if (move > STEADY || sharp < SHARP) {
        steadyCount = 0;
        return hint("docStill");
      }
      steadyCount++;
      if (steadyCount >= 2) capture(); // steady for about 1 second
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false
        });
      } catch {
        onError?.();
        return;
      }
      video.current.srcObject = stream;
      await video.current.play().catch(() => {});
      setReady(true);
      timer = setInterval(check, 500);
    })();

    return () => {
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="scanner">
      <video ref={video} playsInline muted />
      <div className="doc-box" />
      <canvas ref={small} hidden />
      <div className="doc-actions">
        <button className="big go" onClick={capture} disabled={!ready}>
          📷 {captureLabel}
        </button>
        <button className="big no" onClick={onCancel}>
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}

import { useEffect, useRef } from "react";

// Camera QR scanner for "Scan & Pay".
// Uses the phone's built-in QR reader where it exists (Android Chrome), otherwise the jsQR library (iPhone, laptop).
// Nothing is saved or uploaded: each camera frame is read on the phone and thrown away.

export default function Scanner({ onResult, onCancel, onHint, onError, cancelLabel }) {
  const video = useRef(null);
  const canvas = useRef(null);

  useEffect(() => {
    let stream = null;
    let timer = null;
    let hintTimer = null;
    let done = false;
    let detector = null;
    let jsQR = null;

    const stop = () => {
      done = true;
      clearInterval(timer);
      clearTimeout(hintTimer);
      stream?.getTracks().forEach((t) => t.stop());
    };

    const readFrame = async () => {
      const v = video.current;
      if (done || !v || v.readyState < 2) return null;
      if (detector) {
        const codes = await detector.detect(v);
        return codes[0]?.rawValue || null;
      }
      if (!jsQR) return null;
      const c = canvas.current;
      const w = Math.min(640, v.videoWidth);
      const h = Math.round((v.videoHeight / v.videoWidth) * w);
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(v, 0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      return jsQR(img.data, w, h)?.data || null;
    };

    (async () => {
      try {
        if ("BarcodeDetector" in window) detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      } catch {
        detector = null;
      }
      if (!detector) {
        try {
          jsQR = (await import("jsqr")).default;
        } catch {
          jsQR = null;
        }
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      } catch {
        onError?.();
        return;
      }
      if (done) return stop();
      video.current.srcObject = stream;
      await video.current.play().catch(() => {});
      // If nothing is found for a while, Sakhi gives a hint
      hintTimer = setTimeout(() => !done && onHint?.(), 7000);
      timer = setInterval(async () => {
        try {
          const text = await readFrame();
          if (text && !done) {
            stop();
            onResult(text);
          }
        } catch {
          /* try the next frame */
        }
      }, 300);
    })();

    return stop;
  }, []);

  return (
    <div className="scanner">
      <video ref={video} playsInline muted />
      <div className="scan-box" />
      <canvas ref={canvas} hidden />
      <button className="big no scan-cancel" onClick={onCancel}>
        {cancelLabel}
      </button>
    </div>
  );
}

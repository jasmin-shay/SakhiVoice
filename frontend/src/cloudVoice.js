// Sakhi Voice: Indian voice service (through our backend, key stays on the server).
// Works the same on iPhone, Android and laptop.

import { LANGS } from "./voice.js";

// ---------- Speaking ----------

let player = null;

// A tiny silent sound, used to "unlock" audio on iPhone during a tap
function silentWavUrl() {
  const n = 800;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  w(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 16000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

let silentUrl = null;

// Call this inside a tap. iPhone only plays audio from an element that was started by a tap.
export function unlockAudio() {
  if (!player) player = new Audio();
  if (!silentUrl) silentUrl = silentWavUrl();
  player.src = silentUrl;
  player.play().catch(() => {});
}

export function stopCloudSpeaking() {
  if (player) player.pause();
}

// Sentences Sakhi has already spoken are kept in memory, so they play instantly next time
const voiceCache = new Map();

async function fetchVoice(text, lang) {
  const key = lang + "|" + text;
  if (voiceCache.has(key)) return voiceCache.get(key);
  const r = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, lang: LANGS[lang].code })
  });
  if (!r.ok) return null;
  const { audio } = await r.json();
  if (audio && voiceCache.size < 60) voiceCache.set(key, audio);
  return audio || null;
}

// Fetch common sentences early, so they are ready when needed
export function preloadVoice(texts, lang) {
  texts.forEach((t) => fetchVoice(t, lang).catch(() => {}));
}

// Returns true if Sakhi spoke using the Indian voice service
export async function cloudSpeak(text, lang, onDone) {
  try {
    const audio = await fetchVoice(text, lang);
    if (!audio) return false;
    if (!player) player = new Audio();
    player.onended = () => onDone?.();
    player.onerror = () => onDone?.();
    player.src = "data:audio/wav;base64," + audio;
    await player.play();
    return true;
  } catch {
    return false;
  }
}

// ---------- Listening ----------

function pickMime() {
  const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
  if (typeof MediaRecorder === "undefined") return null;
  return types.find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
}

export const recordingSupported =
  typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined";

const SPEECH_LEVEL = 0.02; // loudness that counts as talking
const SILENCE_MS = 1000; // stop after this much quiet, once the user has spoken
const MAX_MS = 12000; // never record longer than this

// Records the user's voice. Stops on release (hold), on silence (tap), or on stop().
// onDone(blob) gets the audio, or null if nothing was recorded. onError(code) if the mic is blocked.
export function startRecording({ onDone, onError }) {
  // Create the audio checker during the tap so it is allowed to run on iPhone
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = Ctx ? new Ctx() : null;
  ctx?.resume?.();

  let recorder = null;
  let stream = null;
  let stopped = false;
  let timer = null;
  const chunks = [];

  const cleanup = () => {
    clearInterval(timer);
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close?.().catch(() => {});
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    else {
      cleanup();
      onDone?.(null);
    }
  };

  navigator.mediaDevices
    .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    .then((s) => {
      stream = s;
      if (stopped) {
        cleanup();
        onDone?.(null);
        return;
      }
      const mime = pickMime();
      recorder = mime ? new MediaRecorder(s, { mimeType: mime }) : new MediaRecorder(s);
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        cleanup();
        const blob = chunks.length ? new Blob(chunks, { type: recorder.mimeType || mime || "audio/webm" }) : null;
        onDone?.(blob && blob.size > 1000 ? blob : null);
      };
      recorder.start();

      // Silence detection: stop by itself after the user finishes talking
      const started = Date.now();
      let spoke = false;
      let quietSince = 0;
      let analyser = null;
      if (ctx) {
        analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        ctx.createMediaStreamSource(s).connect(analyser);
      }
      const data = new Float32Array(1024);
      timer = setInterval(() => {
        const now = Date.now();
        if (now - started > MAX_MS) return stop();
        if (!analyser) return;
        analyser.getFloatTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        const level = Math.sqrt(sum / data.length);
        if (level > SPEECH_LEVEL) {
          spoke = true;
          quietSince = 0;
        } else if (spoke) {
          quietSince ||= now;
          if (now - quietSince > SILENCE_MS) stop();
        }
      }, 100);
    })
    .catch((e) => {
      stopped = true;
      cleanup();
      onError?.(e?.name === "NotAllowedError" ? "not-allowed" : "error");
    });

  return { stop };
}

// Sends the recording to our backend, which asks the Indian speech service
export async function transcribe(blob) {
  const r = await fetch("/api/stt", {
    method: "POST",
    headers: { "Content-Type": blob.type || "audio/webm" },
    body: blob
  });
  if (!r.ok) throw new Error("stt failed");
  return r.json(); // { transcript, language, probability }
}

// "ta-IN" -> "ta"
export function shortLang(code) {
  const k = String(code || "").slice(0, 2);
  return LANGS[k] ? k : null;
}

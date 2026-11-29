import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { contacts } from "./contacts.js";

const app = express();
const PORT = process.env.PORT || 4000;
const AI_KEY = (process.env.AI_API_KEY || "").trim();
const SARVAM_KEY = (process.env.SARVAM_API_KEY || "").trim();
const SARVAM = "https://api.sarvam.ai";

app.use(cors());
app.use(express.json());

// Health check
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", app: "Sakhi Voice" });
});

// Tells the frontend which optional keys are set
app.get("/api/config", (_req, res) => {
  res.json({
    aiEnabled: AI_KEY.length > 0,
    voiceCloud: SARVAM_KEY.length > 0,
    message: SARVAM_KEY
      ? "Indian voice service on."
      : "Indian voice key not set. Using this device's built-in voice."
  });
});

// Demo contact list
app.get("/api/contacts", (_req, res) => {
  res.json(contacts);
});

// Try each request body in turn, so a small API change does not break Sakhi
async function sarvamJson(path, bodies) {
  let last = null;
  for (const body of bodies) {
    const r = await fetch(SARVAM + path, {
      method: "POST",
      headers: { "api-subscription-key": SARVAM_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok) return data;
    last = { status: r.status, data };
    if (r.status !== 400 && r.status !== 422) break; // only retry when the request shape was rejected
  }
  throw last;
}

// Speech to text: any Indian language, mixed speech allowed, language detected automatically
app.post("/api/stt", express.raw({ type: () => true, limit: "10mb" }), async (req, res) => {
  if (!SARVAM_KEY) return res.status(503).json({ error: "key not set" });
  if (!req.body || !req.body.length) return res.status(400).json({ error: "no audio" });

  const type = (req.headers["content-type"] || "audio/webm").split(";")[0];
  const ext = type.includes("mp4") || type.includes("m4a") ? "m4a" : type.includes("ogg") ? "ogg" : type.includes("wav") ? "wav" : "webm";

  const attempt = async (withMode) => {
    const form = new FormData();
    form.append("file", new Blob([req.body], { type }), `speech.${ext}`);
    form.append("model", "saaras:v4");
    form.append("language_code", "unknown");
    if (withMode) form.append("mode", "codemix"); // keeps English names and numbers in English letters
    return fetch(SARVAM + "/speech-to-text", {
      method: "POST",
      headers: { "api-subscription-key": SARVAM_KEY },
      body: form
    });
  };

  try {
    let r = await attempt(true);
    if (r.status === 400 || r.status === 422) r = await attempt(false);
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(502).json({ error: "speech service failed", detail: data });
    res.json({
      transcript: (data.transcript || "").trim(),
      language: data.language_code || null,
      probability: data.language_probability ?? null
    });
  } catch (e) {
    res.status(502).json({ error: "speech service not reachable" });
  }
});

// Text to speech: Sakhi's voice in Indian languages, returned as base64 WAV
app.post("/api/tts", async (req, res) => {
  if (!SARVAM_KEY) return res.status(503).json({ error: "key not set" });
  const text = String(req.body?.text || "").slice(0, 500);
  const lang = String(req.body?.lang || "en-IN");
  if (!text) return res.status(400).json({ error: "no text" });

  try {
    const data = await sarvamJson("/text-to-speech", [
      { text, language_code: lang, model: "bulbul:v3", speaker: "priya", pace: 0.95, speech_sample_rate: 16000 },
      { text, language_code: lang, model: "bulbul:v3", speaker: "priya", pace: 0.95 },
      { text, target_language_code: lang, model: "bulbul:v3", speaker: "priya", pace: 0.95 },
      { text, target_language_code: lang, pace: 0.9 },
      { inputs: [text], target_language_code: lang }
    ]);
    const audio = data.audios?.[0];
    if (!audio) return res.status(502).json({ error: "no audio returned" });
    res.json({ audio });
  } catch (e) {
    res.status(502).json({ error: "voice service failed", detail: e?.data || null });
  }
});

// ---------- Read a paper (camera) ----------
// Photo -> Sarvam Document AI (OCR, all Indian languages) -> Sarvam chat explains it simply.
// Nothing is saved: the photo is only held in memory while it is being read.

// CRC-32, needed for a ZIP file
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Document AI takes PDF or a ZIP of page images, so the photo is wrapped in a small ZIP (no compression)
function zipOne(name, data) {
  const nameBuf = Buffer.from(name);
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(0, 8); // stored
  local.writeUInt32LE(0, 10);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt32LE(0, 12);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE(0, 38);
  central.writeUInt32LE(0, 42);
  const localSize = 30 + nameBuf.length + data.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + nameBuf.length, 12);
  end.writeUInt32LE(localSize, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([local, nameBuf, data, central, nameBuf, end]);
}

// Collect the readable text from whatever JSON the OCR returns
function collectText(node, out = []) {
  if (typeof node === "string") return out;
  if (Array.isArray(node)) node.forEach((n) => collectText(n, out));
  else if (node && typeof node === "object")
    for (const [k, v] of Object.entries(node)) {
      if (typeof v === "string" && ["text", "markdown", "md", "content", "html"].includes(k)) out.push(v);
      else collectText(v, out);
    }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LANG_NAMES = { "en-IN": "English", "ta-IN": "Tamil", "ml-IN": "Malayalam", "hi-IN": "Hindi" };

async function ocrImage(image, type) {
  const ext = type.includes("png") ? "png" : "jpg";
  const form = new FormData();
  form.append("file", new Blob([zipOne(`page_001.${ext}`, image)], { type: "application/zip" }), "page.zip");
  form.append("output_format", "md");
  const headers = { "api-subscription-key": SARVAM_KEY };

  const start = await fetch(SARVAM + "/doc-ai/v1/job/parse", { method: "POST", headers, body: form });
  const job = await start.json().catch(() => ({}));
  if (!start.ok || !job.job_id) throw { step: "start", status: start.status, data: job };

  // Wait for the reading to finish (up to about 90 seconds)
  for (let i = 0; i < 90; i++) {
    await sleep(1000);
    const st = await fetch(`${SARVAM}/doc-ai/v1/job/${job.job_id}/status`, { headers }).then((r) => r.json());
    if (["completed", "partially_completed"].includes(st.status)) break;
    if (["failed", "rejected"].includes(st.status)) throw { step: "status", data: st };
  }
  const res = await fetch(`${SARVAM}/doc-ai/v1/job/${job.job_id}/results`, { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw { step: "results", status: res.status, data };
  return collectText(data)
    .join("\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+\n/g, "\n")
    .trim()
    .slice(0, 6000);
}

async function explainDoc(text, lang) {
  const language = LANG_NAMES[lang] || "English";
  const messages = [
    {
      role: "system",
      content:
        `You help elderly people in India understand any paper, bill, letter, medicine strip, label or screen they photograph. ` +
        `Reply only in ${language}, in simple spoken words, in at most 3 short sentences. ` +
        "Say what it is and the one or two things that matter most to them (for example an amount to pay, a last date, what the medicine is for, who sent the letter). " +
        "Only mention details that are actually in the text. Never say that something is missing or not found. " +
        "Never invent details. Only if the text is truly unreadable, say the photo was not clear and ask them to try again in better light."
    },
    { role: "user", content: "Text read from the paper:\n\n" + text }
  ];
  const data = await sarvamJsonAt("/v1/chat/completions", [
    { model: "sarvam-105b-conversations", messages, temperature: 0.2, max_tokens: 400, reasoning_effort: null },
    { model: "sarvam-105b-conversations", messages, temperature: 0.2, max_tokens: 400 },
    { model: "sarvam-105b", messages, temperature: 0.2, max_tokens: 400 }
  ]);
  const answer = data.choices?.[0]?.message?.content || "";
  return answer.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

// Same as sarvamJson, but for any path
async function sarvamJsonAt(path, bodies) {
  return sarvamJson(path, bodies);
}

app.post("/api/read-doc", express.raw({ type: () => true, limit: "15mb" }), async (req, res) => {
  if (!SARVAM_KEY) return res.status(503).json({ error: "key not set" });
  if (!req.body || !req.body.length) return res.status(400).json({ error: "no image" });
  const lang = String(req.headers["x-lang"] || "en-IN");
  try {
    const text = await ocrImage(req.body, String(req.headers["content-type"] || "image/jpeg"));
    if (!text || text.length < 15) return res.json({ summary: "", text });
    const summary = await explainDoc(text, lang);
    res.json({ summary, text });
  } catch (e) {
    console.error("read-doc failed:", JSON.stringify(e).slice(0, 500));
    res.status(502).json({ error: "could not read the paper" });
  }
});

// ---------- Ask a question about a paper that was just read ----------
// The text comes from the user's own phone (it is kept only in that page's memory), and is not saved here.
app.post("/api/doc-ask", async (req, res) => {
  if (!SARVAM_KEY) return res.status(503).json({ error: "key not set" });
  const text = String(req.body?.text || "").slice(0, 6000);
  const question = String(req.body?.question || "").slice(0, 500);
  const language = LANG_NAMES[String(req.body?.lang || "en-IN")] || "English";
  if (!text || !question) return res.status(400).json({ error: "missing text or question" });
  const messages = [
    {
      role: "system",
      content:
        `You help an elderly person in India understand a paper they photographed. Answer their question in ${language}, ` +
        "in simple spoken words, in at most 3 short sentences, using only the paper's text below. " +
        "If the paper does not answer the question, say so kindly in one sentence. Never invent details.\n\nPaper text:\n" + text
    },
    { role: "user", content: question }
  ];
  try {
    const data = await sarvamJson("/v1/chat/completions", [
      { model: "sarvam-105b-conversations", messages, temperature: 0.2, max_tokens: 300, reasoning_effort: null },
      { model: "sarvam-105b-conversations", messages, temperature: 0.2, max_tokens: 300 },
      { model: "sarvam-105b", messages, temperature: 0.2, max_tokens: 300 }
    ]);
    const answer = (data.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    res.json({ answer });
  } catch (e) {
    console.error("doc-ask failed:", JSON.stringify(e).slice(0, 300));
    res.status(502).json({ error: "could not answer" });
  }
});

// ---------- Talk like an assistant ----------
// Any question the rules can't handle: Sakhi answers like an AI, knowing what is on the screen right now.
app.post("/api/chat", async (req, res) => {
  if (!SARVAM_KEY) return res.status(503).json({ error: "key not set" });
  const text = String(req.body?.text || "").slice(0, 800);
  const screen = String(req.body?.screen || "the home screen").slice(0, 800);
  const language = LANG_NAMES[String(req.body?.lang || "en-IN")] || "English";
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];
  if (!text) return res.status(400).json({ error: "no text" });
  const messages = [
    {
      role: "system",
      content:
        "You are Sakhi, a kind voice assistant on the phone of an elderly person in India who is not comfortable with technology. " +
        `Always reply in ${language}, in simple spoken words, in at most 2 or 3 short sentences. ` +
        "You can help them send money by UPI, send WhatsApp messages, make calls, scan a shop's QR code and read papers. " +
        "If they ask how to do something on the screen, tell them exactly which button to tap, using the screen description. " +
        "If you need to know something to help them, ask one short question. " +
        "Never ask for or repeat a UPI PIN, OTP or password; tell them to type the PIN only inside their payment app. " +
        "Never give medical, legal or investment advice; suggest asking a doctor or family member.\n\n" +
        "What is on the screen now: " + screen
    },
    ...history
      .filter((h) => h && ["user", "assistant"].includes(h.role))
      .map((h) => ({ role: h.role, content: String(h.content || "").slice(0, 500) })),
    { role: "user", content: text }
  ];
  try {
    const data = await sarvamJson("/v1/chat/completions", [
      { model: "sarvam-105b-conversations", messages, temperature: 0.3, max_tokens: 300, reasoning_effort: null },
      { model: "sarvam-105b-conversations", messages, temperature: 0.3, max_tokens: 300 },
      { model: "sarvam-105b", messages, temperature: 0.3, max_tokens: 300 }
    ]);
    const answer = (data.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    res.json({ answer });
  } catch (e) {
    console.error("chat failed:", JSON.stringify(e).slice(0, 300));
    res.status(502).json({ error: "could not answer" });
  }
});

// ---------- Write a WhatsApp message from what the user said ----------
// "Tell Jasna I'm not coming today, and ask her if she is coming" -> "I'm not coming today. Are you coming today?"
app.post("/api/compose", async (req, res) => {
  if (!SARVAM_KEY) return res.status(503).json({ error: "key not set" });
  const said = String(req.body?.text || "").slice(0, 1000);
  const name = String(req.body?.name || "them").slice(0, 60);
  if (!said) return res.status(400).json({ error: "no text" });
  const messages = [
    {
      role: "system",
      content:
        "An elderly person in India is asking their phone assistant to send a WhatsApp message to " + name + ". " +
        "Write ONLY the message itself, as the user speaking directly to " + name + ", in the same language and script the user mostly used " +
        "(keep English words they used, like names or 'program'). " +
        "Turn instructions into the actual words: 'tell her I am not coming today' becomes 'I am not coming today.' and " +
        "'ask her if she is coming' becomes 'Are you coming today?'. " +
        "Keep every piece of information they asked to send, in order. Add nothing else: no greeting, no explanation, no quotes. " +
        "Do not include the instructions to you ('send a message', 'tell', 'ask', the person's name as the receiver). " +
        "If they did not say what the message should say, reply exactly: NONE"
    },
    { role: "user", content: said }
  ];
  try {
    const data = await sarvamJson("/v1/chat/completions", [
      { model: "sarvam-105b-conversations", messages, temperature: 0.1, max_tokens: 300, reasoning_effort: null },
      { model: "sarvam-105b-conversations", messages, temperature: 0.1, max_tokens: 300 },
      { model: "sarvam-105b", messages, temperature: 0.1, max_tokens: 300 }
    ]);
    let msg = (data.choices?.[0]?.message?.content || "")
      .replace(/<think>[\s\S]*?<\/think>/g, "")
      .trim()
      .replace(/^["“”'']+|["“”'']+$/g, "")
      .trim();
    if (/^NONE\.?$/i.test(msg)) msg = "";
    res.json({ message: msg });
  } catch (e) {
    console.error("compose failed:", JSON.stringify(e).slice(0, 300));
    res.status(502).json({ error: "could not write the message" });
  }
});

// Hosting (Render): the built website is copied into ./public and served from here.
// Docker Compose does not use this; there nginx serves the website.
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
if (fs.existsSync(PUBLIC)) {
  app.use(express.static(PUBLIC));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(PUBLIC, "index.html")));
}

app.listen(PORT, () => {
  console.log(`Sakhi Voice backend running on port ${PORT}`);
});

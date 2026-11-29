// Sakhi Voice: listening and speaking, using the browser's built-in speech (no API key).

const SR = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);

export const voiceSupported = Boolean(SR) && "speechSynthesis" in window;

export const LANGS = {
  en: { code: "en-IN", label: "English" },
  ta: { code: "ta-IN", label: "தமிழ்" },
  ml: { code: "ml-IN", label: "മലയാളം" },
  hi: { code: "hi-IN", label: "हिंदी" }
};

const SCRIPTS = {
  ta: /[஀-௿]/g,
  ml: /[ഀ-ൿ]/g,
  hi: /[ऀ-ॿ]/g
};

// Reply in the user's chosen language, unless they clearly spoke in another Indian language.
// Mixed speech like "Jasmin-ku 500 anuppu" stays in the chosen language.
export function replyLang(text, chosen) {
  let best = chosen;
  let bestCount = 0;
  for (const [lang, re] of Object.entries(SCRIPTS)) {
    const n = (text.match(re) || []).length;
    if (n > bestCount) {
      best = lang;
      bestCount = n;
    }
  }
  return best;
}

const WAKE_WORDS = ["sakhi", "saki", "sakhee", "sakki", "सखी", "सखि", "சகி", "சக்கி", "സഖി", "സഖീ"];

export function isWakeWord(text) {
  const t = text.toLowerCase();
  return WAKE_WORDS.some((w) => t.includes(w));
}

// Below this, Sakhi asks the user to repeat instead of guessing.
// Chrome sometimes reports 0 when it does not know, so 0 means "unknown", not "bad".
const MIN_CONFIDENCE = 0.45;

export function createListener({ lang, continuous = false, onText, onInterim, onUnclear, onNothing, onError, onEnd }) {
  const rec = new SR();
  rec.lang = LANGS[lang].code;
  rec.continuous = continuous;
  rec.interimResults = true; // show words live while the user speaks
  rec.maxAlternatives = 1;

  let heard = false;
  let failed = false;
  let partial = ""; // last words heard before the final result
  let running = false;

  rec.onstart = () => {
    running = true;
  };

  rec.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const result = e.results[i];
      const { transcript, confidence } = result[0];
      const text = transcript.trim();
      if (!text) continue;
      if (!result.isFinal) {
        partial = text;
        onInterim?.(text);
        continue;
      }
      heard = true;
      partial = "";
      if (confidence > 0 && confidence < MIN_CONFIDENCE) onUnclear?.(text);
      else onText?.(text);
    }
  };

  rec.onerror = (e) => {
    if (e.error === "no-speech" || e.error === "aborted") return; // silence is handled in onend
    failed = true;
    onError?.(e.error);
  };

  rec.onend = () => {
    running = false;
    if (!heard && !failed && !continuous) {
      // If the button was released before Chrome finished, use the words it already heard
      if (partial) onText?.(partial);
      else onNothing?.();
    }
    onEnd?.();
  };

  const safe = (fn) => () => {
    try {
      fn();
    } catch {
      /* already started or stopped */
    }
  };

  return {
    start: safe(() => rec.start()),
    stop: safe(() => rec.stop()),
    abort: safe(() => rec.abort()),
    get active() {
      return running;
    }
  };
}

let voices = [];
if (typeof window !== "undefined" && "speechSynthesis" in window) {
  const load = () => {
    voices = window.speechSynthesis.getVoices();
  };
  load();
  window.speechSynthesis.onvoiceschanged = load;
}

function findVoice(lang) {
  if (!voices.length && "speechSynthesis" in window) voices = window.speechSynthesis.getVoices();
  const code = LANGS[lang].code;
  return voices.find((v) => v.lang === code) || voices.find((v) => v.lang.startsWith(lang)) || null;
}

// Does this device have a voice for this language? (Windows often has no Tamil or Malayalam voice)
export function hasVoice(lang) {
  return Boolean(findVoice(lang));
}

// Sakhi speaks slowly, in the given language
export function speak(text, lang, onDone) {
  const voice = "speechSynthesis" in window ? findVoice(lang) : null;
  if (!voice) {
    // No voice for this language on this device: the reply is still shown on screen
    setTimeout(() => onDone?.(), 1200);
    return false;
  }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = voice.lang;
  u.voice = voice;
  u.rate = 0.9;
  u.onend = () => onDone?.();
  u.onerror = () => onDone?.();
  window.speechSynthesis.speak(u);
  return true;
}

export function stopSpeaking() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}

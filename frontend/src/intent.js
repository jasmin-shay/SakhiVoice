// Sakhi Voice: understanding what the user wants, with simple rules (no API key needed).
// Works for English, Tamil, Malayalam, Hindi and mixed speech like "Jasmin-ku 500 anuppu".

// ---------- Cleaning ----------

function tokens(text) {
  return text
    .toLowerCase()
    .replace(/[₹,.!?;:"'“”‘’()\-–]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function hasWord(text, words) {
  const low = text.toLowerCase();
  const toks = tokens(text);
  return words.some((w) => (/^[a-z ]+$/.test(w) ? (w.includes(" ") ? low.includes(w) : toks.includes(w)) : low.includes(w)));
}

// ---------- What does the user want? ----------

const PAY_WORDS = [
  // English
  "send", "pay", "transfer", "give", "money", "rupees", "rupee", "rs",
  // Tamil (and Tamil in English letters)
  "அனுப்பு", "அனுப்ப", "அனுப்புங்க", "கொடு", "பணம்", "காசு", "ரூபாய்", "anuppu", "anuppunga", "kudu", "kodu", "panam", "kaasu",
  // Malayalam
  "അയക്ക്", "അയയ്ക്ക", "അയച്ചു", "കൊടുക്ക്", "പണം", "പൈസ", "രൂപ", "ayakk", "ayakku", "kodukk", "kodukku", "paisa", "panam",
  // Hindi
  "भेज", "भेजो", "भेजना", "भेजिए", "दे दो", "पैसे", "पैसा", "रुपये", "रुपए", "bhej", "bhejo", "paise", "rupaye"
];

// Did the user actually say "send / pay / anuppu..." (not just a number)?
export function hasPayWords(text) {
  return hasWord(text, PAY_WORDS);
}

const SCAN_WORDS = ["scan", "qr", "ஸ்கேன்", "സ്കാൻ", "स्कैन", "क्यूआर"];

const READ_WORDS = [
  "read", "paper", "document", "letter", "bill", "receipt",
  "படி", "படிங்க", "காகிதம்", "கடிதம்", "பேப்பர்", "padi", "paper",
  "വായിക്ക്", "വായിക്കൂ", "കടലാസ്", "കത്ത്", "പേപ്പർ", "vaayikk", "vayikku",
  "पढ़ो", "पढ़िए", "पढ़", "कागज़", "कागज", "चिट्ठी", "पत्र", "padho"
];

const CALL_WORDS = [
  "call", "phone", "ring", "dial",
  "கால்", "கூப்பிடு", "கூப்பிடுங்க", "போன்", "ஃபோன்", "kooppidu", "koopidu",
  "വിളിക്ക്", "വിളിക്കൂ", "വിളിക്കുക", "കോൾ", "ഫോൺ", "vilikk", "vilikku",
  "कॉल", "फोन", "फ़ोन", "लगाओ", "लगा दो"
];

const MSG_WORDS = [
  "tell", "message", "msg", "whatsapp", "text", "inform",
  "சொல்லு", "சொல்லுங்க", "சொல்லிடு", "மெசேஜ்", "செய்தி", "தகவல்", "sollu", "sollunga",
  "പറയ്", "പറയൂ", "പറഞ്ഞേക്ക്", "പറയണം", "മെസ്സേജ്", "മെസേജ്", "സന്ദേശം", "അറിയിക്ക്", "paray", "parayu", "parayoo",
  "बोलो", "बोल दो", "बताओ", "बता दो", "कहो", "कह दो", "मैसेज", "संदेश", "bolo", "batao", "kaho"
];

// Indian-language command words often get endings, so also match the start of a word
function hasCommand(text, words) {
  if (hasWord(text, words)) return true;
  const toks = tokens(text);
  return words.some((w) => !/^[a-z ]+$/.test(w) && w.length >= 3 && toks.some((t) => t.startsWith(w.replace(/[\u0BCD\u0D4D]$/, ""))));
}

export function detectIntent(text) {
  if (hasWord(text, SCAN_WORDS)) return "scan";
  if (hasCommand(text, READ_WORDS) && !hasWord(text, PAY_WORDS)) return "read";
  const ph = parsePhone(text);
  if (hasCommand(text, CALL_WORDS) && !parseAmount(ph ? ph.rest : text)) return "call";
  if (hasCommand(text, MSG_WORDS)) return "message";
  if (hasWord(text, PAY_WORDS) || parseAmount(text) || parsePhone(text)) return "pay";
  return null;
}

// ---------- Phone numbers ----------
// "98765 43210", "+91 98765-43210", or spoken digit by digit: "nine eight seven...", "ஒன்பது எட்டு...", "നൗ ആഠ്..."

const DIGIT_WORDS = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  "शून्य": 0, "जीरो": 0, "ज़ीरो": 0, "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5, "छह": 6, "छः": 6, "सात": 7, "आठ": 8, "नौ": 9,
  "பூஜ்ஜியம்": 0, "ஜீரோ": 0, "ஒன்று": 1, "இரண்டு": 2, "மூன்று": 3, "நான்கு": 4, "ஐந்து": 5, "ஆறு": 6, "ஏழு": 7, "எட்டு": 8, "ஒன்பது": 9,
  "പൂജ്യം": 0, "സീറോ": 0, "ഒന്ന്": 1, "രണ്ട്": 2, "മൂന്ന്": 3, "നാല്": 4, "അഞ്ച്": 5, "ആറ്": 6, "ഏഴ്": 7, "എട്ട്": 8, "ഒമ്പത്": 9
};

function digitOf(tok) {
  if (/^\d$/.test(tok)) return tok; // single digits only; "200" is an amount
  if (tok in DIGIT_WORDS) return String(DIGIT_WORDS[tok]);
  return null;
}

// Returns { phone: "9876543210", rest: text without the number } or null
export function parsePhone(text) {
  const joined = text.replace(/(\d)[\s-]+(?=\d)/g, "$1");
  const m = joined.match(/(?:\+?91)?([6-9]\d{9})(?!\d)/);
  if (m) return { phone: m[1], rest: joined.replace(m[0], " ") };
  // spoken digit words
  const toks = tokens(text);
  let run = [];
  let start = -1;
  for (let i = 0; i <= toks.length; i++) {
    const d = i < toks.length ? digitOf(toks[i]) : null;
    if (d !== null) {
      if (start < 0) start = i;
      run.push(d);
    } else {
      const digits = run.join("");
      const pm = digits.match(/(?:91)?([6-9]\d{9})$/);
      if (pm) return { phone: pm[1], rest: [...toks.slice(0, start), ...toks.slice(i)].join(" ") };
      run = [];
      start = -1;
    }
  }
  return null;
}

// For reading back slowly: "9 8 7 6 5, 4 3 2 1 0"
export function spellPhone(p) {
  return p.slice(0, 5).split("").join(" ") + ", " + p.slice(5).split("").join(" ");
}

export function formatPhone(p) {
  return p.slice(0, 5) + " " + p.slice(5);
}

// ---------- Payment QR codes ----------
// Shop and auto QR codes hold a UPI link: upi://pay?pa=ravistores@okaxis&pn=Ravi%20Stores&am=...
export function parseUpiQr(text) {
  if (!/^upi:\/\/pay/i.test(String(text || "").trim())) return null;
  const q = new URLSearchParams(text.trim().split("?")[1] || "");
  const upi = q.get("pa");
  if (!upi) return null;
  const amount = Number(q.get("am"));
  return { upi, name: q.get("pn") || upi, amount: amount > 0 ? amount : null };
}

// ---------- Yes / No ----------

const YES = [
  "yes", "yeah", "yep", "ok", "okay", "sure", "correct", "continue", "go ahead", "proceed",
  "ஆமா", "ஆம்", "சரி", "ஓகே", "aama", "aamaa", "seri", "sari", "sari",
  "ശരി", "അതെ", "ഉവ്വ്", "ഓക്കേ", "sheri", "athe", "uvvu",
  "हाँ", "हां", "हा", "ठीक", "जी", "haan", "han", "ha", "theek", "thik"
];
const NO = [
  "no", "nope", "wait", "cancel", "stop", "don't", "dont", "not",
  "வேண்டாம்", "இல்லை", "நிறுத்து", "venda", "vendam", "illa", "illai",
  "വേണ്ട", "ഇല്ല", "നിർത്ത്", "venda", "illa",
  "नहीं", "नही", "रुको", "मत", "रद्द", "nahi", "nahin", "ruko", "mat"
];

export function yesNo(text) {
  // check "no" first, so "no, not yet" is not read as yes
  if (hasWord(text, NO)) return "no";
  if (hasWord(text, YES)) return "yes";
  return null;
}

// ---------- Amounts ----------

const NUMBER_WORDS = {
  // English
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  hundred: 100, thousand: 1000, lakh: 100000, lakhs: 100000, lac: 100000,
  // Hindi
  "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5, "छह": 6, "छः": 6, "सात": 7, "आठ": 8, "नौ": 9, "दस": 10,
  "बीस": 20, "तीस": 30, "चालीस": 40, "पचास": 50, "साठ": 60, "सत्तर": 70, "अस्सी": 80, "नब्बे": 90,
  "सौ": 100, "हज़ार": 1000, "हजार": 1000, "लाख": 100000,
  // Tamil
  "ஒன்று": 1, "ஒரு": 1, "இரண்டு": 2, "மூன்று": 3, "நான்கு": 4, "ஐந்து": 5, "அஞ்சு": 5, "ஆறு": 6, "ஏழு": 7, "எட்டு": 8, "ஒன்பது": 9, "பத்து": 10,
  "இருபது": 20, "ஐம்பது": 50, "நூறு": 100, "இருநூறு": 200, "முந்நூறு": 300, "நானூறு": 400, "ஐநூறு": 500,
  "ஆயிரம்": 1000, "ஆயிரத்து": 1000, "லட்சம்": 100000,
  // Malayalam
  "ഒന്ന്": 1, "ഒരു": 1, "രണ്ട്": 2, "മൂന്ന്": 3, "നാല്": 4, "അഞ്ച്": 5, "ആറ്": 6, "ഏഴ്": 7, "എട്ട്": 8, "ഒമ്പത്": 9, "പത്ത്": 10,
  "ഇരുപത്": 20, "അമ്പത്": 50, "നൂറ്": 100, "ഇരുനൂറ്": 200, "മുന്നൂറ്": 300, "നാനൂറ്": 400, "അഞ്ഞൂറ്": 500,
  "ആയിരം": 1000, "ലക്ഷം": 100000
};

// Indian-language number words often carry endings ("ஆயிரம்" -> "ஆயிரமும்"), so match by start of word
const INDIC_WORDS = Object.keys(NUMBER_WORDS)
  .filter((w) => !/^[a-z]+$/.test(w))
  .sort((a, b) => b.length - a.length);

function wordValue(tok) {
  if (tok in NUMBER_WORDS) return NUMBER_WORDS[tok];
  if (/^[a-z]+$/.test(tok)) return null;
  const hit = INDIC_WORDS.find((w) => w.length >= 2 && tok.startsWith(w.replace(/[்്]$/, "")));
  return hit ? NUMBER_WORDS[hit] : null;
}

export function parseAmount(text) {
  // 1) digits: "500", "1,000", "₹2500", "2.5k"
  const k = text.match(/(\d+(?:\.\d+)?)\s*k\b/i);
  if (k) return Math.round(parseFloat(k[1]) * 1000);
  const d = text.replace(/(\d),(\d)/g, "$1$2").match(/\d+(?:\.\d{1,2})?/g);
  if (d) {
    // ignore long numbers like phone numbers
    const n = d.map(Number).find((x) => x > 0 && x < 10000000);
    if (n) return n;
  }

  // 2) number words: "five hundred", "पांच सौ", "ஐநூறு", "ആയിരം"
  let total = 0;
  let current = 0;
  let found = false;
  for (const tok of tokens(text)) {
    const v = wordValue(tok);
    if (v === null || tok === "a") continue;
    found = true;
    if (v === 100) current = (current || 1) * 100;
    else if (v >= 1000) {
      total += (current || 1) * v;
      current = 0;
    } else if (v % 100 === 0 && v > 100) current += v; // "ஐநூறு" = 500
    else current += v;
  }
  const n = total + current;
  return found && n > 0 ? n : null;
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[m][n];
}

// ---------- Contacts ----------
// Names can be spoken in any script or spelled differently ("Jesna", "ജസ്ന", "जसना").
// So every name is turned into rough English letters, then into a sound key, before comparing.

const TRANSLIT = {
  // Devanagari (Hindi)
  "अ": "a", "आ": "aa", "इ": "i", "ई": "ii", "उ": "u", "ऊ": "uu", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऋ": "ri",
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h",
  // Tamil
  "அ": "a", "ஆ": "aa", "இ": "i", "ஈ": "ii", "உ": "u", "ஊ": "uu", "எ": "e", "ஏ": "ee", "ஐ": "ai", "ஒ": "o", "ஓ": "oo", "ஔ": "au",
  "க": "k", "ங": "ng", "ச": "s", "ஞ": "nj", "ட": "d", "ண": "n", "த": "th", "ந": "n", "ப": "p", "ம": "m", "ய": "y", "ர": "r",
  "ல": "l", "வ": "v", "ழ": "zh", "ள": "l", "ற": "r", "ன": "n", "ஜ": "j", "ஷ": "sh", "ஸ": "s", "ஹ": "h",
  // Malayalam
  "അ": "a", "ആ": "aa", "ഇ": "i", "ഈ": "ii", "ഉ": "u", "ഊ": "uu", "ഋ": "ri", "എ": "e", "ഏ": "ee", "ഐ": "ai", "ഒ": "o", "ഓ": "oo", "ഔ": "au",
  "ക": "k", "ഖ": "kh", "ഗ": "g", "ഘ": "gh", "ങ": "ng", "ച": "ch", "ഛ": "chh", "ജ": "j", "ഝ": "jh", "ഞ": "nj",
  "ട": "t", "ഠ": "th", "ഡ": "d", "ഢ": "dh", "ണ": "n", "ത": "th", "ഥ": "th", "ദ": "d", "ധ": "dh", "ന": "n",
  "പ": "p", "ഫ": "ph", "ബ": "b", "ഭ": "bh", "മ": "m", "യ": "y", "ര": "r", "റ": "r", "ല": "l", "ള": "l", "ഴ": "zh", "വ": "v",
  "ശ": "sh", "ഷ": "sh", "സ": "s", "ഹ": "h",
  "ൺ": "n", "ൻ": "n", "ർ": "r", "ൽ": "l", "ൾ": "l", "ൿ": "k"
};
const SIGNS = {
  "ा": "aa", "ि": "i", "ी": "ii", "ु": "u", "ू": "uu", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ृ": "ri", "ं": "n", "ँ": "n", "ः": "h",
  "ா": "aa", "ி": "i", "ீ": "ii", "ு": "u", "ூ": "uu", "ெ": "e", "ே": "ee", "ை": "ai", "ொ": "o", "ோ": "oo", "ௌ": "au", "ஂ": "m",
  "ാ": "aa", "ി": "i", "ീ": "ii", "ു": "u", "ൂ": "uu", "ൃ": "ri", "െ": "e", "േ": "ee", "ൈ": "ai", "ൊ": "o", "ോ": "oo", "ൌ": "au", "ൗ": "au", "ം": "m"
};
const VIRAMA = new Set(["्", "்", "്"]);
const CONSONANT = /[\u0915-\u0939\u0B95-\u0BB9\u0D15-\u0D39]/;

function toLatin(word) {
  let out = "";
  let pending = false; // consonant waiting for its vowel
  for (const ch of word) {
    if (SIGNS[ch] !== undefined) {
      out += SIGNS[ch];
      pending = false;
      continue;
    }
    if (VIRAMA.has(ch)) {
      pending = false;
      continue;
    }
    if (pending) out += "a";
    pending = false;
    if (TRANSLIT[ch] !== undefined) {
      out += TRANSLIT[ch];
      pending = CONSONANT.test(ch);
    } else if (/[a-z0-9]/.test(ch)) out += ch;
  }
  return out; // final "a" is left off, like spoken names ("जसना" -> "jasanaa" -> fine for matching)
}

// Sound key: spellings that sound alike become the same
function sound(word) {
  let s = toLatin(word.toLowerCase());
  s = s
    .replace(/chh|ch/g, "c")
    .replace(/sh|zh/g, "s")
    .replace(/ph/g, "f")
    .replace(/([bdgjkt])h/g, "$1")
    .replace(/z/g, "s")
    .replace(/w/g, "v")
    .replace(/q/g, "k")
    .replace(/x/g, "ks")
    .replace(/aa/g, "a")
    .replace(/ii|ee|y/g, "i")
    .replace(/uu|oo/g, "u")
    .replace(/(.)\1+/g, "$1");
  return s;
}

const skeleton = (s) => s.replace(/[aeiouh]/g, "");

function similarity(a, b) {
  if (!a || !b) return 0;
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
}

// Words that are part of the request, never a name
const SKIP = new Set(["send", "pay", "to", "the", "money", "rupees", "rupee", "rs", "please", "give", "transfer", "and", "for", "my", "me"]);

function nameScore(tok, alias) {
  const t = sound(tok);
  const a = sound(alias);
  if (!t || !a) return 0;
  if (t === a) return 1;
  let best = similarity(t, a);
  // Name with an ending: "jasminku", "ஜாஸ்மினுக்கு", "अम्माको"
  if (a.length >= 3 && t.startsWith(a)) best = Math.max(best, 0.95);
  // Same consonants, different vowels: "Jesna" = "Jasna"
  const ts = skeleton(t);
  const as = skeleton(a);
  if (as.length >= 2) {
    if (ts === as) best = Math.max(best, 0.9);
    else if (ts.startsWith(as) && t[0] === a[0]) best = Math.max(best, 0.85);
    else if (t[0] === a[0]) best = Math.max(best, similarity(ts, as) * 0.85); // only if it starts with the same sound
  }
  return best;
}

export const SURE = 0.8; // this sure: use the name
export const MAYBE = 0.6; // this sure: ask "Did you mean ...?"

// Returns { contact }, { choices: [a, b] } if two names are close,
// { suggest } if one name is only a near match, or {} if nobody matches.
export function findContact(text, contacts, among = contacts) {
  const toks = tokens(text).filter((w) => w.length >= 2 && !/^\d+$/.test(w) && !SKIP.has(w));
  // also try two words together: "jas mine"
  const pairs = toks.slice(1).map((w, i) => toks[i] + w);
  const words = [...toks, ...pairs];
  const scored = among
    .map((c) => {
      const aliases = [c.name, ...(c.aliases || [])];
      const s = Math.max(0, ...words.flatMap((w) => aliases.map((al) => nameScore(w, al))));
      return { c, s };
    })
    .filter((x) => x.s >= MAYBE)
    .sort((x, y) => y.s - x.s);
  if (!scored.length) return {};
  const [top, next] = scored;
  if (top.s >= SURE) {
    if (next && next.s >= SURE && top.s - next.s < 0.08) return { choices: [top.c, next.c] };
    return { contact: top.c };
  }
  return { suggest: top.c };
}

export function displayName(contact, lang) {
  return contact.names?.[lang] || contact.name;
}

export function formatAmount(n) {
  return Number(n).toLocaleString("en-IN");
}

// UPI deep link: opens GPay, PhonePe, Paytm or any UPI app with payee and amount filled in.
// The user always enters their own PIN in that app. Sakhi never sees it.
function upiQuery(contact, amount) {
  return [
    `pa=${contact.upi}`, // UPI apps expect the @ as it is
    `pn=${encodeURIComponent(contact.name)}`,
    `am=${Number(amount).toFixed(2)}`,
    "cu=INR",
    `tn=${encodeURIComponent("Sent with Sakhi Voice")}`
  ].join("&");
}

// Android: one link, the phone shows a list of UPI apps.
export function upiLink(contact, amount) {
  return "upi://pay?" + upiQuery(contact, amount);
}

// iPhone has no app list for UPI links (it may open WhatsApp Pay), so each app gets its own button.
export const IOS_UPI_APPS = [
  { id: "gpay", label: "Google Pay", prefix: "tez://upi/pay?" },
  { id: "phonepe", label: "PhonePe", prefix: "phonepe://pay?" },
  { id: "paytm", label: "Paytm", prefix: "paytmmp://pay?" },
  { id: "bhim", label: "BHIM", prefix: "bhim://upi/pay?" }
];

export function appUpiLink(app, contact, amount) {
  return app.prefix + upiQuery(contact, amount);
}

function waPhone(contact) {
  const d = String(contact.phone || "").replace(/\D/g, "");
  return d.length === 10 ? "91" + d : d;
}

export function whatsappLink(contact, message) {
  return `https://wa.me/${waPhone(contact)}?text=${encodeURIComponent(message)}`;
}

// Opens that person's WhatsApp chat directly with the message typed in (the user only presses send).
// Tries the WhatsApp app first; if it does not open, uses the web link.
export function openWhatsApp(contact, message) {
  const app = `whatsapp://send?phone=${waPhone(contact)}&text=${encodeURIComponent(message)}`;
  const web = whatsappLink(contact, message);
  let left = false;
  const onHide = () => {
    if (document.visibilityState === "hidden") left = true;
  };
  document.addEventListener("visibilitychange", onHide);
  window.location.href = app;
  setTimeout(() => {
    document.removeEventListener("visibilitychange", onHide);
    if (!left && document.visibilityState === "visible") window.location.href = web;
  }, 1500);
}

// ---------- WhatsApp message text ----------
// "Tell Jasmin I'm not coming today" -> "I'm not coming today"
const FILLERS = new Set([
  "that", "to", "on", "via", "saying", "please", "and", "say", "send", "a", "an", "one", "her", "him", "them", "message", "whatsapp",
  "ഒരു", "ഒന്ന്", "ஒரு", "एक",
  "ki", "ko", "ku", "kku", "ennu", "endru", "enru", "nu",
  "என்று", "னு", "எனறு", "എന്ന്", "കि", "कि", "को", "से"
]);

export function extractMessage(text, contact) {
  const aliases = contact ? [contact.name, ...(contact.aliases || [])] : [];
  const words = text.split(/\s+/).filter(Boolean);
  const isCommand = (w) => hasCommand(w, MSG_WORDS) || hasCommand(w, CALL_WORDS) || hasCommand(w, PAY_WORDS);
  const isName = (w) => aliases.some((al) => nameScore(w.replace(/[,.!?]/g, ""), al) >= SURE);
  let kept = words.filter((w) => !isCommand(w) && !isName(w));
  const clean = (w) => w.toLowerCase().replace(/[,.!?:]/g, "");
  while (kept.length && FILLERS.has(clean(kept[0]))) kept.shift();
  while (kept.length && FILLERS.has(clean(kept[kept.length - 1]))) kept.pop();
  const msg = kept.join(" ").replace(/^[,:\s]+|[,:\s]+$/g, "");
  return msg.length >= 2 ? msg : "";
}

export function telLink(contact) {
  const d = String(contact.phone || "").replace(/\D/g, "");
  return "tel:+" + (d.length === 10 ? "91" + d : d);
}

// ---------- Which payment app? ----------
const APP_WORDS = {
  gpay: ["google pay", "googlepay", "gpay", "g pay", "tez", "ഗൂഗിൾ", "ഗൂഗിള്", "ജിപേ", "கூகுள்", "ஜிபே", "गूगल", "जीपे"],
  phonepe: ["phonepe", "phone pe", "phonpe", "ഫോൺപേ", "ഫോൺ പേ", "ഫോണ്‍പേ", "போன்பே", "போன் பே", "फोनपे", "फ़ोनपे", "फोन पे"],
  paytm: ["paytm", "pay tm", "പേടിഎം", "പേ ടി എം", "பேடிஎம்", "पेटीएम"],
  bhim: ["bhim", "ഭീം", "பீம்", "भीम"]
};

export function detectApp(text) {
  const low = text.toLowerCase();
  return Object.keys(APP_WORDS).find((id) => APP_WORDS[id].some((w) => low.includes(w))) || null;
}

// "Which one should I click?", "ഏത് ക്ലിക്ക് ചെയ്യണം?", "எது அழுத்தணும்?", "कौन सा दबाऊँ?"
const HOW_WORDS = [
  "which", "what", "how", "where", "click", "tap", "press", "button", "app",
  "edu", "ethu", "eth", "ഏത്", "ഏതാ", "എത്", "എങ്ങനെ", "എവിടെ", "ക്ലിക്ക്", "അമർത്", "തൊട", "ബട്ടൺ", "ആപ്പ്",
  "எது", "எந்த", "எப்படி", "எங்கே", "கிளிக்", "அழுத்", "பட்டன்", "ஆப்",
  "कौन", "कौनसा", "कैसे", "कहाँ", "क्लिक", "दबा", "बटन", "ऐप", "konsa", "kaise"
];

export function isHowQuestion(text) {
  const low = text.toLowerCase();
  return HOW_WORDS.some((w) => (/^[a-z]+$/.test(w) ? tokens(text).includes(w) : low.includes(w))) || /\?\s*$/.test(text);
}

// ---------- Corrections: "ഒരു രൂപ വേണ്ട, 2 രൂപ അയക്കൂ", "not 500, 50", "Jasmin അല്ല, Jasna" ----------
// Indian languages put "no" AFTER the wrong thing ("1 വേണ്ട 2"); English puts "not" BEFORE it ("not 1, 2").
const NEG_AFTER = ["വേണ്ട", "വേണ്ടാ", "അല്ല", "അല്ലാ", "வேண்டாம்", "வேணாம்", "இல்லை", "இல்ல", "அல்ல", "नहीं", "नही", "मत", "venda", "vendam", "alla", "illa", "nahi", "nahin"];
const NEG_BEFORE = ["not", "instead"];

// Splits the sentence into parts, drops the parts the user said "no" to,
// and returns the last amount and person from what is left.
export function parseCorrection(text, contacts) {
  const words = text.replace(/[,.!?;:]/g, " ").split(/\s+/).filter(Boolean);
  const parts = [];
  let cur = [];
  let rejectNext = false;
  for (const w of words) {
    const low = w.toLowerCase();
    const after = NEG_AFTER.some((n) => low === n || (!/^[a-z]+$/.test(n) && low.startsWith(n)));
    if (after) {
      if (cur.length) parts.push({ text: cur.join(" "), rejected: true });
      cur = [];
      continue;
    }
    if (NEG_BEFORE.includes(low)) {
      if (cur.length) parts.push({ text: cur.join(" "), rejected: rejectNext });
      cur = [];
      rejectNext = true;
      continue;
    }
    cur.push(w);
  }
  if (cur.length) parts.push({ text: cur.join(" "), rejected: rejectNext });
  // "not 500 50": only the first number after "not" is rejected
  for (const p of parts) {
    if (p.rejected && /^\d/.test(p.text) && p.text.split(" ").length > 1 && NEG_BEFORE.length) {
      const [first, ...rest] = p.text.split(" ");
      if (rest.some((r) => /\d/.test(r))) {
        p.text = first;
        parts.push({ text: rest.join(" "), rejected: false });
      }
    }
  }
  const kept = parts.filter((p) => !p.rejected);
  let amount = null;
  let match = {};
  for (const p of kept) {
    const a = parseAmount(p.text);
    if (a) amount = a;
    const m = findContact(p.text, contacts);
    if (m.contact || m.suggest || m.choices) match = m;
  }
  const saidNo = parts.some((p) => p.rejected) || /\b(no|nope|wrong)\b/i.test(text);
  return { amount, match, saidNo };
}

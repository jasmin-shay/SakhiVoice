import { useEffect, useRef, useState } from "react";
import { voiceSupported, LANGS, replyLang, isWakeWord, createListener, speak, stopSpeaking, hasVoice } from "./voice.js";
import { recordingSupported, startRecording, transcribe, shortLang, cloudSpeak, unlockAudio, stopCloudSpeaking, preloadVoice } from "./cloudVoice.js";
import { t } from "./phrases.js";
import { detectIntent, hasPayWords, parseAmount, findContact, yesNo, displayName, formatAmount, upiLink, whatsappLink, IOS_UPI_APPS, appUpiLink, parsePhone, spellPhone, formatPhone, parseUpiQr, extractMessage, telLink, detectApp, isHowQuestion, parseCorrection, openWhatsApp } from "./intent.js";
import DocCamera from "./DocCamera.jsx";
import { makeReceiptImage } from "./receipt.js";
import Scanner from "./Scanner.jsx";
import Family, { loadFamily } from "./Family.jsx";
import "./voice.css";

function savedLang() {
  try {
    return localStorage.getItem("sakhi-lang") || "en";
  } catch {
    return "en";
  }
}

const TAP_MS = 400; // shorter than this = tap-to-talk, longer = hold-to-talk
const BIG_AMOUNT = 5000; // above this, Sakhi confirms twice
const NEW_PERSON_LIMIT = 2000; // most Sakhi will send to someone not on the family list
const IS_IOS = typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent);
// Stages where Sakhi asks a question and waits for an answer
const QUESTION_STAGES = new Set(["sentCheck", "msgWho", "msgWhat", "msgConfirm", "callWho", "callConfirm", "docAsk", "confirmNumber", "askNumber", "askName", "askAmount", "choose", "suggest", "pickPerson", "confirm", "confirmBig", "didItGo", "share"]);
const YESNO_STAGES = new Set(["confirm", "confirmBig", "didItGo", "suggest", "confirmNumber", "msgConfirm", "callConfirm", "sentCheck"]);
// Words for the paper reader
const NEXT_PAGE = ["next", "another", "அடுத்த", "இன்னொரு", "അടുത്ത", "ഇനിയും", "अगला", "दूसरा"];
const DONE = ["done", "finish", "finished", "enough", "stop", "முடிந்தது", "போதும்", "മതി", "കഴിഞ്ഞു", "बस", "हो गया"];
// Sentences Sakhi says often: fetched early so they play without waiting
const COMMON = ["greet", "yesOrNo", "cancelled", "tapToPay", "didItGo", "askName", "msgTap", "docGot", "docPrompt", "docAskHint", "silence", "noisy", "scanPrompt"];
const PICK_STAGES = new Set(["pickPerson", "msgWho", "callWho"]);
const CARD_STAGES = new Set(["confirm", "confirmBig", "pay", "waitReturn", "didItGo"]);

export default function App() {
  const [lang, setLang] = useState(savedLang);
  const [status, setStatus] = useState("idle");
  const [heard, setHeard] = useState("");
  const [reply, setReply] = useState(() => t(savedLang(), "greet"));
  const [config, setConfig] = useState(null);
  const [handsFree, setHandsFree] = useState(false);
  const [noVoice, setNoVoice] = useState(null); // language with no voice on this device
  const [flow, setFlowState] = useState(null); // the payment conversation in progress
  const [typed, setTyped] = useState("");
  const [family, setFamily] = useState(loadFamily); // people set up by the family, saved on this phone
  const [demo, setDemo] = useState([]); // demo people from the server, used until a family list exists
  const [showFamily, setShowFamily] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [readingDoc, setReadingDoc] = useState(false);

  const holding = useRef(false);
  const pressedAt = useRef(0);
  const listener = useRef(null); // browser speech listener
  const recorder = useRef(null); // Indian voice service recorder
  const wake = useRef(null);
  const handsFreeRef = useRef(false);
  const cloudRef = useRef(false);
  const langRef = useRef(lang);
  langRef.current = lang;
  const flowRef = useRef(null);
  const receiptRef = useRef(null); // receipt picture, made ahead so sharing works straight from the tap
  const chatHistory = useRef([]); // last few questions and answers, so Sakhi can follow a conversation
  const typedRef = useRef(false); // last input came from the text box, so don't open the mic by itself
  const contactsRef = useRef([]);
  contactsRef.current = family.length ? family : demo;

  // The phone may close or reload Sakhi while the user is in GPay or WhatsApp.
  // So the current step is kept for this browser tab, and Sakhi carries on when they come back.
  // (Papers are never kept.)
  const setFlow = (f) => {
    flowRef.current = f;
    setFlowState(f);
    try {
      if (f && f.kind !== "doc") sessionStorage.setItem("sakhi-flow", JSON.stringify(f));
      else sessionStorage.removeItem("sakhi-flow");
    } catch {
      /* storage not available */
    }
  };

  // Load backend config: which optional keys are set
  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((c) => {
        cloudRef.current = Boolean(c.voiceCloud) && recordingSupported;
        setConfig(c);
        if (cloudRef.current && langRef.current !== "en") preloadVoice(COMMON.map((k) => t(langRef.current, k)), langRef.current);
      })
      .catch(() => setConfig({ aiEnabled: false, voiceCloud: false, message: "Server not reachable" }));
    fetch("/api/contacts")
      .then((r) => r.json())
      .then((list) => setDemo(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, []);

  const canListen = () => cloudRef.current || voiceSupported;

  // ---------- Speaking ----------

  // Sakhi speaks a reply and shows it in large text.
  // Uses the Indian voice service if its key is set, otherwise the device's own voice.
  const say = (msg, l, after) => {
    setReply(msg);
    setStatus("speaking");
    const done = () => {
      setStatus("idle");
      after?.();
    };
    const deviceSpeak = () => {
      setNoVoice(hasVoice(l) ? null : l);
      speak(msg, l, done);
    };
    // English: the phone's own voice is instant and good. Indian languages: the Indian voice service.
    const useCloud = cloudRef.current && !(l === "en" && hasVoice("en"));
    if (useCloud) {
      setNoVoice(null);
      cloudSpeak(msg, l, done).then((ok) => {
        if (!ok) deviceSpeak();
      });
    } else deviceSpeak();
  };

  const stopAllSpeaking = () => {
    stopSpeaking();
    stopCloudSpeaking();
  };

  // Choose language once; Sakhi remembers it on this device
  const choose = (l) => {
    unlockAudio();
    setLang(l);
    try {
      localStorage.setItem("sakhi-lang", l);
    } catch {
      /* storage not available */
    }
    say(t(l, "greet"), l);
    if (cloudRef.current && l !== "en") preloadVoice(COMMON.map((k) => t(l, k)), l);
  };

  // ---------- Understanding ----------

  // Sakhi asks a question, then listens for the answer by herself
  // (on iPhone the user taps the mic or the Yes/No buttons, because iPhone needs a tap).
  const ask = (msg, l) =>
    say(msg, l, () => {
      if (!IS_IOS && !typedRef.current && flowRef.current && QUESTION_STAGES.has(flowRef.current.stage)) listen(true);
      else resumeWake();
    });

  const cancel = (l) => {
    setFlow(null);
    say(t(l, "cancelled"), l, resumeWake);
  };

  const handleText = (text, detected) => {
    setHeard(text);
    const l = detected || replyLang(text, langRef.current);
    const f = flowRef.current;
    if (f?.stage === "shareReady" && yesNo(text)) {
      if (yesNo(text) === "no") return cancel(l);
      return say(t(l, "tapToShare", { name: displayName(f.contact, l) }), l);
    }
    if (f && !["done", "shareReady"].includes(f.stage)) return continueFlow(text, l, f);
    if (f) setFlow(null); // a finished payment: start fresh
    const intent = detectIntent(text);
    if (intent === "scan") return startScan(l);
    if (intent === "read") return startRead(l);
    if (intent === "call") return startCall(text, l);
    if (intent === "message") return startMsg(text, l);
    if (intent === "pay") return startPay(text, l);
    askAI(text, l);
  };

  // ---------- WhatsApp message ----------

  // Turn what the user said into the actual message.
  // With the Sarvam key, an AI writes it properly ("tell her I'm not coming" -> "I'm not coming today.").
  // Without it, simple rules remove the command words.
  const writeMessage = async (text, contact) => {
    if (cloudRef.current) {
      try {
        setStatus("thinking");
        const r = await fetch("/api/compose", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, name: contact.name })
        });
        if (r.ok) return (await r.json()).message || "";
      } catch {
        /* fall back to rules */
      }
    }
    return extractMessage(text, contact);
  };

  const startMsg = async (text, l) => {
    const m = findContact(text, contactsRef.current);
    const contact = m.contact || m.suggest;
    if (!contact) {
      // remember what was said, to write the message once we know who it is for
      setFlow({ kind: "msg", stage: "msgWho", lang: l, said: text });
      return ask(t(l, "whoMsg"), l);
    }
    const msg = await writeMessage(text, contact);
    gotMsgContact({ kind: "msg", lang: l, contact, msg });
  };

  const gotMsgContact = (f) => {
    const l = f.lang;
    const name = displayName(f.contact, l);
    if (!f.contact.phone) {
      setFlow(null);
      return say(t(l, "noNumber", { name }), l, resumeWake);
    }
    if (!f.msg) {
      setFlow({ ...f, stage: "msgWhat" });
      return ask(t(l, "msgWhat", { name }), l);
    }
    setFlow({ ...f, stage: "msgConfirm" });
    ask(t(l, "msgConfirm", { name, msg: f.msg }), l);
  };

  // The phone only opens WhatsApp from a tap; the user then presses send in WhatsApp
  const onMsgTap = () => {
    const f = flowRef.current;
    if (!f) return;
    setFlow({ ...f, stage: "sentWait", sentKind: "msg" });
    openWhatsApp(f.contact, f.msg);
  };

  // ---------- Call ----------

  const startCall = (text, l) => {
    const ph = parsePhone(text);
    let contact = null;
    if (ph) {
      contact =
        contactsRef.current.find((c) => String(c.phone || "").slice(-10) === ph.phone) ||
        { id: "ph-" + ph.phone, name: formatPhone(ph.phone), phone: "91" + ph.phone, aliases: [] };
    } else {
      const m = findContact(text, contactsRef.current);
      contact = m.contact || m.suggest;
    }
    if (!contact) {
      setFlow({ kind: "call", stage: "callWho", lang: l });
      return ask(t(l, "whoCall"), l);
    }
    gotCallContact({ kind: "call", lang: l, contact });
  };

  const gotCallContact = (f) => {
    const l = f.lang;
    const name = displayName(f.contact, l);
    if (!f.contact.phone) {
      setFlow(null);
      return say(t(l, "noNumber", { name }), l, resumeWake);
    }
    setFlow({ ...f, stage: "callConfirm" });
    ask(t(l, "callConfirm", { name }), l);
  };

  const onCallTap = () => {
    const f = flowRef.current;
    if (!f) return;
    setFlow(null);
    window.location.href = telLink(f.contact);
  };

  // ---------- Read a paper ----------

  const startRead = (l) => {
    if (!cloudRef.current) return say(t(l, "docNeedsKey"), l, resumeWake);
    unlockAudio();
    stopAllSpeaking();
    stopListening();
    setFlow(null);
    setReadingDoc(true);
    say(t(l, "docPrompt"), l);
  };

  const onDocCapture = async (blob) => {
    setReadingDoc(false);
    const l = langRef.current;
    say(t(l, "docGot"), l, () => setStatus("reading"));
    try {
      const r = await fetch("/api/read-doc", {
        method: "POST",
        headers: { "Content-Type": blob.type || "image/jpeg", "x-lang": LANGS[l].code },
        body: blob
      });
      const data = await r.json();
      if (!r.ok || !data.summary) throw new Error("not read");
      // Keep the paper's text only in this page's memory, so the user can ask questions about it
      setFlow({ kind: "doc", stage: "docAsk", lang: l, summary: data.summary, text: data.text });
      say(data.summary + " " + t(l, "docAskHint"), l, () => {
        if (!IS_IOS && !typedRef.current) listen(true);
        else resumeWake();
      });
    } catch {
      say(t(l, "docFail"), l, resumeWake);
    }
  };

  // Answer a question about the paper, like "When is the last date?"
  const askDoc = async (question, l, f) => {
    setStatus("thinking");
    try {
      const r = await fetch("/api/doc-ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: f.text, question, lang: LANGS[l].code })
      });
      const data = await r.json();
      if (!r.ok || !data.answer) throw new Error("no answer");
      setFlow({ ...f, lang: l, summary: data.answer });
      ask(data.answer, l);
    } catch {
      ask(t(l, "docAnswerFail"), l);
    }
  };

  const endDoc = (l) => {
    setFlow(null); // the paper's text is forgotten here
    say(t(l, "docPrivacy"), l, resumeWake);
  };

  // ---------- Help with the payment buttons ----------

  const pointToApp = (app, l, f) => {
    const name = IOS_UPI_APPS.find((a) => a.id === app).label;
    setFlow({ ...f, stage: "pay", pickedApp: app });
    if (!IS_IOS) return say(t(l, "androidApp", { app: name }), l);
    const i = IOS_UPI_APPS.findIndex((a) => a.id === app);
    say(t(l, "tapAppN", { n: t(l, "ord").split("|")[i], app: name }), l);
  };

  // ---------- Answer anything, like an AI ----------

  // What is on the screen right now, in plain words, so the AI can say which button to tap
  const describeScreen = () => {
    const f = flowRef.current;
    if (!f) return "Home screen: a big microphone button, a Scan & Pay button, a Read a paper button, and a Family list link.";
    const who = f.contact ? displayName(f.contact, "en") : "";
    if (f.stage === "pay")
      return IS_IOS
        ? `Paying Rs ${f.amount} to ${who}. Four green buttons from top to bottom: Pay with Google Pay, Pay with PhonePe, Pay with Paytm, Pay with BHIM. Below them a Cancel link. The user taps the button for the app they have, then types their PIN in that app.`
        : `Paying Rs ${f.amount} to ${who}. One green button "Pay", which opens a list of the UPI apps on the phone. Below it a Cancel link.`;
    if (["confirm", "confirmBig"].includes(f.stage)) return `Sakhi asked whether to send Rs ${f.amount} to ${who}. Green Yes and red No buttons.`;
    if (f.stage === "didItGo") return "Sakhi asked whether the payment went through. Yes and No buttons.";
    if (f.kind === "msg") return `Writing a WhatsApp message to ${who}: "${f.msg || ""}".`;
    if (f.kind === "call") return `About to call ${who}.`;
    if (f.kind === "doc") return `A paper was just read. Summary: ${f.summary || ""}`;
    return `In the middle of: ${f.stage}.`;
  };

  // Without the key, Sakhi falls back to the simple help sentence
  const askAI = async (text, l, after) => {
    if (!cloudRef.current) return say(t(l, "notUnderstood"), l, after || resumeWake);
    setStatus("thinking");
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, screen: describeScreen(), lang: LANGS[l].code, history: chatHistory.current })
      });
      const data = await r.json();
      if (!r.ok || !data.answer) throw new Error("no answer");
      chatHistory.current = [...chatHistory.current, { role: "user", content: text }, { role: "assistant", content: data.answer }].slice(-6);
      // If the AI asked a question, listen for the reply
      if (after) say(data.answer, l, after);
      else if (/[?？]\s*$/.test(data.answer) && !IS_IOS && !typedRef.current) say(data.answer, l, () => listen(true));
      else say(data.answer, l, resumeWake);
    } catch {
      say(t(l, "notUnderstood"), l, after || resumeWake);
    }
  };

  // ---------- Pay flow ----------

  const startPay = (text, l) => {
    // A phone number was said: read it back digit by digit first
    const ph = parsePhone(text);
    if (ph) return askNumberOk({ phone: ph.phone, amount: parseAmount(ph.rest), lang: l }, l);
    const amount = parseAmount(text);
    const m = findContact(text, contactsRef.current);
    if (m.choices) return askChoice({ stage: "choose", choices: m.choices, amount, lang: l }, l);
    if (m.suggest) return askSuggest({ suggest: m.suggest, amount, lang: l }, l);
    if (!m.contact) {
      // A name Sakhi does not know: only people on the family list can be paid, for safety
      if (amount || hasNameLikeWord(text)) return askPick({ amount, lang: l }, l);
      setFlow({ stage: "askName", amount: null, lang: l });
      return ask(t(l, "askName"), l);
    }
    nextStep({ contact: m.contact, amount, lang: l });
  };

  // "Did you mean Jasna?"
  const askSuggest = (f, l) => {
    setFlow({ ...f, stage: "suggest", lang: l });
    ask(t(l, "suggest", { name: displayName(f.suggest, l) }), l);
  };

  // Unknown name: show the family list as big buttons
  const askPick = (f, l) => {
    setFlow({ ...f, stage: "pickPerson", lang: l });
    ask(t(l, "pickPerson"), l);
  };

  // ---------- Paying a phone number ----------

  const askNumberOk = (f, l) => {
    setFlow({ ...f, stage: "confirmNumber", lang: l });
    ask(t(l, "confirmNumber", { digits: spellPhone(f.phone) }), l);
  };

  // Find who the number belongs to: family list first, otherwise a new person
  const useNumber = (f) => {
    const known = contactsRef.current.find((c) => String(c.phone || "").slice(-10) === f.phone);
    if (known) return nextStep({ ...f, contact: known });
    const contact = {
      id: "ph-" + f.phone,
      name: formatPhone(f.phone),
      // UPI's mobile-number address. Some apps accept it; the app then shows the real name to check.
      upi: `${f.phone}@mobile.npci`,
      phone: "91" + f.phone,
      aliases: [],
      isNew: true
    };
    nextStep({ ...f, contact });
  };

  // ---------- Scan & Pay ----------

  const startScan = (l) => {
    unlockAudio();
    stopAllSpeaking();
    stopListening();
    setFlow(null);
    setScanning(true);
    say(t(l, "scanPrompt"), l);
  };

  const onScanResult = (text) => {
    setScanning(false);
    const l = langRef.current;
    const qr = parseUpiQr(text);
    if (!qr) return say(t(l, "qrNotUpi"), l, resumeWake);
    const known = contactsRef.current.find((c) => c.upi && c.upi.toLowerCase() === qr.upi.toLowerCase());
    const contact = known || { id: "qr-" + qr.upi, name: qr.name, upi: qr.upi, aliases: [], isNew: true };
    if (qr.amount) return nextStep({ contact, amount: qr.amount, lang: l });
    setFlow({ contact, amount: null, stage: "askAmount", lang: l });
    ask(t(l, "scanFound", { name: displayName(contact, l) }), l);
  };

  // Is there any word left after removing money words and numbers? Then the user said a name.
  const hasNameLikeWord = (text) =>
    text
      .replace(/\d+/g, " ")
      .split(/\s+/)
      .some((w) => w.length >= 3 && !hasPayWords(w) && !parseAmount(w) && !yesNo(w));

  const askChoice = (f, l) => {
    setFlow({ ...f, stage: "choose", lang: l });
    ask(t(l, "choose", { a: displayName(f.choices[0], l), b: displayName(f.choices[1], l) }), l);
  };

  // Ask for whatever is still missing, then read everything back
  // prefix: something to say first, like "Okay, I changed it to 2 rupees."
  const nextStep = (f, prefix = "") => {
    const l = f.lang;
    if (!f.amount) {
      setFlow({ ...f, stage: "askAmount" });
      return ask(t(l, "askAmount", { name: displayName(f.contact, l) }), l);
    }
    // Safety: new people (not on the family list) have a limit and an extra warning
    if (f.contact.isNew && f.amount > NEW_PERSON_LIMIT) {
      setFlow(null);
      return say(t(l, "overLimit", { limit: formatAmount(NEW_PERSON_LIMIT) }), l, resumeWake);
    }
    setFlow({ ...f, stage: "confirm", choices: null });
    const key = f.contact.isNew ? "confirmNew" : "confirmPay";
    ask((prefix ? prefix + " " : "") + t(l, key, { name: displayName(f.contact, l), amount: formatAmount(f.amount) }), l);
  };

  const continueFlow = (text, l, f) => {
    const answer = yesNo(text);
    f = { ...f, lang: l };

    // After WhatsApp: "Did you press send?"
    if (f.stage === "sentCheck" || f.stage === "sentWait") {
      if (answer === "no") {
        setFlow({ ...f, stage: f.sentKind === "msg" ? "msgReady" : "shareReady" });
        return say(t(l, "sentRetry"), l);
      }
      setFlow(null);
      return say(t(l, "sentDone"), l, resumeWake);
    }

    // Message, call and paper flows
    if (f.kind) {
      // A different command in the middle ("call Amma"): start that one instead
      if (f.stage !== "msgWhat" && f.stage !== "docAsk" && !answer && detectIntent(text)) {
        setFlow(null);
        return handleText(text, l);
      }
      if (f.stage === "msgWho" || f.stage === "callWho") {
        const m = findContact(text, contactsRef.current);
        const contact = m.contact || m.suggest;
        if (contact && f.kind === "msg") {
          writeMessage(f.said || "", contact).then((msg) => gotMsgContact({ ...f, contact, msg }));
          return;
        }
        if (contact) return gotCallContact({ ...f, contact });
        if (answer === "no") return cancel(l);
        return ask(t(l, f.kind === "msg" ? "whoMsg" : "whoCall"), l);
      }
      if (f.stage === "msgWhat") {
        if (answer === "no" && text.trim().split(/\s+/).length === 1) return cancel(l);
        writeMessage(text, f.contact).then((msg) => gotMsgContact({ ...f, msg: msg || text.trim() }));
        return;
      }
      if (f.stage === "msgConfirm" || f.stage === "callConfirm") {
        // "No, say I'm coming tomorrow": write the new message and ask again
        if (f.stage === "msgConfirm" && answer === "no" && text.trim().split(/\s+/).length > 2) {
          writeMessage(text, f.contact).then((msg) => gotMsgContact({ ...f, msg }));
          return;
        }
        if (answer === "no") return cancel(l);
        if (answer === "yes") {
          const name = displayName(f.contact, l);
          if (f.kind === "msg") {
            setFlow({ ...f, stage: "msgReady" });
            return say(t(l, "msgTap") + " " + t(l, "comeBack"), l);
          }
          setFlow({ ...f, stage: "callReady" });
          return say(t(l, "callTap", { name }) + " " + t(l, "comeBack"), l);
        }
        return ask(t(l, "yesOrNo"), l);
      }
      if (f.stage === "msgReady") return say(t(l, "msgTap"), l);
      if (f.stage === "callReady") return say(t(l, "callTap", { name: displayName(f.contact, l) }), l);
      if (f.stage === "docAsk") {
        const low = text.toLowerCase();
        if (NEXT_PAGE.some((w) => low.includes(w))) return startRead(l);
        if (DONE.some((w) => low.includes(w)) || (answer === "no" && text.trim().split(/\s+/).length <= 2)) return endDoc(l);
        return askDoc(text, l, f);
      }
      return;
    }

    // On the payment buttons: "I have Google Pay" or "Which one should I click?" (checked first, since app names contain "pay")
    if ((f.stage === "pay" || f.stage === "waitReturn") && (detectApp(text) || (isHowQuestion(text) && !parsePhone(text) && !parseAmount(text)))) {
      const app = detectApp(text);
      // One app named, not a question ("Google Pay", "I have PhonePe"): point to its button
      if (app && !isHowQuestion(text)) return pointToApp(app, l, f);
      // A question ("Which one should I click?"): ask which app they have
      setFlow({ ...f, stage: "pay" });
      return ask(t(l, "whichApp"), l);
    }

    // A different kind of command in the middle of a payment ("call Amma"): do that instead
    const other = detectIntent(text);
    if (!answer && other && other !== "pay") {
      setFlow(null);
      return handleText(text, l);
    }

    // A new request in the middle ("send 200 to Amma" instead of yes/no): start that one instead.
    // Only a new amount for the same person ("no, 50") counts as a correction.
    if (!["askName", "choose", "suggest", "pickPerson", "confirmNumber", "askNumber", "confirm", "confirmBig"].includes(f.stage) && hasPayWords(text)) {
      const m = findContact(text, contactsRef.current);
      if (parsePhone(text) || !(m.contact && m.contact.id === f.contact?.id)) {
        setFlow(null);
        return startPay(text, l);
      }
    }

    if (f.stage === "confirmNumber" || f.stage === "askNumber") {
      const ph = parsePhone(text);
      if (ph) return askNumberOk({ ...f, phone: ph.phone, amount: parseAmount(ph.rest) || f.amount }, l);
      if (f.stage === "confirmNumber" && answer === "yes") return useNumber(f);
      if (answer === "no" && f.stage === "askNumber") return cancel(l);
      setFlow({ ...f, stage: "askNumber" });
      return ask(t(l, "askNumber"), l);
    }

    if (f.stage === "askName") {
      const m = findContact(text, contactsRef.current);
      if (m.choices) return askChoice({ ...f, choices: m.choices }, l);
      if (m.suggest) return askSuggest({ ...f, suggest: m.suggest }, l);
      if (!m.contact) {
        if (answer === "no") return cancel(l);
        return askPick(f, l);
      }
      return nextStep({ ...f, contact: m.contact });
    }

    if (f.stage === "suggest") {
      const m = findContact(text, contactsRef.current);
      if (m.contact) return nextStep({ ...f, contact: m.contact, suggest: null });
      if (answer === "yes") return nextStep({ ...f, contact: f.suggest, suggest: null });
      if (answer === "no") return askPick({ ...f, suggest: null }, l);
      return askSuggest(f, l);
    }

    if (f.stage === "pickPerson") {
      const m = findContact(text, contactsRef.current);
      if (m.contact) return nextStep({ ...f, contact: m.contact });
      if (m.suggest) return askSuggest({ ...f, suggest: m.suggest }, l);
      if (m.choices) return askChoice({ ...f, choices: m.choices }, l);
      if (answer === "no") return cancel(l);
      return askPick(f, l);
    }

    if (f.stage === "choose") {
      const m = findContact(text, contactsRef.current, f.choices);
      if (m.contact) return nextStep({ ...f, contact: m.contact });
      if (answer === "no") return cancel(l);
      return askChoice(f, l);
    }

    if (f.stage === "askAmount") {
      const amount = parseAmount(text);
      if (amount) return nextStep({ ...f, amount });
      if (answer === "no") return cancel(l);
      return ask(t(l, "askAmount", { name: displayName(f.contact, l) }), l);
    }

    if (f.stage === "confirm" || f.stage === "confirmBig") {
      // Corrections: "ഒരു രൂപ വേണ്ട, 2 രൂപ", "No, 50", "Jasmin അല്ല, Jasna" -> change it, say so, and ask again
      const c = parseCorrection(text, contactsRef.current);
      const newContact = c.match.contact || c.match.suggest;
      const personChanged = newContact && newContact.id !== f.contact.id;
      const amountChanged = c.amount && c.amount !== f.amount;
      if (c.match.choices && !newContact) return askChoice({ ...f, choices: c.match.choices }, l);
      if (personChanged || amountChanged) {
        const g = { ...f, contact: personChanged ? newContact : f.contact, amount: amountChanged ? c.amount : f.amount, bigOk: false };
        const said = [
          personChanged ? t(l, "changedPerson", { name: displayName(g.contact, l) }) : "",
          amountChanged ? t(l, "changedAmount", { amount: formatAmount(g.amount) }) : ""
        ].filter(Boolean).join(" ");
        return nextStep(g, said);
      }
      // A whole new request ("send 100 to Rahul"): start it fresh
      if (hasPayWords(text) && !answer && !c.saidNo) {
        setFlow(null);
        return startPay(text, l);
      }
      if (answer === "no") return cancel(l);
      if (answer === "yes") {
        if (f.amount > BIG_AMOUNT && !f.bigOk) {
          setFlow({ ...f, stage: "confirmBig", bigOk: true });
          return ask(t(l, "confirmBig", { amount: formatAmount(f.amount) }), l);
        }
        setFlow({ ...f, stage: "pay" });
        return say(t(l, "tapToPay") + " " + t(l, "comeBack"), l);
      }
      // A question in the middle ("Is this safe?"): answer it, then ask again
      if (cloudRef.current && text.trim().split(/\s+/).length > 2) return askAI(text, l, () => ask(t(l, "yesOrNo"), l));
      return ask(t(l, "yesOrNo"), l);
    }

    if (f.stage === "pay" || f.stage === "waitReturn") {
      // "I have Google Pay" -> tell exactly which button to tap
      const app = detectApp(text);
      if (app) return pointToApp(app, l, f);
      if (answer === "no" && text.trim().split(/\s+/).length <= 2) return cancel(l);
      // "Which one should I click?" -> ask which app they have
      if (isHowQuestion(text)) {
        setFlow({ ...f, stage: "pay" });
        return ask(t(l, "whichApp"), l);
      }
      if (cloudRef.current) return askAI(text, l, resumeWake);
      return say(t(l, "tapToPay"), l);
    }

    if (f.stage === "didItGo") {
      if (answer === "yes") {
        const time = new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
        setFlow({ ...f, stage: "share", time });
        receiptRef.current = null;
        makeReceiptImage({
          title: t(l, "receiptTitle"),
          toLabel: t(l, "receiptTo"),
          amountLabel: t(l, "receiptAmount"),
          timeLabel: t(l, "receiptTime"),
          name: displayName(f.contact, l),
          amount: formatAmount(f.amount),
          time,
          upi: f.contact.upi
        }).then((b) => (receiptRef.current = b));
        return ask(t(l, "paid", { name: displayName(f.contact, l), amount: formatAmount(f.amount) }), l);
      }
      if (answer === "no") {
        setFlow(null);
        return say(t(l, "notPaid"), l, resumeWake);
      }
      return ask(t(l, "yesOrNo"), l);
    }

    if (f.stage === "share") {
      if (answer === "yes") {
        setFlow({ ...f, stage: "shareReady" });
        const key = f.contact.phone ? "tapToShareDirect" : "tapToShare";
        return say(t(l, key, { name: displayName(f.contact, l) }) + " " + t(l, "comeBack"), l);
      }
      if (answer === "no") {
        setFlow({ ...f, stage: "done" });
        return say(t(l, "cancelled"), l, resumeWake);
      }
      return ask(t(l, "yesOrNo"), l);
    }
  };

  // Phones only open another app from a real tap, so the final step is always the user's tap.
  // This is also a safety feature: Sakhi never pays by herself.
  const onPayTap = (app) => {
    const f = flowRef.current;
    if (!f) return;
    unlockAudio();
    setFlow({ ...f, stage: "waitReturn" });
    window.location.href = app ? appUpiLink(app, f.contact, f.amount) : upiLink(f.contact, f.amount);
    // On a laptop nothing opens, so ask after a few seconds anyway
    setTimeout(() => {
      if (flowRef.current?.stage === "waitReturn" && document.visibilityState === "visible") askDidItGo();
    }, 5000);
  };

  const askDidItGo = () => {
    const f = flowRef.current;
    if (!f || f.stage !== "waitReturn") return;
    setFlow({ ...f, stage: "didItGo" });
    ask(t(f.lang, "didItGo"), f.lang);
  };

  // When the user comes back from the payment app, ask if it went through
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (flowRef.current?.stage === "waitReturn") setTimeout(askDidItGo, 800);
      if (flowRef.current?.stage === "sentWait")
        setTimeout(() => {
          const f = flowRef.current;
          if (f?.stage !== "sentWait") return;
          setFlow({ ...f, stage: "sentCheck" });
          ask(t(f.lang, "sentCheck"), f.lang);
        }, 800);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // Coming back after the phone reloaded Sakhi: continue from the saved step
  useEffect(() => {
    let saved = null;
    try {
      saved = JSON.parse(sessionStorage.getItem("sakhi-flow") || "null");
    } catch {
      saved = null;
    }
    if (!saved || !saved.stage) return;
    setFlow(saved);
    setTimeout(() => {
      const f = flowRef.current;
      if (!f) return;
      if (f.stage === "waitReturn") askDidItGo();
      else if (f.stage === "sentWait") {
        setFlow({ ...f, stage: "sentCheck" });
        ask(t(f.lang, "sentCheck"), f.lang);
      }
    }, 900);
  }, []);

  const onShareTap = () => {
    const f = flowRef.current;
    if (!f) return;
    const msg = t(f.lang, "shareText", { amount: formatAmount(f.amount), time: f.time });
    setFlow({ ...f, stage: "sentWait", sentKind: "share" });
    // Known person with a number: open THEIR WhatsApp chat directly, with the payment details typed in
    if (f.contact.phone) {
      openWhatsApp(f.contact, msg);
      return;
    }
    // No number (for example a shop paid by QR): share the receipt picture through the share menu
    const file = receiptRef.current && new File([receiptRef.current], "sakhi-payment.png", { type: "image/png" });
    if (file && navigator.canShare?.({ files: [file] })) navigator.share({ files: [file], text: msg }).catch(() => {});
  };

  // Big Yes / No / name buttons, for anyone who prefers to tap
  const tapAnswer = (word) => {
    unlockAudio();
    stopAllSpeaking();
    stopListening();
    const f = flowRef.current;
    if (f) continueFlow(word, f.lang, f);
  };

  const tapChoose = (contact) => {
    unlockAudio();
    stopAllSpeaking();
    stopListening();
    const f = flowRef.current;
    if (!f) return;
    if (f.kind === "msg") {
      writeMessage(f.said || "", contact).then((msg) => gotMsgContact({ ...f, contact, msg }));
      return;
    }
    if (f.kind === "call") return gotCallContact({ ...f, contact });
    nextStep({ ...f, contact });
  };

  // "Type instead" box: same flow, without the microphone
  const onTypedSubmit = (e) => {
    e.preventDefault();
    const text = typed.trim();
    if (!text) return;
    unlockAudio();
    stopAllSpeaking();
    stopListening();
    setTyped("");
    typedRef.current = true;
    handleText(text);
  };

  // ---------- Listening ----------

  // Indian voice service: record, then send to the backend
  const listenCloud = (auto = false) => {
    const l = langRef.current;
    setHeard("");
    setStatus("listening");
    recorder.current = startRecording({
      onDone: async (blob) => {
        recorder.current = null;
        if (!blob) return auto ? quiet() : say(t(l, "silence"), l, resumeWake);
        setStatus("thinking");
        try {
          const { transcript, language, probability } = await transcribe(blob);
          if (!transcript) return say(t(l, "silence"), l, resumeWake);
          if (probability !== null && probability < 0.3) return say(t(l, "noisy"), l, resumeWake);
          handleText(transcript, shortLang(language));
        } catch {
          if (auto) quiet();
          else say(t(l, "error"), l, resumeWake);
        }
      },
      onError: (code) => {
        recorder.current = null;
        say(t(l, code === "not-allowed" ? "noMic" : "error"), l, resumeWake);
      }
    });
  };

  // Device's built-in speech recognition (no key needed)
  const listenDevice = (auto = false) => {
    const l = langRef.current;
    setHeard("");
    listener.current = createListener({
      lang: l,
      onInterim: (text) => setHeard(text),
      onText: (text) => {
        setStatus("thinking");
        handleText(text);
      },
      onUnclear: () => say(t(l, "noisy"), l, resumeWake),
      onNothing: () => (auto ? quiet() : say(t(l, "silence"), l, resumeWake)),
      onError: (code) => {
        if (auto) return quiet();
        let key = "error";
        if (code === "language-not-supported") key = "langNotSupported";
        else if (code === "not-allowed") key = "noMic";
        // iPhone reports this when it cannot understand the chosen language
        else if (code === "service-not-allowed") key = l === "en" ? "noMic" : "langNotSupported";
        say(t(l, key), l, resumeWake);
      }
    });
    listener.current.start();
    setStatus("listening");
  };

  // auto = Sakhi opened the mic by herself after a question; if nobody answers, she just waits quietly
  const listen = (auto = false) => (cloudRef.current ? listenCloud(auto) : listenDevice(auto));

  const quiet = () => {
    setStatus("idle");
    resumeWake();
  };

  const stopListening = () => {
    recorder.current?.stop();
    listener.current?.stop();
  };

  // ---------- "Sakhi" wake word (Android and laptop; iPhone needs a tap) ----------

  const stopWake = () => {
    const w = wake.current;
    wake.current = null;
    w?.abort();
    return Boolean(w);
  };

  const startWake = () => {
    if (!voiceSupported || !handsFreeRef.current || wake.current) return;
    setStatus("waiting");
    const w = createListener({
      lang: langRef.current,
      continuous: true,
      onText: (text) => {
        if (!isWakeWord(text)) return;
        stopWake();
        const l = langRef.current;
        say(t(l, "yes"), l, listen);
      },
      // Chrome stops long listening after a while, so restart it
      onEnd: () => {
        if (handsFreeRef.current && wake.current === w) w.start();
      }
    });
    wake.current = w;
    w.start();
  };

  function resumeWake() {
    if (handsFreeRef.current) startWake();
  }

  const toggleHandsFree = () => {
    unlockAudio();
    const on = !handsFreeRef.current;
    handsFreeRef.current = on;
    setHandsFree(on);
    if (on) startWake();
    else {
      stopWake();
      setStatus("idle");
    }
  };

  // ---------- The big button: tap-to-talk or hold-to-talk ----------

  const startHold = () => {
    if (holding.current) return;
    // Tap again while listening = done talking
    if (recorder.current || listener.current?.active) {
      stopListening();
      return;
    }
    if (!canListen()) {
      setReply(t(langRef.current, "unsupported"));
      return;
    }
    holding.current = true;
    typedRef.current = false;
    pressedAt.current = Date.now();
    unlockAudio(); // iPhone: allow Sakhi's reply to play later
    stopAllSpeaking();
    const wasWaiting = stopWake();
    setStatus("listening");
    // iPhone only allows the mic to start directly from the tap, so start right away.
    // If the wake listener was on, give it a moment to release the microphone.
    if (wasWaiting) setTimeout(listen, 250);
    else listen();
  };

  const endHold = () => {
    if (!holding.current) return;
    holding.current = false;
    // Quick tap: keep listening until the user stops talking
    if (Date.now() - pressedAt.current < TAP_MS) return;
    stopListening();
  };

  // Laptop demo: hold the spacebar to talk
  useEffect(() => {
    // Don't treat spaces typed in the text box as "talk"
    const typing = (e) => ["INPUT", "TEXTAREA"].includes(e.target?.tagName);
    const down = (e) => {
      if (typing(e)) return;
      if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        startHold();
      }
    };
    const up = (e) => {
      if (typing(e)) return;
      if (e.code === "Space") {
        e.preventDefault();
        endHold();
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      stopWake();
    };
  }, []);

  return (
    <main className={`app ${flow ? "busy" : ""}`}>
      <header className="brand">
        <h1>Sakhi Voice</h1>
        <p>Just speak, Sakhi does the rest.</p>
      </header>

      <div className="langs" role="group" aria-label="Choose your language">
        {Object.entries(LANGS).map(([key, { label }]) => (
          <button key={key} className={`lang ${lang === key ? "on" : ""}`} onClick={() => choose(key)}>
            {label}
          </button>
        ))}
      </div>

      <p className="status" aria-live="polite">{t(lang, status)}</p>

      <button
        className={`mic ${status}`}
        aria-label="Tap or hold to talk to Sakhi"
        onPointerDown={startHold}
        onPointerUp={endHold}
        onPointerLeave={endHold}
        onPointerCancel={endHold}
        onContextMenu={(e) => e.preventDefault()}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.93V21h2v-3.07A7 7 0 0 0 19 11h-2Z" />
        </svg>
      </button>

      {heard && <p className="heard">“{heard}”</p>}
      <p className="reply" aria-live="polite">{reply}</p>

      {flow && flow.contact && flow.amount && CARD_STAGES.has(flow.stage) && (
        <div className="card pay-card">
          <div className="pay-name">{displayName(flow.contact, flow.lang)}</div>
          <div className="pay-amount">₹{formatAmount(flow.amount)}</div>
          <div className="pay-upi">{flow.contact.upi}</div>
          {flow.contact.isNew && <div className="new-badge">⚠ {t(flow.lang, "newBadge")}</div>}
        </div>
      )}

      {flow?.kind === "msg" && flow.contact && flow.msg && (
        <div className="card pay-card">
          <div className="pay-name">💬 {displayName(flow.contact, flow.lang)}</div>
          <div className="msg-text">“{flow.msg}”</div>
        </div>
      )}

      {flow?.kind === "doc" && flow.summary && (
        <div className="card pay-card">
          <div className="pay-name">📄</div>
          <div className="msg-text">{flow.summary}</div>
        </div>
      )}

      {flow?.stage === "docAsk" && (
        <div className="choices dock">
          <button className="big" onClick={() => startRead(flow.lang)}>
            {t(flow.lang, "nextPageBtn")}
          </button>
          <button className="big no" onClick={() => endDoc(flow.lang)}>
            {t(flow.lang, "doneBtn")}
          </button>
        </div>
      )}

      {flow?.kind === "call" && flow.contact && (
        <div className="card pay-card">
          <div className="pay-name">📞 {displayName(flow.contact, flow.lang)}</div>
          <div className="pay-upi">+{flow.contact.phone}</div>
        </div>
      )}

      {flow?.stage === "msgReady" && (
        <div className="actions dock">
          <button className="big go wa" onClick={onMsgTap}>
            {t(flow.lang, "msgBtn")}
          </button>
          <button className="plain" onClick={() => cancel(flow.lang)}>
            {t(flow.lang, "cancelBtn")}
          </button>
        </div>
      )}

      {flow?.stage === "callReady" && (
        <div className="actions dock">
          <button className="big go" onClick={onCallTap}>
            {t(flow.lang, "callBtn", { name: displayName(flow.contact, flow.lang) })}
          </button>
          <button className="plain" onClick={() => cancel(flow.lang)}>
            {t(flow.lang, "cancelBtn")}
          </button>
        </div>
      )}

      {flow?.time && (
        <div className="card receipt">
          <div className="receipt-title">✓ {t(flow.lang, "receiptTitle")}</div>
          <div className="receipt-row">
            <span>{t(flow.lang, "receiptTo")}</span>
            <b>{displayName(flow.contact, flow.lang)}</b>
          </div>
          <div className="receipt-row">
            <span>{t(flow.lang, "receiptAmount")}</span>
            <b>₹{formatAmount(flow.amount)}</b>
          </div>
          <div className="receipt-row">
            <span>{t(flow.lang, "receiptTime")}</span>
            <b>{flow.time}</b>
          </div>
        </div>
      )}

      {flow && YESNO_STAGES.has(flow.stage) && (
        <div className="choices dock">
          <button className="big yes" onClick={() => tapAnswer("yes")}>
            {t(flow.lang, "yesBtn")}
          </button>
          <button className="big no" onClick={() => tapAnswer("no")}>
            {t(flow.lang, "noBtn")}
          </button>
        </div>
      )}

      {flow && PICK_STAGES.has(flow.stage) && (
        <div className="choices">
          {contactsRef.current.map((c) => (
            <button key={c.id} className="big" onClick={() => tapChoose(c)}>
              {displayName(c, flow.lang)}
            </button>
          ))}
        </div>
      )}

      {flow?.stage === "choose" && (
        <div className="choices">
          {flow.choices.map((c) => (
            <button key={c.id} className="big" onClick={() => tapChoose(c)}>
              {displayName(c, flow.lang)}
            </button>
          ))}
        </div>
      )}

      {flow?.stage === "pay" && (
        <div className="actions dock">
          {IS_IOS ? (
            // iPhone: one button per UPI app (iPhone has no app list for UPI links)
            IOS_UPI_APPS.map((app) => (
              <button key={app.id} className={`big go ${flow.pickedApp === app.id ? "picked" : ""}`} onClick={() => onPayTap(app)}>
                {t(flow.lang, "payWith", { app: app.label })}
              </button>
            ))
          ) : (
            <button className="big go" onClick={() => onPayTap()}>
              {t(flow.lang, "payBtn", { name: displayName(flow.contact, flow.lang), amount: formatAmount(flow.amount) })}
            </button>
          )}
          <button className="plain" onClick={() => cancel(flow.lang)}>
            {t(flow.lang, "cancelBtn")}
          </button>
        </div>
      )}

      {(flow?.stage === "share" || flow?.stage === "shareReady") && (
        <div className="actions dock">
          <button className="big go wa" onClick={onShareTap}>
            {t(flow.lang, "shareBtn")}
          </button>
          {flow.stage === "share" && (
            <button className="plain" onClick={() => tapAnswer("no")}>
              {t(flow.lang, "noBtn")}
            </button>
          )}
        </div>
      )}

      {!flow && (
        <div className="tools">
          <button className="big" onClick={() => startScan(lang)}>
            ▣ {t(lang, "scanBtn")}
          </button>
          <button className="big" onClick={() => startRead(lang)}>
            {t(lang, "readBtn")}
          </button>
        </div>
      )}

      {readingDoc && (
        <DocCamera
          onCapture={onDocCapture}
          onCancel={() => setReadingDoc(false)}
          onHint={(key) => say(t(langRef.current, key), langRef.current)}
          onError={() => {
            setReadingDoc(false);
            say(t(langRef.current, "noCamera"), langRef.current, resumeWake);
          }}
          captureLabel={t(lang, "captureBtn")}
          cancelLabel={t(lang, "cancelBtn")}
        />
      )}

      {scanning && (
        <Scanner
          onResult={onScanResult}
          onCancel={() => setScanning(false)}
          onHint={() => say(t(langRef.current, "scanCloser"), langRef.current)}
          onError={() => {
            setScanning(false);
            say(t(langRef.current, "noCamera"), langRef.current, resumeWake);
          }}
          cancelLabel={t(lang, "cancelBtn")}
        />
      )}

      <form className="typebox" onSubmit={onTypedSubmit}>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t(lang, "typeHere")} aria-label={t(lang, "typeHere")} />
        <button type="submit">{t(lang, "send")}</button>
      </form>

      {voiceSupported ? (
        <button className={`wake ${handsFree ? "on" : ""}`} onClick={toggleHandsFree}>
          {t(lang, handsFree ? "wakeOn" : "wakeOff")}
        </button>
      ) : (
        !cloudRef.current && <p className="note">{t(lang, "unsupported")}</p>
      )}

      <button className="plain" onClick={() => setShowFamily(true)}>
        👪 {t(lang, "familyBtn")}
      </button>
      {showFamily && (
        <Family family={family} demo={demo} onChange={setFamily} onClose={() => setShowFamily(false)} />
      )}

      {noVoice && <p className="note">{t(noVoice, "noVoice")}</p>}
      {config && !config.voiceCloud && <p className="note">{config.message}</p>}
      <p className="hint">Tap the button and speak, or hold it while you talk. On a laptop, hold the spacebar.</p>
    </main>
  );
}

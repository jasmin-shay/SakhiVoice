import { useEffect, useRef, useState } from "react";
import { voiceSupported, LANGS, replyLang, isWakeWord, createListener, speak, stopSpeaking, hasVoice } from "./voice.js";
import { t } from "./phrases.js";
import "./voice.css";

function savedLang() {
  try {
    return localStorage.getItem("sakhi-lang") || "en";
  } catch {
    return "en";
  }
}

export default function App() {
  const [lang, setLang] = useState(savedLang);
  const [status, setStatus] = useState("idle");
  const [heard, setHeard] = useState("");
  const [reply, setReply] = useState(() => t(savedLang(), "greet"));
  const [config, setConfig] = useState(null);
  const [handsFree, setHandsFree] = useState(false);
  const [noVoice, setNoVoice] = useState(null); // language with no voice on this device

  const holding = useRef(false);
  const listener = useRef(null);
  const wake = useRef(null);
  const handsFreeRef = useRef(false);
  const langRef = useRef(lang);
  langRef.current = lang;

  // Load backend config (shows "AI key not set" if no key)
  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then(setConfig)
      .catch(() => setConfig({ aiEnabled: false, message: "Server not reachable" }));
  }, []);

  // Choose language once; Sakhi remembers it on this phone
  const choose = (l) => {
    setLang(l);
    try {
      localStorage.setItem("sakhi-lang", l);
    } catch {
      /* storage not available */
    }
    const msg = t(l, "greet");
    setReply(msg);
    speak(msg, l);
  };

  // Sakhi speaks a reply and shows it in large text
  const say = (msg, l, after) => {
    setReply(msg);
    setNoVoice(hasVoice(l) ? null : l);
    setStatus("speaking");
    speak(msg, l, () => {
      setStatus("idle");
      after?.();
    });
  };

  // Step 2: Sakhi repeats what she heard.
  // Step 3 replaces this with real actions (pay, message, call, read).
  const handleText = (text) => {
    setHeard(text);
    const l = replyLang(text, langRef.current);
    say(t(l, "youSaid", { text }), l, resumeWake);
  };

  const listen = () => {
    const l = langRef.current;
    listener.current = createListener({
      lang: l,
      onInterim: (text) => setHeard(text),
      onText: (text) => {
        setStatus("thinking");
        handleText(text);
      },
      onUnclear: () => say(t(l, "noisy"), l, resumeWake),
      onNothing: () => say(t(l, "silence"), l, resumeWake),
      onError: (code) =>
        say(t(l, code === "not-allowed" || code === "service-not-allowed" ? "noMic" : "error"), l, resumeWake)
    });
    listener.current.start();
    setStatus("listening");
  };

  // Wake word: while ON, Sakhi listens quietly for "Sakhi"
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
    const on = !handsFreeRef.current;
    handsFreeRef.current = on;
    setHandsFree(on);
    if (on) startWake();
    else {
      stopWake();
      setStatus("idle");
    }
  };

  // Hold-to-talk: start on press, stop on release
  const startHold = () => {
    if (holding.current) return;
    if (!voiceSupported) {
      setReply(t(langRef.current, "unsupported"));
      return;
    }
    holding.current = true;
    stopSpeaking();
    const wasWaiting = stopWake();
    setStatus("listening");
    // give the wake listener a moment to release the microphone
    setTimeout(listen, wasWaiting ? 250 : 0);
  };

  const endHold = () => {
    if (!holding.current) return;
    holding.current = false;
    listener.current?.stop();
  };

  // Laptop demo: hold the spacebar to talk
  useEffect(() => {
    const down = (e) => {
      if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        startHold();
      }
    };
    const up = (e) => {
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
    <main className="app">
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
        aria-label="Hold to talk to Sakhi"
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

      {voiceSupported ? (
        <button className={`wake ${handsFree ? "on" : ""}`} onClick={toggleHandsFree}>
          {t(lang, handsFree ? "wakeOn" : "wakeOff")}
        </button>
      ) : (
        <p className="note">{t(lang, "unsupported")}</p>
      )}

      {noVoice && <p className="note">{t(noVoice, "noVoice")}</p>}
      {config && !config.aiEnabled && <p className="note">{config.message}</p>}
      <p className="hint">On a laptop, hold the spacebar to talk.</p>
    </main>
  );
}

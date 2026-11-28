// Everything Sakhi says or shows, in four languages.

const PHRASES = {
  en: {
    idle: "Hold the button and speak",
    listening: "Listening…",
    thinking: "Thinking…",
    speaking: "Speaking…",
    waiting: "Say “Sakhi” to start",
    greet: "Namaste! I am Sakhi. How can I help you?",
    youSaid: "You said: {text}",
    noisy: "It's a bit noisy. Please come closer to the phone and say that again.",
    silence: "I didn't hear anything. Hold the button and speak.",
    noMic: "Please allow the microphone so I can hear you.",
    error: "Something went wrong. Please try again.",
    unsupported: "Voice needs Google Chrome. Please open Sakhi in Chrome.",
    yes: "Yes, I'm listening.",
    wakeOn: "Listening for “Sakhi”: ON",
    wakeOff: "Listening for “Sakhi”: OFF",
    noVoice: "This device has no voice for this language. Sakhi's reply is shown on screen."
  },
  ta: {
    idle: "பட்டனை அழுத்திப் பிடித்துப் பேசுங்கள்",
    listening: "கேட்கிறேன்…",
    thinking: "யோசிக்கிறேன்…",
    speaking: "பேசுகிறேன்…",
    waiting: "“சகி” என்று சொல்லுங்கள்",
    greet: "வணக்கம்! நான் சகி. உங்களுக்கு என்ன உதவி வேண்டும்?",
    youSaid: "நீங்கள் சொன்னது: {text}",
    noisy: "கொஞ்சம் சத்தமாக இருக்கிறது. போனுக்கு அருகில் வந்து மீண்டும் சொல்லுங்கள்.",
    silence: "எதுவும் கேட்கவில்லை. பட்டனை அழுத்திப் பேசுங்கள்.",
    noMic: "நான் கேட்க, மைக்ரோஃபோனை அனுமதியுங்கள்.",
    error: "ஏதோ தவறு நடந்தது. மீண்டும் முயற்சி செய்யுங்கள்.",
    unsupported: "குரல் வசதிக்கு Google Chrome தேவை.",
    yes: "சொல்லுங்கள், கேட்கிறேன்.",
    wakeOn: "“சகி” கேட்பது: ஆன்",
    wakeOff: "“சகி” கேட்பது: ஆஃப்",
    noVoice: "இந்த சாதனத்தில் தமிழ் குரல் இல்லை. பதில் திரையில் காட்டப்படுகிறது."
  },
  ml: {
    idle: "ബട്ടൺ അമർത്തിപ്പിടിച്ച് സംസാരിക്കൂ",
    listening: "കേൾക്കുന്നു…",
    thinking: "ആലോചിക്കുന്നു…",
    speaking: "സംസാരിക്കുന്നു…",
    waiting: "“സഖി” എന്ന് പറയൂ",
    greet: "നമസ്കാരം! ഞാൻ സഖി. എന്ത് സഹായമാണ് വേണ്ടത്?",
    youSaid: "നിങ്ങൾ പറഞ്ഞത്: {text}",
    noisy: "കുറച്ച് ശബ്ദമുണ്ട്. ഫോണിനടുത്ത് വന്ന് ഒന്നുകൂടി പറയൂ.",
    silence: "ഒന്നും കേട്ടില്ല. ബട്ടൺ അമർത്തി സംസാരിക്കൂ.",
    noMic: "ഞാൻ കേൾക്കാൻ, മൈക്രോഫോൺ അനുവദിക്കൂ.",
    error: "എന്തോ പിശക് സംഭവിച്ചു. വീണ്ടും ശ്രമിക്കൂ.",
    unsupported: "ശബ്ദ സൗകര്യത്തിന് Google Chrome വേണം.",
    yes: "പറയൂ, ഞാൻ കേൾക്കുന്നു.",
    wakeOn: "“സഖി” കേൾക്കൽ: ഓൺ",
    wakeOff: "“സഖി” കേൾക്കൽ: ഓഫ്",
    noVoice: "ഈ ഉപകരണത്തിൽ മലയാളം ശബ്ദമില്ല. മറുപടി സ്ക്രീനിൽ കാണിക്കുന്നു."
  },
  hi: {
    idle: "बटन दबाकर रखें और बोलें",
    listening: "सुन रही हूँ…",
    thinking: "सोच रही हूँ…",
    speaking: "बोल रही हूँ…",
    waiting: "“सखी” बोलिए",
    greet: "नमस्ते! मैं सखी हूँ। मैं आपकी क्या मदद करूँ?",
    youSaid: "आपने कहा: {text}",
    noisy: "थोड़ा शोर है। फ़ोन के पास आकर फिर से बोलिए।",
    silence: "कुछ सुनाई नहीं दिया। बटन दबाकर बोलिए।",
    noMic: "मुझे सुनने के लिए माइक्रोफ़ोन की अनुमति दीजिए।",
    error: "कुछ गड़बड़ हो गई। फिर से कोशिश कीजिए।",
    unsupported: "आवाज़ के लिए Google Chrome चाहिए।",
    yes: "बोलिए, मैं सुन रही हूँ।",
    wakeOn: "“सखी” सुनना: चालू",
    wakeOff: "“सखी” सुनना: बंद",
    noVoice: "इस डिवाइस में हिंदी आवाज़ नहीं है। जवाब स्क्रीन पर दिखाया गया है।"
  }
};

export function t(lang, key, vars = {}) {
  const text = PHRASES[lang]?.[key] ?? PHRASES.en[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
}

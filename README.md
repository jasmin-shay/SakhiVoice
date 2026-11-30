# Sakhi Voice

**Just speak, Sakhi does the rest.**

A voice-first assistant that helps elderly Indian parents use their phone by speaking: send money, send WhatsApp messages, call family and understand documents, in Tamil, Malayalam, Hindi, English or a mix.

Built for *Build Out Loud* (Scaler × Wispr Flow), Round 2.

## Live demo

**https://sakhivoice.onrender.com** (open in Chrome or Safari on a phone; the first load can take about a minute while the free server wakes up)

Demo video: https://youtu.be/xONheOrpZyg

The live link has the Indian voice service turned on, so Tamil, Malayalam and Hindi listening and speaking, message writing and paper reading work on any phone.

## What Sakhi does

- **Pay by voice**: "Send 500 to Jasna" (by name, even misspelled or in Tamil/Malayalam/Hindi), "Send 200 to 98765 43210" (number read back digit by digit), or **Scan & Pay** any shop QR code. Sakhi reads back the name and amount, asks twice above Rs 5,000, warns about new people and limits them to Rs 2,000, then opens the UPI app. The user always enters their own PIN.
- **WhatsApp**: "Tell Jasna I'm not coming today and ask if she is coming" becomes a proper message, shown for approval before WhatsApp opens.
- **Call**: "Call Amma".
- **Read a paper**: the camera guides the user, reads any bill or letter, explains it in 2-3 sentences in their language, and answers questions about it. Nothing is stored.
- **Family list**: children add family members once; parents just speak.

## Run it (one command)

```bash
docker compose up --build
```

Then open **http://localhost:8080**.

No API keys are needed. The app starts and shows its main screen without any key ("Indian voice key not set").

**Without a key you can test the full payment flow:** use English voice in Chrome, or type in the box, for example `send 500 to Jasmin`, `send 200 to 9876543210`, `call Amma`, `tell Jasna I am not coming`. For Indian-language voice, AI-written messages and paper reading, use the live link.

## Optional keys

The app works without any key. Keys only turn on extras.

```bash
cp .env.example .env
# add your keys to .env
docker compose up --build
```

- `SARVAM_API_KEY` (Sarvam AI): Indian voice service. Tamil, Malayalam, Hindi and English listening and speaking work the same on every phone and laptop, including mixed speech. Without it, Sakhi uses the device's built-in voice, which on some devices has no Tamil or Malayalam.
- `AI_API_KEY`: smarter understanding (later step).

Keys stay on the server. They are never sent to the browser or stored in the code.

## Run without Docker (development)

```bash
cd backend && npm install && npm run dev
cd frontend && npm install && npm run dev
```

Open http://localhost:5173.

## How to use

- **Live demo (full version, any phone): https://sakhivoice.onrender.com**
- **Tap** the big button and speak. Sakhi stops listening when you finish.
- Or **hold** the button while you talk, then release.
- On a laptop, **hold the spacebar** to talk.
- Install it on your phone from the browser menu ("Add to Home screen").
- **On a laptop**, the Pay button cannot open a UPI app (UPI apps live on phones). The whole flow still works up to that step. To make a real payment, open the live link on an Android phone or iPhone: https://sakhivoice.onrender.com

## Project structure

```
backend/    Node + Express API (config, demo contacts)
frontend/   React (Vite) app, PWA, served by nginx
docker-compose.yml
```

## Privacy

Sakhi never stores PINs, documents or payment details. The service worker caches only the app shell, never API data.

# Sakhi Voice

**Just speak, Sakhi does the rest.**

A voice-first assistant that helps elderly Indian parents use their phone by speaking: send money, send WhatsApp messages, call family and understand documents, in Tamil, Malayalam, Hindi, English or a mix.

Built for *Build Out Loud* (Scaler × Wispr Flow), Round 2.

## Run it (one command)

```bash
docker compose up --build
```

Then open **http://localhost:8080**.

No API keys are needed. The app starts and shows its main screen without any key. If no AI key is set, it shows "AI key not set" and runs in basic voice mode.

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

- **Tap** the big button and speak. Sakhi stops listening when you finish.
- Or **hold** the button while you talk, then release.
- On a laptop, **hold the spacebar** to talk.
- Install it on your phone from the browser menu ("Add to Home screen").

## Project structure

```
backend/    Node + Express API (config, demo contacts)
frontend/   React (Vite) app, PWA, served by nginx
docker-compose.yml
```

## Privacy

Sakhi never stores PINs, documents or payment details. The service worker caches only the app shell, never API data.

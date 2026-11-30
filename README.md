# Herdsay 🐄

> **When the cow is in trouble, she calls you herself, in your language.**

India has the largest cattle population in the world, and one vet looks after hundreds of animals they can't watch around the clock. The labourers who tend the cows every day know them best, but many are migrants who don't speak the vet's language, and some can't read. So neither the cow nor the labourer can talk to the doctor.

Herdsay connects all three. A collar notices that something is wrong. Herdsay then **calls the labourer as the cow, in Hindi**. He answers **by voice**, and the vet gets a summary **in Telugu**.

_Built for **India Runs on Voice** (Scaler × Wispr Flow), Round 2, theme: Healthcare access._

---

## Demo

- 🎥 YouTube: `TODO: link`
- ![Dashboard](docs/dashboard.png) `TODO: screenshot`
- ![Labourer call](docs/call.png) `TODO: screenshot`

## Quick start

```bash
git clone <this repo>
cd herdsay
docker compose up
```

Open **http://localhost:3000**. No `.env` file and no API keys are needed.

**Use Chrome.** Its built-in Hindi speech recognition and Hindi voice are the offline fallback.

## Demo script (≈ 2 minutes)

You need two windows. Window A is the vet's dashboard. Window B is Ramu's phone (a real phone on the same network, or a second Chrome window).

1. **A:** open `http://localhost:3000`. There are 4 cows on one dairy near Shamshabad. Gauri is due to calve in 5 days, and her labourer Ramu is a migrant from Bihar who speaks Hindi.
2. **B:** open `http://localhost:3000/call` and tap the green power button. That tap unlocks sound and voice.
3. **A:** in the Collar simulator, pick **Gauri**, then click **Calving trouble**. Three collar readings are POSTed to `/api/collar/readings`. Gauri turns **Urgent**, the reasons appear in plain words, and the call starts.
4. **B:** the phone rings with **"Gauri"**. Tap **Answer**. Gauri speaks Hindi: *"Ramu, main Gauri bol rahi hoon…"*. Answer each question by voice (*haan / nahi / pata nahi*), or use the big **हाँ / नहीं / पता नहीं** buttons.
5. **A:** while Ramu is still talking, the transcript fills in live. When the call ends, the **Telugu summary** appears. Use *Show in English* and *Hindi transcript* to see the rest.

The guard scenarios show that Herdsay does not raise false alarms. Click **Reset data** first, then try:

| Click | Expected |
|---|---|
| Gauri → **Collar removed** | Status becomes **Check collar** after 3 flat readings. **No call.** |
| Gauri → **Single mild blip** | One signal is slightly off, once. Status stays **Normal**. **No call.** |
| Lakshmi → **Calving trouble** | Same restless pattern, but she is not pregnant. Status becomes **Watch** and the vet decides. **No call.** |
| Ramu answers **"pata nahi"** | Recorded as *Don't know*, never as *No*. The call ends with first aid, and the vet is told to examine on arrival. |

Add `?debug=1` to the phone URL to see the speech-to-text mode, the Hindi voice in use, and the **turn latency**: the time from the answer to the start of the next line. The target is under 2 s. In local testing (button answers on a laptop) it is about 0.3–0.45 s.

## Architecture

```mermaid
flowchart LR
  Collar[Smart collar / simulator] -->|POST /api/collar/readings| Ingest[Ingestion + validation]
  Ingest --> Engine[Alert engine<br/>7-day same-hour baseline, z-scores]
  Engine -->|URGENT + calving context| Call[Call]
  Engine -->|WATCH / CHECK_COLLAR| Dash
  Call -->|SSE| Phone[Labourer phone /call]
  Phone -->|Hindi voice| STT[STT: Wispr Flow → browser hi-IN]
  STT --> Conv[Scripted Hindi conversation<br/>yes / no / don't-know parser]
  Conv -->|browser TTS hi-IN| Phone
  Conv -->|Telugu + English summary, transcript| Dash[Vet dashboard]
```

- **Single service:** Next.js 14 (App Router, TypeScript) serves both the UI and the API, with PostgreSQL 16 through Prisma.
- **Live updates:** Server-Sent Events (`/api/events`), with 2-second polling as a fallback.
- **Alert engine** ([`src/lib/alert-engine.ts`](src/lib/alert-engine.ts)): compares each reading with the cow's own baseline for the same hour of day over the previous 7 days.
  - It fires only when at least 2 signals are abnormal (|z| > 2), or 1 signal stays abnormal for 3 readings in a row.
  - **Calving trouble** (URGENT, auto-call) needs a vet-confirmed due date within 7 days, high activity *and* low rumination. Everything else is WATCH, and the vet decides.
  - A collar that has stopped reading is never treated as a sick cow.
  - Repeats are merged into the open alert, and there is a 30-minute cooldown between calls.
- **Confidence** is shown only as **High** or **Low**. It is High when several signals agree and the collar data is good. There is deliberately no fake percentage.
- **Conversation** ([`src/lib/conversation/`](src/lib/conversation)): a scripted state machine. There is no LLM, so it is instant, works offline, and a vet can review every line in advance.
  - The parser checks for *don't know* first, then *no*, then *yes*. So "nahi hai" is No, "ji nahi" is No, and "pata nahi" is **Don't know**.
  - If an answer is unclear, Gauri asks again in simpler words, twice at most, and then switches to buttons.

## Environment variables

| Variable | Needed? | Unlocks |
|---|---|---|
| `DATABASE_URL` | No (docker compose sets it) | Custom database |
| `WISPR_API_KEY` | No | **Wispr Flow** speech-to-text for the labourer's Hindi answers. Without it, the browser's own `hi-IN` recognition is used. |

**Offline demo mode** (no keys) runs the whole core flow with browser speech recognition, the browser's Hindi voice, the scripted conversation and pre-written summaries. The header badge and `/api/health` show which mode is active. If the browser has no Hindi voice, the lines are shown in large text and the call continues.

## How a real collar plugs in

POST JSON to `/api/collar/readings`. You can send one reading, an array, or `{ "readings": [...] }`:

```json
{
  "collarId": "HS-C-001",
  "timestamp": "2026-11-28T09:37:00Z",
  "activity": 182,
  "ruminationMin": 9,
  "lyingMin": 14,
  "battery": 88,
  "signal": 76
}
```

- `ruminationMin` and `lyingMin` are minutes per hour (0–60). `battery` and `signal` are 0–100.
- Duplicates (same collar and timestamp) return `409`. Future timestamps or out-of-range values return `400`. Unknown collars return `404`.
- Battery below 15 or signal below 20 marks the reading as low quality, and any alert it causes gets Low confidence.

## Third-party dependencies

| Dependency | Used for | Risk | Fallback |
|---|---|---|---|
| Wispr Flow API | Hindi speech-to-text | Key or quota problems, network down, Hindi accuracy on Hinglish | Browser Web Speech API (`hi-IN`), then the हाँ / नहीं / पता नहीं buttons |
| Browser speechSynthesis | Gauri's Hindi voice | Some machines have no Hindi voice | Large on-screen text; the call continues |
| Chrome Web Speech API | No-key speech-to-text | Chrome only; needs the network | Buttons |

## Tests

```bash
npm test                          # unit tests: alert engine, parser, conversation, summaries
node scripts/smoke.mjs http://localhost:3000   # end-to-end over HTTP against a running app
```

Running locally without Docker: `npm run db:local` starts a throwaway PostgreSQL on port 5433. Then set `DATABASE_URL=postgresql://herdsay:herdsay@localhost:5433/herdsay`, and run `npx prisma migrate deploy && npm run dev`.

## Before the demo (must do)

- [ ] **Vet review:** a practising vet checks the calving questions Q1–Q4 and the closing first-aid line (`src/lib/conversation/scripts/calving_trouble.hi.ts`, `TODO(vet-review)`).
- [ ] **Telugu review:** a native Telugu speaker checks every summary string (`src/lib/i18n/summaries.ts`, `TODO(native-review)`).
- [ ] **Voice test:** 3 native Hindi speakers, talking naturally rather than reading a script, in Chrome on a real phone. Pass mark: at least 9 of 10 answers parsed correctly, and every turn under 2 s (`?debug=1`).
- [ ] With a Wispr key: make one real Hindi call to confirm Wispr transcribes `language: ["hi"]` well.

## Who pays

Not the vet. Most cattle vets in India work in government animal-husbandry services and have no budget for software, and a private vet earns per visit, not per cow. The vet is the **user and the channel**. The money comes from whoever owns the loss when a cow or calf dies:

1. **Commercial dairy farms** (50+ animals): a per-cow monthly fee bundled with the collar. One saved calving pays for the system.
2. **Dairy cooperatives and milk processors**: they already fund vet services and collars for their supplier farmers, to protect milk volume.
3. **Livestock insurers**: fewer death claims, and verified health records.

Private vets can sit on top as a paid tier that turns Herdsay alerts into booked visits.

## Roadmap (Round 3)

- Real phone and WhatsApp voice calls (Exotel / WhatsApp Business Calling API) instead of the in-browser phone
- Scripts in Odia, Bengali and Telugu for the other labourers (today they show "phone directly")
- A WhatsApp photo/video agent, so the labourer can send what he sees
- Weather-aware thresholds (Open-Meteo); heat stress changes rumination
- Herd-level analysis, a cow detail page with 7-day charts, vet-editable history
- Real collar integration (gateway → `/api/collar/readings`)

## Deliberately cut for Round 2

These were cut to keep the one core flow reliable: the cow detail page and charts, the history editing form, the language selector, LLM conversation mode, the dual LLM providers, ElevenLabs/Sarvam TTS and STT, and the confidence percentage.

---

Built hands-free with **Wispr Flow**.

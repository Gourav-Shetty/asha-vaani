# AshaVaani — Voice-First Kannada-to-English ASHA Field Ledger

**AshaVaani** is a mobile-first, offline-resilient web app built for **ASHA (Accredited Social Health Activist)** community health workers in Karnataka. Workers speak naturally in **Kannada** (or use the one-tap Demo) while holding a thumb-friendly mic button; AshaVaani transcribes the speech, **auto-translates it to English**, structures the household visit into medical fields, reads back confirmation in **English**, lets the worker patch individual fields by voice or tap, flags unclear audio for later review, and exports a clean 7-column CSV ledger.

> **Keyless-First Design:** Boots and runs end-to-end with **zero API keys** and **no `.env` file** (`npm run start` or `docker compose up --build`). Optional Google Gemini keys upgrade server-side audio transcription and translation while keeping the deterministic parser and fallback path identical.

---

## Key Capabilities

- **Kannada Speech In → English Everything Else:** Chrome's free `SpeechRecognition` (`lang="kn-IN"`) captures spoken Kannada (or mixed Kanglish/English); a deterministic transliterator and translator ([`src/lib/parser.ts`](src/lib/parser.ts)) converts names, wards, counts, doses, and follow-up dates into clean English records, summaries, and English `window.speechSynthesis` talkback (`en-IN` / `en-US`).
- **Two-Step Draft Review & Single-Field Patching (`patchField`):** Never saves blindly. Reads back the structured draft (`Anitha House (Ward 4)`, `2 children`, `Polio Drop`, `Iron Tablets (IFA)`), lets the worker say or tap **`No, Edit`** (`"Illa"`), and patches **only** the corrected field (e.g., `"Ward 6"`, `"Change children to 3"`, `"Badalayisi, makkalu moovaru"`).
- **Unclear Audio Recovery (`Review & Resolve`):** Noisy or unintelligible recordings (`"Couldn't Hear"` / `"ಕೇಳಿಸುತ್ತಿಲ್ಲ"`) are flagged with `needs_review: true` without storing heavy base64 audio blobs in `localStorage`. Workers tap **`Review & Resolve`** later to re-speak or edit fields and flip `needs_review` to `false`.
- **Live Browser Location (`LocationBadge`):** Uses `navigator.geolocation` + keyless CORS reverse-geocoding (with offline coordinate fallback and a clickable `"Location Off"` retry pill) so the header adapts dynamically to wherever the worker is deployed.
- **Offline Persistence & 7-Column CSV Export:** Pre-seeds 6 realistic sample households (`ashavaani_en_records_v1` in `localStorage`), speaks an English **`Day Summary`**, and downloads `ashavaani-records.csv` (`date,household,member_name,event_type,dose,follow_up_date,needs_review`).
- **Optional Server-Side Gemini Audio Upgrade:** When `GEMINI_API_KEY` (or `GOOGLE_AI_API_KEY`) is configured on the Node server, [`/api/process-audio`](src/app/api/process-audio/route.ts) uploads audio via `@google/genai` (`ai.files.upload` → `gemini-3.5-transcribe`), translates via `gemini-3.5-flash`, deletes the temporary remote file in `finally`, and falls back to HTTP `200` keyless parsing on any `429`, timeout, or network error.

---

## Mobile UI Screenshots

> Captured on a `390×844` mobile viewport in headless Chromium against the production standalone build.

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/01-keyless-initial.png" alt="Keyless initial mobile dashboard" width="240" /><br />
      <sub><b>1. Keyless Dashboard & Live GPS</b><br />Live location badge, keyless status, 6 sample houses, English greeting, and Hold-to-Talk dock.</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/02-draft-ward6-patched.png" alt="Draft confirmation card patched to Ward 6 and 3 children" width="240" /><br />
      <sub><b>2. Kannada → English Draft & Patch</b><br />Shows <code>Heard (Kannada)</code>, English translation, Polio + Iron entries, and patched <code>Ward 6</code> / <code>3 children</code>.</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/03-unclear-audio-card.png" alt="Unclear audio ledger card with Review and Resolve" width="240" /><br />
      <sub><b>3. Unclear Audio Flagged</b><br /><code>Couldn't Hear</code> logs lightweight metadata with <code>needs_review: true</code> and a <code>Review &amp; Resolve</code> action.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/04-review-and-resolve.png" alt="Review and Resolve unclear audio editor" width="240" /><br />
      <sub><b>4. Review &amp; Resolve Mode</b><br />Re-speak Kannada or edit chips (<code>Ward</code>, <code>Member</code>, <code>Dose</code>, <code>Children</code>), then tap <code>Confirm &amp; Resolve</code>.</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/05-key-configured.png" alt="Key Ready and Gemini Audio Active UI" width="240" /><br />
      <sub><b>5. Optional Gemini Key Active</b><br />When <code>GEMINI_API_KEY</code> is set server-side, keyless warning hides and <code>Gemini Audio Active</code> enables.</sub>
    </td>
  </tr>
</table>

---

## Architecture & Data Flow

### Transcript as the Interface Boundary

```mermaid
flowchart LR
  subgraph Inputs["1. Speech & Demo Inputs (Browser / Server)"]
    MIC["Chrome Mic (Web Speech kn-IN + MediaRecorder)"]
    DEMO["Demo Button (Kannada Polio + Iron Visit)"]
    GEM["Optional Gemini API (files.upload -> gemini-3.5-transcribe -> gemini-3.5-flash)"]
  end

  subgraph Core["2. Deterministic Keyless Core (src/lib/parser.ts)"]
    TRANS["transliterateKannadaText & translateKannadaToEnglish"]
    PARSE["parseVisitTranscript(transcript)"]
    PATCH["patchField(state, correction)"]
  end

  subgraph Outputs["3. English Review, Storage & Export"]
    DRAFT["Draft Review Card + English TTS Read-Back"]
    UNCLEAR["Unclear Queue (needs_review: true -> Review & Resolve)"]
    STORE["localStorage Ledger (No Audio Blobs)"]
    CSV["Export CSV (7 Columns) & English Day Summary"]
  end

  MIC --> TRANS
  DEMO --> TRANS
  GEM -- "Success" --> PARSE
  GEM -. "429 / Timeout / Offline Fallback" .-> TRANS
  TRANS --> PARSE
  PARSE -- "Parsed" --> DRAFT
  PARSE -- "Unclear / Quiet" --> UNCLEAR
  DRAFT -- "No, Edit / Voice Correction" --> PATCH
  PATCH --> DRAFT
  DRAFT -- "Confirm & Save" --> STORE
  UNCLEAR -- "Review & Resolve" --> DRAFT
  STORE --> CSV
```

### Two-Step Confirmation & Field-Patch State Flow

```mermaid
flowchart TD
  IDLE["Idle Ledger (6 Pre-Seeded Houses)"] -->|"Hold Mic (kn-IN) or Tap Demo"| PROC["POST /api/process-audio"]
  PROC -->|"Status: ok"| DRAFT["Draft Review Card + English TTS Read-Back"]
  PROC -->|"Status: unclear / Couldn't Hear"| FLAG["Saved with needs_review: true (Audio Unclear)"]
  DRAFT -->|"Tap 'No, Edit' or Say 'Illa'"| ASK["Re-ask Field + Highlight 6 Edit Chips"]
  ASK -->|"Speak 'Ward 6' / 'makkalu 3' or Tap Chip"| PATCH["patchField() Updates Only Target Field"]
  PATCH --> DRAFT
  DRAFT -->|"Tap 'Confirm & Save' or Say 'Yes' / 'Houdhu'"| SAVE["Save Rows to localStorage + English Count Readout"]
  FLAG -->|"Tap 'Review & Resolve'"| REV["Review Draft Card (Re-Speak or Edit Chips)"]
  REV -->|"Tap 'Confirm & Resolve'"| RESOLVED["Replace Placeholder -> needs_review: false"]
  SAVE --> IDLE
  RESOLVED --> IDLE
```

---

## Quick Start

### Option 1: One-Command Docker (Recommended for Evaluation)

No `.env` file or API keys are required (`docker-compose.yml` defaults unset variables to `""`).

```bash
git clone https://github.com/Gourav-Shetty/asha-vaani.git
cd asha-vaani
docker compose up --build
```

Open **[http://localhost:3000](http://localhost:3000)** (best viewed in mobile layout `390×844` via Chrome/Edge DevTools).

### Option 2: Local Node.js Development / Production

Requires Node.js `>= 20` (tested on Node `24.21.0`).

```bash
npm install
npm run build
npm run start
```

For hot-reload development:

```bash
npm run dev
```

---

## Environment Variables (Optional Cloud AI Upgrade)

See [`.env.example`](.env.example). **Never commit `.env`** (it is excluded by [`.gitignore`](.gitignore) and [`.dockerignore`](.dockerignore)).

| Variable | Required? | Default / Behavior |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | Optional | Placeholder (`your_key_here`) for template compatibility; treated as unset when empty/placeholder. |
| `GEMINI_API_KEY` | Optional | Enables server-side `@google/genai` transcription + English translation when non-empty. `GOOGLE_AI_API_KEY` is also accepted as an alias. |
| `GEMINI_MODEL` | Optional | Defaults to `gemini-3.5-transcribe` for audio transcription (`gemini-3.5-flash` is used for translation/patch normalization). |

When no key is set, the server renders `"Keyless mode — Demo and mic work without a key."` and the UI runs fully via Chrome's `SpeechRecognition` (`kn-IN`), the deterministic parser, and the Demo path.

---

## 90-Second Judge Walkthrough & Supported Commands

1. **Initial Load:** Header shows `Kavitha • <Live Browser City/GPS>`, `Keyless Mode`, `"Offline • Sync Later"`, `6 Houses`, and English greeting `"Hello. Which house are you visiting?"` (tap **Listen** for English TTS).
2. **Demo Visit (`Demo (Polio + Iron)`):** Runs the Kannada sample transcript through `/api/process-audio` and auto-translates it into **Anitha House (Ward 4)** with both **Polio Drop** and **Iron Tablets (IFA)**, reading the draft back in English.
3. **Single-Field Correction (`No, Edit`):** Tap **`No, Edit`** (or say `"No"` / `"Illa"`), then tap **`Change children to 3`** or **`Ward`** (or hold the mic and say `"Ward 6"`, `"6ನೇ ವಾರ್ಡ್"`, or `"makkalu 3"`) — only the targeted field updates.
4. **Save (`Confirm & Save`):** Commits to `localStorage`, increments **`6 Houses` → `7 Houses`**, and speaks `"Saved. 7 houses logged today."`
5. **Unclear Audio Recovery (`Couldn't Hear` → `Review & Resolve`):** Logs an `Audio Unclear` card (`needs_review: true`) without storing audio blobs; tap **`Review & Resolve`** to re-speak or edit fields and **`Confirm & Resolve`** to mark it verified (`needs_review: false`).
6. **Day Summary & CSV Export:** Tap **`Day Summary`** (or say `"Day summary"` / `"ದಿನ ಹೇಳು"`) to hear the English shift summary, then **`Export CSV`** to download `ashavaani-records.csv`.

### Sample Kannada & English Voice Phrases Recognized

| Intent | Example Spoken Phrases (Kannada / Kanglish / English) |
| :--- | :--- |
| **Log Visit** | *"ವಾರ್ಡ್ 4, ಅನಿತಾ ಅವರ ಮನೆಯಲ್ಲಿ ಇಬ್ಬರು ಮಕ್ಕಳು, ಪೋಲಿಯೋ ಹನಿ ಕೊಟ್ಟೆ, ನಾಳೆ"* / *"Ward 7, Meena house, 2 children, ORS, next week"* |
| **Update Ward** | *"Ward 6"*, *"ವಾರ್ಡ್ ೬"*, *"6ನೇ ವಾರ್ಡ್"*, *"ವಾರ್ಡ್ ನಂಬರ್ 6"* |
| **Update Children** | *"ಬದಲಾಯಿಸಿ, ಮಕ್ಕಳು ಮೂವರು"*, *"makkalu 3"*, *"Change children to 3"* |
| **Confirm / Reject** | Confirm: *"Yes"*, *"Save"*, *"Confirm"*, *"ಹೌದು"* • Reject: *"No"*, *"Edit"*, *"ಇಲ್ಲ"* |
| **Day Summary / Unclear** | Summary: *"Day summary"*, *"ದಿನ ಹೇಳು"* • Unclear: *"ಕೇಳಿಸುತ್ತಿಲ್ಲ"*, *"Audio unclear"* |

---

## CSV Output Schema (`ashavaani-records.csv`)

Exports RFC-4180 CSV with these exact 7 columns:

```csv
date,household,member_name,event_type,dose,follow_up_date,needs_review
2026-11-28,Anitha House (Ward 6),Anitha's Child,Immunization,Polio Drop,Tomorrow,false
2026-11-28,Anitha House (Ward 6),Anitha,Supplement,Iron Tablets (IFA),Tomorrow,false
2026-11-28,Unclear Audio Note,Pending Review,Audio Note,Audio Unclear,Pending,true
```

---

## Project Structure & Tech Stack

- **Framework:** Next.js 15 (App Router, `output: "standalone"`), React 19, TypeScript
- **Styling & Icons:** Tailwind CSS v4, `lucide-react`
- **AI SDK (Optional):** `@google/genai` (`files.upload` + `interactions.create`)
- **Containerization:** Multi-stage `node:22-alpine` [`Dockerfile`](Dockerfile) + [`docker-compose.yml`](docker-compose.yml)

```text
asha-vaani/
├── docs/screenshots/              # Verified mobile E2E screenshots
├── src/
│   ├── app/
│   │   ├── api/process-audio/
│   │   │   └── route.ts           # Server-only Gemini STT/translation + keyless/429 fallback
│   │   ├── globals.css            # Tailwind v4 + waveform/pulse animations & touch helpers
│   │   ├── layout.tsx             # Mobile viewport metadata
│   │   └── page.tsx               # Force-dynamic server shell + missing-key banner
│   ├── components/
│   │   ├── LocationBadge.tsx      # Geolocation + reverse-geocode + offline coordinate fallback
│   │   └── VoiceRecorder.tsx      # Hold-to-Talk, SpeechRecognition, Draft/Review flow, TTS, CSV
│   └── lib/
│       └── parser.ts              # Deterministic Kannada->English transliterator, parser & patchField
├── .env.example                   # Placeholder environment variables
├── Dockerfile                     # Multi-stage standalone production image (port 3000)
├── docker-compose.yml             # One-command startup without requiring .env
└── package.json
```

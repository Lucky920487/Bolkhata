# BolKhata — Speak Your Sale. Automate Your GST.

Offline-first Progressive Web App (PWA) MVP built from the **BolKhata** pitch deck:
- **Zero-Typing Hinglish Voice Ledger** (`parser.js`): Uses browser Web Speech API (`SpeechRecognition`) + on-device Hinglish NLP structuring engine (`"Sharma ji ko 850 rupaye ka samaan udhaar diya, kal denge."`, `"Ramesh ne 500 jama kiye"`), with 1-tap demo chips and a 1-tap visual confirmation card.
- **Instant UPI QR + WhatsApp Recovery** (`qr.js`): Generates real scannable dynamic UPI QR codes (`upi://pay?...`) offline on `<canvas>` and 1-tap polite WhatsApp payment reminders.
- **Supplier Bill OCR & CA-Ready GST Export** (`app.js`): Extracts supplier bill ITC and exports a Tally / GSTR-1 & 3B ready CSV/Excel file with yellow-flagged low-confidence rows for human CA review.
- **Offline-First PWA** (`manifest.json`, `sw.js`): Queues entries locally when 4G drops and syncs silently when connectivity returns.

## How to Run Locally
Because the app uses ES Modules (`type="module"`) and a Service Worker (`sw.js`), serve the folder over HTTP:
- **VS Code Live Server**: Right-click `index.html` → *Open with Live Server*
- **Node.js**: `npx serve .`
- **Python**: `python -m http.server 8080`

- Live https://lucky920487.github.io/Bolkhata/

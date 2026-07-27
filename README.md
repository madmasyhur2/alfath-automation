# Al-Fath School Monitoring

Bot WhatsApp (migrasi dari Telegram, sedang berlangsung) → n8n → SIM-Madrasah REST API (MySQL).
Dashboard tersedia di SIM web app. See the design spec in `docs/superpowers/specs/` and the
implementation plans in `docs/superpowers/plans/`.

> **Status per 2026-07-27:** bot Telegram **tidak lagi berfungsi** di produksi.
> SIM-Madrasah (`103.175.219.47`) sudah dirilis dengan `bot-login` berbasis
> `whatsapp_number` (W2) — endpoint ini tidak lagi menerima `telegram_user_id`.
> Ini keputusan sadar (lihat
> `docs/superpowers/plans/2026-07-27-phase-w1-w2-infra-and-sim.md` Task 7 Step 10),
> bukan bug: guru tidak akan bisa memakai bot sampai bot WhatsApp (W4-W5) selesai
> dibangun. Jangan habiskan waktu men-debug bot Telegram yang "tiba-tiba rusak"
> selama periode ini.

## Logic tests

Pure parsing/formatting logic lives in `src/` and is tested with Node's built-in
runner (no dependencies). Requires Node 18+.

    npm test

The n8n Code nodes contain copies of these functions; keep them in sync with `src/`.

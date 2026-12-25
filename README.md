<p align="center">
  <img src="./public/kryptes.png" alt="Kryptes logo" width="160" height="160" />
</p>

<h1 align="center">Kryptes</h1>

<p align="center">
  <strong>One private vault for passwords, documents, cards, bank statements and 2FA codes.</strong>
</p>

Everything in the vault is encrypted in your browser before it is saved. The database and the server only hold ciphertext.

## Features

| Area | What it does |
|------|--------------|
| **Passwords and notes** | Search, categories, generator, copy with a clipboard that clears itself, one-time share links |
| **Password check** | Shows weak and reused passwords on the device. On request, checks for known leaks with [Have I Been Pwned](https://haveibeenpwned.com/Passwords), sending only the first 5 characters of each SHA-1 hash |
| **Documents** | PDF, PNG, JPG and WebP files up to 25 MB, each with its own key. Folders, preview, download as PDF, Word or picture |
| **Cards and banks** | Card number check, masked details, one-time share links |
| **Finance** | Reads PDF (also password-protected) and CSV bank statements on the device. Totals, categories that learn, monthly comparison |
| **Family file** | Finds policies, loans, savings and lockers in saved statements. Keeps their papers, nominees and due dates, with reminders and a calendar file |
| **Cover watch** | Checks saved statements for each insurance premium and warns when one is missing, was sent back by the bank or changed amount. Runs on the device |
| **Emergency access** | A printed sheet lets the family open the chosen part of the vault, read only, after a wait of 3 to 30 days. The owner is emailed and can stop it. The family can practise first, with made-up examples |
| **2FA codes** | Real TOTP codes from a QR picture, camera, setup key or a Google Authenticator export |
| **Activity** | What was added, shown, copied, shared or deleted, from any device |
| **Settings** | Master password, recovery key, auto-lock, passkey unlock, two-step sign-in, CSV import, encrypted backup, plain export, delete vault or account |

## How the encryption works

1. Setting up a vault makes a random 256-bit vault key in the browser.
2. That key is stored only in locked form, twice: once under the master password (PBKDF2-SHA-256, 600,000 rounds) and once under the recovery key (HKDF).
3. Each item is encrypted with AES-256-GCM. Its owner, id and kind are bound to the ciphertext, so rows cannot be swapped.
4. Each document has its own random key, kept inside its encrypted item. The encrypted file goes straight from the browser to Cloudflare R2 through a short-lived signed link.
5. A one-time link carries its key after the `#`, which browsers do not send to servers. Opening it deletes the stored copy.
6. An emergency sheet carries its own random key, printed on the device. The database holds the vault key locked by it, and the server hands that over only after the wait. The sheet alone opens nothing during the wait, and the server alone can never open anything. What the wait and the choice of contents rely on is the server: someone with both the sheet and control of the server could skip them. Practising sends back neither the locked key nor any item, and emails the owner.

Kryptes can still see your email address, how many items you have, their kinds, file sizes and times.

## Architecture

```mermaid
flowchart LR
  UI[React app, all encryption] -->|ciphertext, row level security| DB[(Supabase: sign-in and Postgres)]
  UI -->|encrypted files| R2[(Cloudflare R2)]
  UI -->|access token| API[Express server]
  API -->|signs file links| R2
  API --> DB
  DB -->|sign-in emails hook| API
```

| Path | Role |
|------|------|
| `src/features/landing` | Landing page |
| `src/features/auth` | Sign-in, sign-up, password reset |
| `src/features/vault` | The vault. `lib/` holds encryption, 2FA, statements, import and export, with tests beside it |
| `backend/` | The server: `storage.ts`, `account.ts`, `legacy.ts` (moves data saved by older versions), `emergency.ts`, `mail.ts`, `emailHook.ts` |
| `supabase/migrations/` | Database tables and access rules, run in order |
| `docs/SETUP.md` | How to deploy it |

## Run it locally

You need Node 20 or newer and a Supabase project with every file in `supabase/migrations/` applied.

```bash
npm install && npm --prefix backend install
```

Create `.env` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, and `backend/.env` from `backend/.env.example`. Then:

```bash
npm run dev
```

The web app runs on http://localhost:5173 and the server on http://localhost:4000.

| Command | Does |
|---------|------|
| `npm test` | Unit tests |
| `npm run typecheck` | Types, web and server |
| `npm run lint` | Lint |
| `npm run build` | Production build |

---

## Collaborators

<div align="center">
  <a href="https://github.com/ChitkulLakshya">
    <img src="https://images.weserv.nl/?url=github.com/ChitkulLakshya.png&w=100&h=100&fit=cover&mask=circle&maxage=7d" width="100" height="100" alt="Chitkul Lakshya" />
  </a>
  &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
  <a href="https://github.com/thanmayeereddykotha">
    <img src="https://images.weserv.nl/?url=github.com/thanmayeereddykotha.png&w=100&h=100&fit=cover&mask=circle&maxage=7d" width="100" height="100" alt="Thanmayee Reddy Kotha" />
  </a>
  &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
  <a href="https://github.com/eesha264">
    <img src="https://images.weserv.nl/?url=github.com/eesha264.png&w=100&h=100&fit=cover&mask=circle&maxage=7d" width="100" height="100" alt="Eeshitha Gone" />
  </a>
</div>

<div align="center">
  <strong>Chitkul Lakshya</strong> &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; <strong>Thanmayee Reddy Kotha</strong> &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; <strong>Eeshitha Gone</strong>
  <br />
  <em>Backend & API Integration</em> &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; <em>Project Lead</em> &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; <em>Design & Frontend</em>
</div>

---

## License

This repository has no licence file, so all rights are reserved.

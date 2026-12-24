# Setting up Kryptes

Do these in order. The web app needs the database change first.

## 1. Supabase

1. Back up the database, then run the files in `supabase/migrations/` that you have not run yet, in order. Files `008` to `011` can be run twice safely. On a new project, run all of them once. `010_explicit_grants.sql` is needed there, because some new projects do not open tables to the app, and `011_only_needed_rights.sql` closes what others open too widely.
2. **Authentication, URL Configuration**: set the site URL and add these redirect URLs for each address you use:
   - `https://YOUR_SITE/auth/callback`
   - `https://YOUR_SITE/auth/reset`
   - the same two for `http://localhost:5173`
3. **Authentication, Multi-Factor**: turn on authenticator apps (TOTP).
4. **Authentication, Providers**: turn on the sign-in services you want.
5. **Authentication, Hooks, Send Email**: point it at `https://YOUR_SERVER/api/auth/send-email-hook` and copy its secret. Emails must include the code, because sign-up and password reset ask for it. Supabase waits only a few seconds for the hook, so a server that sleeps when idle will miss some emails. In that case leave the hook off and use **Authentication, Emails, SMTP Settings** instead, with `{{ .Token }}` in the "Confirm signup" and "Reset password" templates.

## 2. Cloudflare R2

Create a private bucket and an access key for it. Browsers upload to it directly, so add this CORS policy with your own address:

```json
[
  {
    "AllowedOrigins": ["https://kryptes.vercel.app", "http://localhost:5173"],
    "AllowedMethods": ["GET", "PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

## 3. Server (Render)

Root directory `backend`, build `npm install`, start `npm start`.

| Variable | Needed for |
|----------|------------|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Everything. The second is the secret key (`sb_secret_...`), or the older "service_role" key |
| `FRONTEND_URL` | Requests from the web app |
| `R2_ENDPOINT_URL`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | Documents |
| `SUPABASE_HOOK_SECRET` | Sign-in emails |
| `BREVO_API_KEY` and `MAIL_FROM`, or `SMTP_URL`, or `GMAIL_USER`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_REFRESH_TOKEN` | Sending any email. Render's free plan blocks mail ports, so only Brevo works there. Emergency sheets cannot be made without it |
| `MAIL_FROM`, `ADMIN_EMAIL` | Optional: sender name, sign-up notices |
| `REDIS_CACHE_KEY` | Only to open cards and bank accounts saved by older versions. Remove it once everyone has moved |

No longer used: `REDIS_URL`, `SESSION_SECRET`, `API_BASE_URL`, and the Bitwarden, Google Drive and Twitter variables.

## 4. Web app (Vercel)

| Variable | Value |
|----------|-------|
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | The publishable key (`sb_publishable_...`), or the older public "anon" key |
| `VITE_BACKEND_URL` | Optional. Without it, `/api` goes to the server named in `vercel.json` |

If you use another server address, or a custom Supabase domain, change it in `vercel.json` too: its security policy lists the allowed addresses.

## 5. Check it

- `https://YOUR_SERVER/health` answers with `"status":"up"` and `"storage":true` and `"email":true`.
- Sign up, set a master password, add a password, upload a document, open a one-time link in a private window.
- In Family file, set up emergency access and check that the email arrives. Then open `/emergency`, type the key, ask to open, and stop it from the vault.
- Sign in with an account that has old data. Its passwords, cards and documents move into the new vault when it is set up.

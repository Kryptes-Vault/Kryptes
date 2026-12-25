# Setting up Kryptes

Do these in order. The web app needs the database change first.

## 1. Supabase

1. Back up the database, then run the files in `supabase/migrations/` that you have not run yet, in order. Files `008` to `015` can be run twice safely. On a new project, run all of them once. `010_explicit_grants.sql` is needed there, because some new projects do not open tables to the app, and `011_only_needed_rights.sql` closes what others open too widely.
2. **Authentication, URL Configuration**: set the site URL and add these redirect URLs for each address you use:
   - `https://YOUR_SITE/auth/callback`
   - `https://YOUR_SITE/auth/reset`
   - the same two for `http://localhost:5173`
3. **Authentication, Multi-Factor**: turn on authenticator apps (TOTP).
4. **Authentication, Providers**: turn on the sign-in services you want, then name them in `VITE_SIGN_IN_WITH` so their buttons appear.
5. **Email.** Every email is sent by the function in `supabase/functions/mailer`: Gmail first, and Resend when Gmail fails.
   - Deploy it with JWT verification off. It checks each call itself.
   - Under **Edge Functions, Secrets**, set `GMAIL_APP_PASSWORD`.
   - Under **Authentication, Hooks**, turn on **Send Email**, type **Postgres**, schema `public`, function `send_email_hook`.
   - Optional: `RESEND_API_KEY`, so the owner is also warned by email when Gmail stops working. Open the Resend account with the owner address: without a domain, Resend can only email that address. With a domain verified there, set `RESEND_FROM` (`Kryptes <hello@YOUR_DOMAIN>`) and it backs up every email.
   - Under **Authentication, Emails**, turn on the security notifications you want.
   - Once, in the SQL Editor, the addresses it needs:
     ```sql
     select vault.create_secret('https://YOUR_PROJECT.supabase.co', 'project_url');
     select vault.create_secret('you@example.com', 'owner_email');
     select vault.create_secret('SENDER@gmail.com', 'sender_email');
     ```
   - Also once, after you have signed up in the app yourself, say which account is yours. It then shows a warning in the vault when Gmail stops working, and the state of the emails under Settings, Account:
     ```sql
     insert into public.site_owners select id from auth.users where email = 'YOUR_ACCOUNT@example.com' on conflict do nothing;
     ```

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
| `BREVO_API_KEY` and `MAIL_FROM`, or `SMTP_URL` | Optional. Without them the server sends through the mailer function above |
| `REDIS_CACHE_KEY` | Only to open cards and bank accounts saved by older versions. Remove it once everyone has moved |

No longer used: `REDIS_URL`, `SESSION_SECRET`, `API_BASE_URL`, and the Bitwarden, Google Drive and Twitter variables.

## 4. Web app (Vercel)

| Variable | Value |
|----------|-------|
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | The publishable key (`sb_publishable_...`), or the older public "anon" key |
| `VITE_SIGN_IN_WITH` | Optional list of sign-in buttons to show: `google`, `azure`, `x`, `linkedin_oidc`, separated by commas |
| `VITE_BACKEND_URL` | Optional. Without it, `/api` goes to the server named in `vercel.json` |

If you use another server address, or a custom Supabase domain, change it in `vercel.json` too: its security policy lists the allowed addresses.

## 5. Check it

- `https://YOUR_SERVER/health` answers with `"status":"up"` and `"storage":true` and `"email":"supabase"`.
- Sign up, set a master password, add a password, upload a document, open a one-time link in a private window.
- In Passwords, add one that is easy to guess and press Check for leaks. If nothing answers, look for `api.pwnedpasswords.com` in the `connect-src` part of `vercel.json`.
- In Family file, add a policy with its premium. Cover watch above it says when it was last paid and when the next one is expected.
- In Family file, set up emergency access and check that the email arrives. Then open `/emergency`, type the key and practise: a second email arrives and nothing opens. Type it again, ask to open, and stop it from the vault.
- Sign in with an account that has old data. Its passwords, cards and documents move into the new vault when it is set up.

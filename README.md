# TimeLog

Internal time-tracking and client-transparency tool. Vite + React + TypeScript SPA, Supabase backend (Postgres / RLS / Edge Functions).

## Product focus

TimeLog brings time sessions and work-item context together for developers, clients, and administrators. The goal is to make session status and recorded time easier to understand without relying on manual duration calculations or disconnected role-specific workflows.

## Workflow choices

- Start, pause, resume, stop, and recover sessions as first-class parts of the timer workflow.
- Calculate net duration from session and pause records so different stop paths use the same source of truth.
- Provide role-specific views for developers, clients, and administrators.
- Let administrators tune reminder and hard-stop thresholds, with changes propagated to active sessions.

## Stack
- **Frontend:** Vite, React 19, TypeScript, react-router-dom, `@supabase/supabase-js`
- **Backend:** Supabase (Postgres, Auth, Edge Functions, Realtime)
- **Hosting:** Vercel

## Local development

```bash
npm install
cp .env.example .env.local   # then fill in Supabase URL + anon key
npm run dev
```

The dev server runs at `http://127.0.0.1:5173/`.

### Useful URL flags

| URL | Effect |
|---|---|
| `?reminders=fast` | Compress every "hour" of the reminder ladder to one minute. Reminders fire every minute, extension thresholds at 3/6/9 min, hard stop at 12 min. Use for QA. |

## Environment variables

Both required at build/runtime:

| Variable | Where to find |
|---|---|
| `VITE_SUPABASE_URL` | Supabase project → **Project Settings → API → Project URL** |
| `VITE_SUPABASE_ANON_KEY` | Supabase project → **Project Settings → API → Project API keys → publishable** (or legacy anon key) |

These keys are safe to ship to the browser — Row Level Security is enforced server-side.

## Deploying to Vercel

1. Push this repo to GitHub.
2. In the Vercel dashboard click **Add New… → Project → Import** the repo.
3. Vercel auto-detects Vite. Confirm:
   - Framework preset: **Vite**
   - Build command: `npm run build`
   - Output directory: `dist`
4. Add the two env vars under **Environment Variables** (Production + Preview + Development).
5. Click **Deploy**.

The `vercel.json` already handles:
- SPA rewrites so deep links like `/admin/users` resolve.
- A no-cache header on `/timelog-sw.js` so the notification service worker is always up-to-date.

## Deployment checklist for a new Supabase project

If you want to deploy against a fresh Supabase project, run all migrations from this repo (numbered `001_…` through `012_…`) in order, then deploy the `admin-create-user` Edge Function. The first admin user must be bootstrapped manually:

1. Create an auth user in the Supabase dashboard (Authentication → Users → Add user).
2. Insert a matching row in `public.users` with `role = 'admin'` and `is_active = true`.
3. Sign in with that account; you can then create the rest of the team via `/admin/users`.

## Architecture highlights

- **Single source of truth for net duration**: a BEFORE-UPDATE trigger on `time_sessions` closes any open pause, recomputes `total_paused_seconds`, and sets `duration_seconds = end - start - total_paused` whenever `end_time` flips from null to non-null. Every stop path (manual, admin force-stop, hard stop, browser-close beacon, recovery) gets correct net duration without app-side math.
- **Active elapsed math**: `wall - total_paused - open_pause_duration`. Reminder thresholds use this, so paused timers don't tick toward the 30-min reminder or 3/6/9/12h thresholds.
- **Notifications**: actionable browser notifications via a service worker; in-page toasts with the same Pause/Stop/Continue actions as a fallback for OSes that suppress system banners.
- **Tunable thresholds**: admins edit reminder interval / extension thresholds / grace / hard stop at `/admin/settings`. Changes propagate to all open browser sessions in real time via Supabase Realtime on the `app_settings` table.

## Migrations

| # | Purpose |
|---|---|
| 001 | Core tables (clients, tasks, users, time_sessions, audit logs) + updated_at triggers |
| 002 | RLS helper functions (`is_admin`, `current_user_role`, etc.) |
| 003 | RLS policies + developer-immutables trigger |
| 004 | `get_client_task_summary` RPC |
| 005 | Security hardening (search_path, permission revokes) |
| 006 | Admin RPCs (force-stop, deactivate cascades, edit, recovery) |
| 007 | Soft-delete + billing-exclusion + delete/undelete/exclude RPCs |
| 008 | Pauses table + `total_paused_seconds`/`has_been_paused` columns + finalize trigger |
| 009 | `pause_session`/`resume_session` RPCs + recovery + admin-edit refactor |
| 010 | `app_settings` singleton |
| 011 | Recovery uses configurable hard-stop hours |
| 012 | Pause/resume idempotency |
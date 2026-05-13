# TimeLog — Regression checklist before merging `feature/tasks` to `main`

Run this with `VITE_ENABLE_TASKS=false` (prod-equivalent) **and** `VITE_ENABLE_TASKS=true` on preview before promoting. The flag-off pass must produce **identical** behaviour to the current prod URL.

## Setup

- [ ] Confirm Supabase URL config still lists both prod + preview redirect URLs
- [ ] Confirm Vercel env vars on Preview env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_ENABLE_TASKS=true`
- [ ] Confirm migrations 013 → 024 are applied to the prod DB (additive; existing rows untouched)
- [ ] Sign-in: admin / developer / client test accounts work

## Phase A — Flag OFF (verify zero regression)

Build locally with `VITE_ENABLE_TASKS` unset or `=false` and run `npm run preview`. **Expected outcome**: app behaves identically to live prod at https://timelog-jet.vercel.app.

### Auth flows
- [ ] Sign in with password as admin → lands on `/admin`
- [ ] Sign in as developer → lands on `/dashboard`
- [ ] Sign in as client → lands on `/client`
- [ ] Magic link / sign up still works
- [ ] Inactive user blocked at `/inactive`
- [ ] Pending user routed to `/pending`
- [ ] Change-password modal works for all three roles

### Timer
- [ ] Start Timer modal opens on `/dashboard`
- [ ] Client + Task dropdown shows admin-configured **categories** only (no "Assigned to me" optgroup)
- [ ] Custom Task option still works
- [ ] Active session card shows live elapsed timer
- [ ] **Task status** cell is **NOT shown** in the meta grid (only Started + Total paused)
- [ ] **Open task** button is **NOT shown** on the active card
- [ ] Stop timer → confirmation modal appears → session ends
- [ ] Pause/Resume works; total paused excluded from billable duration
- [ ] Browser-close beacon stops sessions cleanly
- [ ] Recovery RPC works for stale sessions on next load

### Admin
- [ ] `/admin` overview shows all active sessions and completed-logs table
- [ ] **Unread notifications panel is NOT shown**
- [ ] Force-stop active session with required note → works, audit log written
- [ ] Edit completed log with required reason → works
- [ ] Delete / Exclude actions still work; audit logs written
- [ ] Filters apply correctly
- [ ] `/admin/clients` deactivation cascade works
- [ ] `/admin/tasks` (categories) groups by client, add/edit/deactivate work
- [ ] `/admin/users` Provision modal for pending sign-ups works
- [ ] `/admin/export` preview + CSV download produces correct columns including pause columns
- [ ] `/admin/audit-logs` shows the full diff
- [ ] `/admin/settings` reminder threshold edits propagate via Realtime
- [ ] **`/admin/tasks-board` returns 404 or redirects** (route gated)
- [ ] **`/admin/notifications` returns 404 or redirects** (route gated)
- [ ] No "Tasks board" or "Notifications" entries in the admin sidebar

### Client
- [ ] `/client` shows aggregated hours (week/month/all-time/range)
- [ ] CSV export contains only Task / Total Hours / Date Range Start/End
- [ ] **No "Tasks" link in the topbar**
- [ ] `/client/tasks` returns 404 / redirects

### Developer
- [ ] **No "Tasks" tab at the top of `/dashboard`**
- [ ] `/tasks` and `/tasks/:id` return 404 / redirect
- [ ] Recent log table rows are **NOT clickable** (no pointer cursor)

## Phase B — Flag ON (feature/tasks preview)

Visit the preview URL (`timelog-git-feature-tasks-*.vercel.app`). `VITE_ENABLE_TASKS=true` must be set on the Preview env.

### Developer task module
- [ ] `/dashboard` shows the **Timer / Tasks** tab nav at the top
- [ ] Click **Tasks** → `/tasks` opens; assigned + own-created work items grouped by client
- [ ] Filters apply (Status dropdown, Priority, Task class, Due range)
- [ ] **▶ Start** button on a task card pre-fills Start Timer modal with client + work item selected
- [ ] Starting a timer on a `todo` task auto-bumps it to `in_progress` (verify on the task detail page)
- [ ] Active session card now shows **Task status** dropdown in meta grid + **Open task** button
- [ ] Clicking Stop on a work-item-linked session opens the StopSessionModal with status dropdown
- [ ] Picking a new status on stop fans out `work_item_status_changed` notifications
- [ ] Recent log rows now clickable when `linked_work_item_id` set → opens `/tasks/:id`

### Client task module
- [ ] `/client/tasks` opens with grid of own client's tasks
- [ ] New task modal — **no Assignee field**, has Task class picker + checklist builder
- [ ] After creating a task, admin gets a `work_item_created_by_client` notification within seconds
- [ ] Status / priority / due-date / class filters work
- [ ] Comments thread visible; developer/admin names masked to role labels

### Admin task module
- [ ] Sidebar shows **Tasks board** and **Notifications** entries
- [ ] `/admin/tasks-board` opens
- [ ] **Table tab** — debounced live filters working; click row → `/tasks/:id`
- [ ] **Charts tab** loads (Recharts) — pie + 2 stacked bars + line + overdue/upcoming lists
- [ ] **Timeline tab** loads (react-calendar-timeline) — grouped by client, no DnD
- [ ] Charts/Timeline reflect the filter state from the same Apply
- [ ] `/admin/notifications` opens inside admin shell; bell View All routes here
- [ ] Realtime notifications: client comment / status change / assignment all push to recipients < 1s
- [ ] Admin overview "Unread notifications" panel updates in real time; marking read removes the row
- [ ] Assigning a developer on a client-created task fans out `work_item_assigned` to the dev
- [ ] Assigned developer can update status from active card or stop modal

### Cross-role consistency
- [ ] Status change on a task propagates to dev / client / admin notifications (minus actor)
- [ ] Open `/tasks/:id` in two tabs (dev + admin) → status change in one tab updates the other via Realtime within 1s
- [ ] Active-timer chip on `/tasks/:id` appears/disappears in real time when the assigned dev starts/stops a timer
- [ ] Pause history visible to admin via the existing modal
- [ ] Delete / Exclude / Audit-log flows on time sessions unchanged

## Graduation steps after Phase A + B pass

1. Open PR `feature/tasks → main` with the full commit log
2. Flip the env-var: **Vercel → Production → `VITE_ENABLE_TASKS=true`**
3. Merge PR (no DB changes needed — all migrations are already on prod)
4. Hard-refresh prod, run a quick smoke test of phase B flows
5. Tell the team — the bell will start lighting up immediately as new client tasks come in

## Known pending work (out of this regression scope)

- **`work_item_overdue` / `work_item_due_soon` notifications** need a scheduled job (pg_cron or Edge Function cron); the enum values exist, the producer doesn't
- **Notification auto-pruning** (delete > 90 days) — recommended for free-tier sustainability; currently never auto-prunes
- **File attachments / image uploads** on work items — explicitly out of v1 scope per PRD §24

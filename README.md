# DopamineDiet.io

> **Track time. Own your progress.**
> A timesheet-based habit tracker that gamifies how hours are invested, not just whether a habit was completed.

---

## Table of Contents

- [Overview](#overview)
- [Why DopamineDiet.io](#why-dopaminedietio)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Architecture](#architecture)
- [Database Schema](#database-schema)
- [User Flow](#user-flow)
- [Pages & Features](#pages--features)
- [Navigation](#navigation)
- [Authentication Flow](#authentication-flow)
- [Data Model](#data-model)
- [Design System](#design-system)
- [Local Development](#local-development)
- [Environment Setup](#environment-setup)
- [Deployment](#deployment)
- [Roadmap](#roadmap)
- [Future & Potential Features](#future--potential-features)

---

## Overview

DopamineDiet.io is a personal productivity application built around a core insight: **most habit apps track completion, not investment**. Checking a box tells you nothing about how much time you actually spent. DopamineDiet.io treats time as the primary metric, how many hours you put into each area of your life, measured daily, rolled up weekly, summarized yearly, and scored week by week.

The app is built for a narrow initial audience: structured, accountability-driven individuals who already track time manually (in Excel, notes, etc.) and want a clean, mobile-friendly interface to replace that workflow.

---

## Why DopamineDiet.io

| Other habit apps | DopamineDiet.io |
|---|---|
| Track completion (done / not done) | Track time invested (hours) |
| Daily streaks | Weekly summaries |
| Push notification pressure | Optional, minimal notifications |
| Social feeds | Private, personal data |
| Generic categories | User-defined activities + categories |
| No export | CSV and text export, plus Excel and CSV import |
| Needs a connection | Viewing and logging work offline |
| No yearly view | Weekly + yearly + all-time summaries |
| Light only | Light and dark themes |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Vanilla HTML, CSS, JavaScript |
| Fonts | Syne (headings) + DM Sans (body) via Google Fonts |
| Backend | Supabase: PostgreSQL with RLS, Auth, Storage, Edge Functions |
| Sign in | Email and password, Google, passkeys (Face ID, Touch ID, device passcode) |
| Email | Custom SMTP set in Supabase, templates kept in this repo |
| Spreadsheet import | SheetJS, loaded only when importing |
| Offline | Service worker (`sw.js`) and a local data layer (`offline.js`) |
| Theming | CSS custom properties, light and dark, saved in `localStorage` |
| Hosting (production) | GitHub Pages, deploys from `main` |
| Hosting (staging) | Cloudflare Pages, deploys from `dev` |

No build tools, no bundler, no framework. Each page is one HTML file with its own CSS and JavaScript, and loads the Supabase JS SDK from a CDN. `offline.js` and `sw.js` are the only shared scripts.

---

## Project Structure

```
dopamine-diet-io-app/
├── index.html                  # Landing page
├── login.html                  # Sign in, Face ID, forgot password
├── signup.html                 # Sign up and email verification
├── reset-password.html         # Set a password (reset and invite links)
├── activity-setup.html         # Create and manage activities
├── today.html                  # Daily entry for any day
├── weekly.html                 # Week view and weekly score
├── summary.html                # Yearly and all-time totals
├── settings.html               # Account, goals, display, import and export
├── offline.js                  # Offline copy of data and the send queue
├── sw.js                       # Service worker, lets pages open offline
├── email_confirm.html          # Email template: confirm signup
├── email_reset.html            # Email template: reset password
├── email_invite.html           # Email template: invite
├── email_password_changed.html # Email template: password changed
├── email-nebula.jpg            # Email header picture, dark
├── email-nebula-light.jpg      # Email header picture, light
├── supabase/                   # SQL scripts and the invite-user function
├── CNAME                       # Binds GitHub Pages to dopaminediet.io
├── README.md
└── CONTRIBUTING.md             # Branch, pull request and release workflow
```

---

## Architecture

```
Browser
  login / signup / reset-password
  activity-setup
  today  <->  weekly  <->  summary  <->  settings
       |
       |  offline.js  (keeps a copy of your data, holds unsent days)
       |  sw.js       (keeps the pages and libraries)
       v
Supabase
  Auth            email, Google, passkeys
  PostgreSQL      activities, daily_entries, user_settings (row level security)
  Storage         private profile pictures
  Edge Function   invite-user
```

Weekly and summary views are computed in the browser from a user's `daily_entries`, so there is no rollup table to keep in sync.

---

## Database Schema

Every table has row level security, so a user can only reach their own rows.

| Table | Columns |
|---|---|
| `activities` | `id`, `user_id`, `name`, `category`, `weekly_goal_hrs`, `active`, `created_at` |
| `daily_entries` | `id`, `user_id`, `entry_date`, `activity_hours` (JSON), `total_hrs`, `sleep_hrs`, `notes`, `created_at` |
| `user_settings` | `user_id`, `weekly_goal_hrs` (default 90), `weekly_sleep_goal_hrs` (default 56), `auto_save`, `reminder`, `email_notif`, `updated_at` |

`daily_entries` has one row per user per date. The full setup SQL is under [Environment Setup](#environment-setup).

```
auth.users
    ├── 1:1    user_settings
    ├── 1:many activities
    └── 1:many daily_entries   (activity_hours keys are activity ids)
```

---

## User Flow

```
signup -> confirm by email -> login
login  -> no activities yet?  activity-setup -> today
       -> otherwise           today
today <-> weekly <-> summary <-> settings
```

---

## Pages & Features

### `login.html`
- Email and password, Google, or Face ID (passkey)
- Unverified email notice with a resend link
- Forgot password
- Sends new users to activity setup and returning users to Today

### `signup.html`
- Name, email and password with a strength meter
- Email verification, or Google

### `activity-setup.html`
- Add, edit, delete and switch activities on or off
- Categories: Spiritual, Physical, Career, Learning, Other
- Weekly goal per activity
- Inappropriate names are refused, in the page and in the database

### `today.html`
- Hours per activity, sleep hours and notes
- Auto save, with a manual save button
- Any day can be opened with the arrows or the calendar
- Future days are labelled **Planned**
- Text and CSV export

### `weekly.html`
- Weekly score from 0 to 100, with Gold, Silver and Bronze weeks
- Daily chart, activity grid, sleep row and goal progress
- Planned days are marked and are not counted in totals or the score

### `summary.html`
- All-time and yearly totals, monthly chart, category breakdown, sleep
- **Logged**, **Planned** and **Both** views when something is planned
- CSV export

### `settings.html`
- Profile picture (Google photo by default), password reset and Face ID setup
- Weekly productivity and sleep goals
- Light or dark theme, auto save
- Export, and import from Excel or CSV with a preview
- Invite a friend by email
- Erase all data, confirmed by password or Google

### Sessions
Signed-in pages sign out after 15 minutes without activity, with a warning first. The timer pauses while offline.

### Offline
After one visit with a connection, the app opens without one. Hours, sleep and notes can be logged for any day and are sent when the connection returns. If the same day changed elsewhere, both changes are kept, and the offline value wins where both changed the same field. Activities, import, photos, invites and erasing need a connection.

---

## Navigation

Every authenticated page shares the same navigation:

- **Desktop:** a top nav bar with the DopamineDiet.io wordmark, links to Today / Weekly / Summary / Settings, and contextual actions (such as Export, Manage Activities, and Sign out).
- **Mobile:** a fixed bottom tab bar with Today / Weekly / Summary / Settings, and a trimmed top bar. The active tab is highlighted in the brand green in both themes.

---

## Authentication Flow

```
Email/Password
──────────────
signup.html
  └── supabase.auth.signUp({ email, password, options: { emailRedirectTo } })
        └── Supabase sends confirmation email
              └── User clicks link, redirected to login.html
                    └── checkExistingSession() detects session
                          └── redirectAfterLogin() routes by activity count

login.html
  └── supabase.auth.signInWithPassword({ email, password })
        └── success, redirectAfterLogin()
        └── "Email not confirmed", show warning banner + resend link

Passkey (Face ID)
─────────────────
settings.html
  └── supabase.auth.registerPasskey()
login.html
  └── supabase.auth.signInWithPasskey()

OAuth (Google)
──────────────
  └── supabase.auth.signInWithOAuth({ provider, options: { redirectTo: login.html } })
        └── OAuth completes, redirected to login.html
              └── checkExistingSession() detects session
                    └── redirectAfterLogin()

Forgot Password
───────────────
  └── supabase.auth.resetPasswordForEmail(email, { redirectTo: reset-password.html })
        └── User clicks link, reset-password.html
              └── supabase.auth.updateUser({ password: newPassword })
                    └── redirect to login.html
```

All `redirectTo` targets above are built from a dynamic `BASE_URL` (resolved from the current page URL), so the same flows work on production, staging, branch previews, and localhost without code changes.

---

## Data Model

### Activity hours format in `daily_entries`

The `activity_hours` column is a JSONB object where keys are activity UUIDs and values are decimal hours:

```json
{
  "8a90f749-d776-468b-964c-17c565adaeb9": 1.5,
  "3f2e1a9b-c845-4d12-b678-9e0f1a2b3c4d": 0.75,
  "7d6e5f4a-3b2c-1d0e-9f8a-7b6c5d4e3f2a": 2.0
}
```

The full activity list and names are always resolved from the `activities` table. The entry itself only stores IDs and hours. This keeps entries lightweight and lets activity names and categories change without migrating historical data.

### Weekly goal

Dates are stored as local `YYYY-MM-DD` values, and weeks start on Monday. Entries dated after today are plans: they count once their date arrives. Sleep is kept apart from productive hours.

The overall weekly productivity target lives in `user_settings.weekly_goal_hrs` (default 90), and drives the weekly gauge and the residual / unaccounted-time calculations. Per-activity weekly goals live on each `activities` row.

---

## Design System

### Theme

DopamineDiet.io ships with a light and a dark theme. The theme is toggled in Settings, stored in `localStorage` under the key `cease_theme`, and applied before the page paints to prevent a flash of the wrong theme. Dark is the default. Light styles are scoped under `html[data-theme="light"]`, and every color is a CSS custom property so both themes share one layout.

### Colors

| Token | Dark (default) | Light (`data-theme="light"`) | Usage |
|---|---|---|---|
| `--bg` | `#060a14` | light page background | Page background |
| `--panel-solid` | `#0c1120` | `#ffffff` | Card / panel surface |
| `--text` | `#ffffff` | `#111a2b` | Primary text |
| `--green-acc` | `#2ecc71` | `#1f9d54` | Primary accent, CTAs, active states |
| `--label` | `rgba(255,255,255,0.65)` | `rgba(17,26,43,0.65)` | Field labels |
| `--muted` | `rgba(255,255,255,0.45)` | `rgba(17,26,43,0.45)` | Secondary text, hints |
| `--border` | `rgba(255,255,255,0.08–0.12)` | `rgba(17,26,43,0.08–0.12)` | Card and input borders |
| `--input-bg` | `rgba(255,255,255,0.06)` | `rgba(17,26,43,0.04)` | Input field background |

### Category colors (both themes)

| Category | Value |
|---|---|
| Spiritual | `#a78bfa` |
| Physical | `#f97316` |
| Career | `#38bdf8` |
| Learning | `#facc15` |
| Other | `#94a3b8` |

### Typography

| Role | Font | Weight |
|---|---|---|
| Headings, brand, CTAs | Syne | 700, 800 |
| Body, inputs, labels | DM Sans | 300, 400, 500 |

### Breakpoints

| Breakpoint | Layout |
|---|---|
| `< 768px` | Single column, stacked panels, bottom tab bar |
| `>= 768px` | Desktop split (left panel + right panel), top nav |

---

## Local Development

### Prerequisites
- A local static file server (e.g. `live-server`, `python3 -m http.server`, VS Code Live Server)
- A Supabase project

### Setup

```bash
# Clone the repo
git clone https://github.com/Dariuscooly/dopamine-diet-io-app.git
cd dopamine-diet-io-app
git checkout dev

# Serve locally
npx live-server --port=8080
# or
python3 -m http.server 8080
```

Then open `http://127.0.0.1:8080/login.html`

---

## Environment Setup

### 1. Supabase Project

Create a project at [supabase.com](https://supabase.com). Note your:
- Project URL: `https://<project-id>.supabase.co`
- Publishable key: `sb_publishable_...`

### 2. Supabase Auth Settings

In **Authentication, Sign In / Providers**:
- Enable Email provider
- Enable "Confirm email" toggle
- Enable Google if using it

In **Authentication, Passkeys** (for Face ID):
- Turn passkeys on
- Relying Party ID: your domain, for example `dopaminediet.io`
- Origins: every address on that domain that serves the app

In **Authentication, URL Configuration**:
- Site URL: the production URL (`https://dopaminediet.io`). This is the fallback when a redirect target is not on the allow list.
- Redirect URLs: wildcard entries covering every environment: `https://dopaminediet.io/**`, `https://www.dopaminediet.io/**`, `https://test.dopaminediet.io/**`, `https://dariuscooly.github.io/cease-io-app/**` (legacy address from before the domain and repo rename), `https://cease-io-app.pages.dev/**`, `https://*.cease-io-app.pages.dev/**`, `http://localhost:8080/**`, and `http://127.0.0.1:8080/**`

### 3. Database Tables

Run in **SQL Editor**:

```sql
-- Activities table
create table activities (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  category text,
  weekly_goal_hrs numeric,
  active boolean default true,
  created_at timestamptz default now()
);
alter table activities enable row level security;
create policy "Users manage own activities" on activities
  for all using (auth.uid() = user_id);

-- Daily entries table
create table daily_entries (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade,
  entry_date date not null,
  activity_hours jsonb default '{}',
  notes text,
  total_hrs numeric default 0,
  created_at timestamptz default now(),
  unique(user_id, entry_date)
);
alter table daily_entries enable row level security;
create policy "Users manage own entries" on daily_entries
  for all using (auth.uid() = user_id);

-- User settings table
create table user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  weekly_goal_hrs numeric default 90
);
alter table user_settings enable row level security;
create policy "Users manage own settings" on user_settings
  for all using (auth.uid() = user_id);

-- Sleep and preference columns
alter table daily_entries
  add column sleep_hrs numeric check (sleep_hrs >= 0 and sleep_hrs <= 24);
alter table user_settings
  add column weekly_sleep_goal_hrs numeric default 56
    check (weekly_sleep_goal_hrs >= 0 and weekly_sleep_goal_hrs <= 168),
  add column auto_save boolean default true,
  add column reminder boolean default false,
  add column email_notif boolean default false,
  add column updated_at timestamptz default now();
```

Then run `supabase/activity-name-filter.sql` and `supabase/avatars.sql`. `supabase/sleep-tracking.sql` is already covered above.

To enable invites, deploy `supabase/functions/invite-user` with JWT verification off (the function checks the session itself) and list your site addresses in its allowed origins.

### 4. Wire the Supabase client

In each HTML file that creates a client, set the project URL and publishable key. Keep the options argument that is already there. `offline.js` also names the project's sign in storage key, so update it for a different project.

```js
const { createClient } = supabase;
const _supabase = createClient(
  'https://zfdxwqwzhzgcdorppcsi.supabase.co',
  'YOUR_PUBLISHABLE_KEY_HERE'   // paste your sb_publishable_... key here
);
```

---

## Deployment

The app is a set of static files served from two environments:

| Environment | URL | Source | Updates when |
|---|---|---|---|
| Production | `https://dopaminediet.io/` | GitHub Pages (custom domain), `main` branch | A release PR from `dev` is merged into `main` |
| Staging | `https://cease-io-app.pages.dev/` and `https://test.dopaminediet.io/` | Cloudflare Pages, `dev` branch | Anything is merged into `dev` |

Cloudflare also creates a preview URL for every pushed branch (`<branch-alias>.cease-io-app.pages.dev`), so work can be checked on real devices before it ever reaches `dev`.

Because every page is plain HTML/CSS/JS with no build step, the deployed files are identical to the source. Auth redirects are built from a dynamic `BASE_URL`, and every environment URL is registered in the Supabase **URL Configuration** allow list, so email confirmation, OAuth, and password reset work in all environments. See `CONTRIBUTING.md` for the full branch and release workflow.

Use `test.dopaminediet.io` to test Face ID, since passkeys only work on the domain they belong to. Staging and production share one database.

The staging project keeps the original `cease-io-app` name (`cease-io-app.pages.dev`); it predates the rename to DopamineDiet.io. The repository was renamed to `dopamine-diet-io-app`, and GitHub redirects the old repository URL and git remotes.

---

## Roadmap

### Alpha (done)
- [x] Sign up with email verification
- [x] Login with smart redirect
- [x] Forgot password flow
- [x] Reset password page (completes the forgot-password flow)
- [x] Activity setup (CRUD, category colors)
- [x] Daily time entry with dropdown input
- [x] Live summary panel
- [x] Auto-save + manual save
- [x] CSV + text export
- [x] Supabase RLS on all tables

### Beta (done)
- [x] Weekly progress page: gauge, daily-totals bar chart, per-activity progress vs goal, residual time
- [x] Week navigation: step back to past weeks + jump to this week
- [x] Summary page: yearly / all-time totals, monthly chart, category breakdown, year tabs
- [x] Settings page: account info, weekly goal, data controls
- [x] Light/dark theme with persistence
- [x] Mobile bottom tab bar navigation
- [x] Past-day backfill: day navigator to log or edit any earlier day
- [x] Shared page header on Today, Weekly, and Activity Setup (matches Settings)
- [x] Staging environment on Cloudflare Pages with per-branch preview URLs
- [x] Environment-aware auth redirects (dynamic `BASE_URL` for production, staging, and localhost)

### Since Beta (done)
- [x] Weekly score with Gold, Silver and Bronze weeks
- [x] Profile pictures, name filter and session timeout
- [x] Swipe between tabs and faster page loads
- [x] Invite a friend
- [x] Sleep tracking
- [x] Excel and CSV import
- [x] Planned future days
- [x] Face ID sign in
- [x] Offline viewing and logging

### Next
- [ ] Opt-in public profiles showing weekly progress and activities (never sleep or notes)
- [ ] Badges for accumulated hours
- [ ] Streaks: consecutive weeks hitting the weekly target
- [ ] Category-level goals

---

## Future & Potential Features

- **AI insights:** plain language summaries of your time data.
- **Timers:** start and stop per activity instead of typing decimals.
- **Activity profiles:** switch between sets such as "Ramadan" and "Regular" without losing history.
- **Health app sync:** fill in workouts from Apple Health or Google Fit.
- **Reminders:** a gentle end of day reminder and a weekly summary, both off by default.
- **Richer export:** formatted Excel or PDF reports.
- **Native app:** a mobile wrapper around the same backend.
- **Year over year by week:** compare the same week across years.

---

## Contributing

This is an alpha project. The branch structure, PR workflow, and release process are documented in [CONTRIBUTING.md](CONTRIBUTING.md). For feedback or bugs, contact the development team directly.

---

## License

Private, all rights reserved. DopamineDiet.io alpha.

---

*Built by Feed the Shooter LLC*
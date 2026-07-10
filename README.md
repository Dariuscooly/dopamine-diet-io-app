# dopaminediet.io

> **Track time. Own your progress.**
> A timesheet-based habit tracker that gamifies how hours are invested, not just whether a habit was completed.

---

## Table of Contents

- [Overview](#overview)
- [Why dopaminediet.io](#why-dopaminedietio)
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

dopaminediet.io is a personal productivity application built around a core insight: **most habit apps track completion, not investment**. Checking a box tells you nothing about how much time you actually spent. dopaminediet.io treats time as the primary metric, how many hours you put into each area of your life, measured daily, rolled up weekly, summarized yearly, and gamified over time.

The app is built for a narrow initial audience: structured, accountability-driven individuals who already track time manually (in Excel, notes, etc.) and want a clean, mobile-friendly interface to replace that workflow.

---

## Why dopaminediet.io

| Other habit apps | dopaminediet.io |
|---|---|
| Track completion (done / not done) | Track time invested (hours) |
| Daily streaks | Weekly summaries |
| Push notification pressure | Optional, minimal notifications |
| Social feeds | Private, personal data |
| Generic categories | User-defined activities + categories |
| No export | CSV + text export built in |
| No yearly view | Weekly + yearly + all-time summaries |
| Light only | Light and dark themes |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Vanilla HTML, CSS, JavaScript |
| Fonts | Syne (headings) + DM Sans (body) via Google Fonts |
| Backend / Auth | Supabase (PostgreSQL + Auth + RLS) |
| Auth Methods | Email/password, Google OAuth, Apple OAuth |
| Database | PostgreSQL via Supabase |
| Theming | CSS custom properties, light/dark with localStorage persistence |
| Hosting (production) | GitHub Pages, deploys from `main` |
| Hosting (staging) | Cloudflare Pages, deploys from `dev` (`cease-io-app.pages.dev`) |
| Hosting (local) | Local static server (`127.0.0.1:8080`) |
| Version Control | Git |

No build tools, no bundler, no framework. Intentionally kept simple so the focus stays on the product and data model rather than infrastructure. Every page is a standalone HTML file that loads the Supabase JS SDK from a CDN.

---

## Project Structure

```
dopamine-diet-io-app/
│
├── index.html              # Landing / splash page
├── login.html              # Login + forgot password
├── signup.html             # Sign up + email verification
├── reset-password.html     # Password reset (from email link)
├── activity-setup.html     # Create and manage activities
├── today.html              # Daily time entry + past-day backfill
├── weekly.html             # Weekly progress view
├── summary.html            # Monthly / yearly / all-time summary
├── settings.html           # Account, theme, weekly goal, data
│
├── email_confirm.html      # Supabase email template (confirm signup)
├── email_reset.html        # Supabase email template (password reset)
│
├── README.md
└── CONTRIBUTING.md         # Branch, PR, and release workflow
```

All application pages are implemented. `email_confirm.html` and `email_reset.html` are custom Supabase email templates, not routes in the app.

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                     Browser                         │
│                                                     │
│   ┌──────────┐  ┌──────────┐  ┌──────────────────┐  │
│   │ login    │  │ signup   │  │ activity-setup   │  │
│   │ .html    │  │ .html    │  │ .html            │  │
│   └────┬─────┘  └────┬─────┘  └────────┬─────────┘  │
│        │              │                 │             │
│        └──────────────┴─────────────────┘             │
│                       │                              │
│              ┌─────────▼──────────┐                  │
│              │  today.html        │                  │
│              │  (Daily Entry)     │                  │
│              └─────────┬──────────┘                  │
│                        │                             │
│        ┌───────────────┼───────────────┐             │
│        ▼               ▼               ▼             │
│   weekly.html    summary.html    settings.html       │
│                                                     │
│   (top nav on desktop, bottom tab bar on mobile)    │
│                                                     │
└────────────────────────┬────────────────────────────┘
                         │ Supabase JS SDK (REST)
                         ▼
┌─────────────────────────────────────────────────────┐
│                   Supabase                          │
│                                                     │
│   ┌──────────────┐     ┌──────────────────────────┐  │
│   │  Auth        │     │  PostgreSQL               │  │
│   │              │     │                          │  │
│   │  - Email     │     │  ┌────────────────────┐  │  │
│   │  - Google    │     │  │ auth.users         │  │  │
│   │  - Apple     │     │  ├────────────────────┤  │  │
│   │              │     │  │ activities         │  │  │
│   └──────────────┘     │  ├────────────────────┤  │  │
│                        │  │ daily_entries      │  │  │
│                        │  ├────────────────────┤  │  │
│                        │  │ user_settings      │  │  │
│                        │  └────────────────────┘  │  │
│                        └──────────────────────────┘  │
└─────────────────────────────────────────────────────┘
```

The weekly and summary views are computed client-side. They query all of a user's `daily_entries` rows and aggregate them by date in the browser, so there is no separate rollup table to keep in sync. Any entry that is added or edited (including a backfilled past day) automatically flows into both views on the next load.

---

## Database Schema

### `activities`
Stores the user's habits and weekly goals.

```sql
create table activities (
  id               uuid      default gen_random_uuid() primary key,
  user_id          uuid      references auth.users(id) on delete cascade,
  name             text      not null,
  category         text,                        -- Spiritual | Physical | Career | Learning | Other
  weekly_goal_hrs  numeric,                     -- target hours per week
  active           boolean   default true,      -- inactive = hidden from entry form
  created_at       timestamptz default now()
);

alter table activities enable row level security;
create policy "Users manage own activities" on activities
  for all using (auth.uid() = user_id);
```

### `daily_entries`
One row per user per day. Activity hours stored as JSONB keyed by activity ID.

```sql
create table daily_entries (
  id               uuid      default gen_random_uuid() primary key,
  user_id          uuid      references auth.users(id) on delete cascade,
  entry_date       date      not null,
  activity_hours   jsonb     default '{}',      -- { "activity_id": 1.5, ... }
  notes            text,
  total_hrs        numeric   default 0,
  created_at       timestamptz default now(),
  unique(user_id, entry_date)
);

alter table daily_entries enable row level security;
create policy "Users manage own entries" on daily_entries
  for all using (auth.uid() = user_id);
```

### `user_settings`
One row per user. Holds account-level preferences such as the overall weekly productivity goal.

```sql
create table user_settings (
  user_id          uuid      primary key references auth.users(id) on delete cascade,
  weekly_goal_hrs  numeric   default 90         -- overall weekly productivity target
);

alter table user_settings enable row level security;
create policy "Users manage own settings" on user_settings
  for all using (auth.uid() = user_id);
```

### Entity Relationship

```
auth.users
    │
    ├── 1:1 ──► user_settings
    │
    ├── 1:many ──► activities
    │                  │
    │                  │ activity_hours JSONB references activity.id
    │                  ▼
    └── 1:many ──► daily_entries
```

---

## User Flow

```
New User
    │
    ▼
signup.html
    │
    ├── Fill: name, email, password
    │
    ▼
[Supabase sends confirmation email]
    │
    ▼
[User clicks "Confirm your mail"]
    │
    ▼
login.html
    │
    ├── checkExistingSession() runs on load
    │
    ▼
redirectAfterLogin()
    │
    ├── count(activities) == 0 ──► activity-setup.html
    │                                     │
    │                                     ├── Add activities + weekly goals
    │                                     │
    │                                     ▼
    │                               today.html
    │
    └── count(activities) >= 1 ──► today.html
                                         │
                                         ├── Log time per activity (dropdown)
                                         ├── Notes field
                                         ├── Auto-save (debounced) + manual save
                                         ├── Live summary panel
                                         ├── Step / pick any past day to backfill
                                         │
                       ┌─────────────────┼─────────────────┐
                       ▼                 ▼                 ▼
                  weekly.html       summary.html      settings.html
```

---

## Pages & Features

### `login.html`
- Email/password login via Supabase `signInWithPassword`
- Google + Apple OAuth via `signInWithOAuth`
- Unverified email warning banner with resend link
- Forgot password flow to email to `reset-password.html`
- `checkExistingSession()` on load, handles auto-session from email verification link
- Smart redirect: 0 activities to `activity-setup.html`, 1+ to `today.html`

### `signup.html`
- Full name, email, password, confirm password
- Password strength meter (4 levels)
- Real-time field validation
- Supabase `signUp` with `emailRedirectTo: login.html`
- Email verification pending state with 60s resend countdown
- Google + Apple OAuth

### `reset-password.html`
- Reached from the password-reset email link
- Validates the recovery session, then `supabase.auth.updateUser({ password })`
- Redirects back to `login.html` on success

### `activity-setup.html`
- Add activities with name, category, weekly goal, active/inactive status
- Category color tied to category (not a custom color picker): Spiritual purple, Physical orange, Career blue, Learning yellow, Other slate
- Full CRUD: add, edit (inline), delete, toggle active
- Reads/writes the `activities` table with RLS
- Returning users see "Manage Activities" with a Today shortcut; first-time users see a Continue button to `today.html` (only once at least 1 activity exists)

### `today.html`
- Loads active activities from `activities` for the current user
- Dropdown input per activity: 0.1 to 16.0 in 0.1 steps
- Live minute hint below each dropdown (0.1 = 6 min, 0.5 = 30 min, etc.)
- Row highlights green when a value is entered
- Optional notes field
- Auto-save debounced after any change, plus a manual save button
- Summary panel (sticky on desktop): total hrs, count, progress bar vs daily goal, hours remaining, breakdown list
- Quick export: CSV and plain text download
- Reads/writes `daily_entries` via insert/update (upsert by user + date)
- **Day navigator (backfill):** prev/next arrows step through days, or tap the date to open a native date picker, to log or edit any past day if you forgot to record it. The view is capped at today (no future entries). A green "Today" pill jumps back to the current day, and the relative label reads Today / Yesterday / N days ago. The navigator mirrors the weekly page's week navigator. Labels such as the summary heading and save button update to reflect whether you are on today or a past day. Backfilled entries automatically appear in the weekly and summary views.

### `weekly.html`
- Week navigator: prev/next arrows flank the centered week range, with a "Jump to this week" pill and a relative label (This week / Last week / N weeks ago); next is disabled on the current week and prev stops at the earliest week that has data
- Weekly gauge showing total hours logged vs the overall weekly goal
- Bar chart of daily totals across the week
- Per-activity grid: hours logged vs each activity's weekly goal
- Residual / unaccounted time vs the weekly productivity target
- Aggregates all `daily_entries` client-side by week

### `summary.html`
- All-time and yearly totals, with year tabs for each year that has data
- Monthly chart of hours over the year
- Category breakdown of where time goes
- Averages and trends derived from the full `daily_entries` history
- Aggregates all `daily_entries` client-side, no rollup table

### `settings.html`
- Light/dark theme toggle (persisted, applied before paint to avoid a flash)
- Overall weekly productivity goal (stored in `user_settings`, default 90)
- Account information and sign out
- Data and export controls

---

## Navigation

Every authenticated page shares the same navigation:

- **Desktop:** a top nav bar with the dopaminediet.io wordmark, links to Today / Weekly / Summary / Settings, and contextual actions (such as Export, Manage Activities, and Sign out).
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

OAuth (Google / Apple)
──────────────────────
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

The overall weekly productivity target lives in `user_settings.weekly_goal_hrs` (default 90) and drives the weekly gauge and the residual / unaccounted-time calculations. Per-activity weekly goals live on each `activities` row.

---

## Design System

### Theme

dopaminediet.io ships with a light and a dark theme. The theme is toggled in Settings, stored in `localStorage` under the key `cease_theme`, and applied before the page paints to prevent a flash of the wrong theme. Dark is the default. Light styles are scoped under `html[data-theme="light"]`, and every color is a CSS custom property so both themes share one layout.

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
- Enable Google and/or Apple if using OAuth

In **Authentication, URL Configuration**:
- Site URL: the production URL (`https://dopaminediet.io`). This is the fallback when a redirect target is not on the allow list.
- Redirect URLs: wildcard entries covering every environment: `https://dopaminediet.io/**`, `https://www.dopaminediet.io/**`, `https://dariuscooly.github.io/cease-io-app/**` (legacy address from before the domain and repo rename), `https://cease-io-app.pages.dev/**`, `https://*.cease-io-app.pages.dev/**`, `http://localhost:8080/**`, and `http://127.0.0.1:8080/**`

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
```

### 4. Wire the Supabase client

In every HTML file, set the project URL and publishable key:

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
| Staging | `https://cease-io-app.pages.dev/` | Cloudflare Pages, `dev` branch | Anything is merged into `dev` |

Cloudflare also creates a preview URL for every pushed branch (`<branch-alias>.cease-io-app.pages.dev`), so work can be checked on real devices before it ever reaches `dev`.

Because every page is plain HTML/CSS/JS with no build step, the deployed files are identical to the source. Auth redirects are built from a dynamic `BASE_URL`, and every environment URL is registered in the Supabase **URL Configuration** allow list, so email confirmation, OAuth, and password reset work in all environments. See `CONTRIBUTING.md` for the full branch and release workflow.

The staging project keeps the original `cease-io-app` name (`cease-io-app.pages.dev`); it predates the rename to dopaminediet.io. The repository was renamed to `dopamine-diet-io-app`, and GitHub redirects the old repository URL and git remotes.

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

### V1 (next)
- [ ] Gamification layer: weekly score (0 to 100), Gold/Silver/Bronze week
- [ ] Badges: accumulated hours milestones (50h, 100h, 250h per activity)
- [ ] Streaks: consecutive weeks hitting the total weekly target
- [ ] Category-level goals (set targets per category, not only per activity)
- [ ] Weekly lock: prevent editing entries older than X days

---

## Future & Potential Features

### AI Insights
Natural language summaries of your time data. Examples:
- *"You spend 40% less time on Quran in winter months"*
- *"Your Work hours spike on Tuesdays, consider redistributing"*
- *"You've never hit your CPA goal in a week with Muay Thai 3+ days"*

### Category-Level Goals
Per Taariq's feedback: set goals at the category level (e.g. Spiritual: 12 hrs/week) rather than only per activity. This nudges users to balance time across life areas rather than overspending on any one bucket.

### Time Timers
Instead of manual decimal entry, allow users to start/stop a timer per activity. Time gets rounded to the nearest 0.1 and logged automatically. Reduces the friction of mental math while keeping the timesheet model.

### Multiple Habit Profiles
Support multiple sets of activities (e.g. "Ramadan mode" vs "Regular mode") that can be switched without deleting historical data.

### Social / Group Comparisons
Opt-in accountability groups where users can see anonymized weekly scores or category breakdowns. Not social media, more like a private leaderboard with friends.

### Apple Health / Google Fit Integration
Auto-pull workout duration from health platforms and pre-fill Physical category activities (Gym, Muay Thai, etc.) so users don't have to manually log what their phone already knows.

### Offline-First Mode
Local-first storage with background sync to Supabase. Allows logging without an internet connection, important for end-of-day logging in low-connectivity situations.

### Push Notifications
Two and only two:
1. End-of-day gentle reminder (configurable time, off by default)
2. Weekly summary ready notification

No streaks pressure, no motivational quotes, no social nudges.

### PDF / Excel Export
Full weekly or yearly export in formatted Excel (matching the original spreadsheet structure) or a PDF report. Respects the data ownership principle from the roadmap doc.

### Native Mobile App
React Native or Flutter wrapper around the same Supabase backend. The web app is mobile-first by design, making this a relatively straightforward port. The iOS App Store would be the primary distribution target for V1 mobile.

### Year-over-Year Comparison
Side-by-side view of the same week across multiple years: how does week 12 of 2026 compare to week 12 of 2025 across all activities?

---

## Contributing

This is a private alpha project. The branch structure, PR workflow, and release process are documented in [CONTRIBUTING.md](CONTRIBUTING.md). For feedback or bugs, contact the development team directly.

---

## License

Private, all rights reserved. dopaminediet.io alpha.

---

*Built by Feed the Shooter LLC*
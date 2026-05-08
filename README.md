# Cease.io

> **Track time. Own your progress.**
> A timesheet-based habit tracker that gamifies how hours are invested — not just whether a habit was completed.

---

## Table of Contents

- [Overview](#overview)
- [Why Cease.io](#why-ceaseio)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Architecture](#architecture)
- [Database Schema](#database-schema)
- [User Flow](#user-flow)
- [Pages & Features](#pages--features)
- [Authentication Flow](#authentication-flow)
- [Data Model](#data-model)
- [Design System](#design-system)
- [Local Development](#local-development)
- [Environment Setup](#environment-setup)
- [Roadmap](#roadmap)
- [Future & Potential Features](#future--potential-features)

---

## Overview

Cease.io is a personal productivity application built around a core insight: **most habit apps track completion, not investment**. Checking a box tells you nothing about how much time you actually spent. Cease.io treats time as the primary metric — how many hours you put into each area of your life, measured weekly, summarized yearly, and gamified over time.

The app is built for a narrow initial audience: structured, accountability-driven individuals who already track time manually (in Excel, notes, etc.) and want a clean, mobile-friendly interface to replace that workflow.

---

## Why Cease.io

| Other habit apps | Cease.io |
|---|---|
| Track completion (✓ / ✗) | Track time invested (hours) |
| Daily streaks | Weekly summaries |
| Push notification pressure | Optional, minimal notifications |
| Social feeds | Private, personal data |
| Generic categories | User-defined activities + categories |
| No export | CSV + text export built in |
| No yearly view | Weekly + yearly + all-time summaries |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Vanilla HTML, CSS, JavaScript |
| Fonts | Syne (headings) + DM Sans (body) via Google Fonts |
| Backend / Auth | Supabase (PostgreSQL + Auth + RLS) |
| Auth Methods | Email/password, Google OAuth, Apple OAuth |
| Database | PostgreSQL via Supabase |
| Hosting (dev) | Local server (`127.0.0.1:8080`) |
| Version Control | Git |

No build tools, no bundler, no framework — intentionally kept simple for the alpha so the focus stays on the product and data model rather than infrastructure.

---

## Project Structure

```
cease-io/
│
├── index.html              # Landing / splash page
├── login.html              # Login + forgot password
├── signup.html             # Sign up + email verification
├── reset-password.html     # Password reset (from email link)
├── activity-setup.html     # Create and manage activities
├── today.html              # Daily time entry
├── weekly.html             # Weekly progress view       [planned]
├── summary.html            # Monthly / yearly summary   [planned]
├── settings.html           # Account + preferences      [planned]
│
└── README.md
```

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
│                        │  │ weekly_summaries   │  │  │
│                        │  │ [planned]          │  │  │
│                        │  └────────────────────┘  │  │
│                        └──────────────────────────┘  │
└─────────────────────────────────────────────────────┘
```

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

### Entity Relationship

```
auth.users
    │
    │ 1:many
    ▼
activities
    │
    │ activity_hours JSONB references activity.id
    │
    ▼
daily_entries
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
                                         ├── Auto-save (debounced 1.2s)
                                         ├── Manual save
                                         ├── Live summary panel
                                         │
                                         ▼
                                   weekly.html  [planned]
                                         │
                                         ▼
                                   summary.html [planned]
```

---

## Pages & Features

### `login.html`
- Email/password login via Supabase `signInWithPassword`
- Google + Apple OAuth via `signInWithOAuth`
- Unverified email warning banner with resend link
- Forgot password flow → email → `reset-password.html`
- `checkExistingSession()` on load — handles auto-session from email verification link
- Smart redirect: 0 activities → `activity-setup.html`, 1+ → `today.html`

### `signup.html`
- Full name, email, password, confirm password
- Password strength meter (4 levels)
- Real-time field validation
- Supabase `signUp` with `emailRedirectTo: login.html`
- Email verification pending state with 60s resend countdown
- Google + Apple OAuth

### `activity-setup.html`
- Add activities with name, category, weekly goal, active/inactive status
- Category color tied to category (not custom color picker) — Spiritual: purple, Physical: orange, Career: blue, Learning: yellow, Other: slate
- Full CRUD: add, edit (inline), delete, toggle active
- Reads/writes to `activities` table with RLS
- Continue → `today.html` (only if at least 1 activity exists)

### `today.html`
- Loads active activities from `activities` table for current user
- Dropdown input per activity: 0.1 to 16.0 in 0.1 steps
- Live minute hint below each dropdown (0.1 = 6 min, 0.5 = 30 min, etc.)
- Row highlights green when a value is entered
- Optional notes field
- Auto-save debounced 1.2s after any change
- Manual "Save Today's Entry" button
- Summary panel (sticky desktop): total hrs, count, progress bar vs daily goal, hours remaining, breakdown list
- Quick export: CSV and plain text download
- Reads/writes to `daily_entries` table via upsert

---

## Authentication Flow

```
Email/Password
──────────────
signup.html
  └── supabase.auth.signUp({ email, password, options: { emailRedirectTo } })
        └── Supabase sends confirmation email
              └── User clicks link → redirected to login.html
                    └── checkExistingSession() detects session
                          └── redirectAfterLogin() → routes by activity count

login.html
  └── supabase.auth.signInWithPassword({ email, password })
        └── success → redirectAfterLogin()
        └── "Email not confirmed" → show warning banner + resend link

OAuth (Google / Apple)
──────────────────────
  └── supabase.auth.signInWithOAuth({ provider, options: { redirectTo: login.html } })
        └── OAuth completes → redirected to login.html
              └── checkExistingSession() detects session
                    └── redirectAfterLogin()

Forgot Password
───────────────
  └── supabase.auth.resetPasswordForEmail(email, { redirectTo: reset-password.html })
        └── User clicks link → reset-password.html
              └── supabase.auth.updateUser({ password: newPassword })
                    └── redirect to login.html
```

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

This means the full activity list + names are always resolved from the `activities` table — the entry itself only stores IDs and hours. This keeps entries lightweight and allows activity names/categories to be updated without migrating historical data.

---

## Design System

### Colors

| Token | Value | Usage |
|---|---|---|
| `--bg` | `#1a1a1a` | Page background |
| `--green-acc` | `#2ecc71` | Primary accent, CTAs, active states |
| `--border` | `rgba(255,255,255,0.10)` | Card and input borders |
| `--input-bg` | `rgba(255,255,255,0.06)` | Input field background |
| `--muted` | `rgba(255,255,255,0.45)` | Secondary text, hints |
| `--err` | `#e74c3c` | Error states |
| `--cat-spiritual` | `#a78bfa` | Spiritual category |
| `--cat-physical` | `#f97316` | Physical category |
| `--cat-career` | `#38bdf8` | Career category |
| `--cat-learning` | `#facc15` | Learning category |
| `--cat-other` | `#94a3b8` | Other category |

### Typography

| Role | Font | Weight |
|---|---|---|
| Headings, brand, CTAs | Syne | 700, 800 |
| Body, inputs, labels | DM Sans | 300, 400, 500 |

### Breakpoints

| Breakpoint | Layout |
|---|---|
| `< 768px` | Single column, stacked panels |
| `≥ 960px` | Desktop split (left panel + right panel) |

---

## Local Development

### Prerequisites
- A local static file server (e.g. `live-server`, `python3 -m http.server`, VS Code Live Server)
- A Supabase project

### Setup

```bash
# Clone the repo
git clone https://github.com/yourhandle/cease-io.git
cd cease-io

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

In **Authentication → Sign In / Providers**:
- Enable Email provider
- Enable "Confirm email" toggle
- Enable Google and/or Apple if using OAuth

In **Authentication → URL Configuration**:
- Site URL: `http://127.0.0.1:8080/`
- Redirect URLs: `http://127.0.0.1:8080/login.html`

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
```

### 4. Wire the Supabase client

In every HTML file, replace:

```js
const _supabase = createClient(
  'https://zfdxwqwzhzgcdorppcsi.supabase.co',
  'YOUR_PUBLISHABLE_KEY_HERE'   // ← paste your sb_publishable_... key here
);
```

---

## Roadmap

### Alpha (current)
- [x] Sign up with email verification
- [x] Login with smart redirect
- [x] Forgot password flow
- [x] Activity setup (CRUD, category colors)
- [x] Daily time entry with dropdown input
- [x] Live summary panel
- [x] Auto-save + manual save
- [x] CSV + text export
- [x] Supabase RLS on all tables

### Beta (next)
- [ ] Weekly progress page — bar chart of daily totals, progress bars per activity vs goal
- [ ] Summary page — yearly/all-time totals, trend line, activity breakdown donut
- [ ] Settings page — account info, preferences, data export
- [ ] Reset password page — complete the forgot password flow
- [ ] Week navigation — scroll back to past weeks

### V1
- [ ] Gamification layer — weekly score (0–100), Gold/Silver/Bronze week
- [ ] Badges — accumulated hours milestones (50h, 100h, 250h per activity)
- [ ] Streaks — consecutive weeks hitting total weekly target
- [ ] Residual time — show unaccounted hours ("where did the rest go?")
- [ ] Weekly lock — prevent editing entries older than X days

---

## Future & Potential Features

### AI Insights
Natural language summaries of your time data. Examples:
- *"You spend 40% less time on Quran in winter months"*
- *"Your Work hours spike on Tuesdays — consider redistributing"*
- *"You've never hit your CPA goal in a week with Muay Thai 3+ days"*

### Category-Level Goals
Per Taariq's feedback: set goals at the category level (e.g. Spiritual: 12 hrs/week) rather than just per activity. This nudges users to balance time across life areas rather than overspending on any one bucket.

### Time Timers
Instead of manual decimal entry, allow users to start/stop a timer per activity. Time gets rounded to the nearest 0.1 and logged automatically. Reduces the friction of mental math while keeping the timesheet model.

### Multiple Habit Profiles
Support multiple sets of activities (e.g. "Ramadan mode" vs "Regular mode") that can be switched without deleting historical data.

### Social / Group Comparisons
Opt-in accountability groups where users can see anonymized weekly scores or category breakdowns. Not social media — more like a private leaderboard with friends.

### Apple Health / Google Fit Integration
Auto-pull workout duration from health platforms and pre-fill Physical category activities (Gym, Muay Thai, etc.) so users don't have to manually log what their phone already knows.

### Offline-First Mode
Local-first storage with background sync to Supabase. Allows logging without internet connection — important for end-of-day logging in low-connectivity situations.

### Push Notifications
Two and only two:
1. End-of-day gentle reminder (configurable time, off by default)
2. Weekly summary ready notification

No streaks pressure, no motivational quotes, no social nudges.

### PDF / Excel Export
Full weekly or yearly export in formatted Excel (matching the original spreadsheet structure) or a PDF report. Respects the data ownership principle from the roadmap doc.

### Native Mobile App
React Native or Flutter wrapper around the same Supabase backend. The web app is mobile-first by design, making this a relatively straightforward port. iOS App Store would be the primary distribution target for V1 mobile.

### Year-over-Year Comparison
Side-by-side view of the same week across multiple years — how does week 12 of 2026 compare to week 12 of 2025 across all activities?

### Residual / Free Time Tracking
Visualization of the gap between total productive hours logged and the user-defined productivity goal (e.g. 90 hrs/week). Shows daily and weekly averages of unaccounted time — answers the question: *"Where did the rest of my life go?"*

---

## Contributing

This is a private alpha project. For feedback or bugs, contact the development team directly.

---

## License

Private — all rights reserved. Cease.io alpha.

---

*Built by Feed the Shooter LLC*

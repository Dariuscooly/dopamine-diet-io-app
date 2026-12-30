-- Sleep tracking. Applied to the shared database on 2026-12-30.
alter table public.daily_entries
  add column sleep_hrs numeric check (sleep_hrs >= 0 and sleep_hrs <= 24);
alter table public.user_settings
  add column weekly_sleep_goal_hrs numeric default 56
  check (weekly_sleep_goal_hrs >= 0 and weekly_sleep_goal_hrs <= 168);

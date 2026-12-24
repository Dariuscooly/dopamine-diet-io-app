-- Refuses inappropriate activity names at the database, so the check cannot be bypassed.
-- Run once in Supabase: SQL Editor, New query, paste, Run. Safe to run again.
-- Staging and production share this database, so it applies to both at once.
-- Existing rows are left alone unless their name is changed.
-- Keep the word list in step with activity-setup.html.

create or replace function public.check_activity_name()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  plain text;
  run   text;
begin
  -- the app sends the name with every edit, so only check it when it really changes
  if tg_op = 'UPDATE' and new.name is not distinct from old.name then
    return new;
  end if;
  plain := translate(lower(new.name), '013457@$_', 'oieastas ');
  -- join spaced out letters such as "f u c k"
  for run in select m[1] from regexp_matches(plain, '\y((?:[a-z][ .*-]){2,}[a-z])\y', 'g') as m loop
    plain := replace(plain, run, regexp_replace(run, '[ .*-]', '', 'g'));
  end loop;
  if plain ~ '\y(fuck|fucker|fucking|motherfucker|shit|bullshit|shitty|bitch|cunt|asshole|dick|dickhead|cock|pussy|porn|porno|blowjob|handjob|wank|wanker|jerkoff|masturbate|masturbating|masturbation|dildo|cum|whore|slut|rape|rapist|nigger|nigga|faggot|fag|retard|retarded|tranny|kike|spic|chink|wetback)(s|es|ed)?\y' then
    raise exception 'Please choose a different activity name.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists check_activity_name on public.activities;
create trigger check_activity_name
  before insert or update of name on public.activities
  for each row execute function public.check_activity_name();

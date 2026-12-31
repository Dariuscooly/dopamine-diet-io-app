# Contributing to DopamineDiet.io

Welcome. This document explains how we work in this repository so everyone can build in parallel without breaking the live site. Read it before your first change. It is short on purpose.

---

## TL;DR

1. Never commit directly to `main` or `dev`.
2. Branch off `dev` for every change: `feature/short-description` or `fix/short-description`.
3. Push your branch and open a pull request **into `dev`**.
4. Releases happen separately: a pull request **from `dev` into `main`** is the only thing that updates the live site.
5. `dev` is always visible on staging: `https://cease-io-app.pages.dev/` or `https://test.dopaminediet.io/`. Check your work there before releasing.
6. Staging and production share one database. Test with a throwaway account.

---

## Repository overview

DopamineDiet.io is a static web app: vanilla HTML, CSS, and JavaScript with a Supabase backend (PostgreSQL + Auth). There is no build step, no bundler, and no framework. Every page is a standalone `.html` file that loads the Supabase JS SDK from a CDN. The only shared scripts are `offline.js` and `sw.js`.

- Repo: `github.com/Dariuscooly/dopamine-diet-io-app` (renamed from `cease-io-app`; the old URL and git remotes redirect)
- Live site (production): `https://dopaminediet.io/` (served by GitHub Pages from the `main` branch via custom domain; the old github.io address redirects here)
- Staging: `https://cease-io-app.pages.dev/` (served by Cloudflare Pages from the `dev` branch, redeploys automatically on every merge into `dev`)
- The staging project keeps the original `cease-io-app` name (`cease-io-app.pages.dev`); it predates the rename to DopamineDiet.io.

Because there is no build step, the deployed files are identical to the source. What lands on `main` is exactly what goes live.

---

## Branches

| Branch | Purpose | Rule |
|---|---|---|
| `main` | Production. GitHub Pages deploys from here, so anything merged goes to the live site. | Protected. No direct pushes. Changes arrive only by pull request. |
| `dev` | Integration branch and the repo's default branch. All feature branches start here and merge back here. Cloudflare Pages serves this branch at the staging URL. | Protected. No direct pushes. Changes arrive only by pull request. |
| `feature/*` | Where all actual work happens. One branch per change, branched off `dev`. Every pushed branch gets its own Cloudflare preview URL. | Push freely, then open a PR into `dev`. |

### Branch protection

`main` has a ruleset that requires a pull request, and blocks force pushes and branch deletion. `dev` follows the same pull request flow by team convention: do not push to it directly.

---

## The workflow, step by step

### 1. Get the latest `dev`

```bash
git checkout dev
git pull origin dev
```

### 2. Create a feature branch off `dev`

```bash
git checkout -b feature/short-description
```

`git checkout -b` creates the branch and switches you onto it in one step. Everything you do now happens on this branch, not on `dev`.

### 3. Make your changes, then stage and commit

```bash
git add path/to/changed-files
git commit -m "Describe what you changed"
```

Tip: run `git status` before committing. It should list your changed files as staged. If it says `nothing to commit, working tree clean`, your edits are not actually saved on disk yet (see Common issues below).

### 4. Push your branch

```bash
git push -u origin feature/short-description
```

The `-u` sets up tracking the first time. After that, plain `git push` works on this branch.

### 5. Open a pull request into `dev`

The push prints a link to open a pull request. Open it, and make sure the base branch is **`dev`** (not `main`). Add a short description of what changed and why.

### 6. Review and merge

Get the PR reviewed, then merge it into `dev`. Your work is now part of the shared integration branch, and Cloudflare redeploys the staging site from `dev` within about a minute. The repository deletes the remote branch automatically after the merge. Clean up the local copy once you are back on `dev`:

```bash
git checkout dev
git pull origin dev
git branch -d feature/short-description
```

---

## Branch naming

Use a short, descriptive, lowercase name with a prefix:

- `feature/weekly-streaks` or `feat/weekly-streaks`
- `fix/today-nav-overflow`
- `docs/update-readme`
- `chore/tidy-email-templates`

One branch per logical change. Smaller branches are easier to review and safer to merge.

---

## Commit messages

- Start with a type: `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `perf:` or `test:`.
- Write in the imperative mood: "add streak counter", not "added" or "adds".
- Keep the first line short (roughly 50 to 72 characters). Add more detail in the body if needed.
- Say what changed and, where it helps, why.
- Do not use em dashes anywhere in commit messages or docs. Use commas, colons, or parentheses instead. This is a house style choice for the whole project.

Example:

```
feat: add weekly streak counter to summary page

Counts consecutive weeks that hit the total weekly goal.
Reads from daily_entries, no schema change.
```

---

## Pull requests

- Start the title with a type, the same as commit messages.
- Target `dev` for normal work. Only release PRs target `main`.
- Keep each PR focused on one thing. If a change grows into several unrelated things, split it.
- Write a full description: the problem, what changed and why, behavior differences, test results, what is untested, risks, how to verify on staging, and the base branch.
- The repository is public. Never put secrets, personal data or private notes in a PR.
- Do not merge your own release PR into `main` without confirming the change is stable on `dev` first.

---

## Staging and previews

The `dev` branch and every feature branch are continuously deployed by Cloudflare Pages:

- **Staging:** `https://cease-io-app.pages.dev/` always serves the latest `dev`. Use it to test merged work on real devices (phone and desktop) before releasing.
- **Branch previews:** every pushed branch gets its own URL at `<branch-alias>.cease-io-app.pages.dev`, where the alias is the branch name lowercased with non-alphanumeric characters turned into hyphens (for example, `fix/dynamic-base-url` becomes `fix-dynamic-base-url.cease-io-app.pages.dev`).

Two rules when testing on staging or previews:

1. Staging talks to the **same production Supabase project** as the live site. Use a throwaway test account, not your real one, so test entries do not pollute real data.
2. If auth misbehaves on a staging or preview URL, check that the URL is covered by the allow list in Supabase Authentication > URL Configuration (see the Supabase section below).

Production is untouched by any of this. Only a merge into `main` changes the live site.

---

## Releasing to production

The live site only changes when work on `dev` is promoted to `main`.

Before opening the release PR, list exactly what will ship. If this prints nothing, there is nothing to release:

```bash
git fetch origin
git log --oneline origin/main..origin/dev
```

1. Make sure `dev` is stable, everything you want to ship is merged into it, and it has been checked on the staging URL.
2. Open a pull request **from `dev` into `main`**.
3. Review and merge it using **Create a merge commit** (not squash). A merge commit keeps `main` containing exactly `dev`'s history, so every future release PR shows a clean diff. GitHub Pages redeploys automatically from `main` within a couple of minutes.
4. Tag the release so you can always return to a known-good point:

```bash
git checkout main
git pull origin main
git tag -a v0.2-alpha -m "Short release note"
git push origin v0.2-alpha
```

That merge into `main` is the single moment the deployed site changes. Nothing you do on `dev` or a feature branch affects visitors until then.

The `CNAME` file at the repo root binds GitHub Pages to `https://dopaminediet.io`. Do not edit or delete it casually: changing that file changes the production address.

---

## Email templates

These files are the source of truth for the auth emails, but merging them does not change what Supabase sends:

| File | Supabase template |
|---|---|
| `email_confirm.html` | Confirm signup |
| `email_reset.html` | Reset password |
| `email_invite.html` | Invite user |
| `email_password_changed.html` | Password changed notification |

After a change lands, open the Supabase dashboard, then Authentication, then the email templates, paste the whole file into the matching template and save.

The emails load `email-nebula.jpg` and `email-nebula-light.jpg` from the live site, so do not rename or move those pictures.

---

## Database and functions

- Keep every schema change as a SQL file in `supabase/`. It affects the live site as soon as it runs, so agree on it first.
- `supabase/functions/invite-user` is deployed to Supabase separately. Merging does not deploy it.
- Never add a secret or `service_role` key to the repository. The `sb_publishable_` key is meant to be public.

---

## Testing

There is no automated test suite in the repository. Before opening a PR:

- Check the changed pages on a phone width and a desktop width, in both themes.
- `weekly.html?demo=1` and `summary.html?demo=1` work without signing in.
- If you touch saving or loading, also try it with the network switched off and back on.
- A change to navigation, theme, tab bar or a helper must be repeated in every page that has it.
- Offline pages are cached by `sw.js`. If a change to it does not show up locally, unregister the service worker in the browser tools.

---

## Local development

There is no build step, so you just serve the files and open them in a browser.

```bash
git clone https://github.com/Dariuscooly/dopamine-diet-io-app.git
cd dopamine-diet-io-app
git checkout dev

# serve locally (either works)
python3 -m http.server 8080
# or
npx live-server --port=8080
```

Then open `http://127.0.0.1:8080/login.html`.

Local serving is the fastest way to iterate. For a hosted preview, `dev` and every pushed branch are also deployed automatically by Cloudflare Pages (see Staging and previews above).

### Supabase

Each HTML file wires up the Supabase client near the top:

```js
const { createClient } = supabase;
const _supabase = createClient(
  'https://<project-id>.supabase.co',
  'YOUR_PUBLISHABLE_KEY_HERE'   // sb_publishable_... key
);
```

Auth redirects (OAuth, password reset, email confirmation) are built from a `BASE_URL` constant that resolves from the current page:

```js
const BASE_URL = new URL('.', window.location.href).href.replace(/\/+$/, '');
```

This makes the same code work on GitHub Pages (which serves the site under the `/cease-io-app/` subpath), on Cloudflare staging and previews (served at the root), and on localhost. Never hardcode an origin or path into a redirect. Build it from `BASE_URL`.

For a redirect target to work, it must match the allow list in Supabase Authentication > URL Configuration. The list currently covers production (`https://dopaminediet.io/**` and `https://www.dopaminediet.io/**`), the legacy GitHub Pages address (`https://dariuscooly.github.io/cease-io-app/**`), staging and branch previews (`https://cease-io-app.pages.dev/**` and `https://*.cease-io-app.pages.dev/**`), the test subdomain (`https://test.dopaminediet.io/**`), and local dev (`http://localhost:8080/**` and `http://127.0.0.1:8080/**`). If you serve on a different port, add it there first. All tables use row level security, so keep policies scoped to `auth.uid() = user_id`.

---

## Common issues

**`git commit` says "nothing to commit, working tree clean".**
Your changed files are not saved in the repo folder on disk yet. If you downloaded or generated files somewhere else, move them into the repo folder (replacing the old versions), then run `git add` and `git commit` again. Confirm with `git status` first.

**A push to `main` or `dev` is rejected.**
That is the branch protection working. Do not force it. Create a feature branch off `dev`, push that, and open a pull request instead.

**Google login or a password reset lands on the wrong site.**
The redirect target was either hardcoded or missing from the Supabase allow list. Make sure the page builds its redirect from `BASE_URL`, and that the URL you are testing on is covered in Authentication > URL Configuration.

**A comment got treated as a branch name (for example `fatal: couldn't find remote ref #`).**
Do not paste inline `#` comments into the terminal. Paste only the actual commands.

**A pasted block of commands kept running after one of them failed.**
The shell runs each pasted line independently, so a `fatal:` in the middle does not stop the rest, and later commands execute against the wrong state. When a step can fail (branch creation, checkout, reset), paste commands one at a time.

**`git reset --hard` did not clean a file, or the changes came back immediately.**
An editor with that file open can re-save its buffer over the reset. Close the file's tab first (choose Revert if prompted), run the reset, then confirm with `git status`.

**Work was accidentally committed to local `dev` instead of a feature branch.**
Nothing is lost, and the protected remote never saw it. Save the commit onto a new branch, then rewind local `dev`:

```bash
git checkout -b feature/rescued-work
git checkout dev
git reset --hard origin/dev
git checkout feature/rescued-work
git push -u origin feature/rescued-work
```

**GitHub shows no "Compare & pull request" banner for a branch.**
The banner only appears for pushes from the last few hours. Open the PR manually: Pull requests, then New pull request, set base to `dev`, and pick your branch in the compare dropdown.

---

## Project conventions

- Keep it vanilla. No build tools, bundlers, or frameworks unless the team explicitly decides to adopt one.
- Match the existing design system (CSS custom properties, light and dark themes, Syne + DM Sans). See the README for tokens.
- All Supabase tables use row level security. Never disable it.
- No em dashes in code comments, commit messages, or documentation.
- The product is written DopamineDiet.io in prose. Domains, URLs, and file paths stay lowercase (`dopaminediet.io`). The nav wordmark is typed lowercase in the HTML and uppercased by CSS.
- localStorage keys keep their original `cease_` prefix (`cease_theme`, `cease_goal`, `cease_prefs_`, `cease_erase_intent_ts`). Renaming them silently wipes every user's saved preferences, so any change there is a deliberate migration, not a find and replace.

---

## Questions

This is a private project. If something here is unclear or you are blocked, ask the maintainer directly before pushing a workaround.
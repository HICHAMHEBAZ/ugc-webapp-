# Publishing through Google AI Studio

AI Studio runs the app on Cloud Run. The disk there is emptied on every restart, so the app copies its data to a Supabase database.

## Once

1. AI Studio, Build mode: "+" then "Import from GitHub", choose this repository. It starts with `npm start`.
2. AI Studio, Settings, Secrets: add `DB_SECRET`, nothing else. The app reads `OPENROUTER_API_KEY`, `MAX_SPEND_USD` and `CONTACT` from the database. A secret you do add here wins over the database's. Leave `ACCESS_KEYS` out: the admin key is already known through `app/hosted-keys.json`.
3. Publish.

After publishing, the logs should say `Database: N files restored.` (0 the first time). `wrong database secret` means `DB_SECRET` does not match the database.

## If the admin key is refused

1. Use the key in `app/data/my-keys.txt` ("Admin 2"). The ones in `app/data/backup` are retired.
2. In AI Studio, Settings, Secrets: keep only `DB_SECRET`, whose value is in `app/data/ai-studio-secrets.txt` (the part after `=`).
3. Publish again: that also brings in the latest commit. Secrets and code are read when the app starts.

"That key is not recognised": points 1 and 3. The page does not open at all: point 2, and the log says `wrong database secret`.

## The database

`supabase/schema.sql` makes it. In a new project: run that file in the SQL editor, make a long random `DB_SECRET`, and store its fingerprint:

```sql
insert into private.studio_secret (hash) values (sha256(convert_to('your DB_SECRET', 'UTF8')));
```

To change the secret later: delete the row, insert the new one, and update `DB_SECRET` in AI Studio and in `app/data/ai-studio-secrets.txt`.

## Changing a secret

Edit `app/data/studio-secrets.txt` on your computer, run `npm run set-secrets` in `app`, then restart the published app (publishing again does it). You can also edit the table `private.studio_config` in the Supabase dashboard.

## Updating a published app

The app is https://easyugc.ai.studio. AI Studio cannot pull into an app it already has, so the app fetches the code itself: its build script runs `pull.mjs`, which on every publish downloads `main` from GitHub and replaces `app/`. Do not import the repository again, and never force push from AI Studio.

1. Push to `main`.
2. In AI Studio, open the app, Publish tab: Republish, Continue with free URL, Publish your app.
3. Open https://easyugc.ai.studio/tokens.css: the last line names the commit that is live. The Publish panel can keep showing the old date.

A push made by Claude on the main PC does steps 2 and 3 by itself, through a hook there (`.claude/hooks/after-push.mjs`, not in git). After a push from anywhere else, do them by hand.

`npm start` runs `boot.mjs`, which answers on the port at once and passes requests to `app/server.mjs`. Cloud Run stops the app when nobody uses it, so the next visit starts it again: the public pages open at once, and the studio waits until the saved records are read back from the database.

Code edited inside AI Studio's `app/` is replaced at the next publish: make changes here. `pull.mjs` replaces only `app/`; a change to `boot.mjs`, `pull.mjs` or the root `package.json` has to be made in AI Studio too.

## If it asks for a billing account

Google's Starter Tier pages (read 30 December 2026) give these reasons:

- The account is not eligible: it is a Workspace account, it has or had paid Cloud billing, Google does not yet see enough activity on it, or the country is not supported. A billing account is then the only way to publish from it.
- 10 apps are already published. Unpublish one first; its address is then free for anyone to claim.
- A custom domain, or a Google service outside the free tier.

The app itself calls no paid Google service: its database is on Supabase.

## Limits to know

- One instance only. The free Starter tier already allows just one. On a paid project set "max instances" to 1, or two copies will overwrite each other's spending record.
- A free Supabase database holds 500 MB. A video takes a few MB, so about a hundred videos fit. A free project is also paused after a week without use; restore it from the Supabase dashboard before showing the app.
- Cloud Run can pause a service between requests. A video still rendering is picked up again when someone opens the page.

# Publishing through Google AI Studio

AI Studio runs the app on Cloud Run. The disk there is emptied on every restart, so the app copies its data to a Supabase database.

## Once

1. AI Studio, Build mode: "+" then "Import from GitHub", choose this repository. It starts with `npm start`.
2. Type no secrets: they are in `app/secrets.locked.json`, locked with the admin access key. A secret you do add in Settings, Secrets wins over the locked one.
3. Publish.

After publishing, sign in with the admin key: that opens the secrets. The logs should then say `Database: N files restored.` (0 the first time). `wrong database secret` means `DB_SECRET` does not match the database. After each restart the admin has to sign in once before any other code works.

## Changing a secret

Edit `app/data/ai-studio-secrets.txt` on your computer, run `npm run lock-secrets` in `app`, commit and push.

The repository is public, so anyone can download the locked file. Whoever also gets the admin key can read every secret in it, and old versions stay in the git history. If the admin key leaks, replace the secrets themselves (OpenRouter key, `DB_SECRET`), not only the admin key.

## The database

`supabase/schema.sql` makes it. In a new project: run that file in the SQL editor, make a long random `DB_SECRET`, and store its fingerprint:

```sql
insert into private.studio_secret (hash) values (sha256(convert_to('your DB_SECRET', 'UTF8')));
```

To change the secret later: delete the row, insert the new one, and lock the secrets again.

## Updating a published app

Do not import the repository again. Open the app you already published, go to the settings gear, GitHub tab, pull the new commits, then press Publish again. If it says "Both Changed", AI Studio's copy was edited there: read the differences before choosing, because one side will be overwritten.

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

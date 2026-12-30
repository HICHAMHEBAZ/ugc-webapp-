# Publishing through Google AI Studio

AI Studio runs the app on Cloud Run. The disk there is emptied on every restart, so the app copies its data to Firestore.

## Once

1. AI Studio, Build mode: "+" then "Import from GitHub", choose this repository. It starts with `npm start`.
2. Ask the assistant there to add a Firestore database. It writes `firebase-applet-config.json`. Keep that file, and do not let it change the app's code.
3. Firebase console, Authentication: turn on Email/Password, then add the user `studio-server@ugc-studio.app` with a long password of your own.
4. Firebase console, Firestore, Rules: paste `firestore.rules` from this folder and publish the rules.
5. AI Studio, Settings, Secrets: add `DB_EMAIL` (the address above), `DB_PASSWORD`, `OPENROUTER_API_KEY`, `MAX_SPEND_USD`, and `CONTACT` if wanted. Leave `ACCESS_KEYS` out: it would replace the keys in `app/hosted-keys.json`.
6. Publish.

After publishing, the logs should say `Database: N files restored.` If they say the sign-in failed, the password or step 3 is wrong.

## Updating a published app

Do not import the repository again. Open the app you already published, go to the settings gear, GitHub tab, pull the new commits, then press Publish again. If it says "Both Changed", AI Studio's copy was edited there: read the differences before choosing, because one side will be overwritten.

## If it asks for a billing account

Google's Starter Tier pages (read 30 December 2026) give these reasons:

- The account is not eligible: it is a Workspace account, it has or had paid Cloud billing, Google does not yet see enough activity on it, or the country is not supported. A billing account is then the only way to publish from it.
- 10 apps are already published. Unpublish one first; its address is then free for anyone to claim.
- A custom domain, or a Google service outside the free tier.

The app itself only calls Firebase sign-in and Firestore, both part of the free tier.

## Limits to know

- One instance only. The free Starter tier already allows just one. On a paid project set "max instances" to 1, or two copies will overwrite each other's spending record.
- Free Firestore holds about 1 GiB. A video takes a few MB, so a few hundred videos fit.
- Cloud Run can pause a service between requests. A video still rendering is picked up again when someone opens the page.

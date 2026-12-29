# Deploying UGC studio from Google AI Studio (checked 29 December 2026)

**Short answer:** AI Studio can import the GitHub repo and publish it to Cloud Run, but this app will not work there
without code changes. Nothing was deployed or tried in AI Studio.

## What the docs say
- Build mode imports from GitHub (+ menu → Import from GitHub) and runs a Node.js server side.
- Publish puts it on Cloud Run. Starter Tier: no billing account, up to 10 apps, at most 1 instance, sleeps when idle,
  no Secret Manager or Firebase Storage. Not available to Workspace accounts or accounts that have had Cloud billing.
- API keys go in Settings → Secrets and reach the server as environment variables.
- Cloud Run needs the server to listen on 0.0.0.0, not 127.0.0.1.

## What breaks today
| # | Problem | Effect | Change |
|---|---|---|---|
| 1 | `server.mjs` listens on 127.0.0.1 | Deploy fails to start | `HOST` setting, `0.0.0.0` when hosted |
| 2 | Only `127.0.0.1` and `localhost` are accepted as host and origin | Every request gets "Wrong host" | `PUBLIC_URL` setting, https origin |
| 3 | `keys.json` is not in the repo and lives on local disk | Nobody can sign in | Key hashes from a secret |
| 4 | Jobs, videos and `spend.json` are files; Cloud Run disk is wiped when the instance stops | Videos vanish and **the spending cap resets to zero** | Firestore for jobs and spend, a storage bucket for files |
| 5 | Script and video are made after the reply is sent | Cloud Run can slow or freeze that work | Instance-based billing, or a job queue |
| 6 | Cookie has no `Secure` flag | Weaker sign-in on a public address | Add it when hosted |
| 7 | 10 wrong keys a minute locks out everyone | Anyone can block your shops | Limit per visitor address |
| 8 | `package.json` is in `app/` | The import may not find the app (not verified) | Move to the root if it does not start |
| 9 | Other creators' videos on a public page | Copyright complaint risk | Replace with your own renders |

Also: set an OpenRouter credit limit on the key itself. It holds even if the app's own cap resets.

## Steps, once 1 to 6 are done
1. Push to GitHub.
2. aistudio.google.com → Build → + → Import from GitHub. Check that your account can reach the private repo.
3. Tell the agent: "Run `app/server.mjs` as it is. Do not rewrite it in React or switch to Gemini." Review its changes.
4. Settings → Secrets: `OPENROUTER_API_KEY`, `MAX_SPEND_USD`, `PUBLIC_URL`, the key hashes.
5. Publish, sign in, make one video, wait 20 minutes, check it is still there and the spend total is unchanged.

## If you want the least work
A host with a normal disk that stays on (Railway with a volume, or a small VPS) needs only changes 1, 2, 3, 6 and 7.

## Sources
- https://aistudio.google.com/docs/aistudio-build-mode
- https://aistudio.google.com/docs/aistudio-deploying
- https://aistudio.google.com/docs/aistudio-fullstack
- https://docs.cloud.google.com/run/docs/container-contract
- Items 4 and 5 rest on how Cloud Run normally works, not on a page I read today.

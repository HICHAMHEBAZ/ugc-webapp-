// npm run set-secrets    copies data/studio-secrets.txt into the database, where the hosted app reads it at start.
// DB_SECRET comes from the environment or data/ai-studio-secrets.txt. Restart the hosted app afterwards.
import { readFileSync } from 'node:fs';
import { cloudFrom } from './lib/cloud.mjs';

const read = (name) => Object.fromEntries([...readFileSync(new URL(name, import.meta.url), 'utf8')
  .matchAll(/^([A-Z_]+)=[ \t]*(\S.*?)[ \t\r]*$/gm)].map((m) => [m[1], m[2]]));
const secrets = read('data/studio-secrets.txt');
const cloud = cloudFrom(process.env.DB_SECRET ? process.env : read('data/ai-studio-secrets.txt'), '.');
if (!cloud) throw new Error('No DB_SECRET: keep it in data/ai-studio-secrets.txt.');
await cloud.setConfig(secrets);
console.log(`Saved in the database: ${Object.keys(secrets).join(', ')}.`);

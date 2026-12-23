import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from './html.mjs';

export async function loadSecrets(envPath = resolve(process.cwd(), '.env')) {
  const env = await loadEnv(envPath);
  return Object.entries(env)
    .filter(([key, value]) => /KEY|TOKEN|SECRET|PASSWORD/i.test(key) && typeof value === 'string' && value.length >= 8)
    .map(([, value]) => value);
}

export function maskLine(line, secrets = []) {
  let out = String(line ?? '');
  for (const secret of secrets) {
    if (secret && out.includes(secret)) out = out.split(secret).join('***');
  }
  out = out.replace(/\b\d{6,}:[A-Za-z0-9_-]{20,}\b/g, '***');
  out = out.replace(/\b(?:sk|gsk|pk|hf|xai)[-_][A-Za-z0-9_-]{12,}\b/g, '***');
  return out;
}

async function main() {
  const secrets = await loadSecrets();
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of rl) {
    process.stdout.write(`${maskLine(line, secrets)}\n`);
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${resolve(process.argv[1]).replace(/\\/g, '/')}`).href) {
  main().catch((error) => {
    console.error('MASK_LOG_FAILED', error?.message ?? error);
    process.exitCode = 1;
  });
}

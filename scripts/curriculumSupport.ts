/**
 * Helpers shared by the curriculum CLI scripts (local only, never bundled for Vercel).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { upsertEnvValue } from '../server/infrastructure/google/envFileUpdater.ts';

export const ENV_PATH = resolve(process.cwd(), '.env');
const STORE_DISPLAY_NAME = 'dory-primary-curriculum';

export function loadEnv(): void {
  try {
    process.loadEnvFile?.(ENV_PATH);
  } catch {
    // Values may come from the host environment.
  }
}

export function requiredEnv(key: string): string {
  const value = process.env[key]?.trim();
  if (!value || value.startsWith('your_')) {
    console.error(`Missing ${key} in .env (copy it from .env.example).`);
    process.exit(1);
  }
  return value;
}

/** Parses `--key value` / `--flag` CLI arguments. */
export function parseArgs(argv: readonly string[]): { positional: string[]; options: Map<string, string> } {
  const positional: string[] = [];
  const options = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg.startsWith('--')) {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        options.set(arg.slice(2), next);
        i += 1;
      } else {
        options.set(arg.slice(2), 'true');
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, options };
}

/** Reuses CURRICULUM_FILE_SEARCH_STORE or creates the store and saves its name into .env. */
export async function getOrCreateStore(ai: GoogleGenAI, embeddingModel: string): Promise<string> {
  const existing = process.env.CURRICULUM_FILE_SEARCH_STORE?.trim();
  if (existing) {
    try {
      const store = await ai.fileSearchStores.get({ name: existing });
      if (store.name) {
        console.log(`Using File Search store ${store.name}`);
        return store.name;
      }
    } catch {
      console.warn(`Store ${existing} was not found; creating a new one.`);
    }
  }

  const store = await ai.fileSearchStores.create({
    config: { displayName: STORE_DISPLAY_NAME, embeddingModel },
  });
  if (!store.name) {
    throw new Error('Gemini did not return a File Search store name.');
  }
  const current = readFileSync(ENV_PATH, 'utf8');
  writeFileSync(ENV_PATH, upsertEnvValue(current, 'CURRICULUM_FILE_SEARCH_STORE', store.name), 'utf8');
  process.env.CURRICULUM_FILE_SEARCH_STORE = store.name;
  console.log(`Created File Search store ${store.name} (saved to .env)`);
  return store.name;
}

/** Display names of documents already indexed in the store (for idempotent re-runs). */
export async function listIndexedDisplayNames(ai: GoogleGenAI, storeName: string): Promise<Set<string>> {
  const names = new Set<string>();
  const pager = await ai.fileSearchStores.documents.list({ parent: storeName, config: { pageSize: 20 } });
  for await (const document of pager) {
    if (document.displayName) {
      names.add(document.displayName);
    }
  }
  return names;
}

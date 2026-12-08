/**
 * Persistence for Liminal Edge Sniper.
 * Tries data/ on disk; falls back to process memory on serverless (Vercel).
 */

import { promises as fs } from "fs";
import path from "path";

const DATA_DIR = path.join(process.cwd(), "data");
const mem = new Map<string, string>();

async function ensureDir() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
  } catch {
    /* ignore */
  }
}

export async function writeJson<T>(name: string, value: T): Promise<void> {
  const payload = JSON.stringify(value, null, 2);
  mem.set(name, payload);
  try {
    await ensureDir();
    const file = path.join(DATA_DIR, `${name}.json`);
    const tmp = `${file}.tmp`;
    await fs.writeFile(tmp, payload, "utf8");
    await fs.rename(tmp, file);
  } catch {
    // serverless / read-only FS – memory only for this instance
  }
}

export async function readJson<T>(name: string): Promise<T | null> {
  if (mem.has(name)) {
    try {
      return JSON.parse(mem.get(name)!) as T;
    } catch {
      /* fall through */
    }
  }
  try {
    const file = path.join(DATA_DIR, `${name}.json`);
    const raw = await fs.readFile(file, "utf8");
    mem.set(name, raw);
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function deleteJson(name: string): Promise<void> {
  mem.delete(name);
  try {
    await fs.unlink(path.join(DATA_DIR, `${name}.json`));
  } catch {
    /* ignore */
  }
}

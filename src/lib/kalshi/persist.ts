/**
 * File-based persistence for Liminal Edge Sniper.
 * Stores risk state + calibration map under data/ (gitignored).
 * Safe for local/server use; swap for Redis later if needed.
 */

import { promises as fs } from "fs";
import path from "path";

const DATA_DIR = path.join(process.cwd(), "data");

async function ensureDir() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
  } catch {
    // already exists
  }
}

export async function writeJson<T>(name: string, value: T): Promise<void> {
  await ensureDir();
  const file = path.join(DATA_DIR, `${name}.json`);
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), "utf8");
  await fs.rename(tmp, file);
}

export async function readJson<T>(name: string): Promise<T | null> {
  try {
    const file = path.join(DATA_DIR, `${name}.json`);
    const raw = await fs.readFile(file, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function deleteJson(name: string): Promise<void> {
  try {
    await fs.unlink(path.join(DATA_DIR, `${name}.json`));
  } catch {
    // ignore
  }
}

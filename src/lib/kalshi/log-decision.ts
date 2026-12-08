import { readJson, writeJson } from "./persist";

export type DecisionLogEntry = {
  at: number;
  ticker: string;
  action: string;
  estP: number;
  bestAsk: number;
  netEdge: number;
  reason: string;
};

const KEY = "decision-log";
const MAX = 200;

export async function logDecision(entry: Omit<DecisionLogEntry, "at"> & { at?: number }) {
  const prev = (await readJson<DecisionLogEntry[]>(KEY)) ?? [];
  const next = [...prev, { ...entry, at: entry.at ?? Date.now() }].slice(-MAX);
  await writeJson(KEY, next);
}

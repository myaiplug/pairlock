/** Approval queue for live order placement. */

import { readJson, writeJson } from "@/lib/kalshi/persist";

export type PendingApproval = {
  id: string;
  ticker: string;
  title?: string;
  side: "yes" | "no";
  contracts: number;
  limitPrice: number;
  estP: number;
  netEdge: number;
  reason: string;
  createdAt: number;
  status: "pending" | "approved" | "rejected" | "expired" | "filled" | "error";
  source: "sniper" | "liminal" | "manual";
  error?: string;
  orderId?: string;
};

const KEY = "approvals-queue";

export async function listApprovals(): Promise<PendingApproval[]> {
  return (await readJson<PendingApproval[]>(KEY)) ?? [];
}

export async function enqueueApproval(
  item: Omit<PendingApproval, "id" | "createdAt" | "status">
): Promise<PendingApproval> {
  const list = await listApprovals();
  const row: PendingApproval = {
    ...item,
    id: `ap_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
    status: "pending",
  };
  list.unshift(row);
  await writeJson(KEY, list.slice(0, 100));
  return row;
}

export async function updateApproval(
  id: string,
  patch: Partial<PendingApproval>
): Promise<PendingApproval | null> {
  const list = await listApprovals();
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return null;
  list[i] = { ...list[i], ...patch };
  await writeJson(KEY, list);
  return list[i];
}

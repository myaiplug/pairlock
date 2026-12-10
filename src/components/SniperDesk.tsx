"use client";

import { useCallback, useEffect, useState } from "react";

type Tag = { code?: string; label?: string; id?: string };

type SniperHit = {
  ticker: string;
  title: string;
  bestAsk: number;
  estP: number;
  netEdge: number;
  action: string;
  contracts: number;
  reason: string;
  approvalId?: string;
  tag?: Tag;
};

type Report = {
  summary?: string;
  mode?: string;
  liveArmed?: boolean;
  scanned?: number;
  hits?: SniperHit[];
  cashOuts?: SniperHit[];
  error?: string;
};

type Monitor = {
  running: boolean;
  intervalSec: number;
  cycles: number;
  totalTakes: number;
  lastRunAt: number | null;
};

type Approval = {
  id: string;
  ticker: string;
  contracts: number;
  limitPrice: number;
  netEdge: number;
  status: string;
  reason: string;
};

export default function SniperDesk() {
  const [report, setReport] = useState<Report | null>(null);
  const [mon, setMon] = useState<Monitor | null>(null);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const refreshMeta = useCallback(async () => {
    try {
      const [m, a] = await Promise.all([
        fetch("/api/sniper?status=1").then((r) => r.json()),
        fetch("/api/approvals").then((r) => r.json()),
      ]);
      setMon(m);
      setApprovals((a.items ?? []).filter((x: Approval) => x.status === "pending"));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    refreshMeta();
    const id = setInterval(refreshMeta, 12000);
    return () => clearInterval(id);
  }, [refreshMeta]);

  async function cycle() {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/sniper");
      const data = await res.json();
      if (data.error) setErr(data.error);
      else setReport(data);
      await refreshMeta();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "cycle failed");
    }
    setBusy(false);
  }

  async function startMon() {
    setBusy(true);
    await fetch("/api/sniper", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start", intervalSec: 900 }),
    });
    await refreshMeta();
    setBusy(false);
  }

  async function stopMon() {
    setBusy(true);
    await fetch("/api/sniper", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "stop" }),
    });
    await refreshMeta();
    setBusy(false);
  }

  async function decide(id: string, action: "approve" | "reject") {
    setBusy(true);
    const res = await fetch("/api/approvals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action }),
    });
    const data = await res.json();
    if (data.error) setErr(data.error);
    await refreshMeta();
    setBusy(false);
  }

  return (
    <div style={{ padding: "12px 16px", maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 18, fontWeight: 700 }}>SNIPER</div>
        <p style={{ margin: "4px 0 0", opacity: 0.7, fontSize: 13 }}>
          Monitor + identifiers: <strong>MXO</strong> max size, <strong>CSH</strong> cash out,
          <strong> SCL</strong> scale, <strong>HLD</strong> hold. Live stays approval-gated.
        </p>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
        <button type="button" className="hud-btn primary" disabled={busy} onClick={cycle}>
          {busy ? "Running…" : "Run cycle now"}
        </button>
        <button type="button" className="hud-btn" disabled={busy} onClick={startMon}>
          Arm monitor (15m cadence)
        </button>
        <button type="button" className="hud-btn" disabled={busy} onClick={stopMon}>
          Stop monitor
        </button>
      </div>

      {err ? <div style={{ color: "#f66", marginBottom: 10, fontSize: 13 }}>{err}</div> : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
          gap: 10,
          marginBottom: 16,
        }}
      >
        <Stat label="Monitor" value={mon?.running ? "ARMED" : "IDLE"} />
        <Stat label="Cycles" value={String(mon?.cycles ?? 0)} />
        <Stat label="Total TAKEs" value={String(mon?.totalTakes ?? 0)} />
        <Stat
          label="Last run"
          value={mon?.lastRunAt ? new Date(mon.lastRunAt).toLocaleTimeString() : "—"}
        />
      </div>

      {report?.summary ? (
        <div style={{ marginBottom: 12, fontSize: 13, color: "#6ee7a8" }}>{report.summary}</div>
      ) : null}

      <section style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 12, opacity: 0.6, letterSpacing: 0.08 }}>CASH OUT (CSH)</h3>
        {!report?.cashOuts?.length ? (
          <div style={{ opacity: 0.5, fontSize: 13 }}>No open positions ready to cash out.</div>
        ) : (
          <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, lineHeight: 1.55 }}>
            {report.cashOuts.map((h) => (
              <div key={"csh-" + h.ticker} style={{ color: "#fc8" }}>
                [{h.tag?.code ?? "CSH"}] {h.ticker} n={h.contracts} bid={(h.bestAsk * 100).toFixed(0)}¢
                lock={(h.netEdge * 100).toFixed(1)}¢ — {h.reason}
              </div>
            ))}
          </div>
        )}
      </section>

      <section style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 12, opacity: 0.6, letterSpacing: 0.08 }}>CYCLE HITS</h3>
        {!report?.hits?.length ? (
          <div style={{ opacity: 0.5, fontSize: 13 }}>No hits yet — run a cycle.</div>
        ) : (
          <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, lineHeight: 1.55 }}>
            {report.hits.map((h) => (
              <div key={h.ticker + h.action}>
                <span style={{ color: h.action === "TAKE" ? "#6ee7a8" : "#aaa" }}>{h.action}</span>{" "}
                <span style={{ color: "#9cf" }}>[{h.tag?.code ?? "—"}]</span> {h.ticker}{" "}
                ask={(h.bestAsk * 100).toFixed(0)}¢ edge={(h.netEdge * 100).toFixed(1)}¢ n={h.contracts}{" "}
                — {h.reason}
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h3 style={{ fontSize: 12, opacity: 0.6, letterSpacing: 0.08 }}>APPROVAL QUEUE</h3>
        <p style={{ fontSize: 12, opacity: 0.55, marginTop: 0 }}>
          Live orders only execute after you Approve, and only if platform live is armed.
        </p>
        {!approvals.length ? (
          <div style={{ opacity: 0.5, fontSize: 13 }}>Queue empty</div>
        ) : (
          approvals.map((a) => (
            <div
              key={a.id}
              style={{
                border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: 8,
                padding: "10px 12px",
                marginBottom: 8,
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
                fontSize: 13,
              }}
            >
              <div>
                <strong>{a.ticker}</strong> {a.contracts} @ {(a.limitPrice * 100).toFixed(0)}¢ · edge{" "}
                {(a.netEdge * 100).toFixed(1)}¢
                <div style={{ opacity: 0.55, fontSize: 11 }}>{a.reason}</div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="hud-btn primary" disabled={busy} onClick={() => decide(a.id, "approve")}>
                  Approve live
                </button>
                <button type="button" className="hud-btn" disabled={busy} onClick={() => decide(a.id, "reject")}>
                  Reject
                </button>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        border: "1px solid rgba(255,255,255,0.1)",
        borderRadius: 8,
        padding: "10px 12px",
        background: "rgba(0,0,0,0.25)",
      }}
    >
      <div style={{ fontSize: 10, opacity: 0.5 }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 600 }}>{value}</div>
    </div>
  );
}

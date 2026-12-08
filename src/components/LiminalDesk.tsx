"use client";

import { useCallback, useEffect, useState } from "react";

type RiskState = {
  bankrollStartOfDay: number;
  currentBankroll: number;
  realizedPnlToday: number;
  openPositions: { ticker: string; contracts: number; entryPrice: number; riskDollars: number }[];
  openRiskDollars: number;
  tradesToday: number;
  killed: boolean;
  killReason: string | null;
  dayKey: string;
};

type StatusPayload = {
  risk: RiskState;
  calibration: {
    loaded: boolean;
    overallBrier?: number;
    n?: number;
    generatedAt?: number;
    highBins?: { mid: number; empiricalFreq: number; count: number }[];
  };
  recentDecisions: {
    at: number;
    ticker: string;
    action: string;
    estP: number;
    bestAsk: number;
    netEdge: number;
    reason: string;
  }[];
  ts: number;
};

export default function LiminalDesk() {
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/kalshi/status");
      if (!res.ok) throw new Error(`status ${res.status}`);
      const data = (await res.json()) as StatusPayload;
      setStatus(data);
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "status failed");
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 8000);
    return () => clearInterval(id);
  }, [refresh]);

  async function kill() {
    setBusy(true);
    await fetch("/api/kalshi/risk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "kill", reason: "Dashboard kill" }),
    });
    await refresh();
    setBusy(false);
  }

  async function resetDay() {
    setBusy(true);
    await fetch("/api/kalshi/risk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset" }),
    });
    await refresh();
    setBusy(false);
  }

  async function refreshCalibration() {
    setBusy(true);
    try {
      const res = await fetch("/api/kalshi/calibration", { method: "POST" });
      const data = await res.json();
      if (!data.ok) setErr(data.error ?? "calibration failed");
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "calibration failed");
    }
    setBusy(false);
  }

  const risk = status?.risk;
  const cal = status?.calibration;

  return (
    <div className="liminal-desk" style={{ padding: "12px 16px", maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: 1 }}>LIMINAL EDGE</div>
          <div style={{ opacity: 0.6, fontSize: 12 }}>Kalshi incremental sniper · risk + calibration live</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="hud-btn" disabled={busy} onClick={refresh}>
            Refresh
          </button>
          <button type="button" className="hud-btn" disabled={busy} onClick={refreshCalibration}>
            Recalibrate
          </button>
          <button type="button" className="hud-btn" disabled={busy} onClick={resetDay}>
            Reset Day
          </button>
          <button type="button" className="hud-btn primary" disabled={busy} onClick={kill}>
            Kill
          </button>
        </div>
      </div>

      {err ? (
        <div style={{ color: "#f66", marginBottom: 12, fontSize: 13 }}>{err}</div>
      ) : null}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 20 }}>
        <Card title="Bankroll" value={risk ? `$${risk.currentBankroll.toFixed(2)}` : "—"} sub={risk ? `start $${risk.bankrollStartOfDay.toFixed(2)}` : ""} />
        <Card
          title="P&L Today"
          value={risk ? `${risk.realizedPnlToday >= 0 ? "+" : ""}$${risk.realizedPnlToday.toFixed(2)}` : "—"}
          sub={risk ? `${risk.tradesToday} trades · ${risk.dayKey}` : ""}
          danger={!!risk && risk.realizedPnlToday < 0}
        />
        <Card
          title="Open Risk"
          value={risk ? `$${risk.openRiskDollars.toFixed(2)}` : "—"}
          sub={risk ? `${risk.openPositions.length} positions` : ""}
        />
        <Card
          title="Status"
          value={risk?.killed ? "KILLED" : "LIVE"}
          sub={risk?.killReason ?? "limits armed"}
          danger={!!risk?.killed}
        />
        <Card
          title="Calibration"
          value={cal?.loaded ? `Brier ${(cal.overallBrier ?? 0).toFixed(4)}` : "none"}
          sub={cal?.loaded ? `n=${cal.n}` : "run Recalibrate"}
        />
      </div>

      <section style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 13, opacity: 0.7, marginBottom: 8 }}>OPEN POSITIONS</h3>
        {!risk?.openPositions?.length ? (
          <div style={{ opacity: 0.5, fontSize: 13 }}>No open positions</div>
        ) : (
          <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ textAlign: "left", opacity: 0.6 }}>
                <th>Ticker</th>
                <th>Contracts</th>
                <th>Entry</th>
                <th>Risk $</th>
              </tr>
            </thead>
            <tbody>
              {risk.openPositions.map((p) => (
                <tr key={p.ticker}>
                  <td>{p.ticker}</td>
                  <td>{p.contracts}</td>
                  <td>{p.entryPrice.toFixed(3)}</td>
                  <td>{p.riskDollars.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 13, opacity: 0.7, marginBottom: 8 }}>HIGH-PROB RELIABILITY BINS</h3>
        {!cal?.highBins?.length ? (
          <div style={{ opacity: 0.5, fontSize: 13 }}>No bins yet</div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {cal.highBins.map((b) => (
              <div
                key={b.mid}
                style={{
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: 6,
                  padding: "8px 10px",
                  fontSize: 12,
                  minWidth: 100,
                }}
              >
                <div style={{ opacity: 0.6 }}>p≈{b.mid.toFixed(2)}</div>
                <div>emp {(b.empiricalFreq * 100).toFixed(1)}%</div>
                <div style={{ opacity: 0.5 }}>n={b.count}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h3 style={{ fontSize: 13, opacity: 0.7, marginBottom: 8 }}>RECENT DECISIONS</h3>
        {!status?.recentDecisions?.length ? (
          <div style={{ opacity: 0.5, fontSize: 13 }}>No decisions logged yet</div>
        ) : (
          <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, lineHeight: 1.5 }}>
            {status.recentDecisions.map((d, i) => (
              <div key={`${d.at}-${i}`} style={{ opacity: d.action === "YES" ? 1 : 0.65 }}>
                <span style={{ opacity: 0.5 }}>{new Date(d.at).toLocaleTimeString()}</span>{" "}
                <span style={{ color: d.action === "YES" ? "#6f6" : "#aaa" }}>{d.action}</span>{" "}
                {d.ticker} ask={d.bestAsk?.toFixed(3)} est={d.estP?.toFixed(3)} edge={d.netEdge?.toFixed(4)}{" "}
                <span style={{ opacity: 0.5 }}>{d.reason}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Card({
  title,
  value,
  sub,
  danger,
}: {
  title: string;
  value: string;
  sub?: string;
  danger?: boolean;
}) {
  return (
    <div
      style={{
        border: "1px solid rgba(255,255,255,0.1)",
        borderRadius: 8,
        padding: "12px 14px",
        background: "rgba(0,0,0,0.25)",
      }}
    >
      <div style={{ fontSize: 11, opacity: 0.55, letterSpacing: 0.5 }}>{title}</div>
      <div style={{ fontSize: 20, fontWeight: 600, color: danger ? "#f66" : undefined }}>{value}</div>
      {sub ? <div style={{ fontSize: 11, opacity: 0.5, marginTop: 2 }}>{sub}</div> : null}
    </div>
  );
}

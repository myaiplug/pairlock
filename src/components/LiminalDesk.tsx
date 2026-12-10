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
  mode?: "PAPER_ONLY" | string;
  kalshi?: { authenticated?: boolean; environment?: string };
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

type ScanPayload = {
  auth?: boolean;
  count?: number;
  results?: { ticker: string; bestAsk?: number; decision?: { action: string; reason: string } }[];
  error?: string;
};

const LOCAL_APIS = [
  { path: "/api/kalshi/status", label: "Status (risk + cal)" },
  { path: "/api/kalshi/scan", label: "Scan liminal edges" },
  { path: "/api/kalshi/risk", label: "Risk state" },
  { path: "/api/kalshi/calibration", label: "Calibration map" },
];

export default function LiminalDesk() {
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);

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
      else setErr(null);
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "calibration failed");
    }
    setBusy(false);
  }

  async function runScan() {
    setBusy(true);
    setScanNote(null);
    try {
      const res = await fetch("/api/kalshi/scan");
      const data = (await res.json()) as ScanPayload;
      if (data.error) {
        setErr(data.error);
      } else {
        setScanNote(
          `Scan: ${data.count ?? 0} liminal hits · auth=${data.auth ? "on" : "off (public market data)"}`
        );
        setErr(null);
      }
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "scan failed");
    }
    setBusy(false);
  }

  const risk = status?.risk;
  const cal = status?.calibration;

  return (
    <div className="liminal-desk" style={{ padding: "12px 16px", maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: 1 }}>LIMINAL EDGE</div>
          <div style={{ opacity: 0.6, fontSize: 12 }}>Kalshi market research · paper mode only</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="hud-btn" disabled={busy} onClick={refresh}>
            Refresh
          </button>
          <button type="button" className="hud-btn primary" disabled={busy} onClick={runScan}>
            Scan Markets
          </button>
          <button type="button" className="hud-btn" disabled={busy} onClick={refreshCalibration}>
            Recalibrate
          </button>
          <button type="button" className="hud-btn" disabled={busy} onClick={resetDay}>
            Reset Day
          </button>
          <button type="button" className="hud-btn" disabled={busy} onClick={kill}>
            Kill
          </button>
        </div>
      </div>

      {/* Kalshi account + env links */}
      <section
        style={{
          marginBottom: 16,
          padding: "12px 14px",
          border: "1px solid rgba(110,231,168,0.25)",
          borderRadius: 8,
          background: "rgba(110,231,168,0.05)",
          fontSize: 13,
        }}
      >
        <div style={{ fontWeight: 600, marginBottom: 8 }}>Kalshi account</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 8 }}>
          <a href="https://demo.kalshi.co/" target="_blank" rel="noreferrer" style={{ color: "#6ee7a8" }}>
            Demo account (mock funds)
          </a>
          <span style={{ opacity: 0.4 }}>|</span>
          <a href="https://kalshi.com/" target="_blank" rel="noreferrer" style={{ color: "#6ee7a8" }}>
            Production kalshi.com
          </a>
          <span style={{ opacity: 0.4 }}>|</span>
          <a
            href="https://docs.kalshi.com/getting_started/api_keys"
            target="_blank"
            rel="noreferrer"
            style={{ color: "#6ee7a8" }}
          >
            Create API keys
          </a>
          <span style={{ opacity: 0.4 }}>|</span>
          <a
            href="https://docs.kalshi.com/getting_started/demo_env"
            target="_blank"
            rel="noreferrer"
            style={{ color: "#6ee7a8" }}
          >
            Demo API docs
          </a>
        </div>
        <div style={{ opacity: 0.65, fontSize: 12, lineHeight: 1.5 }}>
          1) Sign up at demo.kalshi.co → Account → API Keys → download PEM + Key ID.
          <br />
          2) Put in <code>.env.local</code>: <code>KALSHI_ENV=demo</code>, <code>KALSHI_KEY_ID=...</code>,{" "}
          <code>KALSHI_PRIVATE_KEY_PEM=...</code> (use <code>\n</code> for newlines).
          <br />
          3) Restart <code>npm run dev</code>. Scan will show <code>auth: true</code> and real demo balance.
        </div>
      </section>

      {err ? (
        <div style={{ color: "#f66", marginBottom: 12, fontSize: 13 }}>{err}</div>
      ) : null}
      {scanNote ? (
        <div style={{ color: "#6ee7a8", marginBottom: 12, fontSize: 13 }}>{scanNote}</div>
      ) : null}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 20 }}>
        <Card title="Bankroll" value={risk ? `$${risk.currentBankroll.toFixed(2)}` : "—"} sub={risk ? `start $${risk.bankrollStartOfDay.toFixed(2)}` : ""} />
        <Card
          title="P&L Today"
          value={risk ? `${risk.realizedPnlToday >= 0 ? "+" : ""}$${risk.realizedPnlToday.toFixed(2)}` : "—"}
          sub={risk ? `${risk.tradesToday} trades · ${risk.dayKey}` : ""}
          danger={!!risk && risk.realizedPnlToday < 0}
        />
        <Card title="Open Risk" value={risk ? `$${risk.openRiskDollars.toFixed(2)}` : "—"} sub={risk ? `${risk.openPositions.length} positions` : ""} />
        <Card title="Execution" value={risk?.killed ? "KILLED" : "PAPER ONLY"} sub={risk?.killReason ?? (status?.kalshi?.authenticated ? "Kalshi authenticated · no live orders" : "Kalshi credentials not configured")} danger={!!risk?.killed} />
        <Card
          title="Calibration"
          value={cal?.loaded ? `Brier ${(cal.overallBrier ?? 0).toFixed(4)}` : "none"}
          sub={cal?.loaded ? `n=${cal.n}` : "run Recalibrate"}
        />
      </div>

      {/* Local API examples */}
      <section style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 13, opacity: 0.7, marginBottom: 8 }}>LOCAL API ENDPOINTS</h3>
        <div style={{ fontSize: 12, fontFamily: "ui-monospace, monospace", lineHeight: 1.7 }}>
          {LOCAL_APIS.map((a) => (
            <div key={a.path}>
              <a href={a.path} target="_blank" rel="noreferrer" style={{ color: "#9ab" }}>
                GET {a.path}
              </a>
              <span style={{ opacity: 0.5 }}> — {a.label}</span>
            </div>
          ))}
          <div style={{ opacity: 0.5, marginTop: 6 }}>
            POST /api/kalshi/risk {`{ "action": "kill" | "reset" }`}
            <br />
            POST /api/kalshi/calibration — rebuild reliability map
          </div>
        </div>
      </section>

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
          <div style={{ opacity: 0.5, fontSize: 13 }}>No decisions logged yet — hit Scan Markets</div>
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

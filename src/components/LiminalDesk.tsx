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
};

type ScanRow = {
  ticker: string;
  title: string;
  bestAsk: number | null;
  estP: number | null;
  fee: number | null;
  netEdge: number | null;
  action: "TAKE" | "BLOCKED" | "SKIP";
  reason: string;
  contracts: number;
  kalshiUrl: string;
};

type ScanPayload = {
  auth?: boolean;
  summary?: string;
  count?: number;
  stats?: { marketsListed: number; booksOk: number; takeCount: number };
  results?: ScanRow[];
  error?: string;
};

export default function LiminalDesk() {
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [scan, setScan] = useState<ScanPayload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/kalshi/status");
      if (!res.ok) throw new Error(`status ${res.status}`);
      setStatus(await res.json());
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "status failed");
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 12000);
    return () => clearInterval(id);
  }, [refresh]);

  async function runScan(wide: boolean) {
    setBusy(true);
    try {
      const res = await fetch(`/api/kalshi/scan${wide ? "?wide=1" : ""}`);
      const data = (await res.json()) as ScanPayload;
      if (data.error) setErr(data.error);
      else {
        setErr(null);
        setScan(data);
      }
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "scan failed");
    }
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

  async function recalibrate() {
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

  const risk = status?.risk;
  const cal = status?.calibration;
  const killed = !!risk?.killed;
  const nextStep = killed
    ? "Trading is paused. Click Unpause (Reset Day), then Scan for edges."
    : !scan
      ? "Click Scan for edges to look for high-probability YES prices (85–98¢)."
      : (scan.count ?? 0) > 0
        ? "Green TAKE rows are your candidates. Open Kalshi, buy small size, stay under risk limits."
        : "No strict edges right now. Click Scan wide to see nearby markets and skip reasons — or try again later.";

  return (
    <div style={{ padding: "12px 16px 40px", maxWidth: 1100, margin: "0 auto" }}>
      {/* Hero: what this is */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: 0.5 }}>Liminal Edge</div>
        <p style={{ margin: "6px 0 0", opacity: 0.75, fontSize: 14, lineHeight: 1.5, maxWidth: 640 }}>
          Finds Kalshi contracts already priced high (about 85–98¢) where the estimated true chance of YES is
          still a bit higher after fees. Small repeated edges — not lottery tickets.
        </p>
      </div>

      {/* Next step callout */}
      <div
        style={{
          marginBottom: 16,
          padding: "14px 16px",
          borderRadius: 10,
          border: "1px solid rgba(110,231,168,0.35)",
          background: "rgba(110,231,168,0.08)",
        }}
      >
        <div style={{ fontSize: 11, letterSpacing: 0.08, opacity: 0.7, marginBottom: 4 }}>WHAT TO DO NOW</div>
        <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.4 }}>{nextStep}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
          {killed ? (
            <button type="button" className="hud-btn primary" disabled={busy} onClick={resetDay}>
              Unpause (Reset Day)
            </button>
          ) : (
            <>
              <button type="button" className="hud-btn primary" disabled={busy} onClick={() => runScan(false)}>
                {busy ? "Scanning…" : "Scan for edges"}
              </button>
              <button type="button" className="hud-btn" disabled={busy} onClick={() => runScan(true)}>
                Scan wide (learn mode)
              </button>
            </>
          )}
          <button type="button" className="hud-btn" disabled={busy} onClick={recalibrate}>
            Improve odds model
          </button>
          <button type="button" className="hud-btn" disabled={busy} onClick={refresh}>
            Refresh
          </button>
          {!killed ? (
            <button type="button" className="hud-btn" disabled={busy} onClick={kill}>
              Pause trading
            </button>
          ) : null}
        </div>
      </div>

      {err ? (
        <div style={{ color: "#f66", marginBottom: 12, fontSize: 13 }}>{err}</div>
      ) : null}

      {/* Money / risk strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 18 }}>
        <Card title="Paper bankroll" value={risk ? `$${risk.currentBankroll.toFixed(0)}` : "—"} />
        <Card
          title="Today P&L"
          value={risk ? `${risk.realizedPnlToday >= 0 ? "+" : ""}$${risk.realizedPnlToday.toFixed(2)}` : "—"}
          danger={!!risk && risk.realizedPnlToday < 0}
        />
        <Card title="Open risk" value={risk ? `$${risk.openRiskDollars.toFixed(2)}` : "—"} />
        <Card title="Desk" value={killed ? "PAUSED" : "LIVE"} danger={killed} sub={risk?.killReason ?? "risk limits on"} />
        <Card
          title="Model"
          value={cal?.loaded && (cal.n ?? 0) > 0 ? `n=${cal.n}` : "basic"}
          sub={cal?.loaded ? `Brier ${(cal.overallBrier ?? 0).toFixed(3)}` : "click Improve odds model"}
        />
      </div>

      {/* How profit works */}
      <details style={{ marginBottom: 18, fontSize: 13, opacity: 0.9 }}>
        <summary style={{ cursor: "pointer", fontWeight: 600 }}>How this makes money (simple)</summary>
        <ol style={{ margin: "10px 0 0", paddingLeft: 18, lineHeight: 1.6, opacity: 0.8 }}>
          <li>Market prices YES at e.g. 92¢. After fees your break-even is a bit higher.</li>
          <li>If our model says true chance is ~96%+, buying YES has positive expected value.</li>
          <li>Size stays tiny (fraction of bankroll) so one miss does not wipe the day.</li>
          <li>Repeat when edges appear. Most scans find zero — that is normal and good risk control.</li>
          <li>Until API keys are set, open the Kalshi link and place the trade yourself on demo/prod.</li>
        </ol>
      </details>

      {/* Scan results */}
      <section style={{ marginBottom: 22 }}>
        <h3 style={{ fontSize: 13, opacity: 0.7, marginBottom: 8 }}>
          SCAN RESULTS{" "}
          {scan?.summary ? <span style={{ opacity: 0.85, fontWeight: 400 }}>— {scan.summary}</span> : null}
        </h3>
        {!scan?.results?.length ? (
          <div style={{ opacity: 0.5, fontSize: 13 }}>No scan yet. Use the green button above.</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ textAlign: "left", opacity: 0.55, borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
                  <th style={{ padding: "6px 8px" }}>Action</th>
                  <th style={{ padding: "6px 8px" }}>Market</th>
                  <th style={{ padding: "6px 8px" }}>Ask</th>
                  <th style={{ padding: "6px 8px" }}>Est. p</th>
                  <th style={{ padding: "6px 8px" }}>Edge</th>
                  <th style={{ padding: "6px 8px" }}>Size</th>
                  <th style={{ padding: "6px 8px" }}>Why</th>
                  <th style={{ padding: "6px 8px" }} />
                </tr>
              </thead>
              <tbody>
                {scan.results.map((r) => (
                  <tr
                    key={r.ticker}
                    style={{
                      borderBottom: "1px solid rgba(255,255,255,0.06)",
                      background:
                        r.action === "TAKE"
                          ? "rgba(110,231,168,0.07)"
                          : r.action === "BLOCKED"
                            ? "rgba(255,180,80,0.06)"
                            : undefined,
                    }}
                  >
                    <td style={{ padding: "8px", fontWeight: 700, color: r.action === "TAKE" ? "#6ee7a8" : r.action === "BLOCKED" ? "#fc8" : "#888" }}>
                      {r.action}
                    </td>
                    <td style={{ padding: "8px", maxWidth: 220 }}>
                      <div style={{ fontWeight: 600 }}>{r.ticker}</div>
                      <div style={{ opacity: 0.5, fontSize: 11 }}>{r.title?.slice(0, 60)}</div>
                    </td>
                    <td style={{ padding: "8px" }}>{r.bestAsk != null ? `${(r.bestAsk * 100).toFixed(0)}¢` : "—"}</td>
                    <td style={{ padding: "8px" }}>{r.estP != null ? `${(r.estP * 100).toFixed(0)}%` : "—"}</td>
                    <td style={{ padding: "8px" }}>{r.netEdge != null ? `${(r.netEdge * 100).toFixed(1)}¢` : "—"}</td>
                    <td style={{ padding: "8px" }}>{r.contracts > 0 ? r.contracts : "—"}</td>
                    <td style={{ padding: "8px", opacity: 0.7, maxWidth: 240 }}>{r.reason}</td>
                    <td style={{ padding: "8px" }}>
                      <a href={r.kalshiUrl} target="_blank" rel="noreferrer" style={{ color: "#6ee7a8", whiteSpace: "nowrap" }}>
                        Open →
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {scan?.stats ? (
          <div style={{ marginTop: 8, fontSize: 11, opacity: 0.45 }}>
            listed {scan.stats.marketsListed} · books ok {scan.stats.booksOk} · TAKE {scan.stats.takeCount} ·{" "}
            auth {scan.auth ? "on" : "off (paper)"}
          </div>
        ) : null}
      </section>

      {/* Account */}
      <section
        style={{
          marginBottom: 18,
          padding: "12px 14px",
          border: "1px solid rgba(255,255,255,0.1)",
          borderRadius: 8,
          fontSize: 13,
        }}
      >
        <div style={{ fontWeight: 600, marginBottom: 6 }}>Connect Kalshi (optional, for live balance later)</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 8 }}>
          <a href="https://demo.kalshi.co/" target="_blank" rel="noreferrer" style={{ color: "#6ee7a8" }}>
            Demo account
          </a>
          <a href="https://kalshi.com/" target="_blank" rel="noreferrer" style={{ color: "#6ee7a8" }}>
            Live account
          </a>
          <a href="https://docs.kalshi.com/getting_started/api_keys" target="_blank" rel="noreferrer" style={{ color: "#6ee7a8" }}>
            API keys guide
          </a>
        </div>
        <div style={{ opacity: 0.6, fontSize: 12, lineHeight: 1.5 }}>
          Demo first. Put keys in <code>.env.local</code> as <code>KALSHI_ENV=demo</code>, <code>KALSHI_KEY_ID</code>,{" "}
          <code>KALSHI_PRIVATE_KEY_PEM</code>, then restart the server. Until then, use <strong>Open →</strong> and place on Kalshi yourself.
        </div>
      </section>

      <section>
        <h3 style={{ fontSize: 13, opacity: 0.7, marginBottom: 8 }}>RECENT LOG</h3>
        {!status?.recentDecisions?.length ? (
          <div style={{ opacity: 0.5, fontSize: 13 }}>Empty until you scan.</div>
        ) : (
          <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, lineHeight: 1.55 }}>
            {status.recentDecisions.slice(0, 15).map((d, i) => (
              <div key={`${d.at}-${i}`} style={{ opacity: d.action === "YES" ? 1 : 0.55 }}>
                <span style={{ opacity: 0.45 }}>{new Date(d.at).toLocaleTimeString()}</span> {d.action} {d.ticker}{" "}
                edge={(d.netEdge * 100).toFixed(1)}¢ — {d.reason}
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
        padding: "10px 12px",
        background: "rgba(0,0,0,0.25)",
      }}
    >
      <div style={{ fontSize: 10, opacity: 0.5, letterSpacing: 0.4 }}>{title}</div>
      <div style={{ fontSize: 18, fontWeight: 600, color: danger ? "#f66" : undefined }}>{value}</div>
      {sub ? <div style={{ fontSize: 10, opacity: 0.45, marginTop: 2 }}>{sub}</div> : null}
    </div>
  );
}

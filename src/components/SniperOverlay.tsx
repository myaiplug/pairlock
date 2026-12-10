"use client";

import { useCallback, useEffect, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

type RiskSnapshot = {
  currentBankroll?: number;
  openRiskDollars?: number;
  tradesToday?: number;
  killed?: boolean;
  killReason?: string | null;
};

type LiminalRow = {
  ticker: string;
  title?: string;
  bestAsk?: number;
  estP?: number;
  confidence?: number;
  decision?: {
    action?: string;
    netEdge?: number;
    reason?: string;
    suggestedContracts?: number;
  };
  risk?: { allowed?: boolean; reason?: string };
};

type ComboRow = {
  legs?: { ticker: string; ask: number; marginalP: number; asset: string }[];
  jointProbability?: number;
  stressedProbability?: number;
  conservativeProbability?: number;
  correlationLift?: number;
  status?: string;
  note?: string;
};

type ScanPayload = { count?: number; results?: LiminalRow[]; risk?: RiskSnapshot; error?: string };
type ComboPayload = { count?: number; results?: ComboRow[]; error?: string };

const panel: CSSProperties = {
  position: "fixed", right: 18, bottom: 18, zIndex: 80, width: "min(560px, calc(100vw - 24px))",
  maxHeight: "min(78vh, 760px)", overflow: "auto", border: "1px solid rgba(125,211,252,.28)",
  borderRadius: 14, background: "rgba(8,12,20,.97)", color: "#e5edf7",
  boxShadow: "0 24px 80px rgba(0,0,0,.55)", backdropFilter: "blur(18px)"
};

const smallLabel: CSSProperties = { color: "#8293a8", fontSize: 10, letterSpacing: 1.4, textTransform: "uppercase" };

export default function SniperOverlay() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [risk, setRisk] = useState<RiskSnapshot | null>(null);
  const [kalshiConnection, setKalshiConnection] = useState<{ authenticated: boolean; environment: string } | null>(null);
  const [singles, setSingles] = useState<LiminalRow[]>([]);
  const [combos, setCombos] = useState<ComboRow[]>([]);
  const [scannedAt, setScannedAt] = useState<string | null>(null);

  const refreshRisk = useCallback(async () => {
    try {
      const response = await fetch("/api/kalshi/status", { cache: "no-store" });
      if (!response.ok) throw new Error(`Risk status ${response.status}`);
      const payload = await response.json();
      setRisk(payload.risk ?? null);
      setKalshiConnection(payload.kalshi ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load risk state");
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refreshRisk();
    const timer = setInterval(() => void refreshRisk(), 10000);
    return () => clearInterval(timer);
  }, [open, refreshRisk]);

  async function scanAll() {
    setBusy(true);
    setError(null);
    try {
      const [singleResponse, comboResponse] = await Promise.all([
        fetch("/api/kalshi/scan", { cache: "no-store" }),
        fetch("/api/kalshi/combo/scan", { cache: "no-store" })
      ]);
      const [singlePayload, comboPayload] = await Promise.all([
        singleResponse.json() as Promise<ScanPayload>,
        comboResponse.json() as Promise<ComboPayload>
      ]);
      if (!singleResponse.ok || singlePayload.error) {
        throw new Error(singlePayload.error ?? `Liminal scan failed (${singleResponse.status})`);
      }
      setSingles(singlePayload.results ?? []);
      setCombos(comboResponse.ok ? comboPayload.results ?? [] : []);
      if (!comboResponse.ok && comboPayload.error) {
        setError(`Single-market scan succeeded. Combo scan unavailable: ${comboPayload.error}`);
      }
      setRisk(singlePayload.risk ?? risk);
      setScannedAt(new Date().toLocaleTimeString());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scan failed");
    } finally {
      setBusy(false);
      void refreshRisk();
    }
  }

  async function engageKill() {
    setBusy(true);
    try {
      const response = await fetch("/api/kalshi/risk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "kill", reason: "Sniper overlay manual kill" })
      });
      if (!response.ok) throw new Error(`Kill switch failed (${response.status})`);
      await refreshRisk();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kill switch failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        style={{
          position: "fixed", right: 18, bottom: 18, zIndex: 81, borderRadius: 999,
          padding: "12px 16px", border: "1px solid rgba(125,211,252,.5)",
          background: "#101c2b", color: "#dff5ff", fontWeight: 800, letterSpacing: 1,
          boxShadow: "0 8px 30px rgba(0,0,0,.4)", cursor: "pointer"
        }}
      >
        {open ? "CLOSE SNIPER" : "◉ SNIPER OVERLAY"}
      </button>

      {open ? (
        <aside style={{ ...panel, padding: 16, paddingBottom: 76 }} aria-label="Kalshi sniper overlay">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 850, letterSpacing: 1.5 }}>PAIRLOCK / SNIPER</div>
              <div style={{ ...smallLabel, marginTop: 4 }}>Liminal Edge signal overlay · paper mode</div>
            </div>
            <span style={{ fontSize: 10, borderRadius: 20, padding: "5px 8px", background: "rgba(16,185,129,.12)", color: "#6ee7b7", border: "1px solid rgba(16,185,129,.3)" }}>PAPER ONLY</span>
          </div>

          <div style={{ fontSize: 11, color: kalshiConnection?.authenticated ? "#6ee7b7" : "#fbbf24", marginTop: 10 }}>
            Kalshi {kalshiConnection?.authenticated ? "authenticated" : "not connected"} · {kalshiConnection?.environment ?? "demo"} environment · no live order route enabled
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8, margin: "16px 0" }}>
            <Metric label="Paper bankroll" value={risk?.currentBankroll == null ? "—" : `$${risk.currentBankroll.toFixed(2)}`} />
            <Metric label="Open risk" value={risk?.openRiskDollars == null ? "—" : `$${risk.openRiskDollars.toFixed(2)}`} />
            <Metric label="Risk state" value={risk?.killed ? "KILLED" : "PAPER"} danger={!!risk?.killed} />
          </div>

          <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
            <button type="button" disabled={busy} onClick={scanAll} style={actionButton(true)}>
              {busy ? "SCANNING…" : "SCAN KALSHI MARKETS"}
            </button>
            <button type="button" disabled={busy || !!risk?.killed} onClick={engageKill} style={actionButton(false)}>
              KILL
            </button>
          </div>

          {error ? <div role="alert" style={{ color: "#fca5a5", fontSize: 12, marginBottom: 12 }}>{error}</div> : null}
          {scannedAt ? <div style={{ ...smallLabel, marginBottom: 12 }}>Last scan {scannedAt} · {singles.length} single-market candidates · {combos.length} combo candidates</div> : null}

          <section style={{ marginBottom: 18 }}>
            <div style={{ ...smallLabel, marginBottom: 8 }}>Liminal Edge / ranked single markets</div>
            {singles.length === 0 ? <Empty>Run a scan to load ranked Kalshi opportunities.</Empty> : singles.slice(0, 8).map((item) => (
              <div key={item.ticker} style={rowStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                  <strong style={{ fontSize: 12 }}>{item.ticker}</strong>
                  <strong style={{ color: item.risk?.allowed ? "#6ee7b7" : "#fbbf24", fontSize: 11 }}>
                    {item.risk?.allowed ? "RISK APPROVED" : item.decision?.action ?? "WATCH"}
                  </strong>
                </div>
                <div style={{ color: "#94a3b8", fontSize: 11, marginTop: 4 }}>{item.title ?? item.decision?.reason ?? "Market candidate"}</div>
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 7, fontSize: 11 }}>
                  <span>Ask <b>{item.bestAsk == null ? "—" : item.bestAsk.toFixed(3)}</b></span>
                  <span>Model <b>{item.estP == null ? "—" : (item.estP * 100).toFixed(1) + "%"}</b></span>
                  <span>Net edge <b>{item.decision?.netEdge == null ? "—" : (item.decision.netEdge * 100).toFixed(2) + "%"}</b></span>
                </div>
                {item.risk?.reason ? <div style={{ color: "#fbbf24", fontSize: 10, marginTop: 5 }}>{item.risk.reason}</div> : null}
              </div>
            ))}
          </section>

          <section>
            <div style={{ ...smallLabel, marginBottom: 8 }}>Combo Edge / BTC + ETH research</div>
            {combos.length === 0 ? <Empty>No matched BTC/ETH combo candidates returned. Combo results are probability research only, not executable quotes.</Empty> : combos.slice(0, 5).map((combo, index) => (
              <div key={combo.legs?.map((leg) => leg.ticker).join(":") ?? index} style={rowStyle}>
                <strong style={{ fontSize: 11 }}>{combo.legs?.map((leg) => leg.ticker).join(" + ") ?? "BTC / ETH combo"}</strong>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 6, fontSize: 11 }}>
                  <span>Joint <b>{combo.jointProbability == null ? "—" : (combo.jointProbability * 100).toFixed(2) + "%"}</b></span>
                  <span>Stressed <b>{combo.stressedProbability == null ? "—" : (combo.stressedProbability * 100).toFixed(2) + "%"}</b></span>
                  <span>Lift <b>{combo.correlationLift == null ? "—" : (combo.correlationLift * 100).toFixed(2) + "pp"}</b></span>
                </div>
                <div style={{ color: "#fbbf24", fontSize: 10, marginTop: 5 }}>RESEARCH ONLY · no RFQ quote or order</div>
              </div>
            ))}
          </section>

          <div style={{ ...smallLabel, marginTop: 14 }}>
            Shared Pairlock risk manager · {risk?.tradesToday ?? 0} trades today · scanner uses the existing Liminal Edge APIs
          </div>
        </aside>
      ) : null}
    </>
  );
}

function Metric({ label, value, danger = false }: { label: string; value: string; danger?: boolean }) {
  return (
    <div style={{ border: "1px solid rgba(148,163,184,.16)", background: "rgba(255,255,255,.035)", borderRadius: 9, padding: 9, minWidth: 0 }}>
      <div style={smallLabel}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 800, marginTop: 5, color: danger ? "#fca5a5" : "#e5edf7", overflowWrap: "anywhere" }}>{value}</div>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <div style={{ border: "1px dashed rgba(148,163,184,.2)", borderRadius: 8, padding: 14, color: "#8293a8", fontSize: 11 }}>{children}</div>;
}

function actionButton(primary: boolean): CSSProperties {
  return {
    flex: 1, borderRadius: 8, padding: "10px 12px", cursor: "pointer", fontSize: 10,
    fontWeight: 800, letterSpacing: 1, border: primary ? "1px solid #38bdf8" : "1px solid rgba(248,113,113,.5)",
    color: primary ? "#dff5ff" : "#fca5a5", background: primary ? "rgba(14,116,144,.25)" : "rgba(127,29,29,.2)"
  };
}

const rowStyle: CSSProperties = {
  border: "1px solid rgba(148,163,184,.14)", borderRadius: 8, padding: 10, marginBottom: 7,
  background: "rgba(255,255,255,.025)"
};

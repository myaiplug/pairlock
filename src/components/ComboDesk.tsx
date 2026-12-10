"use client";

import { useState } from "react";

type ComboLeg = {
  ticker: string;
  title: string;
  ask: number;
  closeTime: string;
  asset: string;
  marginalP: number;
};
type ComboRow = {
  legs: ComboLeg[];
  correlation: number;
  independentProbability: number;
  jointProbability: number;
  stressedProbability: number;
  conservativeProbability: number;
  confidenceLowerBound: number;
  correlationLift: number;
  status: string;
  calibrationN: number;
  note: string;
};
type ScanResult = {
  scannedAt: string;
  correlation: number;
  correlationSource: string;
  calibration: { loaded: boolean; n: number; overallBrier: number | null; minimumRequired: number };
  count: number;
  results: ComboRow[];
  execution: string;
  note: string;
  error?: string;
};
type RfqQuote = {
  id?: string;
  quote_id?: string;
  yes_bid_dollars?: string;
  no_bid_dollars?: string;
  status?: string;
  contracts_fp?: string;
};
type RfqPayload = { rfq?: { id?: string }; id?: string; quotes?: RfqQuote[]; error?: string };

const pct = (value: number) => `${(value * 100).toFixed(2)}%`;
const dollars = (value: number) => `$${value.toFixed(3)}`;

export default function ComboDesk() {
  const [data, setData] = useState<ScanResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [marketTicker, setMarketTicker] = useState("");
  const [contractsFp, setContractsFp] = useState("1.00");
  const [confirmDemoRfq, setConfirmDemoRfq] = useState(false);
  const [rfqId, setRfqId] = useState("");
  const [quotes, setQuotes] = useState<RfqQuote[]>([]);
  const [rfqBusy, setRfqBusy] = useState(false);
  const [rfqError, setRfqError] = useState<string | null>(null);

  async function scan() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/kalshi/combo/scan", { cache: "no-store" });
      const payload = (await response.json()) as ScanResult;
      if (!response.ok || payload.error) throw new Error(payload.error ?? `Scan failed: ${response.status}`);
      setData(payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Combo scan failed");
    } finally {
      setBusy(false);
    }
  }

  async function createDemoRfq() {
    setRfqBusy(true);
    setRfqError(null);
    setQuotes([]);
    try {
      const response = await fetch("/api/kalshi/rfq", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marketTicker: marketTicker.trim(), contractsFp }),
      });
      const payload = (await response.json()) as RfqPayload;
      if (!response.ok || payload.error) throw new Error(payload.error ?? `RFQ request failed: ${response.status}`);
      const id = payload.rfq?.id ?? payload.id;
      if (!id) throw new Error("Kalshi created a response without returning an RFQ ID.");
      setRfqId(id);
    } catch (e) {
      setRfqError(e instanceof Error ? e.message : "Unable to create demo RFQ");
    } finally {
      setRfqBusy(false);
    }
  }

  async function collectQuotes() {
    if (!rfqId) return;
    setRfqBusy(true);
    setRfqError(null);
    try {
      const response = await fetch(`/api/kalshi/rfq/${encodeURIComponent(rfqId)}/quotes`, { cache: "no-store" });
      const payload = (await response.json()) as RfqPayload;
      if (!response.ok || payload.error) throw new Error(payload.error ?? `Quote collection failed: ${response.status}`);
      setQuotes(payload.quotes ?? []);
    } catch (e) {
      setRfqError(e instanceof Error ? e.message : "Unable to collect quotes");
    } finally {
      setRfqBusy(false);
    }
  }

  return (
    <section className="liminal-desk" style={{ maxWidth: 1100, margin: "28px auto 0", padding: "16px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 17, fontWeight: 750, letterSpacing: 1 }}>PAIRLOCK / COMBO EDGE</div>
          <div style={{ opacity: 0.62, fontSize: 12 }}>Liminal Edge probability research · Kalshi BTC/ETH 15-minute combos</div>
        </div>
        <button type="button" className="hud-btn primary" disabled={busy} onClick={scan}>
          {busy ? "Scanning…" : "Scan BTC / ETH Combos"}
        </button>
      </div>

      {error ? <div role="alert" style={{ color: "#f66", fontSize: 13, marginBottom: 12 }}>{error}</div> : null}

      {data ? (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 14 }}>
            <Metric title="BTC / ETH correlation" value={data.correlation.toFixed(3)} sub="Last 120 aligned 1m Coinbase returns" />
            <Metric title="Matched expiries" value={String(data.count)} sub="same close time only" />
            <Metric title="Calibration sample" value={String(data.calibration.n)} sub={data.calibration.loaded ? `Brier ${(data.calibration.overallBrier ?? 0).toFixed(4)}` : "not loaded"} />
            <Metric title="Execution" value="DEMO RFQ GATED" sub="Manual RFQ only · no orders" />
          </div>
          <div style={{ fontSize: 12, opacity: 0.58, marginBottom: 12 }}>{data.correlationSource} · {new Date(data.scannedAt).toLocaleString()}</div>

          {!data.results.length ? (
            <div style={{ padding: 14, border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8, fontSize: 13, opacity: 0.7 }}>
              No BTC/ETH markets were found with matching expiry and YES asks in the current Liminal Edge scan band ($0.85–$0.98).
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, minWidth: 760 }}>
                <thead>
                  <tr style={{ textAlign: "left", opacity: 0.55 }}>
                    <th style={{ padding: 8 }}>Expiry</th><th style={{ padding: 8 }}>BTC ask / p</th><th style={{ padding: 8 }}>ETH ask / p</th>
                    <th style={{ padding: 8 }}>Independent</th><th style={{ padding: 8 }}>Joint</th><th style={{ padding: 8 }}>Stressed</th>
                    <th style={{ padding: 8 }}>95% lower</th><th style={{ padding: 8 }}>Corr. lift</th><th style={{ padding: 8 }}>State</th>
                  </tr>
                </thead>
                <tbody>
                  {data.results.map((row) => (
                    <tr key={row.legs.map((leg) => leg.ticker).join("|")} style={{ borderTop: "1px solid rgba(255,255,255,0.1)" }}>
                      <td style={{ padding: 8, whiteSpace: "nowrap" }}>{new Date(row.legs[0].closeTime).toLocaleTimeString()}</td>
                      <td style={{ padding: 8 }}>{dollars(row.legs[0].ask)} / {pct(row.legs[0].marginalP)}</td>
                      <td style={{ padding: 8 }}>{dollars(row.legs[1].ask)} / {pct(row.legs[1].marginalP)}</td>
                      <td style={{ padding: 8 }}>{pct(row.independentProbability)}</td>
                      <td style={{ padding: 8 }}>{pct(row.jointProbability)}</td>
                      <td style={{ padding: 8 }}>{pct(row.stressedProbability)}</td>
                      <td style={{ padding: 8 }}>{pct(row.confidenceLowerBound)}</td>
                      <td style={{ padding: 8 }}>{row.correlationLift >= 0 ? "+" : ""}{pct(row.correlationLift)}</td>
                      <td style={{ padding: 8 }}>{row.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p style={{ fontSize: 12, opacity: 0.65, lineHeight: 1.6, marginTop: 14 }}>{data.note}</p>
        </>
      ) : (
        <div style={{ padding: 14, border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8, fontSize: 13, opacity: 0.65 }}>
          Run a scan to align BTC and ETH 15-minute markets by expiry, apply Liminal Edge marginal estimates, and stress-test the joint probability.
        </div>
      )}

      <div style={{ borderTop: "1px solid rgba(255,255,255,0.12)", marginTop: 20, paddingTop: 18 }}>
        <div style={{ fontSize: 13, fontWeight: 750, letterSpacing: 1, marginBottom: 5 }}>KALSHI DEMO / RFQ WORKFLOW</div>
        <p style={{ fontSize: 12, opacity: 0.62, lineHeight: 1.55, marginTop: 0 }}>
          Enter an existing multivariate combo market ticker created by the Sniper combo workflow. Pairlock can request a quote and read responses in the Kalshi Demo environment. This does not accept quotes or place orders.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(180px, 2fr) minmax(110px, 1fr)", gap: 10 }}>
          <label style={{ display: "grid", gap: 5, fontSize: 11, opacity: 0.8 }}>
            Combo market ticker
            <input value={marketTicker} onChange={(event) => setMarketTicker(event.target.value.toUpperCase())} placeholder="Enter Kalshi combo ticker" autoComplete="off" style={fieldStyle} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 11, opacity: 0.8 }}>
            Contracts
            <input value={contractsFp} onChange={(event) => setContractsFp(event.target.value)} inputMode="decimal" style={fieldStyle} />
          </label>
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 11, lineHeight: 1.5, margin: "12px 0", opacity: 0.8 }}>
          <input type="checkbox" checked={confirmDemoRfq} onChange={(event) => setConfirmDemoRfq(event.target.checked)} />
          I understand this sends an RFQ to Kalshi Demo. It is not a trade, but it is an external request visible to eligible market participants.
        </label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="hud-btn primary" disabled={rfqBusy || !confirmDemoRfq || !marketTicker.trim()} onClick={createDemoRfq}>
            {rfqBusy ? "Working…" : "Create Demo RFQ"}
          </button>
          <button type="button" className="hud-btn" disabled={rfqBusy || !rfqId} onClick={collectQuotes}>
            Collect Quotes
          </button>
        </div>
        {rfqError ? <div role="alert" style={{ color: "#f66", fontSize: 12, marginTop: 10 }}>{rfqError}</div> : null}
        {rfqId ? (
          <div style={{ marginTop: 12, padding: 12, border: "1px solid rgba(16,185,129,.28)", borderRadius: 8 }}>
            <div style={{ fontSize: 11, color: "#6ee7b7" }}>DEMO RFQ CREATED · NO ORDER PLACED</div>
            <div style={{ fontSize: 11, opacity: 0.75, overflowWrap: "anywhere", marginTop: 5 }}>RFQ ID: {rfqId}</div>
            <div style={{ fontSize: 11, opacity: 0.65, marginTop: 4 }}>{quotes.length} quote response(s) collected.</div>
            {quotes.length > 0 ? (
              <div style={{ overflowX: "auto", marginTop: 10 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                  <thead><tr style={{ textAlign: "left", opacity: 0.6 }}><th style={{ padding: 6 }}>Quote</th><th style={{ padding: 6 }}>YES bid</th><th style={{ padding: 6 }}>NO bid</th><th style={{ padding: 6 }}>Status</th></tr></thead>
                  <tbody>{quotes.map((quote, index) => (
                    <tr key={quote.id ?? quote.quote_id ?? index} style={{ borderTop: "1px solid rgba(255,255,255,.1)" }}>
                      <td style={{ padding: 6 }}>{(quote.id ?? quote.quote_id ?? "Quote").slice(0, 8)}</td>
                      <td style={{ padding: 6 }}>{quote.yes_bid_dollars ?? "—"}</td>
                      <td style={{ padding: 6 }}>{quote.no_bid_dollars ?? "—"}</td>
                      <td style={{ padding: 6 }}>{quote.status ?? "—"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Metric({ title, value, sub }: { title: string; value: string; sub: string }) {
  return (
    <div style={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8, padding: "11px 12px" }}>
      <div style={{ fontSize: 11, opacity: 0.55, marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 19, fontWeight: 700 }}>{value}</div>
      <div style={{ fontSize: 11, opacity: 0.5, marginTop: 4 }}>{sub}</div>
    </div>
  );
}

const fieldStyle: React.CSSProperties = {
  width: "100%",
  minWidth: 0,
  border: "1px solid rgba(255,255,255,.18)",
  borderRadius: 7,
  padding: "9px 10px",
  color: "inherit",
  background: "rgba(255,255,255,.045)",
  fontSize: 12,
};

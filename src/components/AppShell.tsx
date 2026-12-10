"use client";

import { useCallback, useEffect, useState } from "react";
import ThemeToggle from "./ThemeToggle";
import LiminalDesk from "./LiminalDesk";
import SniperDesk from "./SniperDesk";

type Tab = "liminal" | "sniper";

type PlatformInfo = {
  mode: string;
  liveArmed: boolean;
  paperTrades: number;
  minPaperTradesToArmLive: number;
  paperHitRate: number | null;
};

export default function AppShell() {
  const [tab, setTab] = useState<Tab>("liminal");
  const [plat, setPlat] = useState<PlatformInfo | null>(null);

  const refreshPlat = useCallback(async () => {
    try {
      const res = await fetch("/api/platform");
      if (res.ok) setPlat(await res.json());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    refreshPlat();
    const id = setInterval(refreshPlat, 15000);
    return () => clearInterval(id);
  }, [refreshPlat]);

  async function setMode(mode: "paper" | "live") {
    await fetch("/api/platform", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "setMode", mode }),
    });
    await refreshPlat();
  }

  async function disarm() {
    await fetch("/api/platform", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "disarm" }),
    });
    await refreshPlat();
  }

  const modeLabel = plat?.liveArmed
    ? "LIVE ARMED"
    : plat?.mode === "live"
      ? "LIVE (disarmed)"
      : "PAPER";

  return (
    <div className="shell mobile-shell">
      <div className="grid-bg" />
      <header className="topbar mobile-top">
        <div className="brand">
          <span className="mark" />
          <div>
            <div className="logo">PAIRLOCK</div>
            <div className="tag">Trading intelligence · Liminal + Sniper</div>
          </div>
        </div>
        <div className="top-actions" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className={`pulse ${plat?.liveArmed ? "on" : ""} hide-sm`} title="Platform mode">
            {modeLabel}
          </span>
          <ThemeToggle />
        </div>
      </header>

      <div
        style={{
          display: "flex",
          gap: 8,
          padding: "10px 16px 0",
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <button
          type="button"
          className={`hud-btn ${tab === "liminal" ? "primary" : ""}`}
          onClick={() => setTab("liminal")}
        >
          Liminal Edge
        </button>
        <button
          type="button"
          className={`hud-btn ${tab === "sniper" ? "primary" : ""}`}
          onClick={() => setTab("sniper")}
        >
          Sniper
        </button>
        <span style={{ flex: 1 }} />
        <button type="button" className="hud-btn" onClick={() => setMode("paper")}>
          Paper mode
        </button>
        <button type="button" className="hud-btn" onClick={() => setMode("live")}>
          Live mode
        </button>
        <button type="button" className="hud-btn" onClick={disarm}>
          Disarm live
        </button>
      </div>

      {plat ? (
        <div style={{ padding: "8px 16px 0", fontSize: 12, opacity: 0.55 }}>
          Paper trades {plat.paperTrades}/{plat.minPaperTradesToArmLive}
          {plat.paperHitRate != null ? ` · hit ${(plat.paperHitRate * 100).toFixed(0)}%` : ""}
          {" · "}
          Live placement always needs Sniper approval until you arm after the paper floor.
        </div>
      ) : null}

      <main className="stage">{tab === "liminal" ? <LiminalDesk /> : <SniperDesk />}</main>

      <footer className="foot desk-foot">
        PAIRLOCK · liminal assistant · sniper monitor · built in Louisville, KY
      </footer>
    </div>
  );
}

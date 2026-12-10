"use client";

import ThemeToggle from "./ThemeToggle";
import LiminalDesk from "./LiminalDesk";
import ComboDesk from "./ComboDesk";
import SniperOverlay from "./SniperOverlay";

export default function AppShell() {
  return (
    <div className="shell mobile-shell">
      <div className="grid-bg" />
      <header className="topbar mobile-top">
        <div className="brand">
          <span className="mark" />
          <div>
            <div className="logo">PAIRLOCK</div>
            <div className="tag">Liminal edge · Kalshi sniper desk</div>
          </div>
        </div>
        <div className="top-actions">
          <span className="pulse on hide-sm">PAPER</span>
          <ThemeToggle />
        </div>
      </header>
      <main className="stage">
        <LiminalDesk />
        <ComboDesk />
      </main>
      <SniperOverlay />
      <footer className="foot desk-foot">
        PAIRLOCK · liminal edge · built in Louisville, KY
      </footer>
    </div>
  );
}

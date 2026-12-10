import { KalshiAuth, normalizePem } from "./auth";
import { randomUUID } from "crypto";

export type Env = "demo" | "production";

const BASES: Record<Env, string> = {
  demo: "https://external-api.demo.kalshi.co/trade-api/v2",
  production: "https://external-api.kalshi.com/trade-api/v2",
};

export class KalshiClient {
  private auth: KalshiAuth | null;
  private base: string;
  private env: Env;
  private authError: string | null = null;

  constructor(opts?: { keyId?: string; pem?: string; env?: Env }) {
    this.env = opts?.env ?? ((process.env.KALSHI_ENV as Env) || "demo");
    this.base = BASES[this.env];
    const keyId = (opts?.keyId ?? process.env.KALSHI_KEY_ID)?.trim();
    const pemRaw = opts?.pem ?? process.env.KALSHI_PRIVATE_KEY_PEM;

    if (keyId && pemRaw) {
      try {
        this.auth = new KalshiAuth(keyId, normalizePem(pemRaw));
      } catch (e) {
        this.auth = null;
        this.authError = e instanceof Error ? e.message : String(e);
        console.error("[kalshi] auth init failed:", this.authError);
      }
    } else {
      this.auth = null;
    }
  }

  get hasAuth() {
    return !!this.auth;
  }

  get authInitError() {
    return this.authError;
  }

  private async req<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = `${this.base}${path}`;
    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/json",
    };
    if (this.auth) {
      Object.assign(headers, this.auth.headers(method, `/trade-api/v2${path.split("?")[0]}`));
    }
    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Kalshi ${method} ${path} ${res.status}: ${text.slice(0, 300)}`);
    }
    return res.json() as Promise<T>;
  }

  async getMarkets(params?: { status?: string; limit?: number; series_ticker?: string; cursor?: string }) {
    const q = new URLSearchParams();
    if (params?.status) q.set("status", params.status);
    if (params?.limit) q.set("limit", String(params.limit));
    if (params?.series_ticker) q.set("series_ticker", params.series_ticker);
    if (params?.cursor) q.set("cursor", params.cursor);
    const qs = q.toString();
    return this.req<{ markets: any[]; cursor?: string }>("GET", `/markets${qs ? `?${qs}` : ""}`);
  }

  async getOrderbook(ticker: string) {
    return this.req<{ orderbook?: any; orderbook_fp?: any }>("GET", `/markets/${ticker}/orderbook`);
  }

  async bestYesAsk(ticker: string): Promise<number | null> {
    const data = await this.getOrderbook(ticker);
    const book = data.orderbook_fp ?? data.orderbook ?? data;
    const noLevels: [string, string][] =
      book.no_dollars_fp ?? book.no_dollars ?? book.no ?? [];
    if (!noLevels.length) return null;
    let bestNo = 0;
    for (const [p] of noLevels) {
      const n = Number(p);
      if (n > bestNo) bestNo = n;
    }
    if (bestNo <= 0) return null;
    return Number((1 - bestNo).toFixed(4));
  }

  /** Best YES bid from yes levels (sell price for a long YES). */
  async bestYesBid(ticker: string): Promise<number | null> {
    const data = await this.getOrderbook(ticker);
    const book = data.orderbook_fp ?? data.orderbook ?? data;
    const yesLevels: [string, string][] =
      book.yes_dollars_fp ?? book.yes_dollars ?? book.yes ?? [];
    if (!yesLevels.length) return null;
    let best = 0;
    for (const [p] of yesLevels) {
      const n = Number(p);
      if (n > best) best = n;
    }
    return best > 0 ? Number(best.toFixed(4)) : null;
  }

  async balance() {
    if (!this.auth) return { balance: 0, portfolio_value: 0 };
    return this.req<{ balance: number; portfolio_value?: number }>("GET", "/portfolio/balance");
  }

  async placeLimit(opts: {
    ticker: string;
    side: "yes" | "no" | "bid" | "ask";
    count: string | number;
    price: string;
    client_order_id?: string;
    action?: "buy" | "sell";
  }) {
    if (!this.auth) {
      throw new Error(
        this.authError ??
          "Kalshi keys not configured – set KALSHI_KEY_ID and KALSHI_PRIVATE_KEY_PEM"
      );
    }
    const side = opts.side === "bid" ? "yes" : opts.side === "ask" ? "no" : opts.side;
    return this.req("POST", "/portfolio/orders", {
      ticker: opts.ticker,
      side,
      action: opts.action ?? "buy",
      count: Number(opts.count),
      type: "limit",
      yes_price: side === "yes" ? Math.round(Number(opts.price) * 100) : undefined,
      no_price: side === "no" ? Math.round(Number(opts.price) * 100) : undefined,
      client_order_id: opts.client_order_id ?? randomUUID(),
    });
  }
}

export function getKalshiClient() {
  return new KalshiClient();
}

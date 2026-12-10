import { KalshiAuth } from "./auth";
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

  constructor(opts?: { keyId?: string; pem?: string; env?: Env }) {
    const configuredEnv = opts?.env ?? process.env.KALSHI_ENV ?? "demo";
    if (configuredEnv !== "demo" && configuredEnv !== "production") {
      throw new Error("KALSHI_ENV must be either demo or production.");
    }
    this.env = configuredEnv;
    this.base = BASES[this.env];
    const keyId = opts?.keyId ?? process.env.KALSHI_KEY_ID;
    const pem = opts?.pem ?? process.env.KALSHI_PRIVATE_KEY_PEM;
    this.auth = keyId && pem ? new KalshiAuth(keyId, pem.replace(/\\n/g, "\n")) : null;
  }

  get hasAuth() {
    return !!this.auth;
  }

  get environment(): Env {
    return this.env;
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
      cache: "no-store",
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
    return this.req<{ orderbook?: any; orderbook_fp?: any }>("GET", `/markets/${encodeURIComponent(ticker)}/orderbook`);
  }

  /** Best YES ask = 1 - best NO bid (binary book). */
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

  async balance() {
    if (!this.auth) return { balance: 0, portfolio_value: 0 };
    return this.req<{ balance: number; portfolio_value?: number }>("GET", "/portfolio/balance");
  }

  /**
   * Create an RFQ only. This is not an order, quote acceptance, or execution.
   * The caller must enforce the demo-only release gate before invoking it.
   */
  async createRfq(opts: { marketTicker: string; contractsFp: string }) {
    if (!this.auth) throw new Error("Kalshi API credentials are not configured.");
    const contracts = opts.contractsFp.trim();
    if (!/^\\d+(?:\\.\\d{1,2})?$/.test(contracts) || Number(contracts) <= 0) {
      throw new Error("contracts_fp must be a positive decimal with at most two decimal places.");
    }
    return this.req<{ rfq?: { id?: string }; id?: string }>(
      "POST",
      "/communications/rfqs",
      {
        market_ticker: opts.marketTicker,
        contracts_fp: contracts,
        rest_remainder: false,
        obscure_creator_id: true,
      },
    );
  }

  /** Read quotes only for RFQs created by this authenticated account. */
  async listQuotes(rfqId: string) {
    if (!this.auth) throw new Error("Kalshi API credentials are not configured.");
    const query = new URLSearchParams({
      rfq_id: rfqId,
      rfq_user_filter: "self",
      limit: "100",
    });
    return this.req<{ quotes?: any[]; cursor?: string }>(
      "GET",
      `/communications/quotes?${query.toString()}`,
    );
  }

  async placeLimit(opts: {
    ticker: string;
    side: "yes" | "no" | "bid" | "ask";
    count: string | number;
    price: string;
    client_order_id?: string;
  }) {
    if (process.env.KALSHI_LIVE_TRADING_ENABLED !== "true") {
      throw new Error("Live order submission is disabled. Set KALSHI_LIVE_TRADING_ENABLED=true only after a separate, reviewed live-trading release.");
    }
    if (this.env !== "production") {
      throw new Error("Live order submission requires KALSHI_ENV=production.");
    }
    if (!this.auth) throw new Error("Kalshi keys not configured. Set KALSHI_KEY_ID and KALSHI_PRIVATE_KEY_PEM.");
    const side = opts.side === "bid" ? "yes" : opts.side === "ask" ? "no" : opts.side;
    return this.req("POST", "/portfolio/orders", {
      ticker: opts.ticker,
      side,
      action: "buy",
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

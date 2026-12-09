import crypto from "crypto";

/** Fix common .env.local PEM paste issues (\\n, quotes, CRLF, PKCS#1 header). */
export function normalizePem(raw: string): string {
  let s = raw.trim();
  // strip wrapping quotes from .env
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1);
  }
  // literal backslash-n from single-line env
  s = s.replace(/\\n/g, "\n");
  // Windows CRLF
  s = s.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  // collapse accidental spaces inside base64 lines (keep headers)
  s = s
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join("\n");
  // ensure trailing newline after END line (OpenSSL often wants it)
  if (!s.endsWith("\n")) s += "\n";
  return s;
}

function loadPrivateKey(pem: string): crypto.KeyObject {
  const normalized = normalizePem(pem);
  try {
    return crypto.createPrivateKey(normalized);
  } catch (e1) {
    // Try PKCS#1 RSA header variant if file used RSA PRIVATE KEY
    const alt = normalized
      .replace("BEGIN PRIVATE KEY", "BEGIN RSA PRIVATE KEY")
      .replace("END PRIVATE KEY", "END RSA PRIVATE KEY");
    try {
      return crypto.createPrivateKey(alt);
    } catch {
      const msg = e1 instanceof Error ? e1.message : String(e1);
      throw new Error(
        `Kalshi private key could not be parsed (${msg}). ` +
          "Use the private key PEM from Kalshi (not public key). " +
          "In .env.local either put the whole PEM on one line with \\n between lines, " +
          "or multiline in quotes. Restart npm run dev after edits."
      );
    }
  }
}

export class KalshiAuth {
  private key: crypto.KeyObject;

  constructor(
    private keyId: string,
    privateKeyPem: string
  ) {
    this.key = loadPrivateKey(privateKeyPem);
  }

  sign(method: string, path: string, timestampMs?: string): { timestamp: string; signature: string } {
    const timestamp = timestampMs ?? Date.now().toString();
    const pathOnly = path.split("?")[0];
    const message = `${timestamp}${method.toUpperCase()}${pathOnly}`;

    let signature: Buffer;

    if (this.key.asymmetricKeyType === "ed25519") {
      signature = crypto.sign(null, Buffer.from(message, "utf8"), this.key);
    } else {
      const sign = crypto.createSign("RSA-SHA256");
      sign.update(message);
      sign.end();
      signature = sign.sign({
        key: this.key,
        padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
        saltLength: crypto.constants.RSA_PSS_SALTLEN_DIGEST,
      });
    }

    return { timestamp, signature: signature.toString("base64") };
  }

  headers(method: string, path: string): Record<string, string> {
    const { timestamp, signature } = this.sign(method, path);
    return {
      "KALSHI-ACCESS-KEY": this.keyId,
      "KALSHI-ACCESS-TIMESTAMP": timestamp,
      "KALSHI-ACCESS-SIGNATURE": signature,
      "Content-Type": "application/json",
      Accept: "application/json",
    };
  }
}

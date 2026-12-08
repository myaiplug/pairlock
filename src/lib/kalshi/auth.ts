import crypto from "crypto";

export class KalshiAuth {
  constructor(
    private keyId: string,
    private privateKeyPem: string
  ) {}

  sign(method: string, path: string, timestampMs?: string): { timestamp: string; signature: string } {
    const timestamp = timestampMs ?? Date.now().toString();
    const pathOnly = path.split("?")[0];
    const message = `${timestamp}${method.toUpperCase()}${pathOnly}`;

    const key = crypto.createPrivateKey(this.privateKeyPem);
    let signature: Buffer;

    if (key.asymmetricKeyType === "ed25519") {
      signature = crypto.sign(null, Buffer.from(message, "utf8"), key);
    } else {
      const sign = crypto.createSign("RSA-SHA256");
      sign.update(message);
      sign.end();
      signature = sign.sign({
        key,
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

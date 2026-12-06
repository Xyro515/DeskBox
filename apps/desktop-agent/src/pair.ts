import QRCode from "qrcode";
import { createPairingCode } from "./modules/pairing.js";

function getPairingUrl() {
  const transport = process.env.PHONEBOX_TRANSPORT ?? "usb";
  const configuredUrl = process.env.PHONEBOX_PUBLIC_URL;
  const rawUrl = configuredUrl ?? (transport === "wifi" ? "" : "http://127.0.0.1:8787");
  if (!rawUrl) {
    throw new Error("Set PHONEBOX_PUBLIC_URL to the trusted HTTPS agent URL before generating a Wi-Fi pairing QR.");
  }

  const url = new URL(rawUrl);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("The pairing URL must use HTTP or HTTPS.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("The pairing URL cannot include credentials, a query, or a fragment.");
  }
  if (
    url.protocol === "http:" &&
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname)
  ) {
    throw new Error("Use HTTPS for Wi-Fi pairing. Unencrypted HTTP is allowed only for USB loopback.");
  }
  return url.toString().replace(/\/$/, "");
}

const pairingUrl = getPairingUrl();
const { code, expiresAt } = createPairingCode();
const payload = JSON.stringify({
  type: "phonebox-pair",
  version: 1,
  url: pairingUrl,
  code
});

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ payload, expiresAt }));
} else {
  const qr = await QRCode.toString(payload, { type: "terminal", small: true });
  console.log("Scan this QR from DeskBox > Settings > Scan desktop QR:");
  console.log(qr);
  console.log(`This one-time code expires at ${new Date(expiresAt).toLocaleTimeString()}.`);
  console.log("Keep the QR private; anyone who scans it can pair during that time.");
}

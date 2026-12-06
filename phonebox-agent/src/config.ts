import fs from "node:fs";

export const config = {
  host: process.env.PHONEBOX_HOST ?? "127.0.0.1",
  port: Number(process.env.PHONEBOX_PORT ?? 8787),
  token: process.env.PHONEBOX_TOKEN ?? "",
  transport: process.env.PHONEBOX_TRANSPORT ?? "usb",
  tlsKey: process.env.PHONEBOX_TLS_KEY,
  tlsCert: process.env.PHONEBOX_TLS_CERT,
};

if (!config.token || config.token.length < 24) {
  throw new Error(
    "Set PHONEBOX_TOKEN to a random secret of at least 24 characters.",
  );
}
if (config.transport === "wifi") {
  if (config.host !== "0.0.0.0")
    throw new Error("Wi-Fi mode requires PHONEBOX_HOST=0.0.0.0");
  if (
    !config.tlsKey ||
    !config.tlsCert ||
    !fs.existsSync(config.tlsKey) ||
    !fs.existsSync(config.tlsCert)
  ) {
    throw new Error(
      "Wi-Fi mode requires existing PHONEBOX_TLS_KEY and PHONEBOX_TLS_CERT files.",
    );
  }
}

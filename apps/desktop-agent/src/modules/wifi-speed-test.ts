import { randomBytes } from "node:crypto";
import { request as httpsRequest } from "node:https";
import { performance } from "node:perf_hooks";
import si from "systeminformation";
import type { WifiSpeedTestResult } from "@phonebox/shared";

const speedTestHost = "speed.cloudflare.com";
const downloadBytes = 10_000_000;
const uploadBytes = 2_000_000;
const requestTimeoutMs = 30_000;

type NetworkInterface = {
  iface: string;
  type: string;
  operstate: string;
  ip4: string;
  default: boolean;
};

export function selectWifiInterface(
  interfaces: NetworkInterface[]
): NetworkInterface | undefined {
  const available = interfaces.filter(
    (adapter) =>
      adapter.type === "wireless" &&
      adapter.operstate === "up" &&
      Boolean(adapter.ip4) &&
      adapter.ip4 !== "0.0.0.0"
  );
  return available.find((adapter) => adapter.default) ?? available[0];
}

function measureTransfer({
  localAddress,
  path,
  method,
  body
}: {
  localAddress: string;
  path: string;
  method: "GET" | "POST";
  body?: Buffer;
}): Promise<{ bytes: number; elapsedSeconds: number }> {
  return new Promise((resolve, reject) => {
    const startedAt = performance.now();
    const request = httpsRequest(
      {
        hostname: speedTestHost,
        port: 443,
        path,
        method,
        family: 4,
        localAddress,
        headers: {
          "Accept-Encoding": "identity",
          "Cache-Control": "no-cache",
          ...(body
            ? {
                "Content-Type": "application/octet-stream",
                "Content-Length": String(body.length)
              }
            : {})
        }
      },
      (response) => {
        if (
          !response.statusCode ||
          response.statusCode < 200 ||
          response.statusCode >= 300
        ) {
          response.resume();
          reject(
            new Error(
              `Speed test service returned HTTP ${response.statusCode ?? "unknown"}.`
            )
          );
          return;
        }

        let responseBytes = 0;
        response.on("data", (chunk: Buffer | string) => {
          responseBytes += Buffer.byteLength(chunk);
          if (responseBytes > 16_000_000) {
            response.destroy(
              new Error("Speed test response exceeded the expected size.")
            );
          }
        });
        response.on("error", reject);
        response.on("end", () => {
          const bytes = body?.length ?? responseBytes;
          if (bytes <= 0) {
            reject(new Error("Speed test service returned no data."));
            return;
          }
          resolve({
            bytes,
            elapsedSeconds: Math.max(
              (performance.now() - startedAt) / 1000,
              0.001
            )
          });
        });
      }
    );

    request.setTimeout(requestTimeoutMs, () => {
      request.destroy(
        new Error(
          "Wi-Fi speed test timed out. Check the Wi-Fi connection and try again."
        )
      );
    });
    request.on("error", reject);
    if (body) request.write(body);
    request.end();
  });
}

function toMbps(bytes: number, elapsedSeconds: number): number {
  return Math.round(((bytes * 8) / elapsedSeconds / 1_000_000) * 10) / 10;
}

export async function runWifiSpeedTest(): Promise<WifiSpeedTestResult> {
  const interfaces = await si.networkInterfaces();
  const wifi = selectWifiInterface(interfaces);
  if (!wifi) {
    throw new Error("No active Wi-Fi adapter with an IPv4 address was found.");
  }

  const download = await measureTransfer({
    localAddress: wifi.ip4,
    path: `/__down?bytes=${downloadBytes}`,
    method: "GET"
  });
  const upload = await measureTransfer({
    localAddress: wifi.ip4,
    path: "/__up",
    method: "POST",
    body: randomBytes(uploadBytes)
  });

  return {
    interfaceName: wifi.iface,
    downloadMbps: toMbps(download.bytes, download.elapsedSeconds),
    uploadMbps: toMbps(upload.bytes, upload.elapsedSeconds),
    testedAt: new Date().toISOString()
  };
}

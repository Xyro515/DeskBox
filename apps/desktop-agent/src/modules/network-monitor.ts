import { execFile } from "node:child_process";
import si from "systeminformation";
import type { NetworkMetric } from "@phonebox/shared";

type NetworkInterface = {
  iface: string;
  ifaceName: string;
  default: boolean;
  ip4: string;
  internal: boolean;
  virtual: boolean;
  operstate: string;
  type: string;
  speed: number | null;
};
export type NetworkCounter = {
  interfaceName: string;
  rxBytes: number;
  txBytes: number;
};
type PreviousSample = { rxBytes: number; txBytes: number; sampledAt: number };

const windowsNetworkCounterScript = [
  "$ErrorActionPreference = 'Stop'",
  "$records = @(Get-NetAdapter -Physical | Where-Object { $_.Status -eq 'Up' } | ForEach-Object {",
  "$stats = Get-NetAdapterStatistics -Name $_.Name -ErrorAction Stop",
  "[pscustomobject]@{ interfaceName = $_.Name; rxBytes = [double]$stats.ReceivedBytes; txBytes = [double]$stats.SentBytes }",
  "})",
  "ConvertTo-Json -InputObject $records -Compress"
].join("; ");

let previousSamples = new Map<string, PreviousSample>();
let windowsCountersCache: NetworkCounter[] | null | undefined;
let windowsCountersCacheUntil = 0;
let windowsCountersRequest: Promise<NetworkCounter[] | null> | undefined;

function normalizeInterfaceName(name: string): string {
  return name.replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function isPhysicalAdapter(adapter: NetworkInterface): boolean {
  return (
    adapter.operstate === "up" &&
    !adapter.internal &&
    !adapter.virtual &&
    (adapter.type === "wireless" || adapter.type === "wired") &&
    !/tunnel|vpn|loopback/i.test(`${adapter.iface} ${adapter.ifaceName}`)
  );
}

function parseWindowsNetworkCounters(output: string): NetworkCounter[] {
  const parsed: unknown = JSON.parse(output);
  const records = Array.isArray(parsed) ? parsed : [parsed];
  const counters: NetworkCounter[] = [];
  for (const record of records) {
    if (!record || typeof record !== "object") continue;
    const item = record as Record<string, unknown>;
    if (
      typeof item.interfaceName === "string" &&
      typeof item.rxBytes === "number" &&
      typeof item.txBytes === "number"
    ) {
      counters.push({
        interfaceName: item.interfaceName,
        rxBytes: item.rxBytes,
        txBytes: item.txBytes
      });
    }
  }
  return counters;
}

function readWindowsNetworkCounterOutput(): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        windowsNetworkCounterScript
      ],
      { timeout: 5000, windowsHide: true, maxBuffer: 1024 * 1024 },
      (error, stdout) => (error ? reject(error) : resolve(stdout))
    );
  });
}

async function readWindowsNetworkCounters(): Promise<NetworkCounter[] | null> {
  if (Date.now() < windowsCountersCacheUntil)
    return windowsCountersCache ?? null;
  if (windowsCountersRequest) return windowsCountersRequest;

  windowsCountersRequest = (async () => {
    try {
      windowsCountersCache = parseWindowsNetworkCounters(
        await readWindowsNetworkCounterOutput()
      );
      windowsCountersCacheUntil = Date.now() + 1000;
    } catch (error) {
      console.warn("Unable to read Windows network adapter counters:", error);
      windowsCountersCache = null;
      windowsCountersCacheUntil = Date.now() + 1000;
    } finally {
      windowsCountersRequest = undefined;
    }
    return windowsCountersCache;
  })();
  return windowsCountersRequest;
}

async function readNetworkCounters(
  adapters: NetworkInterface[]
): Promise<NetworkCounter[]> {
  if (process.platform === "win32") {
    const windowsCounters = await readWindowsNetworkCounters();
    if (windowsCounters?.length) {
      const adapterNames = new Set(
        adapters.map((adapter) => normalizeInterfaceName(adapter.iface))
      );
      const matched = windowsCounters.filter((counter) =>
        adapterNames.has(normalizeInterfaceName(counter.interfaceName))
      );
      if (matched.length) return matched;
    }
  }

  const results = await Promise.all(
    adapters.map(async (adapter) => {
      try {
        const stats = await si.networkStats(adapter.iface);
        const sample = stats.find(
          (item) =>
            normalizeInterfaceName(item.iface) ===
            normalizeInterfaceName(adapter.iface)
        );
        return sample
          ? {
              interfaceName: adapter.iface,
              rxBytes: sample.rx_bytes,
              txBytes: sample.tx_bytes
            }
          : null;
      } catch (error) {
        console.warn(
          `Unable to read network counters for ${adapter.iface}:`,
          error
        );
        return null;
      }
    })
  );
  return results.filter((sample): sample is NetworkCounter => sample !== null);
}

export function computeActiveNetworkMetric(
  interfaces: NetworkInterface[],
  counters: NetworkCounter[],
  previous: ReadonlyMap<string, PreviousSample>,
  sampledAt: number
): { metric: NetworkMetric | null; samples: Map<string, PreviousSample> } {
  const adapters = interfaces.filter(isPhysicalAdapter);
  const rates = counters.flatMap((counter) => {
    const adapter = adapters.find(
      (item) =>
        normalizeInterfaceName(item.iface) ===
        normalizeInterfaceName(counter.interfaceName)
    );
    if (!adapter) return [];

    const key = normalizeInterfaceName(adapter.iface);
    const old = previous.get(key);
    const elapsedSeconds = old ? (sampledAt - old.sampledAt) / 1000 : 0;
    const bytesPerSecond = (current: number, before: number | undefined) =>
      elapsedSeconds > 0 && before !== undefined && current >= before
        ? (current - before) / elapsedSeconds
        : 0;
    const rxBytesPerSecond = bytesPerSecond(counter.rxBytes, old?.rxBytes);
    const txBytesPerSecond = bytesPerSecond(counter.txBytes, old?.txBytes);

    return [
      {
        adapter,
        counter,
        key,
        rxBytesPerSecond,
        txBytesPerSecond,
        totalBytesPerSecond: rxBytesPerSecond + txBytesPerSecond
      }
    ];
  });

  const samples = new Map<string, PreviousSample>();
  for (const rate of rates) {
    samples.set(rate.key, {
      rxBytes: rate.counter.rxBytes,
      txBytes: rate.counter.txBytes,
      sampledAt
    });
  }
  const selected = rates.reduce<(typeof rates)[number] | undefined>(
    (best, candidate) => {
      if (!best || candidate.totalBytesPerSecond > best.totalBytesPerSecond)
        return candidate;
      if (
        candidate.totalBytesPerSecond === best.totalBytesPerSecond &&
        candidate.adapter.default &&
        !best.adapter.default
      )
        return candidate;
      return best;
    },
    undefined
  );

  if (!selected) return { metric: null, samples };
  const toMbps = (bytesPerSecond: number) =>
    Math.round(((bytesPerSecond * 8) / 1_000_000) * 10) / 10;
  return {
    metric: {
      interfaceName: selected.adapter.iface,
      downloadMbps: toMbps(selected.rxBytesPerSecond),
      uploadMbps: toMbps(selected.txBytesPerSecond),
      linkSpeedMbps:
        typeof selected.adapter.speed === "number"
          ? selected.adapter.speed
          : null
    },
    samples
  };
}

export async function getActiveNetworkMetric(
  interfaces: NetworkInterface[]
): Promise<NetworkMetric | null> {
  const adapters = interfaces.filter(isPhysicalAdapter);
  if (!adapters.length) {
    previousSamples = new Map();
    return null;
  }

  const counters = await readNetworkCounters(adapters);
  const result = computeActiveNetworkMetric(
    adapters,
    counters,
    previousSamples,
    Date.now()
  );
  previousSamples = result.samples;
  return result.metric;
}

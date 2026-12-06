import { describe, expect, it } from "vitest";
import {
  computeActiveNetworkMetric,
  type NetworkCounter
} from "./network-monitor.js";

const interfaces = [
  {
    iface: "Wi-Fi",
    ifaceName: "Wi-Fi adapter",
    default: true,
    ip4: "192.168.1.25",
    ip4subnet: "",
    ip6: "",
    ip6subnet: "",
    mac: "",
    internal: false,
    virtual: false,
    operstate: "up",
    type: "wireless",
    duplex: "",
    mtu: null,
    speed: 286.5,
    dhcp: true,
    dnsSuffix: "",
    ieee8021xAuth: "",
    ieee8021xState: "",
    carrierChanges: 0
  },
  {
    iface: "Ethernet 2",
    ifaceName: "USB Ethernet adapter",
    default: false,
    ip4: "192.168.1.50",
    ip4subnet: "",
    ip6: "",
    ip6subnet: "",
    mac: "",
    internal: false,
    virtual: false,
    operstate: "up",
    type: "wired",
    duplex: "",
    mtu: null,
    speed: 1000,
    dhcp: true,
    dnsSuffix: "",
    ieee8021xAuth: "",
    ieee8021xState: "",
    carrierChanges: 0
  }
];

describe("active network telemetry", () => {
  it("reports the physical adapter with the highest current throughput", () => {
    const previous = new Map([
      ["wifi", { rxBytes: 1000, txBytes: 2000, sampledAt: 1000 }],
      ["ethernet2", { rxBytes: 1000, txBytes: 2000, sampledAt: 1000 }]
    ]);
    const counters: NetworkCounter[] = [
      { interfaceName: "Wi-Fi", rxBytes: 1100, txBytes: 2100 },
      { interfaceName: "Ethernet 2", rxBytes: 126000, txBytes: 52000 }
    ];

    const result = computeActiveNetworkMetric(
      interfaces,
      counters,
      previous,
      2000
    );

    expect(result.metric).toEqual({
      interfaceName: "Ethernet 2",
      downloadMbps: 1,
      uploadMbps: 0.4,
      linkSpeedMbps: 1000
    });
  });

  it("uses the default physical adapter before a counter baseline exists", () => {
    const counters: NetworkCounter[] = interfaces.map((adapter) => ({
      interfaceName: adapter.iface,
      rxBytes: 1000,
      txBytes: 1000
    }));

    const result = computeActiveNetworkMetric(
      interfaces,
      counters,
      new Map(),
      1000
    );

    expect(result.metric?.interfaceName).toBe("Wi-Fi");
    expect(result.metric?.downloadMbps).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import { selectWifiInterface } from "./wifi-speed-test.js";

describe("Wi-Fi speed-test adapter selection", () => {
  it("uses the default connected Wi-Fi adapter instead of Ethernet", () => {
    const adapters = [
      {
        iface: "Ethernet",
        type: "wired",
        operstate: "up",
        ip4: "192.168.1.50",
        default: true
      },
      {
        iface: "Wi-Fi",
        type: "wireless",
        operstate: "up",
        ip4: "192.168.1.25",
        default: false
      },
      {
        iface: "Wi-Fi 2",
        type: "wireless",
        operstate: "up",
        ip4: "192.168.1.26",
        default: true
      }
    ];

    expect(selectWifiInterface(adapters)?.iface).toBe("Wi-Fi 2");
  });

  it("does not select a disconnected Wi-Fi adapter", () => {
    const adapters = [
      {
        iface: "Wi-Fi",
        type: "wireless",
        operstate: "down",
        ip4: "",
        default: true
      }
    ];

    expect(selectWifiInterface(adapters)).toBeUndefined();
  });
});

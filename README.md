# DeskBox

A starter monorepo for an Android companion dashboard and Windows 11 desktop agent.

## What is included

- React Native / Expo mobile starter with a dark dashboard.
- Node.js + Fastify desktop agent.
- REST endpoints for health, PC metrics, Codex session summaries and allowlisted shortcuts.
- Live throughput for the busiest physical adapter and an on-demand Wi-Fi speed test.
- WebSocket broadcast for live metrics.
- SQLite history storage.
- Performance samples every 1.5 seconds with rolling-median/MAD anomaly detection.
- Wi-Fi mode (LAN HTTPS) and USB mode (ADB reverse to localhost).
- Shared TypeScript contracts.

This is a **starter implementation**, not a production-ready security-reviewed product. The Codex adapter is deliberately conservative: it reports whether the local Codex home directory exists and lists recent session log files by metadata. It does not read credentials or conversation contents. Exact Codex session formats can change, so detailed parsing is left as a separately testable extension.

## Requirements

- Windows 11
- Node.js 20 or newer (use an active LTS release)
- pnpm 9+
- Android Studio + Android SDK
- Android phone with Developer options / USB debugging for USB mode
- Expo Go for initial UI preview; use an Expo development build for native secure storage and production use

## Install

From this folder:

```powershell
corepack enable
pnpm install
pnpm --dir apps/desktop-agent install
pnpm --dir apps/mobile install
```

## Run the Windows agent (USB/local development)

```powershell
corepack pnpm dev:agent
```

The agent listens on `127.0.0.1:8787` by default. You do not need to configure a token: each successful QR pairing creates a random token for that phone, and the desktop stores only its hash.

For USB, connect the phone, enable USB debugging, install Android platform tools, then run:

```powershell
adb reverse tcp:8787 tcp:8787
```

The mobile app's USB mode uses `http://127.0.0.1:8787`.

With the agent running, start the native Windows pairing window:

```powershell
corepack pnpm dev:wpf
```

The first run requires the .NET 10 SDK. The native window starts the local pairing service automatically. Choose USB or Wi-Fi and select **Generate pairing QR**. For Wi-Fi, enter the same trusted HTTPS URL used by the agent. In DeskBox on your phone, open Settings and tap **Scan desktop QR**. Use **Forget paired desktop** in Settings to remove a saved connection before pairing again. Android uses Google ML Kit's optimized code scanner when available, with the in-app camera scanner as a fallback. The desktop QR uses a larger render size, a standard quiet zone, and medium error correction to make on-screen scanning quicker. It expires after two minutes, can only be used once, and disappears automatically after the phone pairs. Generate a new QR if it expires. The terminal command `corepack pnpm --dir apps/desktop-agent pair:mobile` remains available as a fallback.

The local pairing service listens on loopback only. The desktop app prefers Node 20 installed under Herd NVM when available, because the agent's native SQLite dependency must match the Node runtime. Otherwise it uses `node.exe` from `PATH`; set `PHONEBOX_NODE_EXECUTABLE` before launching the app to choose a different runtime. Windows Application Control may block locally built unsigned executables. If that happens, have the native app approved through your administrator's normal process. Do not weaken or disable the Windows protection.

## Wi-Fi mode

Wi-Fi mode requires HTTPS. Create a trusted certificate for your local development network using your preferred local CA tooling, then set:

```powershell
$env:PHONEBOX_TRANSPORT = "wifi"
$env:PHONEBOX_HOST = "0.0.0.0"
$env:PHONEBOX_TLS_KEY = "C:\path\to\phonebox-key.pem"
$env:PHONEBOX_TLS_CERT = "C:\path\to\phonebox-cert.pem"
corepack pnpm dev:agent
```

Find your PC's LAN IP with `ipconfig`. Use the same trusted HTTPS URL in the desktop pairing window. For the terminal fallback, set:

```powershell
$env:PHONEBOX_PUBLIC_URL = "https://YOUR-PC-IP:8787"
corepack pnpm --dir apps/desktop-agent pair:mobile
```

The certificate must be trusted by the phone and valid for the hostname/IP used. Do not disable TLS verification in a real deployment. Manual URL and token entry remain available in Settings for legacy setups.

Allow inbound TCP 8787 in Windows Firewall only on the **Private** network profile. Do not port-forward it on your router and do not expose it to the public internet.

## Run Android app

```powershell
pnpm dev:mobile
```

Open the DeskBox project in Expo Go for UI preview. The starter includes Home, Codex, Widgets, Reports and Settings tabs. For a device build, follow Expo's development-build instructions. In Settings:

- USB: use `http://127.0.0.1:8787` after `adb reverse`.
- Wi-Fi: use your agent's HTTPS LAN URL.
- Scan the desktop pairing QR to enroll this phone, or enter a legacy token manually.

## API

- `GET /api/v1/health`
- `POST /api/v1/pairing/exchange` (one-time pairing code)
- `POST /api/v1/pairing/status` (returns whether a one-time code has been redeemed)
- `GET /api/v1/metrics` (includes live throughput for the busiest physical network adapter)
- `POST /api/v1/speed-test` (on demand; downloads 10 MB and uploads 2 MB to Cloudflare over Wi-Fi)
- `GET /api/v1/codex/summary`
- `GET /api/v1/shortcuts`
- `POST /api/v1/shortcuts/:id` (allowlisted actions only)
- `GET /api/v1/reports` (last 1,000 samples with performance anomalies)

All API routes except health and pairing exchange/status require `Authorization: Bearer <token>`. WebSocket uses the same token in the initial `auth` message.

## Security boundaries

- The agent runs as the logged-in user, never as Administrator.
- The shortcut manager maps fixed IDs to fixed commands; it does not accept executable paths or shell strings from the phone.
- No arbitrary shell / PowerShell endpoint exists.
- Codex credentials are never read.
- Wi-Fi uses HTTPS; USB uses ADB port forwarding to the local loopback listener.
- The pairing QR contains only a two-minute, single-use code. Redeeming it creates a random per-phone bearer token; only its SHA-256 hash is stored on the desktop, while the phone stores the token in Android secure storage. `PHONEBOX_TOKEN` is optional and supported only for backward compatibility.
- The native desktop app polls pairing status with the one-time code and hides the QR after redemption; the status endpoint returns only a boolean and never exposes the paired token.
- Review every shortcut before enabling it. Remove any shortcut you do not need.

## Known limitations

- CPU/memory/disk metrics are basic and platform-dependent.
- GPU temperature and detailed GPU utilization need vendor-specific providers.
- Codex usage quotas are not assumed to be locally available.
- QR pairing uses a short-lived, single-use code; manual URL and token entry remain available for legacy setups.
- The starter UI is dark-only, matching the requested first release.

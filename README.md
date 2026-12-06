# PhoneBox Lite

A starter monorepo for an Android companion dashboard and Windows 11 desktop agent.

## What is included

- React Native / Expo mobile starter with a dark dashboard.
- Node.js + Fastify desktop agent.
- REST endpoints for health, PC metrics, Codex session summaries and allowlisted shortcuts.
- WebSocket broadcast for live metrics.
- SQLite history storage.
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
pnpm dev:agent
```

The agent listens on `127.0.0.1:8787` by default. Set a long random token:

```powershell
$env:PHONEBOX_TOKEN = "replace-with-a-long-random-secret"
$env:PHONEBOX_TRANSPORT = "usb"
pnpm dev:agent
```

For USB, connect the phone, enable USB debugging, install Android platform tools, then run:

```powershell
adb reverse tcp:8787 tcp:8787
```

The mobile app's USB mode uses `http://127.0.0.1:8787`.

## Wi-Fi mode

Wi-Fi mode requires HTTPS. Create a trusted certificate for your local development network using your preferred local CA tooling, then set:

```powershell
$env:PHONEBOX_TRANSPORT = "wifi"
$env:PHONEBOX_HOST = "0.0.0.0"
$env:PHONEBOX_TLS_KEY = "C:\path\to\phonebox-key.pem"
$env:PHONEBOX_TLS_CERT = "C:\path\to\phonebox-cert.pem"
$env:PHONEBOX_TOKEN = "replace-with-a-long-random-secret"
pnpm dev:agent
```

Find your PC's LAN IP with `ipconfig`, then enter `https://YOUR-PC-IP:8787` in the mobile app. The certificate must be trusted by the phone and valid for the hostname/IP used. Do not disable TLS verification in a real deployment. For a polished release, implement QR pairing with a short-lived one-time pairing secret and certificate fingerprint verification; this starter uses a manually provisioned bearer token to keep the trust model explicit.

Allow inbound TCP 8787 in Windows Firewall only on the **Private** network profile. Do not port-forward it on your router and do not expose it to the public internet.

## Run Android app

```powershell
pnpm dev:mobile
```

Open the project in Expo Go for UI preview. The starter includes Home, Codex, Widgets, Reports and Settings tabs. For a device build, follow Expo's development-build instructions. In Settings:
- USB: use `http://127.0.0.1:8787` after `adb reverse`.
- Wi-Fi: use your agent's HTTPS LAN URL.
- Enter the same `PHONEBOX_TOKEN` value configured on Windows.

## API

- `GET /api/v1/health`
- `GET /api/v1/metrics`
- `GET /api/v1/codex/summary`
- `GET /api/v1/shortcuts`
- `POST /api/v1/shortcuts/:id` (allowlisted actions only)
- `GET /api/v1/reports`

All API routes except health require `Authorization: Bearer <token>`. WebSocket uses the same token in the initial `auth` message.

## Security boundaries

- The agent runs as the logged-in user, never as Administrator.
- The shortcut manager maps fixed IDs to fixed commands; it does not accept executable paths or shell strings from the phone.
- No arbitrary shell / PowerShell endpoint exists.
- Codex credentials are never read.
- Wi-Fi uses HTTPS; USB uses ADB port forwarding to the local loopback listener.
- The bearer token is a development bootstrap mechanism. Store it in Android secure storage in a production app, rotate it, and replace manual setup with QR pairing.
- Review every shortcut before enabling it. Remove any shortcut you do not need.

## Known limitations

- CPU/memory/disk metrics are basic and platform-dependent.
- GPU temperature and detailed GPU utilization need vendor-specific providers.
- Codex usage quotas are not assumed to be locally available.
- The sample app uses a simple URL/token setup screen, not QR pairing yet.
- The starter UI is dark-only, matching the requested first release.

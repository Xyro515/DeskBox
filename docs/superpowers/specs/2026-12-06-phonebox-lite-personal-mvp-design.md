---
title: PhoneBox Lite Personal MVP Design
date: 2026-12-06
status: approved
tags:
  - phonebox-lite
  - design
  - personal-mvp
aliases:
  - PhoneBox Lite MVP
---

# PhoneBox Lite Personal MVP Design

## Intent

PhoneBox Lite turns one Android phone into a personal control panel for one Windows 11 laptop. Its two primary jobs are launching trusted desktop shortcuts and showing useful current and historical laptop reports.

The product borrows the general desk-panel concept from the open-source PhoneBox project, but it does not copy that project's architecture or implementation. PhoneBox Lite keeps its existing React Native, Expo, Node.js, Fastify, and SQLite foundation.

## Why

The user wants fast access to frequently used desktop targets without returning to the laptop, plus a clear view of laptop health. The first release should become useful on the user's own devices before it attempts distribution, multi-device support, or broad automation.

## Goals

- Connect one Android phone to one Windows 11 laptop over USB or trusted local Wi-Fi.
- Show live CPU, memory, disk, uptime, and connection information.
- Record laptop metrics in the background and present useful historical charts.
- Organize shortcuts into named sections on the phone.
- Add, edit, remove, reorder, pin, and run trusted shortcuts from the phone.
- Show an explicit success or failure result after every shortcut request.
- Preserve layouts, shortcuts, and report history across restarts.
- Keep all application data local.
- Keep the existing monorepo and core technology choices.

## Non-goals

- Reproducing upstream PhoneBox's full widget catalog or browser editor.
- Free-form drag-and-resize grids in the MVP.
- Multiple phones, multiple computers, accounts, cloud sync, or remote internet access.
- Arbitrary shell commands, PowerShell input, user-supplied scripts, macros, or elevated actions.
- Media controls, OBS, Home Assistant, webhooks, audio mixing, or general automation.
- Windows installer, app-store distribution, automatic updates, or public release hardening in the first MVP.
- PDF export in the first MVP.
- Codex reporting in the first MVP. Existing Codex code remains isolated for a later milestone.

## Anti-goals

- A dashboard that looks complete but records reports only while the phone is open.
- Hidden failures when a shortcut target is missing or cannot launch.
- Storing executable commands, tokens, or credentials in mobile layout data.
- Exposing the Windows agent to the public internet.
- Adding broad customization before shortcuts and reports work reliably.

## Constraints

- Android client: React Native, Expo, Expo Router, and TypeScript.
- Windows agent: Node.js, Fastify, and TypeScript.
- Persistence: SQLite on Windows; SecureStore for mobile secrets; local mobile storage for non-secret preferences.
- Shared request and response contracts live in `packages/shared`.
- The agent runs as the logged-in Windows user, never as Administrator.
- USB remains the preferred first connection. Wi-Fi remains local-network only and requires trusted HTTPS.
- The current directory is not a Git repository. Repository initialization is a prerequisite before implementation history can be preserved.

## Approaches considered

### 1. Phone-first sections — selected

The Android app owns layout editing. The user creates named shortcut sections, adds cards, reorders sections and cards, and pins selected cards to Home.

Tradeoff: this reaches a useful personal MVP quickly and fits the existing Expo app. It provides less spatial freedom than a free-form grid.

### 2. Full widget grid

The phone provides draggable and resizable shortcuts and report widgets.

Tradeoff: this most closely resembles the upstream product concept, but gesture handling, collision rules, responsive layouts, migrations, and accessibility substantially increase scope.

### 3. Desktop browser editor

The Windows agent hosts a layout editor, while the phone acts mainly as a display and control surface.

Tradeoff: desktop editing is precise, but it adds another frontend and moves configuration away from the user's chosen phone-first workflow.

## Product structure

The MVP has four primary tabs.

### Home

Home provides a fast daily overview:

- Laptop connection state and last-seen time.
- Current CPU, memory, disk, and uptime values.
- A compact 24-hour health summary.
- Pinned shortcuts from any shortcut section.
- Clear offline, loading, stale-data, and error states.

Home is a summary, not an editor.

### Shortcuts

Shortcuts contains vertically ordered sections. Each section has a name and an ordered card list. The user can:

- Create, rename, reorder, and delete sections.
- Add, edit, reorder, pin, unpin, and delete shortcut cards.
- Run a shortcut with one tap.
- See pending, successful, and failed execution states.
- Refresh target availability.

The MVP supports these shortcut kinds:

- Application: launch a validated absolute executable path without a shell.
- Folder: open a validated existing directory in Windows Explorer.
- URL: open an `http` or `https` URL in the default browser.
- Built-in action: invoke a small agent-defined allowlist, initially limited to safe non-destructive actions.

The MVP does not accept shell text, PowerShell text, batch files, arbitrary scripts, or elevated commands.

No built-in system action ships initially. The type remains in the contract for later agent-owned actions. Applications, folders, and URLs provide the first complete shortcut set without introducing power or session controls.

### Reports

Reports shows:

- Live CPU, memory, disk, and uptime.
- Time ranges for one hour, 24 hours, seven days, and 30 days.
- Minimum, average, and maximum CPU and memory values.
- Disk usage trend.
- Laptop restarts and monitoring gaps where detectable.
- Last successful sample and current data freshness.
- CSV and JSON export. PDF remains deferred.

Report export uses the currently selected time range and metric filters. Android receives the generated file and opens the native share sheet. Settings also offers an all-history CSV or JSON export. Shortcut definitions, mobile layout, secrets, and connection settings are not part of MVP exports or backups.

Charts must distinguish zero usage from missing data. When the laptop sleeps or the agent stops, reports show a gap rather than inventing samples.

### Settings

Settings contains:

- USB and Wi-Fi connection modes.
- Agent address and personal authentication setup.
- Connection test and diagnostics.
- Metric retention setting.
- Agent and mobile version information.
- Data export and report-history deletion controls.

Deleting report history requires explicit confirmation because it is irreversible.

Retention offers 7, 30, and 90 days, with 30 days selected by default. Increasing retention applies immediately. Shortening retention shows how much older history will become eligible for deletion and requires confirmation before cleanup runs.

## Shortcut model and security boundary

Shortcut definitions are authoritative on the Windows agent. The phone stores display layout and references shortcuts by opaque ID.

Creating or editing a shortcut sends a typed request to an authenticated management endpoint. The agent validates and stores the target. Execution requests contain only the shortcut ID. The agent resolves the stored definition and executes it without a shell.

Validation rules:

- Application targets must be absolute paths to existing executable files.
- Folder targets must be absolute paths to existing directories.
- URLs must use `http` or `https` and pass URL parsing.
- Built-in actions must match an agent-owned allowlist.
- User input never becomes a shell command.
- Arguments are excluded from the MVP to avoid command-line injection and quoting ambiguity.
- Every execution returns a request ID, result state, safe user-facing message, and timestamp.
- Logs must not contain bearer tokens or other secrets.

The REST and WebSocket paths use one authentication service. Timing-safe token comparison applies everywhere. WebSocket authentication must not use ordinary string equality.

## Report collection

The Windows agent collects metrics independently of phone requests.

Proposed defaults, chosen by the designer for a personal MVP:

- Sample current metrics every five seconds for live delivery.
- Aggregate and persist one-minute records.
- Retain minute records for 30 days.
- Calculate chart buckets on the agent for requested time ranges.
- Run retention cleanup once daily and at agent startup.

Disk reporting covers the Windows system volume only in the MVP. The shared model names it explicitly as the system volume so additional fixed volumes can be added later without changing its meaning.

SQLite schema changes use explicit numbered migrations. Report collection begins when the agent starts and continues while no phone is connected. A failed sensor read records a bounded diagnostic event but does not create a false zero sample.

The database stores UTC timestamps. The mobile app renders times using the phone's locale and time zone.

## Connection behavior

### USB

USB uses `adb reverse` to reach a loopback-only agent listener. The app reconnects automatically with bounded exponential backoff. The Settings screen explains when the ADB tunnel is missing.

### Wi-Fi

Wi-Fi uses HTTPS on the trusted local network. The agent must never silently downgrade to HTTP. Manual certificate provisioning and a long personal token are acceptable for the first MVP; QR pairing is deferred.

For the MVP, the user generates a local certificate with a documented local-CA workflow, installs the CA certificate on the Android device, and configures the agent with the certificate and private-key paths. The Windows setup command generates a random token and displays it once for manual entry into the phone. The agent stores configuration under the user's profile with user-only filesystem permissions. Native certificate pinning and automatic provisioning remain later work.

### Live updates

WebSocket provides current metrics, connection health, and shortcut execution results. REST provides initial state, history, editing, exports, and reconnection recovery. If WebSocket fails, the app shows degraded status and uses limited polling until reconnection.

## State ownership

- Windows agent owns shortcut targets, report records, retention, and execution logs.
- Mobile app owns section order, card order, pinned-card choices, and presentation preferences.
- Mobile secrets live only in SecureStore.
- Shared contracts define versioned payloads and error codes.
- Layout records contain shortcut IDs and display metadata, never executable paths or secrets.

If a referenced shortcut is deleted on Windows, its mobile card becomes unavailable and offers removal. It never silently points to another shortcut.

## Error handling

All API errors use stable machine-readable codes plus safe display messages. Expected states include:

- Agent unreachable.
- Authentication failed.
- USB tunnel missing.
- TLS trust failure.
- Shortcut target missing.
- Shortcut launch rejected.
- Metric provider unavailable.
- Historical data unavailable or stale.
- Contract version mismatch.

The mobile app preserves last-known non-secret data for display, clearly labels it stale, and never presents stale values as live.

## Data deletion and privacy

All data remains local unless the user explicitly exports a file. The application has no telemetry or account system.

Report-history deletion removes metric records and aggregates after confirmation. Shortcut deletion removes the server definition and leaves affected mobile cards visibly unavailable until the user removes them.

## Verification

The MVP requires:

- Unit tests for target validation, layout reducers, aggregation, retention, and authentication.
- Fastify API tests for shortcut CRUD, execution rejection, reports, exports, and error codes.
- Database migration and retention tests.
- WebSocket authentication, reconnect, and event tests.
- Mobile component tests for loading, offline, stale, success, and failure states.
- End-to-end checks for USB connection, Wi-Fi HTTPS, shortcut execution, background report collection, restart recovery, and exports.
- Follow-up security scanning with Semgrep, then CodeQL where supported, with consolidated SARIF review.

No source code is considered release-ready only because it compiles. The personal MVP must be exercised on the user's actual Windows 11 laptop and Android phone.

## Delivery milestones

### Milestone 0: Preserve and verify the baseline

- Initialize Git after user approval.
- Install existing dependencies only after user approval.
- Record current build status and known failures.
- Add formatting, type-check, and test commands.
- Establish shared schema validation and database migrations.

### Milestone 1: Reliable laptop reporting

- Move metric collection into a background service.
- Add one-minute persistence, retention, range queries, and aggregates.
- Implement live and historical report APIs.
- Build Reports and Home summary screens with real states.

### Milestone 2: Phone-first shortcut sections

- Implement agent-owned shortcut CRUD and validation.
- Implement mobile sections, ordering, pinning, and persistence.
- Add safe execution and result events.
- Verify applications, folders, URLs, and safe built-in actions.

### Milestone 3: Reliable connection

- Add the mobile WebSocket client and unified authentication.
- Add reconnect, degraded polling, last-seen state, and diagnostics.
- Verify USB first, then local Wi-Fi HTTPS.

### Milestone 4: Personal deployment

- Add a user-level Windows Task Scheduler entry triggered at logon, plus removal and recovery documentation.
- Produce an Android development or release APK for the user's device.
- Document token creation, certificate setup, ADB setup, backup, and restore.
- Run tests and follow-up security scans.

### Later milestones

- Codex session reports.
- QR pairing and token rotation.
- Free-form widget grid.
- More safe built-in controls.
- Windows installer and public-release hardening.

## Builder decisions

The builder may choose charting libraries, component boundaries, exact route names, SQLite query structure, and visual styling details. These choices must preserve the product behavior and security boundaries above.

The builder may tune sampling and aggregation code for measured resource use, but must keep five-second live updates, one-minute persisted resolution, and 30-day default retention unless testing shows a concrete device limitation.

## Home health summary definition

The compact 24-hour Home summary contains average CPU, average memory, current system-volume disk use, current uptime, monitoring-gap duration, and a small CPU/memory trend chart. It does not assign a generic health score. Threshold warnings may identify sustained high CPU, high memory, or low disk space, but the raw values remain visible.

## Designer calls confirmed after builder review

- Ship no built-in system actions initially.
- Export selected report ranges through Android's share sheet; provide separate all-history report export.
- Use a documented local-CA certificate workflow and manual one-time token entry for Wi-Fi.
- Offer 7-, 30-, and 90-day retention with confirmation before destructive shortening.
- Report the Windows system volume only.
- Define Home's 24-hour summary with raw aggregates, gaps, and a small trend chart.
- Start the agent through a user-level Task Scheduler entry at logon.

## Approval gate

The user approved this design on 2026-12-06. Product implementation, dependency installation, Git initialization, and other mutations remain subject to the implementation plan and its explicit approval gates.

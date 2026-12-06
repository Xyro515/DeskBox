# PhoneBox Lite Personal MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a reliable personal Android control panel for one Windows 11 laptop, centered on safe shortcut sections and live plus historical laptop reports.

**Architecture:** Keep the Expo/React Native mobile app, Fastify/Node.js Windows agent, shared TypeScript package, and SQLite. The agent owns metric collection, shortcut targets, execution, and reports; the phone owns section order, pins, and presentation. REST handles state and editing, while one authenticated WebSocket carries live metrics, connection state, and execution results.

**Tech Stack:** TypeScript 5.7, Node.js 20+, Fastify 5, better-sqlite3 11, systeminformation 5, Zod 3, React Native 0.76, Expo 52, Expo Router 4, Zustand 5, AsyncStorage, SecureStore, Vitest, Jest Expo, React Native Testing Library, Prettier.

**Spec:** `docs/superpowers/specs/2026-12-06-phonebox-lite-personal-mvp-design.md`

## Global Constraints

- Target one Android phone and one Windows 11 laptop.
- Keep React Native, Expo, Node.js, Fastify, SQLite, REST, and WebSocket.
- Run the Windows agent as the logged-in user, never as Administrator.
- Keep all data local unless the user explicitly exports a file.
- Prefer USB through `adb reverse`; allow trusted local Wi-Fi only over HTTPS.
- Sample live metrics every five seconds; persist one-minute aggregates; default retention is 30 days.
- Support 7-, 30-, and 90-day retention settings.
- Report the Windows system volume only in the MVP.
- Support application, folder, and HTTP(S) URL shortcuts; exclude shell text, scripts, arguments, elevation, and built-in system actions.
- Store mobile secrets only in SecureStore.
- Never log bearer tokens, certificate private keys, or other secrets.
- Do not install dependencies, initialize Git, or create scheduled tasks without explicit user approval at execution time.

## Review Focus

- A missing or moved shortcut target must return `shortcut_target_missing` without launching anything; covered in Task 7.
- A sleeping or stopped laptop must create a visible report gap, never a false zero sample; covered in Tasks 3 and 8.
- A wrong-length or wrong-value token must fail identically on REST and WebSocket; covered in Task 5.
- A deleted shortcut referenced by mobile layout must remain visibly unavailable and must never bind to another target; covered in Task 9.
- Shortening retention must require confirmation before deleting older history; covered in Tasks 4 and 10.

---

## File Structure

### Shared contracts

- `packages/shared/src/errors.ts`: stable API error envelope and codes.
- `packages/shared/src/metrics.ts`: live metric, report point, summary, range, and retention contracts.
- `packages/shared/src/shortcuts.ts`: shortcut definitions, CRUD payloads, kinds, and execution results.
- `packages/shared/src/live.ts`: discriminated WebSocket client/server event types.
- `packages/shared/src/index.ts`: public re-exports only.

### Windows agent

- `apps/desktop-agent/src/app.ts`: builds a Fastify instance without listening, enabling injected tests.
- `apps/desktop-agent/src/server.ts`: starts and stops the configured production server.
- `apps/desktop-agent/src/security/auth.ts`: timing-safe token validation shared by REST and WebSocket.
- `apps/desktop-agent/src/api/errors.ts`: converts domain failures to stable API envelopes.
- `apps/desktop-agent/src/database/open.ts`: creates the SQLite connection and applies safe pragmas.
- `apps/desktop-agent/src/database/migrations.ts`: numbered schema migrations.
- `apps/desktop-agent/src/metrics/provider.ts`: reads one system metric snapshot.
- `apps/desktop-agent/src/metrics/collector.ts`: five-second sampling and one-minute aggregation.
- `apps/desktop-agent/src/reports/repository.ts`: stores and queries metric aggregates.
- `apps/desktop-agent/src/reports/service.ts`: range bucketing, summaries, retention, and gap handling.
- `apps/desktop-agent/src/reports/routes.ts`: report, summary, export, retention, and deletion endpoints.
- `apps/desktop-agent/src/reports/export.ts`: CSV and JSON serialization.
- `apps/desktop-agent/src/shortcuts/repository.ts`: persisted shortcut definitions.
- `apps/desktop-agent/src/shortcuts/validation.ts`: validates application, folder, and URL targets.
- `apps/desktop-agent/src/shortcuts/executor.ts`: shell-free execution by stored ID.
- `apps/desktop-agent/src/shortcuts/routes.ts`: shortcut CRUD and execution endpoints.
- `apps/desktop-agent/src/live/hub.ts`: authenticated clients and typed event broadcast.
- `apps/desktop-agent/src/live/routes.ts`: `/api/v1/live` WebSocket lifecycle.
- `apps/desktop-agent/src/startup/task-scheduler.ts`: user-level Task Scheduler install/remove commands.

### Mobile app

- `apps/mobile/src/api/client.ts`: authenticated REST client and file download helper.
- `apps/mobile/src/api/live.ts`: authenticated WebSocket client with bounded reconnect.
- `apps/mobile/src/store/connection.ts`: connection state, last-seen time, and diagnostics.
- `apps/mobile/src/store/reports.ts`: live snapshot, range data, stale state, and retention actions.
- `apps/mobile/src/store/shortcuts.ts`: agent definitions plus locally persisted sections and pins.
- `apps/mobile/src/components/MetricCard.tsx`: reusable metric card.
- `apps/mobile/src/components/ReportChart.tsx`: gaps-aware CPU and memory chart.
- `apps/mobile/src/components/ShortcutCard.tsx`: shortcut availability and execution feedback.
- `apps/mobile/src/components/ConnectionBanner.tsx`: loading, online, degraded, stale, and offline states.
- `apps/mobile/app/(tabs)/index.tsx`: Home summary and pinned shortcuts.
- `apps/mobile/app/(tabs)/shortcuts.tsx`: shortcut sections and editing entry points.
- `apps/mobile/app/(tabs)/reports.tsx`: live and historical reports.
- `apps/mobile/app/(tabs)/settings.tsx`: connection, retention, deletion, version, and diagnostics.
- `apps/mobile/app/shortcuts/edit.tsx`: create/edit validated shortcut form.
- `apps/mobile/app/shortcuts/sections.tsx`: create, rename, delete, and reorder sections.

### Tests and operations

- Agent and shared tests live beside modules as `*.test.ts` and run with Vitest.
- Mobile tests live in `apps/mobile/__tests__/` and run with Jest Expo.
- `scripts/install-startup.ps1` and `scripts/remove-startup.ps1` wrap the Task Scheduler module.
- `docs/setup-personal-mvp.md` documents USB, local-CA Wi-Fi, token entry, startup, recovery, backup, and removal.

---

### Task 1: Preserve the baseline and establish testable app construction

**Files:**
- Create: `.gitignore`
- Create: `.prettierrc.json`
- Create: `apps/desktop-agent/src/app.ts`
- Create: `apps/desktop-agent/src/app.test.ts`
- Modify: `package.json`
- Modify: `apps/desktop-agent/package.json`
- Modify: `apps/mobile/package.json`
- Modify: `packages/shared/package.json`
- Modify: `apps/desktop-agent/src/server.ts`
- Modify: `apps/desktop-agent/src/index.ts`

**Interfaces:**
- Consumes: existing config, auth hook, routes, and package layout.
- Produces: `buildApp(options?: AppOptions): Promise<FastifyInstance>` and workspace commands `pnpm format:check`, `pnpm typecheck`, and `pnpm test`.

- [ ] **Step 1: Obtain mutation approval and record the baseline**

Ask for explicit approval to initialize Git and install Prettier, Vitest, Jest Expo, and React Native Testing Library. Then run `git init`, `pnpm install`, `pnpm build:agent`, and `pnpm --dir apps/mobile exec tsc --noEmit`, recording every existing failure before changing source.

- [ ] **Step 2: Write the failing app-factory test**

Create `app.test.ts` with `health_route_is_available_without_auth`, asserting `buildApp()` plus `app.inject({ method: "GET", url: "/api/v1/health" })` returns status `200` and `{ ok: true, name: "PhoneBox Lite Agent" }` without opening a network port.

- [ ] **Step 3: Run the focused test and confirm the red state**

Run: `pnpm --dir apps/desktop-agent vitest run src/app.test.ts`

Expected: FAIL because `buildApp` does not exist.

- [ ] **Step 4: Add the minimal test and formatting harness**

Move Fastify construction and route registration from `server.ts` into `buildApp`. Keep `server.ts` responsible only for calling `buildApp`, listening, and graceful shutdown. Add exact workspace scripts and ignore `node_modules`, `dist`, `.expo`, coverage, `.superpowers`, local databases, certificates, and secret configuration.

- [ ] **Step 5: Verify the baseline harness**

Run: `pnpm format:check`, `pnpm typecheck`, `pnpm test`, and `pnpm build:agent`.

Expected: all exit `0`; the agent test reports `1 passed`.

- [ ] **Step 6: Commit**

```powershell
git add .gitignore .prettierrc.json package.json pnpm-lock.yaml apps packages
git commit -m "chore: establish testable project baseline"
```

### Task 2: Define versioned shared contracts

**Files:**
- Create: `packages/shared/src/errors.ts`
- Create: `packages/shared/src/metrics.ts`
- Create: `packages/shared/src/metrics.test.ts`
- Create: `packages/shared/src/shortcuts.ts`
- Create: `packages/shared/src/shortcuts.test.ts`
- Create: `packages/shared/src/live.ts`
- Modify: `packages/shared/src/index.ts`
- Modify: `packages/shared/package.json`

**Interfaces:**
- Consumes: no application services.
- Produces: `ApiError`, `ApiErrorCode`, `MetricSnapshot`, `ReportPoint`, `ReportSummary`, `ReportRange`, `RetentionDays`, `ShortcutDefinition`, `ShortcutCreateInput`, `ShortcutUpdateInput`, `ShortcutExecutionResult`, `ClientLiveEvent`, and `ServerLiveEvent`.

- [ ] **Step 1: Write failing contract tests**

Add tests named `accepts_all_report_ranges`, `rejects_retention_outside_7_30_90`, `rejects_shortcut_arguments`, `rejects_non_http_url_shortcut`, and `live_events_are_discriminated_by_type`. Assert the exact allowed ranges `1h`, `24h`, `7d`, `30d`; retention values `7`, `30`, `90`; and shortcut kinds `application`, `folder`, `url`.

- [ ] **Step 2: Confirm contract tests fail**

Run: `pnpm --dir packages/shared vitest run`

Expected: FAIL because schemas and types do not exist.

- [ ] **Step 3: Implement schemas and inferred types**

Use Zod schemas as runtime boundaries and infer exported TypeScript types. Set `contractVersion` to literal `1`. Define `ApiError` as `{ error: { code: ApiErrorCode; message: string; requestId?: string } }`.

- [ ] **Step 4: Verify shared contracts**

Run: `pnpm --dir packages/shared vitest run`

Run: `pnpm --dir packages/shared exec tsc --noEmit`

Expected: all contract tests pass and TypeScript exits `0`.

- [ ] **Step 5: Commit**

```powershell
git add packages/shared
git commit -m "feat: define versioned shared contracts"
```

### Task 3: Add SQLite migrations and background metric aggregation

**Files:**
- Create: `apps/desktop-agent/src/database/open.ts`
- Create: `apps/desktop-agent/src/database/migrations.ts`
- Create: `apps/desktop-agent/src/database/migrations.test.ts`
- Create: `apps/desktop-agent/src/metrics/provider.ts`
- Create: `apps/desktop-agent/src/metrics/collector.ts`
- Create: `apps/desktop-agent/src/metrics/collector.test.ts`
- Create: `apps/desktop-agent/src/reports/repository.ts`
- Modify: `apps/desktop-agent/src/database/db.ts`
- Modify: `apps/desktop-agent/src/app.ts`
- Delete: `apps/desktop-agent/src/modules/pc-monitor.ts`

**Interfaces:**
- Consumes: `MetricSnapshot` from Task 2.
- Produces: `openDatabase(path: string): Database`, `runMigrations(db: Database): void`, `MetricsProvider.read(): Promise<MetricSnapshot>`, `MinuteAccumulator.add(snapshot: MetricSnapshot): PersistedMetricMinute | null`, and `MetricCollector.start()/stop()`.

- [ ] **Step 1: Write failing migration and collector tests**

Test `migrations_are_idempotent`, `collector_persists_one_minute_aggregate`, `collector_broadcasts_each_five_second_snapshot`, `provider_failure_creates_no_zero_sample`, and `missing_interval_is_left_as_a_gap`. Use an in-memory database, fake timers, and deterministic snapshots.

- [ ] **Step 2: Confirm the red state**

Run: `pnpm --dir apps/desktop-agent vitest run src/database src/metrics`

Expected: FAIL because the migration and collector modules do not exist.

- [ ] **Step 3: Implement numbered migrations**

Create `schema_migrations`, `metric_minutes`, `shortcuts`, and `shortcut_execution_log`. `metric_minutes` stores UTC minute timestamp, CPU min/average/max, memory min/average/max, latest system-volume disk percent, latest uptime seconds, and sample count. Run migrations in a transaction.

- [ ] **Step 4: Implement the provider and collector**

Move `systeminformation` access into `SystemMetricsProvider`. Inject clock, interval scheduler, repository, and `onSnapshot(snapshot)` callback into `MetricCollector`. Sample every `5000` ms and persist a completed UTC minute only when at least one valid sample exists.

- [ ] **Step 5: Verify persistence and gap behavior**

Run: `pnpm --dir apps/desktop-agent vitest run src/database src/metrics`

Expected: all migration and collector tests pass, including no row for a failed or missing interval.

- [ ] **Step 6: Commit**

```powershell
git add apps/desktop-agent/src/database apps/desktop-agent/src/metrics apps/desktop-agent/src/reports apps/desktop-agent/src/app.ts
git rm apps/desktop-agent/src/modules/pc-monitor.ts
git commit -m "feat: collect laptop metrics in background"
```

### Task 4: Build report queries, summaries, retention, deletion, and export

**Files:**
- Create: `apps/desktop-agent/src/reports/service.ts`
- Create: `apps/desktop-agent/src/reports/service.test.ts`
- Create: `apps/desktop-agent/src/reports/export.ts`
- Create: `apps/desktop-agent/src/reports/export.test.ts`
- Create: `apps/desktop-agent/src/reports/routes.ts`
- Create: `apps/desktop-agent/src/reports/routes.test.ts`
- Modify: `apps/desktop-agent/src/reports/repository.ts`
- Modify: `apps/desktop-agent/src/app.ts`
- Delete: report insertion and legacy query exports from `apps/desktop-agent/src/database/db.ts`

**Interfaces:**
- Consumes: minute records from Task 3 and report contracts from Task 2.
- Produces: `ReportService.getRange(range: ReportRange): ReportResponse`, `setRetention(days: RetentionDays, confirmed: boolean): RetentionResult`, `deleteHistory(confirmation: string): number`, `exportReport(range, format): ExportPayload`, and authenticated `/api/v1/reports/*` routes.

- [ ] **Step 1: Write failing service and route tests**

Cover `one_hour_uses_one_minute_buckets`, `twenty_four_hours_uses_five_minute_buckets`, `seven_days_uses_one_hour_buckets`, `thirty_days_uses_six_hour_buckets`, `summary_exposes_raw_24h_values_and_gap_duration`, `csv_escapes_fields`, `json_export_matches_contract`, `shorter_retention_requires_confirmation`, `cleanup_removes_only_expired_rows`, and `delete_history_requires_delete_report_history_literal`.

- [ ] **Step 2: Confirm the red state**

Run: `pnpm --dir apps/desktop-agent vitest run src/reports`

Expected: FAIL because report service, routes, and export do not exist.

- [ ] **Step 3: Implement report service and repository queries**

Use bucket widths fixed above. Preserve absent buckets as gaps. Calculate summary CPU and memory min/average/max, current system-disk value, current uptime, gap duration, and generated timestamp in UTC.

- [ ] **Step 4: Implement routes and export**

Add:

- `GET /api/v1/reports?range=1h|24h|7d|30d`
- `GET /api/v1/reports/summary?range=24h`
- `GET /api/v1/reports/export?range=<range>&format=csv|json`
- `GET /api/v1/settings/reporting`
- `PUT /api/v1/settings/reporting`
- `DELETE /api/v1/reports` requiring `{ "confirmation": "delete-report-history" }`

- [ ] **Step 5: Verify report behavior**

Run: `pnpm --dir apps/desktop-agent vitest run src/reports`

Run: `pnpm build:agent`

Expected: all report tests pass and the agent build exits `0`.

- [ ] **Step 6: Commit**

```powershell
git add apps/desktop-agent/src/reports apps/desktop-agent/src/app.ts apps/desktop-agent/src/database/db.ts
git commit -m "feat: add historical laptop reports"
```

### Task 5: Unify REST and WebSocket authentication

**Files:**
- Create: `apps/desktop-agent/src/api/errors.ts`
- Create: `apps/desktop-agent/src/live/hub.ts`
- Create: `apps/desktop-agent/src/live/routes.ts`
- Create: `apps/desktop-agent/src/live/routes.test.ts`
- Modify: `apps/desktop-agent/src/security/auth.ts`
- Modify: `apps/desktop-agent/src/security/auth.test.ts`
- Modify: `apps/desktop-agent/src/app.ts`
- Modify: `apps/desktop-agent/src/server.ts`

**Interfaces:**
- Consumes: live-event and error contracts from Task 2; snapshots from Task 3.
- Produces: `validateToken(supplied: string, expected: string): boolean`, `requireToken`, `LiveHub.broadcast(event: ServerLiveEvent): void`, and authenticated `/api/v1/live`.

- [ ] **Step 1: Write failing authentication tests**

Add `rest_rejects_wrong_length_token`, `rest_rejects_wrong_value_token`, `websocket_rejects_wrong_length_token`, `websocket_rejects_wrong_value_token`, `websocket_times_out_without_auth`, and `authenticated_client_receives_metric_event`. Assert stable `unauthorized` errors and WebSocket close code `1008`.

- [ ] **Step 2: Confirm the red state**

Run: `pnpm --dir apps/desktop-agent vitest run src/security src/live`

Expected: the WebSocket equality and unified error tests fail.

- [ ] **Step 3: Implement one timing-safe token validator**

Normalize both values to buffers, compare lengths without calling `timingSafeEqual` on unequal buffers, and use this function in both transports. Keep the health route public; require authentication everywhere else.

- [ ] **Step 4: Implement the typed live hub**

Authenticate within three seconds. Broadcast metric snapshots, connection readiness, and later shortcut results. Remove clients on close and stop intervals during app shutdown.

- [ ] **Step 5: Verify both transports**

Run: `pnpm --dir apps/desktop-agent vitest run src/security src/live`

Run: `pnpm build:agent`

Expected: all authentication and live tests pass; build exits `0`.

- [ ] **Step 6: Commit**

```powershell
git add apps/desktop-agent/src/api apps/desktop-agent/src/security apps/desktop-agent/src/live apps/desktop-agent/src/app.ts apps/desktop-agent/src/server.ts
git commit -m "fix: unify transport authentication"
```

### Task 6: Build mobile REST, live connection, and diagnostics state

**Files:**
- Create: `apps/mobile/src/api/client.ts`
- Create: `apps/mobile/src/api/live.ts`
- Create: `apps/mobile/src/store/connection.ts`
- Create: `apps/mobile/__tests__/api-client.test.ts`
- Create: `apps/mobile/__tests__/live-client.test.ts`
- Create: `apps/mobile/__tests__/connection-store.test.ts`
- Modify: `apps/mobile/src/api.ts`

**Interfaces:**
- Consumes: API errors and live event types from Task 2; `/health` and `/live` behavior from Tasks 1 and 5.
- Produces: `apiRequest<T>(path, options): Promise<T>`, `downloadExport(range, format): Promise<string>`, `LiveClient.connect()/disconnect()`, and `useConnectionStore` with `status`, `lastSeenAt`, `lastError`, and `testConnection()`.

- [ ] **Step 1: Write failing mobile infrastructure tests**

Cover `adds_bearer_header_without_logging_token`, `maps_api_error_code`, `reconnects_with_1_2_4_8_15_second_cap`, `falls_back_to_degraded_after_socket_failure`, `marks_data_stale_after_15_seconds`, and `disconnect_cancels_pending_reconnect`.

- [ ] **Step 2: Confirm the red state**

Run: `pnpm --dir apps/mobile test -- --runInBand __tests__/api-client.test.ts __tests__/live-client.test.ts __tests__/connection-store.test.ts`

Expected: FAIL because the clients and store do not exist.

- [ ] **Step 3: Implement the REST client**

Read URL and token through the existing SecureStore helpers. Parse the stable error envelope. Never include the token in thrown messages or logs. Use Expo FileSystem plus Sharing for exported files only after dependency approval if those modules are not already available.

- [ ] **Step 4: Implement the live client and connection store**

Authenticate immediately after WebSocket open. Use reconnect delays `1, 2, 4, 8, 15` seconds, capped at `15`. Reset after a ready event. Mark current data stale after `15` seconds without a metric event. Cancel timers on explicit disconnect or unmount.

- [ ] **Step 5: Verify mobile connection infrastructure**

Run: `pnpm --dir apps/mobile test -- --runInBand __tests__/api-client.test.ts __tests__/live-client.test.ts __tests__/connection-store.test.ts`

Run: `pnpm --dir apps/mobile exec tsc --noEmit`

Expected: tests pass and TypeScript exits `0`.

- [ ] **Step 6: Commit**

```powershell
git add apps/mobile/src/api apps/mobile/src/store/connection.ts apps/mobile/__tests__ apps/mobile/package.json pnpm-lock.yaml
git commit -m "feat: add resilient mobile connection client"
```

### Task 7: Persist, validate, and execute safe shortcuts

**Files:**
- Create: `apps/desktop-agent/src/shortcuts/repository.ts`
- Create: `apps/desktop-agent/src/shortcuts/validation.ts`
- Create: `apps/desktop-agent/src/shortcuts/validation.test.ts`
- Create: `apps/desktop-agent/src/shortcuts/executor.ts`
- Create: `apps/desktop-agent/src/shortcuts/executor.test.ts`
- Create: `apps/desktop-agent/src/shortcuts/routes.ts`
- Create: `apps/desktop-agent/src/shortcuts/routes.test.ts`
- Modify: `apps/desktop-agent/src/app.ts`
- Modify: `apps/desktop-agent/src/live/hub.ts`
- Delete: `apps/desktop-agent/src/modules/shortcuts.ts`

**Interfaces:**
- Consumes: shortcut contracts from Task 2, migrated `shortcuts` tables from Task 3, and `LiveHub` from Task 5.
- Produces: `ShortcutRepository`, `validateShortcutTarget(input): Promise<ValidatedShortcutTarget>`, `ShortcutExecutor.execute(id): Promise<ShortcutExecutionResult>`, CRUD routes, and `POST /api/v1/shortcuts/:id/execute`.

- [ ] **Step 1: Write failing validation and execution tests**

Cover `accepts_existing_absolute_executable`, `rejects_relative_application_path`, `rejects_application_arguments`, `accepts_existing_folder`, `rejects_missing_folder`, `accepts_http_and_https`, `rejects_file_javascript_and_custom_schemes`, `missing_target_returns_shortcut_target_missing`, `unknown_id_returns_shortcut_not_found`, and `executor_uses_shell_false`.

- [ ] **Step 2: Confirm the red state**

Run: `pnpm --dir apps/desktop-agent vitest run src/shortcuts`

Expected: FAIL because the new repository, validator, executor, and routes do not exist.

- [ ] **Step 3: Implement persisted definitions and validation**

Generate IDs with `crypto.randomUUID()`. Store kind, label, target, created/updated timestamps, and enabled state. Use filesystem checks for application and folder targets. Parse URLs through `URL` and accept only `http:` and `https:`.

- [ ] **Step 4: Implement shell-free execution and results**

Applications use `spawn(executable, [], { shell: false, detached: true, stdio: "ignore" })`. Folders use `explorer.exe` with the stored folder as one argument. URLs use the Windows default URL handler without a command shell. Record result and broadcast a typed execution event.

- [ ] **Step 5: Implement and verify CRUD routes**

Add `GET/POST /api/v1/shortcuts`, `PUT/DELETE /api/v1/shortcuts/:id`, and `POST /api/v1/shortcuts/:id/execute`. Assert invalid inputs return stable errors and deleted IDs never resolve to later records.

Run: `pnpm --dir apps/desktop-agent vitest run src/shortcuts`

Run: `pnpm build:agent`

Expected: all shortcut tests pass and build exits `0`.

- [ ] **Step 6: Commit**

```powershell
git add apps/desktop-agent/src/shortcuts apps/desktop-agent/src/app.ts apps/desktop-agent/src/live
git rm apps/desktop-agent/src/modules/shortcuts.ts
git commit -m "feat: add safe persisted desktop shortcuts"
```

### Task 8: Implement Reports and Home mobile screens

**Files:**
- Create: `apps/mobile/src/store/reports.ts`
- Create: `apps/mobile/src/components/MetricCard.tsx`
- Create: `apps/mobile/src/components/ReportChart.tsx`
- Create: `apps/mobile/src/components/ConnectionBanner.tsx`
- Create: `apps/mobile/__tests__/reports-store.test.ts`
- Create: `apps/mobile/__tests__/reports-screen.test.tsx`
- Create: `apps/mobile/__tests__/home-screen.test.tsx`
- Modify: `apps/mobile/app/(tabs)/reports.tsx`
- Modify: `apps/mobile/app/(tabs)/index.tsx`

**Interfaces:**
- Consumes: mobile client/store from Task 6 and report APIs from Task 4.
- Produces: `useReportsStore` with `loadRange`, `receiveLiveMetric`, `exportRange`, and `refreshSummary`; rendered Home and Reports states.

- [ ] **Step 1: Write failing report-store and screen tests**

Cover `live_metric_updates_current_cards`, `range_change_loads_correct_endpoint`, `gap_renders_as_disconnected_line`, `offline_uses_last_known_values_with_stale_label`, `zero_value_is_not_rendered_as_missing`, `home_shows_24h_raw_summary`, and `export_opens_native_share_sheet`.

- [ ] **Step 2: Confirm the red state**

Run: `pnpm --dir apps/mobile test -- --runInBand __tests__/reports-store.test.ts __tests__/reports-screen.test.tsx __tests__/home-screen.test.tsx`

Expected: FAIL because report state and components do not exist.

- [ ] **Step 3: Implement report state and reusable components**

Subscribe the store to live metric events. Fetch one selected historical range at a time. Preserve `null` gap points. Cache only non-secret last-known values through AsyncStorage and label them stale after the connection store threshold.

- [ ] **Step 4: Implement Reports and Home**

Reports provides live cards, `1h/24h/7d/30d` selectors, CPU and memory charts, disk trend, min/average/max values, gaps, uptime, and export actions. Home provides connection state, current values, the defined 24-hour summary, and a pinned-shortcut region populated in Task 9.

- [ ] **Step 5: Verify report UI behavior**

Run: `pnpm --dir apps/mobile test -- --runInBand __tests__/reports-store.test.ts __tests__/reports-screen.test.tsx __tests__/home-screen.test.tsx`

Run: `pnpm --dir apps/mobile exec tsc --noEmit`

Expected: all report UI tests pass and TypeScript exits `0`.

- [ ] **Step 6: Commit**

```powershell
git add apps/mobile/src/store/reports.ts apps/mobile/src/components apps/mobile/app/'(tabs)' apps/mobile/__tests__
git commit -m "feat: add live and historical laptop reports"
```

### Task 9: Implement phone-first shortcut sections and editor

**Files:**
- Create: `apps/mobile/src/store/shortcuts.ts`
- Create: `apps/mobile/src/components/ShortcutCard.tsx`
- Create: `apps/mobile/app/(tabs)/shortcuts.tsx`
- Create: `apps/mobile/app/shortcuts/edit.tsx`
- Create: `apps/mobile/app/shortcuts/sections.tsx`
- Create: `apps/mobile/__tests__/shortcuts-store.test.ts`
- Create: `apps/mobile/__tests__/shortcuts-screen.test.tsx`
- Create: `apps/mobile/__tests__/shortcut-editor.test.tsx`
- Modify: `apps/mobile/app/(tabs)/_layout.tsx`
- Modify: `apps/mobile/app/(tabs)/index.tsx`
- Delete: `apps/mobile/app/(tabs)/widgets.tsx`

**Interfaces:**
- Consumes: shortcut API and execution events from Task 7; mobile client and connection state from Task 6.
- Produces: `ShortcutSection { id; name; shortcutIds }`, persisted `ShortcutLayout { version: 1; sections; pinnedShortcutIds }`, `useShortcutsStore`, Shortcuts tab, editor screens, and Home pins.

- [ ] **Step 1: Write failing layout and UI tests**

Cover `creates_renames_reorders_and_deletes_sections`, `reorders_cards_inside_section`, `pins_and_unpins_shortcut`, `deleted_agent_shortcut_stays_unavailable`, `unavailable_card_never_rebinds_by_position`, `execution_shows_pending_then_success`, `execution_failure_shows_safe_message`, and `editor_never_offers_arguments_or_script_kind`.

- [ ] **Step 2: Confirm the red state**

Run: `pnpm --dir apps/mobile test -- --runInBand __tests__/shortcuts-store.test.ts __tests__/shortcuts-screen.test.tsx __tests__/shortcut-editor.test.tsx`

Expected: FAIL because the layout store and screens do not exist.

- [ ] **Step 3: Implement versioned local layout state**

Persist only section IDs, names, shortcut IDs, pin IDs, and layout version through AsyncStorage. Merge this layout with agent definitions by ID. Preserve unresolved IDs as unavailable cards until the user removes them.

- [ ] **Step 4: Implement shortcut management screens**

Replace Widgets with Shortcuts. Provide section creation, rename, deletion confirmation, ordered move controls, add/edit forms for application/folder/URL, pinning, and per-card execution feedback. Use accessible move buttons for the MVP instead of drag-and-drop.

- [ ] **Step 5: Integrate Home pins and verify**

Render pinned cards below the Home report summary. Disable unavailable cards. Route execution results by request and shortcut ID so simultaneous actions cannot overwrite each other.

Run: `pnpm --dir apps/mobile test -- --runInBand __tests__/shortcuts-store.test.ts __tests__/shortcuts-screen.test.tsx __tests__/shortcut-editor.test.tsx __tests__/home-screen.test.tsx`

Run: `pnpm --dir apps/mobile exec tsc --noEmit`

Expected: all shortcut and Home tests pass; TypeScript exits `0`.

- [ ] **Step 6: Commit**

```powershell
git add apps/mobile/src/store/shortcuts.ts apps/mobile/src/components/ShortcutCard.tsx apps/mobile/app apps/mobile/__tests__
git rm apps/mobile/app/'(tabs)'/widgets.tsx
git commit -m "feat: add phone-first shortcut sections"
```

### Task 10: Complete Settings, retention, deletion, and connection diagnostics

**Files:**
- Create: `apps/mobile/__tests__/settings-screen.test.tsx`
- Modify: `apps/mobile/app/(tabs)/settings.tsx`
- Modify: `apps/mobile/src/store/reports.ts`
- Modify: `apps/mobile/src/store/connection.ts`
- Modify: `apps/desktop-agent/src/app.ts`
- Modify: `apps/desktop-agent/src/config.ts`

**Interfaces:**
- Consumes: retention/report routes from Task 4 and connection client from Task 6.
- Produces: settings UI for USB/Wi-Fi, connection test, retention, deletion, version, and safe diagnostics.

- [ ] **Step 1: Write failing Settings tests**

Cover `usb_defaults_to_loopback_url`, `wifi_requires_https_url`, `connection_test_reports_auth_failure_without_token`, `retention_offers_only_7_30_90`, `shortening_retention_requires_confirmation`, `cancel_preserves_history`, and `delete_history_sends_exact_confirmation_literal`.

- [ ] **Step 2: Confirm the red state**

Run: `pnpm --dir apps/mobile test -- --runInBand __tests__/settings-screen.test.tsx`

Expected: FAIL because Settings lacks these behaviors.

- [ ] **Step 3: Implement connection and diagnostics settings**

Keep URL and token in SecureStore. Reject non-HTTPS Wi-Fi URLs before saving. Show agent version, app version, last successful connection, last error code, and USB tunnel guidance without showing secrets.

- [ ] **Step 4: Implement retention and deletion controls**

Load current retention from the agent. Require a confirmation dialog before sending a shorter value. Require a separate destructive confirmation before sending `delete-report-history`. Refresh report state after success.

- [ ] **Step 5: Verify Settings behavior**

Run: `pnpm --dir apps/mobile test -- --runInBand __tests__/settings-screen.test.tsx`

Run: `pnpm --dir apps/mobile exec tsc --noEmit`

Expected: Settings tests pass and TypeScript exits `0`.

- [ ] **Step 6: Commit**

```powershell
git add apps/mobile/app/'(tabs)'/settings.tsx apps/mobile/src/store apps/mobile/__tests__/settings-screen.test.tsx apps/desktop-agent/src/app.ts apps/desktop-agent/src/config.ts
git commit -m "feat: complete personal connection settings"
```

### Task 11: Add user-level startup and personal deployment documentation

**Files:**
- Create: `apps/desktop-agent/src/startup/task-scheduler.ts`
- Create: `apps/desktop-agent/src/startup/task-scheduler.test.ts`
- Create: `scripts/install-startup.ps1`
- Create: `scripts/remove-startup.ps1`
- Create: `docs/setup-personal-mvp.md`
- Modify: `README.md`
- Modify: `package.json`

**Interfaces:**
- Consumes: built agent command and config rules from prior tasks.
- Produces: `buildInstallCommand(agentPath, configPath): ScheduledTaskSpec`, reversible startup scripts, and complete personal setup instructions.

- [ ] **Step 1: Write failing startup tests**

Cover `task_runs_as_current_user_without_highest_privileges`, `task_triggers_at_logon`, `paths_with_spaces_are_quoted`, `install_is_idempotent`, and `remove_targets_only_phonebox_lite_task`.

- [ ] **Step 2: Confirm the red state**

Run: `pnpm --dir apps/desktop-agent vitest run src/startup`

Expected: FAIL because startup support does not exist.

- [ ] **Step 3: Implement reversible Task Scheduler support**

Use the exact task name `PhoneBox Lite Agent`. Do not request elevation or highest privileges. Resolve and validate absolute agent and config paths before producing the PowerShell registration command. Never delete unrelated tasks.

- [ ] **Step 4: Write setup and recovery documentation**

Document Node/pnpm requirements, token generation, USB `adb reverse`, local-CA generation and Android trust installation, Wi-Fi HTTPS, firewall Private profile only, startup install/removal, database location, report export, backup, restore, logs, and recovery. State that the agent must not be port-forwarded or exposed publicly.

- [ ] **Step 5: Verify scripts without installing the task**

Run the unit tests, `PSScriptAnalyzer` if already installed, and both scripts in a documented `-WhatIf` mode. Do not create a scheduled task until the user explicitly approves the external state change.

Expected: tests pass; `-WhatIf` prints only the `PhoneBox Lite Agent` target and exits `0`.

- [ ] **Step 6: Commit**

```powershell
git add apps/desktop-agent/src/startup scripts docs/setup-personal-mvp.md README.md package.json
git commit -m "docs: add personal startup and setup workflow"
```

### Task 12: Run integrated verification and authorized security scans

**Files:**
- Create: `tests/personal-mvp-checklist.md`
- Create: `docs/security-review-personal-mvp.md`
- Modify: only files required by verified findings, after explicit approval for each security fix batch.

**Interfaces:**
- Consumes: the complete MVP from Tasks 1–11.
- Produces: reproducible verification evidence, security findings with required severity/evidence/remediation/status fields, and an actual-device checklist.

- [ ] **Step 1: Run all automated verification**

Run: `pnpm format:check`, `pnpm typecheck`, `pnpm test`, and `pnpm build:agent`.

Expected: every command exits `0` with no failed tests.

- [ ] **Step 2: Exercise integrated agent flows in an isolated profile**

Use a temporary database, port, token, and test targets. Verify health, authentication, one-minute report persistence, all ranges, gaps, CSV/JSON export, shortcut CRUD, missing-target rejection, execution result events, retention confirmation, and history deletion confirmation.

- [ ] **Step 3: Build and test the Android app**

Run the Expo TypeScript check, Jest suite, Android lint, and debug APK build. Install only on the user's authorized Android device. Verify USB, then trusted Wi-Fi, reconnection, stale display, exports, sections, pins, and safe launch results.

- [ ] **Step 4: Run the authorized static-analysis workflow**

Use the Trail of Bits Semgrep skill for the initial scan, CodeQL for deeper supported JavaScript/TypeScript data flow, and SARIF parsing to consolidate results. Do not upload code or reports. Verify every potential finding before reporting it, and request approval before modifying source for fixes.

- [ ] **Step 5: Record limitations and evidence**

In `tests/personal-mvp-checklist.md`, record command, timestamp, environment, result, and any device-specific limitation. In the security report, include title, severity, file and line, explanation, evidence, impact, remediation, and verification status for every finding.

- [ ] **Step 6: Commit verified documentation**

```powershell
git add tests/personal-mvp-checklist.md docs/security-review-personal-mvp.md
git commit -m "test: verify personal MVP release candidate"
```

---

## Self-review result

- Spec coverage: all goals, exclusions, security boundaries, report defaults, connection modes, state ownership, error states, deletion behavior, verification, and deployment requirements map to Tasks 1–12.
- Step scan: each task has a red test, focused implementation, verification command, and commit boundary. Dependency installation, Git initialization, scheduled-task creation, device installation, and security fixes retain their required approval gates.
- Type consistency: shared names originate in Task 2; agent and mobile tasks consume those names without aliases.
- Review focus: all five listed failure modes have explicit tests in their owning tasks.
- Proportion: the plan specifies interfaces, tests, exact values, and routes without transcribing implementation bodies.

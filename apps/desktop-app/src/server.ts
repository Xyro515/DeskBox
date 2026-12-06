import { spawn } from "node:child_process";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";

type PairingOptions = {
  transport: "usb" | "wifi";
  publicUrl?: string;
};

type PairingResult = {
  payload: string;
  expiresAt: number;
};

type ActivePairing = {
  url: string;
  code: string;
  expiresAt: number;
};

const host = "127.0.0.1";
const port = 8788;
const origin = `http://${host}:${port}`;
const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webDir = path.join(appDir, "src");
const agentDir = path.resolve(appDir, "..", "desktop-agent");
const securityHeaders = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
};
let activePairing: ActivePairing | null = null;

class HttpError extends Error {
  constructor(readonly statusCode: number, message: string) {
    super(message);
  }
}

function sendJson(response: ServerResponse, statusCode: number, value: unknown) {
  response.writeHead(statusCode, {
    ...securityHeaders,
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8"
  });
  response.end(JSON.stringify(value));
}

function isSameOrigin(request: IncomingMessage) {
  return request.headers.host === `${host}:${port}` &&
    (request.headers.origin === undefined || request.headers.origin === origin);
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  if (request.headers["content-type"]?.split(";")[0] !== "application/json") {
    throw new HttpError(415, "Send pairing settings as JSON.");
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += buffer.length;
    if (length > 4096) throw new HttpError(413, "Pairing request is too large.");
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new HttpError(400, "Pairing request contains invalid JSON.");
  }
}

function parsePairingOptions(value: unknown): PairingOptions {
  if (typeof value !== "object" || value === null || !("transport" in value)) {
    throw new HttpError(400, "Select USB or Wi-Fi before generating a QR code.");
  }
  if (value.transport === "usb") return { transport: "usb" };
  if (value.transport === "wifi" && "publicUrl" in value && typeof value.publicUrl === "string") {
    return { transport: "wifi", publicUrl: value.publicUrl };
  }
  throw new HttpError(400, "Enter a valid HTTPS agent URL for Wi-Fi pairing.");
}

function parsePairingResult(stdout: string): PairingResult {
  let value: unknown;
  try {
    value = JSON.parse(stdout) as unknown;
  } catch {
    throw new Error("The pairing command returned invalid data.");
  }
  if (
    typeof value !== "object" ||
    value === null ||
    !("payload" in value) ||
    typeof value.payload !== "string" ||
    !("expiresAt" in value) ||
    typeof value.expiresAt !== "number"
  ) {
    throw new Error("The pairing command returned an incomplete result.");
  }
  return { payload: value.payload, expiresAt: value.expiresAt };
}

function parsePairingPayload(payload: string): Omit<ActivePairing, "expiresAt"> {
  let value: unknown;
  try {
    value = JSON.parse(payload) as unknown;
  } catch {
    throw new Error("The pairing command returned invalid QR data.");
  }
  if (
    typeof value !== "object" ||
    value === null ||
    !("type" in value) ||
    value.type !== "phonebox-pair" ||
    !("version" in value) ||
    value.version !== 1 ||
    !("url" in value) ||
    typeof value.url !== "string" ||
    !("code" in value) ||
    typeof value.code !== "string" ||
    !/^[a-f0-9]{32}$/i.test(value.code)
  ) {
    throw new Error("The pairing command returned invalid QR data.");
  }
  return { url: value.url, code: value.code };
}

function runPairingCommand(options: PairingOptions): Promise<PairingResult> {
  const tsxCli = path.join(agentDir, "node_modules", "tsx", "dist", "cli.mjs");
  const pairScript = path.join(agentDir, "src", "pair.ts");
  const env: NodeJS.ProcessEnv = { ...process.env, PHONEBOX_TRANSPORT: options.transport };
  delete env.PHONEBOX_TOKEN;
  delete env.PHONEBOX_TLS_KEY;
  delete env.PHONEBOX_TLS_CERT;
  if (options.transport === "wifi") {
    env.PHONEBOX_PUBLIC_URL = options.publicUrl;
  } else {
    delete env.PHONEBOX_PUBLIC_URL;
  }

  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [tsxCli, pairScript, "--json"], {
      cwd: agentDir,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", chunk => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
    child.once("error", error => reject(new Error(`Unable to start the pairing command: ${error.message}`)));
    child.once("close", code => {
      if (code !== 0) {
        reject(new Error(stderr.trim() || `Pairing command exited with code ${code ?? "unknown"}.`));
        return;
      }
      try {
        resolve(parsePairingResult(stdout));
      } catch (error) {
        reject(error);
      }
    });
  });
}

async function handleRequest(request: IncomingMessage, response: ServerResponse) {
  if (!isSameOrigin(request)) {
    sendJson(response, 403, { error: "This local pairing page only accepts same-origin requests." });
    return;
  }

  const pathname = new URL(request.url ?? "/", origin).pathname;
  if (request.method === "GET" && pathname === "/api/pairing/status") {
    if (!activePairing || activePairing.expiresAt <= Date.now()) {
      activePairing = null;
      sendJson(response, 200, { paired: false });
      return;
    }

    const statusResponse = await fetch(`${activePairing.url}/api/v1/pairing/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: activePairing.code }),
      signal: AbortSignal.timeout(3000)
    });
    if (!statusResponse.ok) {
      throw new HttpError(502, "The desktop agent could not confirm the pairing status.");
    }
    const status: unknown = await statusResponse.json();
    if (typeof status !== "object" || status === null || !("paired" in status) || typeof status.paired !== "boolean") {
      throw new Error("The desktop agent returned an invalid pairing status.");
    }
    sendJson(response, 200, { paired: status.paired });
    return;
  }

  if (request.method === "GET") {
    const assets: Record<string, { file: string; contentType: string }> = {
      "/": { file: "index.html", contentType: "text/html; charset=utf-8" },
      "/index.html": { file: "index.html", contentType: "text/html; charset=utf-8" },
      "/renderer.js": { file: "renderer.js", contentType: "text/javascript; charset=utf-8" },
      "/styles.css": { file: "styles.css", contentType: "text/css; charset=utf-8" }
    };
    const asset = assets[pathname];
    if (!asset) {
      response.writeHead(404, securityHeaders);
      response.end("Not found");
      return;
    }
    const contents = await readFile(path.join(webDir, asset.file));
    response.writeHead(200, {
      ...securityHeaders,
      "Cache-Control": "no-store",
      "Content-Type": asset.contentType
    });
    response.end(contents);
    return;
  }

  if (request.method === "POST" && pathname === "/api/pairing") {
    const options = parsePairingOptions(await readJsonBody(request));
    const pairing = await runPairingCommand(options);
    const active = parsePairingPayload(pairing.payload);
    const qrDataUrl = await QRCode.toDataURL(pairing.payload, {
      width: 512,
      margin: 4,
      errorCorrectionLevel: "M"
    });
    activePairing = { ...active, expiresAt: pairing.expiresAt };
    sendJson(response, 200, { qrDataUrl, expiresAt: pairing.expiresAt });
    return;
  }

  sendJson(response, 404, { error: "Not found." });
}

function openBrowser(url: string) {
  const browser = spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], {
    detached: true,
    stdio: "ignore",
    windowsHide: true
  });
  browser.once("error", error => {
    console.error(`Unable to open the browser: ${error.message}`);
    console.log(`Open this address manually: ${url}`);
  });
  browser.unref();
}

const server = createServer((request, response) => {
  void handleRequest(request, response).catch(error => {
    const statusCode = error instanceof HttpError ? error.statusCode : 500;
    const message = error instanceof Error ? error.message : "Unexpected desktop QR error.";
    console.error(`Desktop QR request failed: ${message}`);
    if (!response.headersSent) sendJson(response, statusCode, { error: message });
    else response.destroy();
  });
});

server.once("error", error => {
  console.error(`Unable to start the local pairing page: ${error.message}`);
  process.exitCode = 1;
});

server.listen(port, host, () => {
  const url = `${origin}/`;
  console.log(`DeskBox desktop pairing is available at ${url}`);
  if (process.env.PHONEBOX_DESKTOP_NO_BROWSER !== "1") openBrowser(url);
});

const transport = document.getElementById("transport");
const wifiFields = document.getElementById("wifi-fields");
const publicUrl = document.getElementById("public-url");
const generate = document.getElementById("generate");
const regenerate = document.getElementById("regenerate");
const error = document.getElementById("error");
const result = document.getElementById("result");
const qr = document.getElementById("qr");
const expiry = document.getElementById("expiry");

let expiresAt = 0;
let expiryTimer;

function updateTransport() {
  wifiFields.hidden = transport.value !== "wifi";
}

function showError(message) {
  error.textContent = message;
  error.hidden = false;
  result.hidden = true;
}

async function createQr() {
  error.hidden = true;
  generate.disabled = true;
  generate.textContent = "Generating...";
  try {
    const options = transport.value === "wifi"
      ? { transport: "wifi", publicUrl: publicUrl.value.trim() }
      : { transport: "usb" };
    const response = await fetch("/api/pairing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options)
    });
    const pairing = await response.json();
    if (!response.ok) {
      throw new Error(typeof pairing.error === "string" ? pairing.error : `Request failed (${response.status}).`);
    }
    if (typeof pairing.qrDataUrl !== "string" || typeof pairing.expiresAt !== "number") {
      throw new Error("The desktop app returned an invalid QR response.");
    }
    qr.src = pairing.qrDataUrl;
    expiresAt = pairing.expiresAt;
    result.hidden = false;
    updateExpiry();
    clearInterval(expiryTimer);
    expiryTimer = setInterval(updateExpiry, 1000);
  } catch (cause) {
    showError(cause instanceof Error ? cause.message : "Could not generate the pairing QR.");
  } finally {
    generate.disabled = false;
    generate.textContent = "Generate pairing QR";
  }
}

function updateExpiry() {
  const seconds = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
  if (seconds === 0) {
    expiry.textContent = "QR expired";
    qr.removeAttribute("src");
    clearInterval(expiryTimer);
    return;
  }
  const minutes = Math.floor(seconds / 60);
  expiry.textContent = `Expires in ${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

transport.addEventListener("change", updateTransport);
generate.addEventListener("click", createQr);
regenerate.addEventListener("click", createQr);
updateTransport();

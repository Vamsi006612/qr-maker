const modes = {
  url: {
    label: "Website URL",
    hint: "Open a link",
    icon: "↗",
    fields: [{ name: "url", label: "Website URL", type: "text", placeholder: "example.com or https://example.com", required: true }],
    build: v => normalizeUrl(v.url)
  },
  text: {
    label: "Plain text",
    hint: "Notes or IDs",
    icon: "T",
    fields: [{ name: "text", label: "Text", type: "textarea", placeholder: "Write your text here.", required: true }],
    build: v => v.text.trim()
  },
  email: {
    label: "Email",
    hint: "Address + subject",
    icon: "@",
    fields: [
      { name: "email", label: "Email address", type: "email", placeholder: "hello@example.com", required: true },
      { name: "subject", label: "Subject", type: "text", placeholder: "Quick question" },
      { name: "body", label: "Body", type: "textarea", placeholder: "Optional email body" }
    ],
    build: v => {
      const params = new URLSearchParams();
      if (v.subject.trim()) params.set("subject", v.subject.trim());
      if (v.body.trim()) params.set("body", v.body.trim());
      return `mailto:${v.email.trim()}${params.toString() ? `?${params}` : ""}`;
    }
  },
  phone: {
    label: "Phone number",
    hint: "Tap to call",
    icon: "☎",
    fields: [{ name: "phone", label: "Phone number", type: "tel", placeholder: "+91 98765 43210", required: true }],
    build: v => `tel:${v.phone.replace(/\s/g, "")}`
  },
  sms: {
    label: "SMS",
    hint: "Number + text",
    icon: "✉",
    fields: [
      { name: "phone", label: "Phone number", type: "tel", placeholder: "+91 98765 43210", required: true },
      { name: "message", label: "Message", type: "textarea", placeholder: "Optional prefilled message" }
    ],
    build: v => `sms:${v.phone.replace(/\s/g, "")}${v.message.trim() ? `?body=${encodeURIComponent(v.message.trim())}` : ""}`
  },
  wifi: {
    label: "WiFi login",
    hint: "Network access",
    icon: "⌁",
    fields: [
      { name: "ssid", label: "Network name", type: "text", placeholder: "Cafe WiFi", required: true },
      { name: "password", label: "Password", type: "text", placeholder: "Optional password" },
      { name: "security", label: "Security", type: "select", options: ["WPA", "WEP", "nopass"] },
      { name: "hidden", label: "Hidden network", type: "select", options: ["false", "true"] }
    ],
    build: v => `WIFI:T:${v.security};S:${escapeWifi(v.ssid)};P:${escapeWifi(v.password)};H:${v.hidden};;`
  },
  upi: {
    label: "UPI payment",
    hint: "India payments",
    icon: "₹",
    fields: [
      { name: "pa", label: "UPI ID", type: "text", placeholder: "name@bank", required: true },
      { name: "pn", label: "Payee name", type: "text", placeholder: "Business or person name" },
      { name: "am", label: "Amount", type: "number", placeholder: "499" },
      { name: "tn", label: "Note", type: "text", placeholder: "Invoice or order note" }
    ],
    build: v => {
      const params = new URLSearchParams({ pa: v.pa.trim(), cu: "INR" });
      if (v.pn.trim()) params.set("pn", v.pn.trim());
      if (v.am.trim()) params.set("am", v.am.trim());
      if (v.tn.trim()) params.set("tn", v.tn.trim());
      return `upi://pay?${params}`;
    }
  },
  whatsapp: {
    label: "WhatsApp",
    hint: "Open a chat",
    icon: "☏",
    fields: [
      { name: "phone", label: "Phone with country code", type: "tel", placeholder: "919876543210", required: true },
      { name: "text", label: "Message", type: "textarea", placeholder: "Optional prefilled message" }
    ],
    build: v => `https://wa.me/${v.phone.replace(/\D/g, "")}${v.text.trim() ? `?text=${encodeURIComponent(v.text.trim())}` : ""}`
  }
};

const app = document.querySelector(".app");
const modeList = document.querySelector("#modeList");
const form = document.querySelector("#qrForm");
const activeMode = document.querySelector("#activeMode");
const qrColor = document.querySelector("#qrColor");
const bgColor = document.querySelector("#bgColor");
const canvas = document.querySelector("#qrCanvas");
const emptyState = document.querySelector("#emptyState");
const payloadEl = document.querySelector("#payload");
const statusEl = document.querySelector("#status");
const downloadBtn = document.querySelector("#downloadBtn");
const copyBtn = document.querySelector("#copyBtn");
const toast = document.querySelector("#toast");
const settingsBtn = document.querySelector("#settingsBtn");
const settingsPanel = document.querySelector("#settingsPanel");

let currentMode = "url";
let qrSize = "normal";
let lastPayload = "";
let qr;

function renderModes() {
  modeList.innerHTML = Object.entries(modes).map(([key, mode]) => `
    <button class="mode-btn ${key === currentMode ? "active" : ""}" data-mode="${key}" type="button">
      <span class="mode-icon">${mode.icon}</span>
      <span><strong>${mode.label}</strong><span>${mode.hint}</span></span>
    </button>
  `).join("");
}

function renderForm() {
  const mode = modes[currentMode];
  activeMode.textContent = mode.label;
  form.innerHTML = mode.fields.map(field => {
    const required = field.required ? "required" : "";
    if (field.type === "textarea") {
      return `<div class="field"><label for="${field.name}">${field.label}</label><textarea id="${field.name}" name="${field.name}" placeholder="${field.placeholder}" ${required}></textarea></div>`;
    }
    if (field.type === "select") {
      return `<div class="field"><label for="${field.name}">${field.label}</label><select id="${field.name}" name="${field.name}">${field.options.map(x => `<option value="${x}">${x}</option>`).join("")}</select></div>`;
    }
    return `<div class="field"><label for="${field.name}">${field.label}</label><input class="input" id="${field.name}" name="${field.name}" type="${field.type}" placeholder="${field.placeholder}" ${required}></div>`;
  }).join("");
}

function getValues() {
  return Object.fromEntries(new FormData(form).entries());
}

function normalizeUrl(value) {
  const clean = value.trim();
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(clean) ? clean : `https://${clean}`;
}

function escapeWifi(value) {
  return value.replace(/([\\;,":])/g, "\\$1");
}

function generateQr() {
  if (!form.reportValidity()) return;
  const payload = modes[currentMode].build(getValues());
  if (!payload.trim()) return showToast("Add something to encode first.");

  lastPayload = payload;
  qr = qr || new QRious({ element: canvas, level: "H" });
  qr.set({
    value: payload,
    size: qrSize === "large" ? 420 : 300,
    foreground: qrColor.value,
    background: bgColor.value,
    padding: 18
  });

  canvas.hidden = false;
  emptyState.hidden = true;
  payloadEl.textContent = payload;
  statusEl.textContent = "Ready";
  downloadBtn.disabled = false;
  copyBtn.disabled = false;
  document.documentElement.style.setProperty("--qr-bg", bgColor.value);
}

function clearAll() {
  form.reset();
  lastPayload = "";
  canvas.hidden = true;
  emptyState.hidden = false;
  payloadEl.textContent = "No payload generated yet.";
  statusEl.textContent = "Waiting";
  downloadBtn.disabled = true;
  copyBtn.disabled = true;
}

function downloadQr() {
  if (!lastPayload) return;
  const link = document.createElement("a");
  link.download = `radium-qr-${modes[currentMode].label.toLowerCase().replace(/\s+/g, "-")}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
  showToast("PNG downloaded.");
}

async function copyData() {
  if (!lastPayload) return;
  await navigator.clipboard.writeText(lastPayload);
  showToast("QR data copied.");
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 1800);
}

modeList.addEventListener("click", event => {
  const button = event.target.closest("[data-mode]");
  if (!button) return;
  currentMode = button.dataset.mode;
  renderModes();
  renderForm();
  clearAll();
});

document.querySelectorAll(".size-btn").forEach(button => {
  button.addEventListener("click", () => {
    qrSize = button.dataset.size;
    document.querySelectorAll(".size-btn").forEach(btn => btn.classList.toggle("active", btn === button));
    if (lastPayload) generateQr();
  });
});

document.querySelector("#themeBtn").addEventListener("click", event => {
  const light = app.dataset.theme === "light";
  app.dataset.theme = light ? "dark" : "light";
  event.currentTarget.textContent = light ? "☾" : "☀";
});

settingsBtn.addEventListener("click", () => {
  const isOpen = settingsBtn.getAttribute("aria-expanded") === "true";
  settingsBtn.setAttribute("aria-expanded", String(!isOpen));
  settingsPanel.hidden = isOpen;
});

document.addEventListener("click", event => {
  if (event.target.closest(".settings-menu")) return;
  settingsBtn.setAttribute("aria-expanded", "false");
  settingsPanel.hidden = true;
});

document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  settingsBtn.setAttribute("aria-expanded", "false");
  settingsPanel.hidden = true;
});

[qrColor, bgColor].forEach(input => input.addEventListener("input", () => {
  document.documentElement.style.setProperty("--qr-bg", bgColor.value);
  if (lastPayload) generateQr();
}));

document.querySelector("#generateBtn").addEventListener("click", generateQr);
downloadBtn.addEventListener("click", downloadQr);
copyBtn.addEventListener("click", copyData);
document.querySelector("#clearBtn").addEventListener("click", clearAll);
form.addEventListener("submit", event => {
  event.preventDefault();
  generateQr();
});

renderModes();
renderForm();
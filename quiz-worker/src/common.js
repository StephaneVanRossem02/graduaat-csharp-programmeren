// Hulpfuncties die de quiz en de robot-arena allebei gebruiken.

// Codes zonder tekens die je door elkaar haalt (geen I, O, 0, 1).
export const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_RE = /^[A-HJ-NP-Z2-9]{5}$/;
export const ROOM_HOURS = 8;
export const MAX_MESSAGE = 20000;

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Host-Secret",
};

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  });
}

export function randomCode() {
  // 256 is een veelvoud van 32: elk teken even waarschijnlijk.
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

export function randomKey(bytes = 16) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

export function sameText(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < x.length; i++) {
    diff |= x[i] ^ y[i];
  }
  return diff === 0;
}

export function cleanText(value, max) {
  if (typeof value !== "string") {
    return "";
  }
  // Stuurtekens weg, behalve tab en regeleinde (nodig voor code).
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").slice(0, max);
}

export function cleanName(value) {
  return cleanText(value, 60).replace(/\s+/g, " ").trim().slice(0, 16);
}

export function uniqueName(players, name) {
  if (!name) {
    return "";
  }
  const taken = new Set(Object.values(players).map((p) => p.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) {
    return name;
  }
  for (let number = 2; ; number++) {
    const candidate = `${name.slice(0, 13)} ${number}`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
}

// Een nieuwe kamer (quiz of arena) maken: alleen met het docentenwachtwoord.
export async function createRoom(request, env, namespace, joinPath) {
  const url = new URL(request.url);
  const secret = request.headers.get("X-Host-Secret") || "";
  if (!env.HOST_SECRET || !sameText(secret, env.HOST_SECRET)) {
    return json({ error: "Verkeerd wachtwoord" }, 403);
  }
  if (env.ROOM_CREATE) {
    const ip = request.headers.get("CF-Connecting-IP") || "onbekend";
    const { success } = await env.ROOM_CREATE.limit({ key: ip });
    if (!success) {
      return json({ error: "Te veel kamers na elkaar, wacht een minuut" }, 429);
    }
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    const hostKey = randomKey();
    const stub = namespace.get(namespace.idFromName(code));
    const response = await stub.fetch("https://room/init", {
      method: "POST",
      body: JSON.stringify({ code, hostKey }),
    });
    if (response.ok) {
      return json({ code, hostKey, joinUrl: `${url.origin}${joinPath}?c=${code}` });
    }
  }
  return json({ error: "Geen vrije code gevonden" }, 503);
}

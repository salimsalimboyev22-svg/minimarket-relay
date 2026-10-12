/**
 * Internet "vositachi" (relay) server.
 *
 * Kompyuter (kassa dasturi) bu serverga o'zi ulanadi (WebSocket), shuning uchun kompyuterda
 * kiruvchi ulanishlar bloklanishi muammo bo'lmaydi. Telefon sahifasi ham shu serverdan ochiladi.
 * Telefon so'rovi kompyuterga uzatiladi; kompyuter javobini qaytaradi.
 *
 * Xavfsizlik:
 *  - xona kaliti (?t=) uzun va maxfiy; faqat shu kalit bilan kompyuter ulanadi;
 *  - har bir telefon birinchi marta kompyuterdan ruxsat so'raladi ("Ruxsat berish" tugmasi);
 *  - server ma'lumotni saqlamaydi: so'rov va javob faqat xotirada, bir necha soniyagacha.
 */
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT) || 8080;
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
};
const REQ_TIMEOUT = 8000; // kompyuter javobi uchun
const JOIN_TIMEOUT = 60000; // "ruxsat berasizmi" oynasi uchun
const DENY_COOLDOWN = 60000; // rad etilgan telefon bir daqiqa kutadi (oynalar qayta-qayta chiqmasin)

/** token -> { pc, approved, denied, joins, pending, seq } */
const rooms = new Map();

function room(t) {
  let r = rooms.get(t);
  if (!r) {
    r = { pc: null, approved: new Set(), denied: new Map(), joins: new Map(), pending: new Map(), seq: 1 };
    rooms.set(t, r);
  }
  return r;
}

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 64 * 1024) throw new Error("Juda katta so'rov");
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Kompyuterdan ruxsat so'raydi; bir telefon uchun bitta so'rov ochiq turadi. */
function requestJoin(r, device) {
  const open = r.joins.get(device);
  if (open) return open.promise;
  let resolve;
  const promise = new Promise((res) => (resolve = res));
  const timer = setTimeout(() => {
    r.joins.delete(device);
    resolve(false);
  }, JOIN_TIMEOUT);
  r.joins.set(device, { promise, resolve, timer });
  r.pc.send(JSON.stringify({ type: "join", device }));
  return promise;
}

function finishJoin(r, device, ok) {
  const j = r.joins.get(device);
  if (!j) return;
  clearTimeout(j.timer);
  r.joins.delete(device);
  j.resolve(ok);
  if (ok) {
    r.approved.add(device);
    r.denied.delete(device);
  } else {
    r.denied.set(device, Date.now());
  }
}

/** Telefon so'rovini kompyuterga yuboradi va javobni kutadi. */
function forward(r, req) {
  const id = r.seq++;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      r.pending.delete(id);
      resolve({ ok: false, text: "Kompyuter javob bermadi — dastur ochiqmi?" });
    }, REQ_TIMEOUT);
    r.pending.set(id, (body) => {
      clearTimeout(timer);
      resolve(body);
    });
    try {
      r.pc.send(JSON.stringify({ type: "req", id, ...req }));
    } catch {
      clearTimeout(timer);
      r.pending.delete(id);
      resolve({ ok: false, text: "Kompyuter bilan aloqa uzildi" });
    }
  });
}

async function serveStatic(pathname, res) {
  const rel = pathname === "/" ? "/scanner.html" : decodeURIComponent(pathname);
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) {
    res.writeHead(400).end();
    return;
  }
  try {
    const data = await readFile(file);
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    res.end(data);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Topilmadi");
  }
}

async function onPhone(req, res, u) {
  if (!u.pathname.startsWith("/api/")) return serveStatic(u.pathname, res);

  const t = u.searchParams.get("t") ?? "";
  const device = (u.searchParams.get("d") ?? "").slice(0, 64);
  const body = req.method === "POST" ? await readBody(req) : "";

  const r = rooms.get(t);
  if (!r?.pc) {
    return sendJson(res, 503, { ok: false, text: "Kassa kompyuteri ulanmagan. Do'kondagi kompyuterda dasturni oching." });
  }
  if (!device) return sendJson(res, 400, { ok: false, text: "Qurilma aniqlanmadi" });

  if (!r.approved.has(device)) {
    const denied = r.denied.get(device);
    if (denied && Date.now() - denied < DENY_COOLDOWN) {
      return sendJson(res, 403, { ok: false, text: "Kompyuter ruxsat bermadi. Bir daqiqadan keyin qayta urinib ko'ring." });
    }
    const ok = await requestJoin(r, device);
    if (!ok) return sendJson(res, 403, { ok: false, text: "Kompyuter ruxsat bermadi yoki javob bermadi" });
  }

  if (!r.pc) return sendJson(res, 503, { ok: false, text: "Kassa kompyuteri uzildi" });
  const reply = await forward(r, {
    path: u.pathname,
    method: req.method,
    query: Object.fromEntries(u.searchParams),
    body,
  });
  sendJson(res, 200, reply);
}

function attachPc(r, ws) {
  if (r.pc) r.pc.close(4000, "replaced");
  r.pc = ws;
  ws.on("message", (raw) => {
    let m;
    try {
      m = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (m.type === "reply") {
      const cb = r.pending.get(m.id);
      if (cb) {
        r.pending.delete(m.id);
        cb(m.body);
      }
    } else if (m.type === "join-result") {
      finishJoin(r, String(m.device), !!m.ok);
    }
  });
  ws.on("close", () => {
    if (r.pc === ws) r.pc = null;
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url ?? "/", "http://relay");
    if (u.pathname === "/healthz") return res.writeHead(200).end("ok");
    await onPhone(req, res, u);
  } catch {
    if (!res.headersSent) sendJson(res, 500, { ok: false, text: "Server xatosi" });
  }
});

const wss = new WebSocketServer({ noServer: true });
server.on("upgrade", (req, socket, head) => {
  const u = new URL(req.url ?? "/", "http://relay");
  const t = u.searchParams.get("t") ?? "";
  if (u.pathname !== "/pc" || t.length < 16) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => attachPc(room(t), ws));
});

server.listen(PORT, () => console.log(`Relay ishga tushdi: port ${PORT}`));

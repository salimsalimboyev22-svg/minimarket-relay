// Relay serverini avtomatik tekshirish: kompyuter (PC) va telefon (phone) o'rtasidagi oqim.
// Ishlatish: relay papkasida `npm install` va keyin `npm test`.
import { spawn } from "node:child_process";
import WebSocket from "ws";

const PORT = 8099;
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = "testtoken-1234567890";

const srv = spawn(process.execPath, ["server.mjs"], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "ignore", "inherit"],
});
const results = [];
const check = (name, ok, extra = "") => {
  results.push(ok);
  console.log(`${ok ? "OK  " : "XATO"} ${name}${extra ? " — " + extra : ""}`);
};

try {
  await new Promise((r) => setTimeout(r, 600));

  // Kompyuter (PC) tomoni
  const joins = new Map();
  const pc = new WebSocket(`ws://127.0.0.1:${PORT}/pc?t=${TOKEN}`);
  await new Promise((res, rej) => {
    pc.on("open", res);
    pc.on("error", rej);
  });
  pc.on("message", (raw) => {
    const m = JSON.parse(String(raw));
    if (m.type === "join") {
      joins.set(m.device, (joins.get(m.device) ?? 0) + 1);
      pc.send(JSON.stringify({ type: "join-result", device: m.device, ok: m.device !== "bad" }));
    }
    if (m.type === "req") {
      pc.send(JSON.stringify({ type: "reply", id: m.id, body: { ok: true, echo: m.path, body: m.body, q: m.query?.q ?? null } }));
    }
  });

  const get = async (p) => {
    const r = await fetch(BASE + p);
    return { status: r.status, body: await r.json().catch(() => null) };
  };

  const health = await fetch(BASE + "/healthz").then((r) => r.text());
  check("healthz", health === "ok");

  const ping1 = await get(`/api/ping?t=${TOKEN}&d=good`);
  check("ruxsat berilgan telefon ping", ping1.status === 200 && ping1.body?.echo === "/api/ping", JSON.stringify(ping1));

  await get(`/api/ping?t=${TOKEN}&d=good`);
  check("ruxsatdan keyin qayta so'ralmaydi", joins.get("good") === 1, `so'rovlar: ${joins.get("good")}`);

  const scan = await fetch(`${BASE}/api/scan?t=${TOKEN}&d=good`, { method: "POST", body: "4780010000134" }).then((r) => r.json());
  check("skan matni kompyuterga yetadi", scan.body === "4780010000134", JSON.stringify(scan));

  const q = await get(`/api/products?t=${TOKEN}&d=good&q=cola`);
  check("qidiruv parametri yetadi", q.body?.q === "cola", JSON.stringify(q.body));

  const denied = await get(`/api/ping?t=${TOKEN}&d=bad`);
  check("rad etilgan telefon 403 oladi", denied.status === 403);

  const cooldown = await get(`/api/ping?t=${TOKEN}&d=bad`);
  check("rad etilgandan keyin qayta so'ralmaydi", cooldown.status === 403 && joins.get("bad") === 1, `so'rovlar: ${joins.get("bad")}`);

  const noPc = await get(`/api/ping?t=wrongtoken-1234567890&d=good`);
  check("noto'g'ri xona — 503", noPc.status === 503);

  const nodev = await get(`/api/ping?t=${TOKEN}`);
  check("qurilma ko'rsatilmasa — 400", nodev.status === 400);

  pc.close();
} catch (e) {
  console.log("XATO", e);
  results.push(false);
} finally {
  srv.kill();
}
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} o'tdi`);
process.exit(passed === results.length ? 0 : 1);

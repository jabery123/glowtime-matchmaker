// Local Supabase stand-in gateway: /auth/v1 -> GoTrue :9999, /rest/v1 -> PostgREST :3001 (port 54321),
// plus the Send SMS hook on :54400 that keeps the last code per number (no SMS ever leaves the box).
// GET :54400/last?phone=989... returns {code} for tests.
import http from "http";
const codes = new Map();
http
  .createServer((req, res) => {
    if (req.method === "POST" && req.url.startsWith("/sms")) {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        try {
          const j = JSON.parse(body);
          // A number change (older account moving to a mobile) carries the new number in phone_change.
          const phone = j.user?.phone_change || j.user?.phone || j.sms?.phone || "";
          codes.set(phone.replace(/^\+/, ""), {
            code: j.sms?.otp,
            at: Date.now(),
            n: (codes.get(phone)?.n ?? 0) + 1,
          });
        } catch {}
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{}");
      });
      return;
    }
    if (req.url.startsWith("/last")) {
      const p = new URL(req.url, "http://x").searchParams.get("phone").replace(/^\+/, "");
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(codes.get(p) ?? null));
      return;
    }
    if (req.url.startsWith("/count")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify([...codes.entries()].map(([k, v]) => ({ phone: k, sends: v.n }))));
      return;
    }
    res.writeHead(404);
    res.end();
  })
  .listen(54400, "127.0.0.1");

http
  .createServer((req, res) => {
    const route = req.url.startsWith("/auth/v1")
      ? { port: 9999, strip: "/auth/v1" }
      : req.url.startsWith("/rest/v1")
        ? { port: 3001, strip: "/rest/v1" }
        : null;
    res.setHeader("access-control-allow-origin", req.headers.origin ?? "*");
    res.setHeader("access-control-allow-headers", "*");
    res.setHeader("access-control-allow-methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    res.setHeader("access-control-expose-headers", "*");
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    if (!route) return res.writeHead(404).end();
    const headers = { ...req.headers };
    delete headers.host;
    // like Kong: a bare apikey becomes the bearer for PostgREST
    if (!headers.authorization && headers.apikey)
      headers.authorization = `Bearer ${headers.apikey}`;
    const up = http.request(
      {
        host: "127.0.0.1",
        port: route.port,
        path: req.url.slice(route.strip.length) || "/",
        method: req.method,
        headers,
      },
      (u) => {
        const h = { ...u.headers };
        delete h["access-control-allow-origin"];
        res.writeHead(u.statusCode, h);
        u.pipe(res);
      },
    );
    up.on("error", (e) => {
      res.writeHead(502);
      res.end(String(e));
    });
    req.pipe(up);
  })
  .listen(54321, "127.0.0.1");
console.log("gateway up");

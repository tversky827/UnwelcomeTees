// Minimal stand-in for Supabase's Kong gateway: routes /auth/v1, /rest/v1, /storage/v1.
import http from "node:http";
const routes = [
  ["/auth/v1", 9999],
  ["/rest/v1", 3001],
  ["/storage/v1", 5000],
];
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type, x-upsert, prefer, accept-profile, content-profile, range, x-supabase-api-version",
  "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD",
  "access-control-expose-headers": "content-range, x-total-count",
};
http.createServer((req, res) => {
  if (req.method === "OPTIONS") { res.writeHead(204, CORS); return res.end(); }
  const r = routes.find(([p]) => req.url.startsWith(p));
  if (!r) { res.writeHead(404); return res.end("no route"); }
  const path = req.url.slice(r[0].length) || "/";
  const headers = { ...req.headers, host: `127.0.0.1:${r[1]}` };
  if (r[0] === "/storage/v1") headers["x-forwarded-prefix"] = "/storage/v1";
  const up = http.request({ host: "127.0.0.1", port: r[1], path, method: req.method, headers }, (u) => {
    const h = { ...u.headers };
    for (const k of Object.keys(h)) if (k.startsWith("access-control-")) delete h[k];
    res.writeHead(u.statusCode, { ...h, ...CORS });
    u.pipe(res);
  });
  up.on("error", (e) => { res.writeHead(502); res.end(String(e)); });
  req.pipe(up);
}).listen(54321, () => console.log("gateway :54321"));

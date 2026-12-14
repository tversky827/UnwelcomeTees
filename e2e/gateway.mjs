// Minimal stand-in for Supabase's Kong gateway: routes /auth/v1, /rest/v1, /storage/v1.
import http from "node:http";
const routes = [
  ["/auth/v1", 9999],
  ["/rest/v1", 3001],
  ["/storage/v1", 5000],
];
http.createServer((req, res) => {
  const r = routes.find(([p]) => req.url.startsWith(p));
  if (!r) { res.writeHead(404); return res.end("no route"); }
  const path = req.url.slice(r[0].length) || "/";
  const headers = { ...req.headers, host: `127.0.0.1:${r[1]}` };
  if (r[0] === "/storage/v1") headers["x-forwarded-prefix"] = "/storage/v1";
  const up = http.request({ host: "127.0.0.1", port: r[1], path, method: req.method, headers }, (u) => {
    res.writeHead(u.statusCode, u.headers);
    u.pipe(res);
  });
  up.on("error", (e) => { res.writeHead(502); res.end(String(e)); });
  req.pipe(up);
}).listen(54321, () => console.log("gateway :54321"));

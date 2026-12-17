// The local gateway: the same routes as Vercel, on http://localhost:8080. Service URLs come from the
// environment (as in docker compose) or fall back to the local ports in routes.json.
import http from "node:http";
import { SECURITY_HEADERS, loadRoutes, match } from "./lib.mjs";

const port = Number(process.env.GATEWAY_PORT || 8080);
const routes = loadRoutes(process.env, { local: true });

function problem(res, status, code, title) {
  res.writeHead(status, { "content-type": "application/problem+json", ...SECURITY_HEADERS });
  res.end(JSON.stringify({ type: "about:blank", status, code, title }));
}

const server = http.createServer((req, res) => {
  const path = new URL(req.url, "http://gateway").pathname;
  if (path === "/healthz") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ status: "ok", service: "gateway" }));
  }
  const route = match(routes, path);
  if (!route) return problem(res, 404, "not_found", "Not found");
  const target = new URL(req.url, route.target);
  const forwarded = [req.headers["x-forwarded-for"], req.socket.remoteAddress].filter(Boolean).join(", ");
  const upstream = http.request(
    target,
    { method: req.method, headers: { ...req.headers, host: target.host, "x-forwarded-for": forwarded, "x-forwarded-host": req.headers.host } },
    (up) => {
      res.writeHead(up.statusCode ?? 502, { ...up.headers, ...SECURITY_HEADERS });
      up.pipe(res);
    },
  );
  upstream.on("error", () => problem(res, 502, "upstream_unavailable", `The ${route.service} service is not reachable`));
  req.pipe(upstream);
});

server.listen(port, () => {
  console.log(`gateway on http://localhost:${port}`);
  for (const r of routes) console.log(`  ${r.prefix} -> ${r.target}`);
});

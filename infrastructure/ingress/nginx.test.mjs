import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const nginxConfig = await readFile(
  new URL("./nginx.conf", import.meta.url),
  "utf8"
);

test("TLS ingress forwards only through the configured HTTPS reverse proxy", () => {
  assert.match(nginxConfig, /listen 443 ssl/);
  assert.match(nginxConfig, /ssl_protocols TLSv1\.2 TLSv1\.3/);
  assert.match(nginxConfig, /proxy_set_header X-Forwarded-Proto https/);
  assert.match(nginxConfig, /proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for/);
  assert.match(nginxConfig, /proxy_set_header Upgrade \$http_upgrade/);
  assert.match(nginxConfig, /ssl_session_tickets off/);
});

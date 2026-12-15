import assert from "node:assert/strict";
import test from "node:test";
import { createNodeHost } from "@cogni-test-org/node-host";
import { renderAppShellHtml } from "../dist/index.js";

test("renderAppShellHtml renders compiled shell with nav, statusBadges, and tools", () => {
  const host = createNodeHost({
    config: {
      slug: "ui-test",
      nodeId: "00000000-0000-4000-8000-000000000002",
      templateId: "dao-webapp-default",
      name: "UI Test",
      hook: "Shell test",
    },
  });
  const html = renderAppShellHtml({
    name: "UI Test",
    tagline: "Compiled shell",
    navItems: [{ href: "/dashboard", label: "Dashboard" }],
  }, host);
  assert.match(html, /UI Test/);
  assert.match(html, /Platform 0.2.0/);
  assert.match(html, /core__health/);
});

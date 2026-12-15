import assert from "node:assert/strict";
import test from "node:test";
import { defineNodeExtensions } from "@cogni-test-org/extension-kit";
import { createNodeHost, runPlatformConformance } from "../dist/index.js";

test("createNodeHost exposes /api/v1/capabilities and composes statusBadges", async () => {
  const host = createNodeHost({
    config: {
      slug: "sample",
      nodeId: "00000000-0000-4000-8000-000000000001",
      templateId: "dao-webapp-default",
      name: "Sample Node",
      hook: "Test node",
    },
    extensions: defineNodeExtensions({
      tools: () => [{ id: "sample__ping", description: "Ping", execute: () => ({ pong: true }) }],
      statusBadges: () => [{ id: "sample.live", label: "Custom Plugin", tone: "ok" }],
    }),
  });
  const res = await runPlatformConformance(host);
  assert.equal(res.ok, true);
  assert.equal(res.platformTrain, "0.2.0");
  const capRoute = host.routes.get("GET /api/v1/capabilities");
  const capRes = await capRoute.handler(host);
  assert.equal(capRes.status, 200);
  assert.equal(capRes.body.statusBadges.length, 2);
});

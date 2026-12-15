import assert from "node:assert/strict";
import test from "node:test";
import { defineNodeExtensions } from "@cogni-test-org/extension-kit";
import { createNodeHost, runPlatformConformance } from "../dist/index.js";

test("createNodeHost composes extensions add-only and passes conformance", async () => {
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
    }),
  });
  const res = await runPlatformConformance(host);
  assert.equal(res.ok, true);
  assert.equal(host.tools.has("sample__ping"), true);
});

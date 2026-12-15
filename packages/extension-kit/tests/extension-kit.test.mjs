import assert from "node:assert/strict";
import test from "node:test";
import { addOnly, assertValidNodeToolId, defineNodeExtensions } from "../dist/index.js";

test("defineNodeExtensions freezes declaration and enforces node prefix", () => {
  const ext = defineNodeExtensions({ tools: () => [] });
  assert.equal(Object.isFrozen(ext), true);
  assert.throws(() => assertValidNodeToolId("alpha", "core__hack"), /core__/);
  assert.throws(() => assertValidNodeToolId("alpha", "beta__x"), /alpha__/);
  assertValidNodeToolId("alpha", "alpha__ping");
});

test("addOnly rejects duplicate keys", () => {
  const m = new Map([["a", { id: "a" }]]);
  assert.throws(() => addOnly(m, [{ id: "a" }], (x) => x.id, "tool"), /NODE_ADDS_ONLY/);
});

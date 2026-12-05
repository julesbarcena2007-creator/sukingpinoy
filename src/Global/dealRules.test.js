import assert from "node:assert/strict";
import test from "node:test";
import { getAvailableBundleQuantity } from "./dealRules.js";

test("calculates available complete bundles from linked stock", () => {
  assert.equal(getAvailableBundleQuantity(2, 2, 1, 10), 0);
  assert.equal(getAvailableBundleQuantity(3, 2, 1, 10), 1);
  assert.equal(getAvailableBundleQuantity(12, 2, 1, 10), 4);//"hi"
});

test("respects the free-unit cap and multiple rewards per bundle", () => {
  assert.equal(getAvailableBundleQuantity(20, 2, 2, 4), 2);
  assert.equal(getAvailableBundleQuantity(20, 2, 1, 3), 3);
});

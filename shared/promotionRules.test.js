import assert from "node:assert/strict";
import test from "node:test";
import {
  calculatePercentageOff,
  promotionAppliesToVariant,
} from "./promotionRules.js";

test("calculates percentage discounts rounded to cents", () => {
  assert.deepEqual(calculatePercentageOff(19.99, 20), {
    price: 15.99,
    discountAmount: 4,
  });
  assert.deepEqual(calculatePercentageOff(10.05, 10), {
    price: 9.04,
    discountAmount: 1.01,
  });
  assert.deepEqual(calculatePercentageOff(15, 100), {
    price: 0,
    discountAmount: 15,
  });
});

test("rejects invalid percentage discount inputs", () => {
  assert.throws(() => calculatePercentageOff(10, 0), RangeError);
  assert.throws(() => calculatePercentageOff(10, 100.01), RangeError);
});

test("applies percentage promotions to all or one named variant", () => {
  assert.equal(promotionAppliesToVariant({
    promoType: "percent_off",
    variantName: null,
  }, "Large"), true);
  assert.equal(promotionAppliesToVariant({
    promoType: "percent_off",
    variantName: "Small",
  }, "Small"), true);
  assert.equal(promotionAppliesToVariant({
    promoType: "percent_off",
    variantName: "Small",
  }, "Large"), false);
  assert.equal(promotionAppliesToVariant({
    promoType: "buy_get",
    variantName: null,
  }, "Small"), false);
});

export function calculatePercentageOff(unitPrice, discountPercent) {
  const price = Number(unitPrice);
  const percent = Number(discountPercent);
  if (
    !Number.isFinite(price) ||
    price < 0 ||
    !Number.isFinite(percent) ||
    percent <= 0 ||
    percent > 100
  ) {
    throw new RangeError("Percentage discounts require a non-negative price and a percentage greater than 0 and no more than 100.");
  }

  const priceInCents = Math.round(price * 100);
  const percentBasisPoints = Math.round(percent * 100);
  const discountInCents = Math.round(priceInCents * percentBasisPoints / 10000);
  return {
    price: (priceInCents - discountInCents) / 100,
    discountAmount: discountInCents / 100,
  };
}

export function promotionAppliesToVariant(promotion, variantName) {
  return promotion?.promoType === "percent_off" &&
    (promotion.variantName == null ||
      String(promotion.variantName).toLowerCase() === String(variantName || "").toLowerCase());
}

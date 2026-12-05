export function getAvailableBundleQuantity(
  totalStock,
  buyQuantity,
  getQuantity,
  maxFreeQuantity,
) {
  if (
    !Number.isSafeInteger(totalStock) ||
    !Number.isSafeInteger(buyQuantity) ||
    !Number.isSafeInteger(getQuantity) ||
    !Number.isSafeInteger(maxFreeQuantity) ||
    totalStock < 0 ||
    buyQuantity < 1 ||
    getQuantity < 1 ||
    maxFreeQuantity < 1
  ) {
    return 0;
  }
  return Math.min(
    Math.floor(totalStock / (buyQuantity + getQuantity)),
    Math.floor(maxFreeQuantity / getQuantity),
  );
}

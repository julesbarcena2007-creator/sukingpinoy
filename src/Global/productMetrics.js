import { formatCurrency } from "./salesMetrics";

export function formatItemPrice(item) {
  const prices = (item.variants || []).map((variant) => Number(variant.itemsPrice));
  if (!prices.length) return formatCurrency(item.itemsPrice);

  const minimum = Math.min(...prices);
  const maximum = Math.max(...prices);
  return minimum === maximum
    ? formatCurrency(minimum)
    : `${formatCurrency(minimum)} – ${formatCurrency(maximum)}`;
}

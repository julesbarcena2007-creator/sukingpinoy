export function formatCurrency(value) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

export function getCurrentIsoTimestamp() {
  return new Date().toISOString();
}

export function getTimestamp(value) {
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

export function formatDate(value, options) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en", options).format(date);
}

export function isInCurrentMonth(value, now) {
  const date = new Date(value);
  return (
    !Number.isNaN(date.getTime()) &&
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth()
  );
}

export function getMonthlySales(history, monthCount = 6) {
  const now = new Date();
  const months = Array.from({ length: monthCount }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - monthCount + index + 1, 1);
    return {
      key: `${date.getFullYear()}-${date.getMonth()}`,
      label: new Intl.DateTimeFormat("en", { month: "short" }).format(date),
      value: 0,
    };
  });
  const byKey = new Map(months.map((month) => [month.key, month]));

  history.forEach((order) => {
    const date = new Date(order.checkoutDate);
    if (Number.isNaN(date.getTime())) return;
    const month = byKey.get(`${date.getFullYear()}-${date.getMonth()}`);
    if (month) month.value += Number(order.totalPrice) || 0;
  });

  return months;
}

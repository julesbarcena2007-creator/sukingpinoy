function parseDateInput(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

function formatDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getDateInputValue(date) {
  return formatDateInput(date);
}

export function getSalesReportStartDate(endDateValue, period) {
  const endDate = parseDateInput(endDateValue);
  if (!endDate) return "";
  if (period === "day") return endDateValue;
  if (period === "week") {
    endDate.setDate(endDate.getDate() - 7);
    return formatDateInput(endDate);
  }
  if (period === "two-weeks") {
    endDate.setDate(endDate.getDate() - 13);
    return formatDateInput(endDate);
  }

  const months = {
    month: 1,
    "six-months": 6,
    year: 12,
  }[period];
  if (!months) return "";

  const targetMonth = new Date(
    endDate.getFullYear(),
    endDate.getMonth() - months,
    1,
  );
  const lastDayOfTargetMonth = new Date(
    targetMonth.getFullYear(),
    targetMonth.getMonth() + 1,
    0,
  ).getDate();
  targetMonth.setDate(Math.min(endDate.getDate(), lastDayOfTargetMonth));
  return formatDateInput(targetMonth);
}

export function getSalesReport(history, startDateValue, endDateValue) {
  const startDate = parseDateInput(startDateValue);
  const endDate = parseDateInput(endDateValue);
  if (!startDate || !endDate || startDate > endDate) {
    return { products: [], totalQuantity: 0, totalIncomeCents: 0 };
  }

  const endExclusive = new Date(endDate);
  endExclusive.setDate(endExclusive.getDate() + 1);
  const productsById = new Map();

  history.forEach((order) => {
    const soldAt = new Date(order.checkoutDate);
    if (
      Number.isNaN(soldAt.getTime()) ||
      soldAt < startDate ||
      soldAt >= endExclusive
    ) {
      return;
    }

    (order.Item || []).forEach((line) => {
      const name = typeof line.name === "string" ? line.name.trim() : "";
      const variantName = typeof line.variantName === "string"
        ? line.variantName.trim()
        : "";
      const displayName = variantName ? `${name} (${variantName})` : name;
      const quantity = Number(line.qty);
      const unitPrice = Number(line.price);
      if (
        !name ||
        !Number.isSafeInteger(quantity) ||
        quantity < 1 ||
        !Number.isFinite(unitPrice) ||
        unitPrice < 0
      ) {
        return;
      }

      const key = line.productId == null
        ? `name:${displayName}`
        : variantName
          ? `id:${line.productId}:variant:${line.variantId ?? variantName}`
          : `id:${line.productId}`;
      const current = productsById.get(key) || {
        key,
        name: displayName,
        quantity: 0,
        totalCents: 0,
      };
      current.quantity += quantity;
      current.totalCents += Math.round(unitPrice * 100) * quantity;
      productsById.set(key, current);
    });
  });

  const products = [...productsById.values()].sort((first, second) =>
    first.name.localeCompare(second.name),
  );
  return {
    products,
    totalQuantity: products.reduce((total, product) => total + product.quantity, 0),
    totalIncomeCents: products.reduce(
      (total, product) => total + product.totalCents,
      0,
    ),
  };
}

export function getSalesChartData(history, startDateValue, endDateValue) {
  const startDate = parseDateInput(startDateValue);
  const endDate = parseDateInput(endDateValue);
  if (!startDate || !endDate || startDate > endDate) {
    return { interval: "day", buckets: [] };
  }

  const dayMilliseconds = 24 * 60 * 60 * 1000;
  const startUtc = Date.UTC(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate(),
  );
  const endUtc = Date.UTC(
    endDate.getFullYear(),
    endDate.getMonth(),
    endDate.getDate(),
  );
  const dayCount = (endUtc - startUtc) / dayMilliseconds + 1;
  const interval =
    dayCount === 1 ? "hour" :
    dayCount <= 14 ? "day" :
    dayCount <= 45 ? "week" :
    "month";
  const monthCount =
    (endDate.getFullYear() - startDate.getFullYear()) * 12 +
    endDate.getMonth() -
    startDate.getMonth() +
    1;
  const bucketCount =
    interval === "hour" ? 24 :
    interval === "day" ? dayCount :
    interval === "week" ? Math.ceil(dayCount / 7) :
    monthCount;

  const buckets = Array.from({ length: bucketCount }, (_, index) => {
    let label;
    let title;
    if (interval === "hour") {
      const hour = index % 12 || 12;
      const meridiem = index < 12 ? "AM" : "PM";
      label = index % 3 === 0 ? `${hour}${meridiem === "AM" ? "a" : "p"}` : "";
      title = `${hour} ${meridiem}`;
    } else if (interval === "day") {
      const date = new Date(startDate);
      date.setDate(date.getDate() + index);
      label = String(date.getDate());
      title = new Intl.DateTimeFormat("en", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(date);
    } else if (interval === "week") {
      const weekStart = new Date(startDate);
      weekStart.setDate(weekStart.getDate() + index * 7);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 6);
      if (weekEnd > endDate) weekEnd.setTime(endDate.getTime());
      label = `W${index + 1}`;
      const dateOptions = { month: "short", day: "numeric" };
      title = `${new Intl.DateTimeFormat("en", dateOptions).format(weekStart)} – ${new Intl.DateTimeFormat("en", dateOptions).format(weekEnd)}`;
    } else {
      const date = new Date(
        startDate.getFullYear(),
        startDate.getMonth() + index,
        1,
      );
      label = new Intl.DateTimeFormat("en", { month: "short" }).format(date);
      if (monthCount > 12) {
        label += ` '${String(date.getFullYear()).slice(-2)}`;
      }
      title = new Intl.DateTimeFormat("en", {
        month: "long",
        year: "numeric",
      }).format(date);
    }

    return { key: `${interval}-${index}`, label, title, valueCents: 0 };
  });

  const endExclusive = new Date(endDate);
  endExclusive.setDate(endExclusive.getDate() + 1);
  history.forEach((order) => {
    const soldAt = new Date(order.checkoutDate);
    const totalPrice = Number(order.totalPrice);
    if (
      Number.isNaN(soldAt.getTime()) ||
      soldAt < startDate ||
      soldAt >= endExclusive ||
      !Number.isFinite(totalPrice) ||
      totalPrice < 0
    ) {
      return;
    }

    const dayOffset =
      (Date.UTC(soldAt.getFullYear(), soldAt.getMonth(), soldAt.getDate()) -
        startUtc) /
      dayMilliseconds;
    const bucketIndex =
      interval === "hour" ? soldAt.getHours() :
      interval === "day" ? dayOffset :
      interval === "week" ? Math.floor(dayOffset / 7) :
      (soldAt.getFullYear() - startDate.getFullYear()) * 12 +
        soldAt.getMonth() -
        startDate.getMonth();
    const bucket = buckets[bucketIndex];
    if (bucket) bucket.valueCents += Math.round(totalPrice * 100);
  });

  return { interval, buckets };
}

function quoteCsvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

export function createSalesReportCsv({
  startDate,
  endDate,
  products,
  totalQuantity,
  totalIncomeCents,
}) {
  const rows = [
    ["Sales report"],
    ["Start date", startDate],
    ["End date", endDate],
    [],
    ["Product name", "Total qty sold", "Unit price", "Item total"],
    ...products.map((product) => [
      product.name,
      product.quantity,
      (product.totalCents / product.quantity / 100).toFixed(2),
      (product.totalCents / 100).toFixed(2),
    ]),
    [],
    ["Total items bought", totalQuantity],
    ["Total income", "", "", (totalIncomeCents / 100).toFixed(2)],
  ];

  return `\uFEFF${rows
    .map((row) => row.map(quoteCsvCell).join(","))
    .join("\r\n")}`;
}

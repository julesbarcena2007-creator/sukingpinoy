import assert from "node:assert/strict";
import test from "node:test";
import {
  createSalesReportCsv,
  getSalesChartData,
  getSalesReport,
  getSalesReportStartDate,
} from "./salesReport.js";

test("calculates rolling report starts, including month-end dates", () => {
  assert.equal(getSalesReportStartDate("2026-03-31", "day"), "2026-03-31");
  assert.equal(getSalesReportStartDate("2026-11-18", "week"), "2026-11-11");
  assert.equal(getSalesReportStartDate("2026-03-31", "two-weeks"), "2026-03-18");
  assert.equal(getSalesReportStartDate("2024-03-31", "month"), "2024-02-29");
  assert.equal(getSalesReportStartDate("2026-11-17", "six-months"), "2026-05-17");
  assert.equal(getSalesReportStartDate("2026-11-17", "year"), "2025-11-17");
});

test("aggregates in-range sales by product at the recorded sale prices", () => {
  const history = [
    {
      checkoutDate: new Date(2026, 1, 28, 23, 59, 59).toISOString(),
      Item: [{ productId: 1, name: "Outside", qty: 1, price: 99 }],
    },
    {
      checkoutDate: new Date(2026, 2, 1, 0, 0, 0).toISOString(),
      Item: [
        { productId: 1, name: "Green tea", qty: 2, price: 10 },
        { productId: 2, name: "Mug", qty: 2, price: 4 },
      ],
    },
    {
      checkoutDate: new Date(2026, 2, 31, 23, 59, 59).toISOString(),
      Item: [
        { productId: 1, name: "Green tea", qty: 1, price: 12 },
        { productId: 3, name: " ", qty: 1, price: 1 },
      ],
    },
    {
      checkoutDate: new Date(2026, 3, 1, 0, 0, 0).toISOString(),
      Item: [{ productId: 2, name: "Mug", qty: 1, price: 4 }],
    },
  ];

  const report = getSalesReport(history, "2026-03-01", "2026-03-31");

  assert.deepEqual(
    report.products.map(({ name, quantity, totalCents }) => ({
      name,
      quantity,
      totalCents,
    })),
    [
      { name: "Green tea", quantity: 3, totalCents: 3200 },
      { name: "Mug", quantity: 2, totalCents: 800 },
    ],
  );
  assert.equal(report.totalQuantity, 5);
  assert.equal(report.totalIncomeCents, 4000);
});

test("reports sales for each product variant separately", () => {
  const report = getSalesReport(
    [{
      checkoutDate: new Date(2026, 2, 10).toISOString(),
      Item: [
        { productId: 7, variantId: 11, variantName: "Original", name: "Fried chicken", qty: 2, price: 90 },
        { productId: 7, variantId: 12, variantName: "Spicy", name: "Fried chicken", qty: 1, price: 100 },
      ],
    }],
    "2026-03-01",
    "2026-03-31",
  );

  assert.deepEqual(
    report.products.map(({ name, quantity, totalCents }) => ({
      name,
      quantity,
      totalCents,
    })),
    [
      { name: "Fried chicken (Original)", quantity: 2, totalCents: 18000 },
      { name: "Fried chicken (Spicy)", quantity: 1, totalCents: 10000 },
    ],
  );
});

test("groups chart sales by hour, day, week, or month for the selected range", () => {
  const history = [
    {
      checkoutDate: new Date(2026, 1, 1, 9).toISOString(),
      totalPrice: 12.34,
    },
    {
      checkoutDate: new Date(2026, 1, 1, 15).toISOString(),
      totalPrice: 7.66,
    },
    {
      checkoutDate: new Date(2026, 1, 2, 9).toISOString(),
      totalPrice: 3,
    },
  ];

  const oneDay = getSalesChartData(history, "2026-02-01", "2026-02-01");
  assert.equal(oneDay.interval, "hour");
  assert.equal(oneDay.buckets.length, 24);
  assert.equal(oneDay.buckets[9].valueCents, 1234);
  assert.equal(oneDay.buckets[15].valueCents, 766);

  const twoWeeks = getSalesChartData(history, "2026-02-01", "2026-02-14");
  assert.equal(twoWeeks.interval, "day");
  assert.equal(twoWeeks.buckets.length, 14);
  assert.equal(twoWeeks.buckets[1].valueCents, 300);

  const oneMonth = getSalesChartData(history, "2026-02-01", "2026-02-28");
  assert.equal(oneMonth.interval, "week");
  assert.equal(oneMonth.buckets.length, 4);
  assert.equal(oneMonth.buckets[0].valueCents, 2300);

  const sixMonths = getSalesChartData(history, "2026-01-15", "2026-07-14");
  assert.equal(sixMonths.interval, "month");
  assert.equal(sixMonths.buckets.length, 7);
});

test("exports selected dates, escaped product names, and report totals", () => {
  const csv = createSalesReportCsv({
    startDate: "2026-03-01",
    endDate: "2026-03-31",
    products: [{
      name: 'Green "Tea", pack',
      quantity: 2,
      totalCents: 2500,
    }],
    totalQuantity: 2,
    totalIncomeCents: 2500,
  });

  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /"Start date","2026-03-01"/);
  assert.match(csv, /"End date","2026-03-31"/);
  assert.match(csv, /"Product name","Total qty sold","Unit price","Item total"/);
  assert.match(csv, /"Green ""Tea"", pack","2","12\.50","25\.00"/);
  assert.match(csv, /"Total items bought","2"/);
  assert.match(csv, /"Total income","","","25\.00"/);
});

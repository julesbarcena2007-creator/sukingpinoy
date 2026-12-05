import { useEffect, useMemo, useRef, useState } from "react";
import { formatCurrency } from "./Global/salesMetrics";
import {
  createSalesReportCsv,
  getDateInputValue,
  getSalesChartData,
  getSalesReport,
  getSalesReportStartDate,
} from "./Global/salesReport";
import GenericButton from "./Global/GenericButton";
import GenericInput from "./Global/GenericInput";
import ItemsBanner from "./Global/ItemsBanner";

const reportPeriods = [
  { id: "day", label: "1 day" },
  { id: "week", label: "1 week" },
  { id: "two-weeks", label: "2 weeks" },
  { id: "month", label: "1 month" },
  { id: "six-months", label: "6 months" },
  { id: "year", label: "1 year" },
  { id: "custom", label: "Custom range" },
];

const chartTicks = [1, 0.75, 0.5, 0.25, 0];
const compactCurrency = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  notation: "compact",
  maximumFractionDigits: 0,
});

function getChartScale(maxValueCents) {
  const maxValue = maxValueCents / 100;
  if (!maxValue) return 10000;

  const magnitude = 10 ** Math.floor(Math.log10(maxValue));
  const factor = maxValue / magnitude;
  const roundedFactor =
    factor <= 1 ? 1 : factor <= 2 ? 2 : factor <= 5 ? 5 : 10;
  return roundedFactor * magnitude * 100;
}

function Welcome({ checkoutHistory }) {
  const [today] = useState(() => getDateInputValue(new Date()));
  const [endDate, setEndDate] = useState(today);
  const [period, setPeriod] = useState("month");
  const [startDate, setStartDate] = useState(() =>
    getSalesReportStartDate(today, "month"),
  );
  const [isPeriodMenuOpen, setIsPeriodMenuOpen] = useState(false);
  const periodMenuRef = useRef(null);
  const report = useMemo(
    () => getSalesReport(checkoutHistory, startDate, endDate),
    [checkoutHistory, startDate, endDate],
  );
  const chartData = useMemo(
    () => getSalesChartData(checkoutHistory, startDate, endDate),
    [checkoutHistory, startDate, endDate],
  );
  const isValidRange = Boolean(startDate && endDate && startDate <= endDate);
  const maxChartValue = Math.max(
    ...chartData.buckets.map((bucket) => bucket.valueCents),
    0,
  );
  const chartScale = getChartScale(maxChartValue);
  const hasChartSales = chartData.buckets.some((bucket) => bucket.valueCents > 0);

  useEffect(() => {
    if (!isPeriodMenuOpen) return undefined;

    function closeOnOutsideClick(event) {
      if (!periodMenuRef.current?.contains(event.target)) {
        setIsPeriodMenuOpen(false);
      }
    }

    function closeOnEscape(event) {
      if (event.key === "Escape") setIsPeriodMenuOpen(false);
    }

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isPeriodMenuOpen]);

  function handlePeriodSelect(nextPeriod) {
    setPeriod(nextPeriod);
    if (nextPeriod !== "custom") {
      setEndDate(today);
      setStartDate(getSalesReportStartDate(today, nextPeriod));
    }
    setIsPeriodMenuOpen(false);
  }

  function handleStartDateChange(value) {
    setStartDate(value);
    setPeriod("custom");
  }

  function handleEndDateChange(value) {
    setEndDate(value);
    if (period === "custom") return;
    setStartDate(getSalesReportStartDate(value, period));
  }

  function downloadReport() {
    if (!isValidRange) return;

    const csv = createSalesReportCsv({
      startDate,
      endDate,
      ...report,
    });
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `sales-report_${startDate}_to_${endDate}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="page-content reports-page">
      <div className="reports-intro">
        <div>
          <p className="eyebrow">Performance</p>
          <h2>Sales report</h2>
          <p className="muted">
            Review sales over time and download item details for the selected range.
          </p>
        </div>
      </div>

      <div className="metric-grid report-metrics">
        <article className="metric-card metric-card-highlight">
          <div className="metric-card-heading">
            <span>Total sales</span>
            <span className="metric-tag">SELECTED RANGE</span>
          </div>
          <strong>{formatCurrency(report.totalIncomeCents / 100)}</strong>
          <span className="metric-footnote">{startDate} – {endDate}</span>
        </article>
        <article className="metric-card">
          <div className="metric-card-heading">
            <span>Items sold</span>
            <span className="metric-tag">TOTAL</span>
          </div>
          <strong>{report.totalQuantity}</strong>
          <span className="metric-footnote">Across all products</span>
        </article>
        <article className="metric-card">
          <div className="metric-card-heading">
            <span>Products sold</span>
            <span className="metric-tag">TOTAL</span>
          </div>
          <strong>{report.products.length}</strong>
          <span className="metric-footnote">Different products</span>
        </article>
      </div>

      <section
        className="panel-card report-chart-card"
        aria-labelledby="report-chart-title"
      >
        <div className="section-heading report-chart-heading">
          <div>
            <h3 id="report-chart-title">Sales over time</h3>
            <p>{startDate} – {endDate}</p>
          </div>
          <div className="report-chart-actions">
            <GenericButton
              variant="secondary"
              className="download-button"
              onClick={downloadReport}
              disabled={!isValidRange}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 17v3h14v-3" />
              </svg>
              Download Report
            </GenericButton>
            <div className="report-period-picker" ref={periodMenuRef}>
              <GenericButton
                variant="secondary"
                className="report-period-toggle"
                aria-label="Choose report period"
                aria-haspopup="true"
                aria-expanded={isPeriodMenuOpen}
                aria-controls="report-period-menu"
                onClick={() => setIsPeriodMenuOpen((isOpen) => !isOpen)}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <path d="m7 10 5 5 5-5" />
                </svg>
              </GenericButton>
              {isPeriodMenuOpen && (
                <div
                  className="report-period-menu"
                  id="report-period-menu"
                  role="group"
                  aria-label="Report period"
                >
                  {reportPeriods.map((option) => (
                    <button
                      className={`report-period-button ${period === option.id ? "is-selected" : ""}`}
                      type="button"
                      key={option.id}
                      onClick={() => handlePeriodSelect(option.id)}
                      aria-pressed={period === option.id}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="chart-total">
          <span>Total income</span>
          <strong>{formatCurrency(report.totalIncomeCents / 100)}</strong>
        </div>

        <div
          className="bar-chart"
          role="img"
          aria-label={`Sales by ${chartData.interval} for ${startDate} to ${endDate}`}
        >
          <div className="chart-y-labels" aria-hidden="true">
            {chartTicks.map((tick) => (
              <span key={tick}>
                {compactCurrency.format((chartScale * tick) / 100)}
              </span>
            ))}
          </div>
          <div className="chart-plot">
            <div className="chart-grid-lines" aria-hidden="true">
              {chartTicks.map((tick) => <span key={tick} />)}
            </div>
            {hasChartSales ? (
              <div className="chart-bars" aria-hidden="true">
                {chartData.buckets.map((bucket) => {
                  const barHeight = (bucket.valueCents / chartScale) * 100;
                  return (
                    <div className="chart-bar-group" key={bucket.key} title={`${bucket.title}: ${formatCurrency(bucket.valueCents / 100)}`}>
                      {chartData.buckets.length <= 8 && bucket.valueCents > 0 && (
                        <span className="bar-value">
                          {compactCurrency.format(bucket.valueCents / 100)}
                        </span>
                      )}
                      <span
                        className={`chart-bar ${bucket.valueCents ? "" : "is-empty"}`}
                        style={{
                          height: `${barHeight}%`,
                          "--bar-height": `${barHeight}%`,
                        }}
                      />
                      <span className="bar-label">{bucket.label}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="empty-chart">
                <div className="empty-chart-lines" aria-hidden="true">
                  {chartTicks.map((tick) => <span key={tick} />)}
                </div>
                <p>No sales in this date range</p>
              </div>
            )}
          </div>
        </div>

        {period === "custom" && (
          <div className="report-date-fields">
            <label className="form-field">
              <span>Start date</span>
              <GenericInput
                type="date"
                value={startDate}
                max={endDate || today}
                onChange={(event) => handleStartDateChange(event.target.value)}
              />
            </label>
            <label className="form-field">
              <span>End date</span>
              <GenericInput
                type="date"
                value={endDate}
                min={startDate || undefined}
                max={today}
                onChange={(event) => handleEndDateChange(event.target.value)}
              />
            </label>
          </div>
        )}
        <p className="report-note">
          {period === "custom"
            ? "Choose the start and end dates for your custom report range."
            : "Choose a period from the arrow menu to update the chart. Preset periods end today."}{" "}
          Download the report when the range looks right.
        </p>
      </section>

      <section
        className="report-results panel-card"
        aria-labelledby="report-products-title"
      >
        <div className="section-heading">
          <div>
            <h3 id="report-products-title">Products sold</h3>
            <p>{startDate} – {endDate}</p>
          </div>
          <span className="count-pill">
            {report.products.length} {report.products.length === 1 ? "product" : "products"}
          </span>
        </div>

        {report.products.length ? (
          <div className="table-scroll report-table-scroll">
            <table className="data-table report-data-table">
              <thead>
                <tr>
                  <th>Product name</th>
                  <th className="align-right">Total qty sold</th>
                  <th className="align-right">Unit price</th>
                  <th className="align-right">Item total</th>
                </tr>
              </thead>
              <tbody>
                {report.products.map((product) => (
                  <tr key={product.key}>
                    <td className="table-strong">{product.name}</td>
                    <td className="align-right">{product.quantity}</td>
                    <td className="align-right">
                      {formatCurrency(product.totalCents / product.quantity / 100)}
                    </td>
                    <td className="align-right table-strong">
                      {formatCurrency(product.totalCents / 100)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ItemsBanner
            className="report-empty"
            title="No sales in this date range"
            description="Choose another period or adjust the start and end dates."
          />
        )}

        <div className="report-totals">
          <div>
            <span>Total items bought</span>
            <strong>{report.totalQuantity}</strong>
          </div>
          <div>
            <span>Total income</span>
            <strong>{formatCurrency(report.totalIncomeCents / 100)}</strong>
          </div>
        </div>
      </section>
    </section>
  );
}

export default Welcome;

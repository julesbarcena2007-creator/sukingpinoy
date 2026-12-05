import { Fragment, useEffect, useMemo, useState } from "react";
import sukingPinoyLogo from "./assets/suking-pinoy-logo.png";
import Buy from "./Buy";
import Sell from "./Sell";
import Deals from "./Deals";
import Welcome from "./Welcome";
import Login from "./Login";
import Profile from "./Profile";
import { apiRequest } from "./Global/api";
import Banner from "./Global/Banner";
import GenericButton from "./Global/GenericButton";
import ItemsBanner from "./Global/ItemsBanner";
import {
  formatCurrency,
  formatDate,
  getMonthlySales,
  getTimestamp,
  isInCurrentMonth,
} from "./Global/salesMetrics";
import "./App.css";

const navigation = [
  { id: "overview", label: "Overview", icon: "overview" },
  { id: "items", label: "Items", icon: "items" },
  { id: "sales", label: "Sales", icon: "sales" },
  { id: "deals", label: "Deals", icon: "deals" },
  { id: "reports", label: "Reports", icon: "reports" },
];

function Icon({ name, size = 18 }) {
  const paths = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    items: <><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" /><path d="m4.5 7.8 7.5 4.3 7.5-4.3M12 12v9" /></>,
    sales: <><path d="M5 20V10M12 20V4m7 16v-7" /><path d="M3 20h18" /></>,
    deals: <><path d="M20 13 13 20 3 10V3h7l10 10Z" /><circle cx="7.5" cy="7.5" r="1" /></>,
    reports: <><path d="M4 19V5m0 14h17" /><path d="m7 15 4-4 3 2 5-6" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  };

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

function App() {
  const [account, setAccount] = useState(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isWorkspaceLoading, setIsWorkspaceLoading] = useState(true);
  const [workspaceError, setWorkspaceError] = useState("");
  const [page, setPage] = useState("overview");
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [deals, setDeals] = useState([]);
  const [checkoutHistory, setCheckoutHistory] = useState([]);
  const [isAddItemOpen, setIsAddItemOpen] = useState(false);
  const [storeName, setStoreName] = useState("My Store");
  const [profileImage, setProfileImage] = useState("");
  const [now] = useState(() => new Date());

  useEffect(() => {
    let ignore = false;
    apiRequest("/auth/me")
      .then(({ account: currentAccount }) => {
        if (!ignore) {
          setAccount(currentAccount);
          setStoreName(currentAccount.storeName || "My Store");
          setProfileImage(currentAccount.profileImage || "");
        }
      })
      .catch((error) => {
        if (!ignore && error.status !== 401) {
          setWorkspaceError(error.message);
        }
      })
      .finally(() => {
        if (!ignore) setIsAuthReady(true);
      });

    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    if (!isAuthReady || !account) return undefined;
    let ignore = false;

    apiRequest("/workspace")
      .then((workspace) => {
        if (ignore) return;
        setItems(workspace.items);
        setCategories(workspace.categories);
        setDeals(workspace.deals);
        setCheckoutHistory(workspace.checkoutHistory);
      })
      .catch((error) => {
        if (ignore) return;
        if (error.status === 401) {
          setAccount(null);
        } else {
          setWorkspaceError(error.message);
        }
      })
      .finally(() => {
        if (!ignore) setIsWorkspaceLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [account, isAuthReady]);

  async function handleSignOut() {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
      setAccount(null);
      setItems([]);
      setCategories([]);
      setDeals([]);
      setCheckoutHistory([]);
      setStoreName("My Store");
      setProfileImage("");
      setPage("overview");
      setWorkspaceError("");
      setIsWorkspaceLoading(false);
    } catch (error) {
      setWorkspaceError(error.message);
    }
  }

  function handleSignIn(signedInAccount) {
    setWorkspaceError("");
    setIsWorkspaceLoading(true);
    setDeals([]);
    setAccount(signedInAccount);
    setStoreName(signedInAccount.storeName || "My Store");
    setProfileImage(signedInAccount.profileImage || "");
  }

  function handleProfileUpdated(updatedAccount) {
    setStoreName(updatedAccount.storeName);
    setProfileImage(updatedAccount.profileImage || "");
  }

  const monthSales = useMemo(
    () => getMonthlySales(checkoutHistory, 1)[0]?.value || 0,
    [checkoutHistory],
  );
  const monthlySales = useMemo(
    () => getMonthlySales(checkoutHistory, 6),
    [checkoutHistory],
  );
  const currentMonthOrders = useMemo(
    () =>
      checkoutHistory.filter((order) =>
        isInCurrentMonth(order.checkoutDate, now),
      ).length,
    [checkoutHistory, now],
  );
  const averageOrder = currentMonthOrders
    ? monthSales / currentMonthOrders
    : 0;
  const totalStock = items.reduce(
    (total, item) => total + Number(item.itemsQuantity || 0),
    0,
  );
  const recentOrders = [...checkoutHistory]
    .sort(
      (first, second) =>
        getTimestamp(second.checkoutDate) - getTimestamp(first.checkoutDate),
    )
    .slice(0, 4);
  const maxMonthlySales = Math.max(...monthlySales.map((month) => month.value), 0);
  const chartPoints = monthlySales
    .map((month, index) => {
      const x = monthlySales.length === 1 ? 50 : (index / (monthlySales.length - 1)) * 100;
      const y = maxMonthlySales
        ? 38 - (month.value / maxMonthlySales) * 28
        : 34;
      return `${x},${y}`;
    })
    .join(" ");

  function openAddItem() {
    setPage("items");
    setIsAddItemOpen(true);
  }

  const pageTitle =
    page === "profile"
      ? "Profile"
      : navigation.find((item) => item.id === page)?.label || "Overview";

  if (!isAuthReady) {
    return <main className="login-page"><p>Checking your account...</p></main>;
  }

  if (!account) {
    return <Login onSignIn={handleSignIn} />;
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <img className="app-brand-logo" src={sukingPinoyLogo} alt="Suking Pinoy logo" />
          <span>Suking Pinoy</span>
        </div>

        <div className="sidebar-section-label">Workspace</div>
        <nav className="primary-nav" aria-label="Main navigation">
          {navigation.map((item) => (
            <button
              className={`nav-link ${page === item.id ? "is-active" : ""}`}
              key={item.id}
              onClick={() => setPage(item.id)}
              type="button"
              aria-current={page === item.id ? "page" : undefined}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <section className="help-card">
            <span className="help-indicator" />
            <h2>Need a hand?</h2>
            <p>Your store activity and inventory are all in one place.</p>
            <button type="button" onClick={() => setPage("reports")}>
              View reports <Icon name="arrow" size={14} />
            </button>
          </section>
          <div className="account">
            <button
              className="account-profile"
              type="button"
              onClick={() => setPage("profile")}
              aria-current={page === "profile" ? "page" : undefined}
              aria-label={`Open ${storeName} profile`}
            >
              <span className="account-avatar" aria-hidden="true">
                {profileImage ? (
                  <img src={profileImage} alt="" />
                ) : (
                  storeName.trim().slice(0, 2).toUpperCase() || "ST"
                )}
              </span>
              <span className="account-profile-details">
                <strong>{storeName}</strong>
                <span>{account.email}</span>
              </span>
              <Icon name="arrow" size={15} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button
            type="button"
            className="mobile-brand"
            onClick={() => setPage("overview")}
            aria-label="Go to overview"
          >
            <img className="app-brand-logo" src={sukingPinoyLogo} alt="" />
            Suking Pinoy
          </button>
          <h1 className="topbar-title">{pageTitle}</h1>
          <div className="topbar-actions">
            <span className="date-pill">{formatDate(now, { month: "short", day: "numeric" })}</span>
            <button
              className="mobile-profile-button"
              type="button"
              onClick={() => setPage("profile")}
              aria-current={page === "profile" ? "page" : undefined}
            >
              Profile
            </button>
            {page !== "reports" && page !== "profile" && page !== "deals" && (
              <GenericButton onClick={openAddItem}>
                <Icon name="plus" size={16} />
                <span>Add item</span>
              </GenericButton>
            )}
          </div>
        </header>

        {workspaceError ? (
          <section className="page-content"><Banner message={workspaceError} /></section>
        ) : isWorkspaceLoading ? (
          <section className="page-content"><p role="status">Loading your store data...</p></section>
        ) : (
          <>
            {page === "overview" && (
          <section className="page-content overview-page">
            <div className="page-intro">
              <div>
                <p className="eyebrow">{formatDate(now, { weekday: "long", month: "long", day: "numeric" })}</p>
                <h2>Good morning, Store owner.</h2>
                <p className="muted">Here&apos;s how your store is performing this month.</p>
              </div>
              <span className="live-pill"><span /> Live data</span>
            </div>

            <div className="metric-grid overview-metrics">
              <article className="metric-card metric-card-highlight">
                <div className="metric-card-heading"><span>Total sales</span><span className="metric-icon"><Icon name="reports" size={15} /></span></div>
                <strong>{formatCurrency(monthSales)}</strong>
                <span className="metric-footnote">This month</span>
                <svg className="sparkline" viewBox="0 0 100 42" preserveAspectRatio="none" aria-label="Sales over the last six months">
                  <polyline points={chartPoints} />
                </svg>
              </article>
              <article className="metric-card">
                <div className="metric-card-heading"><span>Orders</span><span className="metric-tag">MTD</span></div>
                <strong>{currentMonthOrders}</strong>
                <span className="metric-footnote">This month</span>
              </article>
              <article className="metric-card">
                <div className="metric-card-heading"><span>Average order</span><span className="metric-tag">MTD</span></div>
                <strong>{formatCurrency(averageOrder)}</strong>
                <span className="metric-footnote">This month</span>
              </article>
              <article className="metric-card">
                <div className="metric-card-heading"><span>Items in stock</span><span className="metric-tag">LIVE</span></div>
                <strong>{totalStock}</strong>
                <span className="metric-footnote">{items.filter((item) => item.variants?.length
                  ? item.variants.some((variant) => Number(variant.itemsQuantity) <= 10)
                  : Number(item.itemsQuantity) <= 10).length} low-stock items</span>
              </article>
            </div>

            <section className="section-block">
              <div className="section-heading">
                <div><h3>What would you like to do?</h3><p>Quick shortcuts to keep your business moving.</p></div>
              </div>
              <div className="shortcut-grid">
                <button className="shortcut-card" type="button" onClick={openAddItem}>
                  <span className="shortcut-icon shortcut-blue"><Icon name="plus" /></span>
                  <span><strong>Add a new item</strong><small>Create a product and update stock.</small></span>
                  <Icon name="arrow" size={15} />
                </button>
                <button className="shortcut-card" type="button" onClick={() => setPage("sales")}>
                  <span className="shortcut-icon shortcut-red"><Icon name="sales" /></span>
                  <span><strong>View all sales</strong><small>Review orders and payments.</small></span>
                  <Icon name="arrow" size={15} />
                </button>
                <button className="shortcut-card" type="button" onClick={() => setPage("reports")}>
                  <span className="shortcut-icon shortcut-yellow"><Icon name="reports" /></span>
                  <span><strong>Open reports</strong><small>Explore your store performance.</small></span>
                  <Icon name="arrow" size={15} />
                </button>
              </div>
            </section>

            <section className="section-block recent-section">
              <div className="section-heading">
                <div><h3>Recent sales</h3><p>Your latest customer orders.</p></div>
                <button className="text-button" type="button" onClick={() => setPage("sales")}>View all <Icon name="arrow" size={14} /></button>
              </div>
              {recentOrders.length ? (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Date</th><th>Payment</th><th className="align-right">Amount</th></tr></thead>
                    <tbody>
                      {recentOrders.map((order, index) => {
                        const hasMoreItems = order.Item.length > 3;
                        const receiptId = `recent-sale-receipt-${order.id}`;
                        return (
                          <Fragment key={`${order.checkoutDate}-${index}`}>
                            <tr
                              className="recent-sale-row"
                              tabIndex={hasMoreItems ? 0 : undefined}
                              aria-describedby={hasMoreItems ? receiptId : undefined}
                            >
                              <td className="table-strong">#{String(order.id).padStart(4, "0")}</td>
                              <td>{order.customer || "Walk-in customer"}</td>
                              <td>
                                {order.Item.slice(0, 3).map((line) => `${line.isFree ? "FREE " : ""}${line.name}${line.variantName ? ` (${line.variantName})` : ""} × ${line.qty}`).join(", ") || "—"}
                                {hasMoreItems && <span className="recent-sale-more"> +{order.Item.length - 3} more</span>}
                              </td>
                              <td>{formatDate(order.checkoutDate, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                              <td><span className="status-pill">{order.paymentMethod || "Paid"}</span></td>
                              <td className="align-right table-strong">{formatCurrency(order.totalPrice)}</td>
                            </tr>
                            {hasMoreItems && (
                              <tr className="recent-receipt-row">
                                <td colSpan="6">
                                  <section className="recent-sale-receipt" id={receiptId}>
                                    <div className="receipt-heading">
                                      <strong>Sale receipt</strong>
                                      <span>#{String(order.id).padStart(4, "0")}</span>
                                    </div>
                                    <div className="receipt-details">
                                      <span>{order.customer || "Walk-in customer"}</span>
                                      <span>{formatDate(order.checkoutDate, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}</span>
                                      <span>{order.paymentMethod || "Paid"}</span>
                                    </div>
                                    <ul>
                                      {order.Item.map((line, lineIndex) => (
                                        <li key={`${line.productId}-${lineIndex}`}>
                                          <span>{line.name}{line.variantName ? ` (${line.variantName})` : ""} <small>× {line.qty}{line.isFree ? ` · Free with ${line.dealName}` : ""}</small></span>
                                          <strong>{formatCurrency(line.price * line.qty)}{line.discountAmount > 0 && <small className="receipt-discount"> Saved {formatCurrency(line.discountAmount * line.qty)}</small>}</strong>
                                        </li>
                                      ))}
                                    </ul>
                                    <div className="receipt-total">
                                      <span>Total</span>
                                      <strong>{formatCurrency(order.totalPrice)}</strong>
                                    </div>
                                  </section>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ItemsBanner
                  className="compact-empty"
                  icon={<Icon name="sales" size={20} />}
                  title="No sales yet"
                  description="Completed checkouts will appear here."
                >
                  <GenericButton variant="secondary" onClick={() => setPage("sales")}>
                    Go to sales
                  </GenericButton>
                </ItemsBanner>
              )}
            </section>
          </section>
            )}

            {page === "items" && (
              <Sell
                items={items}
                setItems={setItems}
                categories={categories}
                setCategories={setCategories}
                isDrawerOpen={isAddItemOpen}
                setIsDrawerOpen={setIsAddItemOpen}
              />
            )}
            {page === "sales" && (
              <Buy
                setPage={setPage}
                items={items}
                setItems={setItems}
                deals={deals}
                setDeals={setDeals}
                checkoutHistory={checkoutHistory}
                setCheckoutHistory={setCheckoutHistory}
                categories={categories}
              />
            )}
            {page === "deals" && (
              <Deals items={items} deals={deals} setDeals={setDeals} />
            )}
            {page === "reports" && <Welcome checkoutHistory={checkoutHistory} />}
            {page === "profile" && (
              <Profile
                account={account}
                storeName={storeName}
                profileImage={profileImage}
                onProfileUpdated={handleProfileUpdated}
                onSignOut={handleSignOut}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default App;

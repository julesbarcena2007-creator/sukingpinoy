import { Fragment, useMemo, useState } from "react";
import {
  formatCurrency,
  formatDate,
  getTimestamp,
} from "./Global/salesMetrics";
import { getAvailableBundleQuantity } from "./Global/dealRules";
import { formatItemPrice } from "./Global/productMetrics";
import { apiRequest } from "./Global/api";
import Banner from "./Global/Banner";
import GenericButton from "./Global/GenericButton";
import GenericInput from "./Global/GenericInput";
import ItemsBanner from "./Global/ItemsBanner";

function Buy({
  setPage,
  items,
  setItems,
  deals,
  setDeals,
  checkoutHistory,
  setCheckoutHistory,
  categories,
}) {
  const [cartItems, setCartItems] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [customer, setCustomer] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("GCash");
  const [message, setMessage] = useState("");
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [expandedSaleId, setExpandedSaleId] = useState(null);
  const [selectedVariantIds, setSelectedVariantIds] = useState({});
  const [expandedPromoId, setExpandedPromoId] = useState(null);
  const [promoSelections, setPromoSelections] = useState({});

  const catalogItems = [
    ...items.map((item) => ({ ...item, isPromo: false, catalogKey: `product:${item.id}` })),
    ...deals.filter((deal) => deal.isAvailable).map((deal) => ({
      ...deal,
      dealId: deal.id,
      id: `promo-${deal.id}`,
      isPromo: true,
      catalogKey: `promo:${deal.id}`,
      variants: deal.variants || [],
    })),
  ].sort((first, second) =>
    first.itemsName.localeCompare(second.itemsName, undefined, { sensitivity: "base" }),
  );
  const categoryOptions = useMemo(
    () => ["All", ...new Set([
      ...categories.map((category) => category.name),
      ...catalogItems.map((item) => item.category).filter(Boolean),
    ])],
    [categories, catalogItems],
  );
  const visibleItems = catalogItems.filter((item) => {
    const matchesSearch = `${item.itemsName} ${item.sku || ""} ${item.description || ""}`
      .toLowerCase()
      .includes(search.trim().toLowerCase());
    const matchesCategory =
      selectedCategory === "All" || item.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });
  const totalQuantity = cartItems.reduce(
    (total, cartItem) => total + cartItem.quantity * (
      cartItem.isPromo ? cartItem.buyQuantity + cartItem.getQuantity : 1
    ),
    0,
  );
  const subtotal = cartItems.reduce(
    (total, cartItem) => total + cartItem.itemsPrice * cartItem.quantity,
    0,
  );
  const totalQuantityWithFree = totalQuantity;
  const allOrders = [...checkoutHistory].sort(
    (first, second) =>
      getTimestamp(second.checkoutDate) - getTimestamp(first.checkoutDate),
  );

  function getReservedVariantQuantity(productId, variantId) {
    const key = variantId == null ? "base" : String(variantId);
    return cartItems.reduce((total, cartItem) => {
      if (cartItem.isPromo) {
        if (String(cartItem.productId) !== String(productId)) return total;
        const quantityPerBundle =
          Number(cartItem.buyMix[key] || 0) + Number(cartItem.freeMix[key] || 0);
        return total + quantityPerBundle * cartItem.quantity;
      }
      if (
        String(cartItem.id) === String(productId) &&
        String(cartItem.variantId ?? "base") === key
      ) {
        return total + cartItem.quantity;
      }
      return total;
    }, 0);
  }

  function makeMix(variants, quantity) {
    if (!variants.length) return { base: quantity };
    return Object.fromEntries(variants.map((variant, index) => [
      String(variant.id),
      index === 0 ? quantity : 0,
    ]));
  }

  function getPromoSelection(deal) {
    const stored = promoSelections[String(deal.dealId)];
    if (stored) return stored;
    return {
      buyMix: makeMix(deal.variants, deal.variants.length ? 0 : deal.buyQuantity),
      freeMix: makeMix(deal.variants, deal.variants.length ? 0 : deal.getQuantity),
    };
  }

  function togglePromoSelection(deal) {
    const key = String(deal.dealId);
    setExpandedPromoId((current) => current === key ? null : key);
    setPromoSelections((current) => current[key]
      ? current
      : {
        ...current,
        [key]: {
          buyMix: makeMix(deal.variants, deal.variants.length ? 0 : deal.buyQuantity),
          freeMix: makeMix(deal.variants, deal.variants.length ? 0 : deal.getQuantity),
        },
      });
    setMessage("");
  }

  function updatePromoSelection(deal, componentType, variantId, change) {
    const selection = getPromoSelection(deal);
    const mixKey = componentType === "buy" ? "buyMix" : "freeMix";
    const expected = componentType === "buy" ? deal.buyQuantity : deal.getQuantity;
    const variantKey = String(variantId ?? "base");
    const total = Object.values(selection[mixKey]).reduce((sum, amount) => sum + Number(amount), 0);
    const currentQuantity = Number(selection[mixKey][variantKey] || 0);
    if (
      (change > 0 && total >= expected) ||
      (change < 0 && currentQuantity <= 0)
    ) {
      return;
    }

    const currentTotalForVariant =
      Number(selection.buyMix[variantKey] || 0) +
      Number(selection.freeMix[variantKey] || 0);
    if (change > 0) {
      const sourceItem = items.find((item) => String(item.id) === String(deal.productId));
      const variant = deal.variants.find((choice) => String(choice.id) === variantKey);
      const stock = Number(variant?.itemsQuantity ?? sourceItem?.itemsQuantity ?? 0);
      if (
        getReservedVariantQuantity(deal.productId, variantId) +
        currentTotalForVariant >= stock
      ) {
        setMessage(`Not enough stock for ${variant?.name || sourceItem?.itemsName || "this item"}.`);
        return;
      }
    }

    setMessage("");
    setPromoSelections((current) => {
      const existing = current[String(deal.dealId)] || selection;
      return {
        ...current,
        [String(deal.dealId)]: {
          ...existing,
          [mixKey]: {
            ...existing[mixKey],
            [variantKey]: Math.max(0, Number(existing[mixKey][variantKey] || 0) + change),
          },
        },
      };
    });
  }

  function getAvailablePromoBundles(deal) {
    const sourceItem = items.find((item) => String(item.id) === String(deal.productId));
    if (!sourceItem) return 0;
    const reservedQuantity = sourceItem.variants?.length
      ? sourceItem.variants.reduce(
        (total, variant) => total + getReservedVariantQuantity(sourceItem.id, variant.id),
        0,
      )
      : getReservedVariantQuantity(sourceItem.id, null);
    const reservedFreeQuantity = cartItems.reduce(
      (total, cartItem) => total + (
        cartItem.isPromo && String(cartItem.dealId) === String(deal.id)
          ? cartItem.quantity * deal.getQuantity
          : 0
      ),
      0,
    );
    const stockLimitedBundles = Math.floor(
      (Number(sourceItem.itemsQuantity) - reservedQuantity) /
      (deal.buyQuantity + deal.getQuantity),
    );
    const capLimitedBundles = Math.floor(
      (deal.maxFreeQuantity - reservedFreeQuantity) / deal.getQuantity,
    );
    return Math.max(0, Math.min(
      Number(deal.itemsQuantity),
      stockLimitedBundles,
      capLimitedBundles,
    ));
  }

  function addPromoToCart(item, selection) {
    const buyTotal = Object.values(selection.buyMix).reduce((sum, amount) => sum + Number(amount), 0);
    const freeTotal = Object.values(selection.freeMix).reduce((sum, amount) => sum + Number(amount), 0);
    if (buyTotal !== item.buyQuantity || freeTotal !== item.getQuantity) {
      setMessage(`Choose exactly ${item.buyQuantity} paid and ${item.getQuantity} free variant units.`);
      return;
    }
    if (getAvailablePromoBundles(item) < 1) {
      setMessage(`There is not enough stock to add another ${item.itemsName} bundle.`);
      return;
    }

    const mixSignature = item.variants.length
      ? item.variants.map((variant) => {
        const key = String(variant.id);
        return `${key}:${selection.buyMix[key] || 0}:${selection.freeMix[key] || 0}`;
      }).join("|")
      : `base:${selection.buyMix.base}:${selection.freeMix.base}`;
    const cartKey = `promo:${item.dealId}:${mixSignature}`;
    setCartItems((current) => {
      const existing = current.find((cartItem) => cartItem.cartKey === cartKey);
      if (existing) {
        return current.map((cartItem) => cartItem.cartKey === cartKey
          ? { ...cartItem, quantity: cartItem.quantity + 1 }
          : cartItem);
      }
      return [...current, {
        ...item,
        cartKey,
        quantity: 1,
        buyMix: { ...selection.buyMix },
        freeMix: { ...selection.freeMix },
      }];
    });
    setExpandedPromoId(null);
    setMessage("");
  }

  function addToCart(item, variantId = null) {
    if (item.isPromo) {
      addPromoToCart(item, getPromoSelection(item));
      return;
    }

    const variant = item.variants?.find(
      (choice) => String(choice.id) === String(variantId),
    );
    if (item.variants?.length && !variant) {
      setMessage(`Choose a flavor for ${item.itemsName}.`);
      return;
    }

    const cartKey = `${item.id}:${variant?.id ?? "base"}`;
    const availableStock = Number(variant?.itemsQuantity ?? item.itemsQuantity);
    if (getReservedVariantQuantity(item.id, variant?.id ?? null) >= availableStock) {
      setMessage(`There is not enough stock${variant ? ` for ${variant.name}` : ""}.`);
      return;
    }

    setMessage("");
    setCartItems((current) => {
      const currentItem = current.find((cartItem) => cartItem.cartKey === cartKey);
      if (currentItem) {
        return current.map((cartItem) =>
          cartItem.cartKey === cartKey
            ? { ...cartItem, quantity: cartItem.quantity + 1 }
            : cartItem,
        );
      }
      return [...current, {
        ...item,
        cartKey,
        variantId: variant?.id ?? null,
        variantName: variant?.name || "",
        image: variant?.image || item.image || "",
        itemsPrice: Number(variant?.itemsPrice ?? item.itemsPrice),
        itemsQuantity: availableStock,
        quantity: 1,
      }];
    });
  }

  function updateCartQuantity(cartKey, amount) {
    setMessage("");
    const cartItem = cartItems.find((item) => item.cartKey === cartKey);
    if (amount > 0 && cartItem?.isPromo && getAvailablePromoBundles(cartItem) < 1) {
      setMessage(`There is not enough stock for another ${cartItem.itemsName} bundle.`);
      return;
    }
    setCartItems((current) =>
      current
        .map((cartItem) =>
          cartItem.cartKey === cartKey
            ? { ...cartItem, quantity: cartItem.quantity + amount }
            : cartItem,
        )
        .filter((cartItem) => cartItem.quantity > 0),
    );
  }

  function formatPromoMix(cartItem, mix) {
    const components = cartItem.variants.length
      ? cartItem.variants.map((variant) => ({
        name: variant.name,
        quantity: Number(mix[String(variant.id)] || 0),
      }))
      : [{ name: cartItem.productName, quantity: Number(mix.base || 0) }];
    return components
      .filter((component) => component.quantity > 0)
      .map((component) => `${component.name} × ${component.quantity}`)
      .join(", ");
  }

  function getCartErrors() {
    const stockDemand = new Map();
    const freeByDeal = new Map();
    const addDemand = (productId, variantId, quantity) => {
      const key = `${productId}:${variantId ?? "base"}`;
      stockDemand.set(key, (stockDemand.get(key) || 0) + quantity);
    };
    for (const cartItem of cartItems) {
      if (!cartItem.isPromo) {
        addDemand(cartItem.id, cartItem.variantId, cartItem.quantity);
        continue;
      }
      const buyTotal = Object.values(cartItem.buyMix).reduce((sum, amount) => sum + Number(amount), 0);
      const freeTotal = Object.values(cartItem.freeMix).reduce((sum, amount) => sum + Number(amount), 0);
      if (buyTotal !== cartItem.buyQuantity) {
        return `Paid variant quantities for ${cartItem.itemsName} must total ${cartItem.buyQuantity}.`;
      }
      if (freeTotal !== cartItem.getQuantity) {
        return `Free variant quantities for ${cartItem.itemsName} must total ${cartItem.getQuantity}.`;
      }
      const freeQuantity = cartItem.quantity * cartItem.getQuantity;
      const dealFreeTotal = (freeByDeal.get(String(cartItem.dealId)) || 0) + freeQuantity;
      freeByDeal.set(String(cartItem.dealId), dealFreeTotal);
      if (dealFreeTotal > cartItem.maxFreeQuantity) {
        return `${cartItem.itemsName} exceeds its maximum free quantity per checkout.`;
      }
      for (const [variantId, quantity] of Object.entries(cartItem.buyMix)) {
        addDemand(cartItem.productId, variantId === "base" ? null : variantId, Number(quantity) * cartItem.quantity);
      }
      for (const [variantId, quantity] of Object.entries(cartItem.freeMix)) {
        addDemand(cartItem.productId, variantId === "base" ? null : variantId, Number(quantity) * cartItem.quantity);
      }
    }
    for (const [key, quantity] of stockDemand) {
      const [productId, variantId] = key.split(":");
      const product = items.find((choice) => String(choice.id) === productId);
      const variant = product?.variants?.find((choice) => String(choice.id) === variantId);
      const available = Number(variant?.itemsQuantity ?? product?.itemsQuantity ?? 0);
      if (quantity > available) {
        return `Not enough stock for ${product?.itemsName || "an item"}${variant ? ` (${variant.name})` : ""}.`;
      }
    }
    return "";
  }

  async function handleCheckout(event) {
    event.preventDefault();
    if (!cartItems.length) {
      setMessage("Add at least one item to the order before checking out.");
      return;
    }
    const cartError = getCartErrors();
    if (cartError) {
      setMessage(cartError);
      return;
    }

    setIsCheckingOut(true);
    setMessage("");
    try {
      const { sale } = await apiRequest("/sales", {
        method: "POST",
        body: {
          customerName: customer.trim(),
          paymentMethod,
          items: cartItems.map((cartItem) => cartItem.isPromo
            ? {
              dealId: cartItem.dealId,
              quantity: cartItem.quantity,
              buyVariants: cartItem.variants.length
                ? cartItem.variants.map((variant) => ({
                  variantId: variant.id,
                  quantity: Number(cartItem.buyMix[String(variant.id)] || 0),
                })).filter((component) => component.quantity > 0)
                : [{ variantId: null, quantity: Number(cartItem.buyMix.base || 0) }],
              freeVariants: cartItem.variants.length
                ? cartItem.variants.map((variant) => ({
                  variantId: variant.id,
                  quantity: Number(cartItem.freeMix[String(variant.id)] || 0),
                })).filter((component) => component.quantity > 0)
                : [{ variantId: null, quantity: Number(cartItem.freeMix.base || 0) }],
            }
            : {
              productId: cartItem.id,
              variantId: cartItem.variantId,
              quantity: cartItem.quantity,
            }),
        },
      });
      const soldQuantities = new Map();
      for (const deduction of sale.stockDeductions) {
        const key = `${deduction.productId}:${deduction.variantId ?? "base"}`;
        soldQuantities.set(key, (soldQuantities.get(key) || 0) + deduction.quantity);
      }
      setItems((currentItems) =>
        currentItems.map((item) => {
          let quantitySold = 0;
          const variants = (item.variants || []).map((variant) => {
            const sold = soldQuantities.get(`${item.id}:${variant.id}`) || 0;
            quantitySold += sold;
            return sold
              ? { ...variant, itemsQuantity: Number(variant.itemsQuantity) - sold }
              : variant;
          });
          if (!variants.length) {
            quantitySold = soldQuantities.get(`${item.id}:base`) || 0;
          }
          return quantitySold
            ? {
              ...item,
              itemsQuantity: Number(item.itemsQuantity) - quantitySold,
              variants,
            }
            : item;
        }),
      );
      setDeals((currentDeals) =>
        currentDeals.map((deal) => {
          const quantitySold = sale.stockDeductions
            .filter((deduction) => String(deduction.productId) === String(deal.productId))
            .reduce((total, deduction) => total + deduction.quantity, 0);
          if (!quantitySold) return deal;
          const sourceItem = items.find(
            (item) => String(item.id) === String(deal.productId),
          );
          const remainingStock = Math.max(
            0,
            Number(sourceItem?.itemsQuantity || 0) - quantitySold,
          );
          return {
            ...deal,
            itemsQuantity: getAvailableBundleQuantity(
              remainingStock,
              deal.buyQuantity,
              deal.getQuantity,
              deal.maxFreeQuantity,
            ),
          };
        }),
      );
      setCheckoutHistory((currentHistory) => [sale, ...currentHistory]);
      setCartItems([]);
      setCustomer("");
      setMessage("Sale completed and inventory updated.");
    } catch (requestError) {
      setMessage(requestError.message);
    } finally {
      setIsCheckingOut(false);
    }
  }

  const cartValidationError = getCartErrors();

  return (
    <section className="page-content sales-page">
      <div className="sales-toolbar">
        <div>
          <p className="eyebrow">Point of sale</p>
          <h2>Create a new sale.</h2>
          <p className="muted">Select products, review the cart, and take payment.</p>
        </div>
        <span className="register-pill"><span /> Register open</span>
      </div>

      <div className="pos-layout">
        <section className="pos-catalog panel-card">
          <div className="catalog-controls">
            <label className="search-field">
              <span className="sr-only">Search items</span>
              <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></svg>
              <GenericInput
                type="search"
                placeholder="Search items..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <span className="availability-label">{visibleItems.length} items available</span>
          </div>
          <div className="category-tabs" aria-label="Filter by category">
            {categoryOptions.map((category) => (
              <button
                type="button"
                key={category}
                className={`category-tab ${selectedCategory === category ? "is-selected" : ""}`}
                onClick={() => setSelectedCategory(category)}
              >
                {category}
              </button>
            ))}
          </div>
          {visibleItems.length ? (
            <div className="product-grid">
              {visibleItems.map((item, index) => {
                const variants = item.variants || [];
                const selectedVariantId = selectedVariantIds[item.id] ?? variants[0]?.id;
                const selectedVariant = variants.find(
                  (variant) => String(variant.id) === String(selectedVariantId),
                );
                const stock = Number(
                  item.isPromo ? item.itemsQuantity : selectedVariant?.itemsQuantity ?? item.itemsQuantity,
                ) || 0;
                const totalStock = Number(item.itemsQuantity) || 0;
                const disabled = stock < 1;
                const productImage = item.isPromo ? item.image : selectedVariant?.image || item.image;
                const promoSelection = item.isPromo ? getPromoSelection(item) : null;
                const isPromoExpanded = item.isPromo && expandedPromoId === String(item.dealId);
                const buySelected = promoSelection
                  ? Object.values(promoSelection.buyMix).reduce((sum, amount) => sum + Number(amount), 0)
                  : 0;
                const freeSelected = promoSelection
                  ? Object.values(promoSelection.freeMix).reduce((sum, amount) => sum + Number(amount), 0)
                  : 0;
                const selectionComplete = buySelected === item.buyQuantity && freeSelected === item.getQuantity;
                return (
                  <article className={`product-card ${variants.length && !item.isPromo ? "product-card-has-variants" : ""} ${isPromoExpanded ? "product-card-promo-expanded" : ""}`} key={item.catalogKey}>
                    <div className={`product-placeholder product-tone-${index % 4}`}>
                      {productImage ? (
                        <img src={productImage} alt="" />
                      ) : (
                        <span>{item.itemsName.slice(0, 2).toUpperCase()}</span>
                      )}
                    </div>
                    <div className="product-info">
                      <div>
                        <strong>{item.itemsName}</strong>
                        <small>{item.isPromo ? `Promo bundle · ${stock} available` : `${item.category || "Others"} · ${variants.length
                          ? `${totalStock} in stock · ${variants.length} variants`
                          : `${stock} in stock`}`}</small>
                        {item.isPromo && (
                          <small>Buy {item.buyQuantity}, get {item.getQuantity} free · Source: {item.productName}</small>
                        )}
                        {item.isPromo && item.description && <small>{item.description}</small>}
                      </div>
                      {variants.length > 0 && !item.isPromo && (
                        <label className="product-variant-field">
                          <span className="sr-only">Choose a flavor for {item.itemsName}</span>
                          <select
                            value={selectedVariant ? String(selectedVariant.id) : ""}
                            onChange={(event) => setSelectedVariantIds((current) => ({
                              ...current,
                              [item.id]: event.target.value,
                            }))}
                          >
                            {variants.map((variant) => (
                              <option key={variant.id} value={variant.id}>
                                {variant.name} · {formatCurrency(variant.itemsPrice)} · {variant.itemsQuantity} in stock
                              </option>
                            ))}
                          </select>
                          <small>{stock} in stock</small>
                        </label>
                      )}
                      <div className="product-price-row">
                        <b>{item.isPromo ? formatCurrency(item.itemsPrice) : formatItemPrice(item)}</b>
                        <button
                          type="button"
                          className={`add-product-button ${item.isPromo ? "promo-config-button" : ""}`}
                          onClick={() => item.isPromo
                            ? togglePromoSelection(item)
                            : addToCart(item, selectedVariant?.id ?? null)}
                          disabled={disabled || (variants.length > 0 && !item.isPromo && !selectedVariant)}
                          aria-label={item.isPromo
                            ? `${isPromoExpanded ? "Close" : "Choose variants for"} ${item.itemsName}`
                            : `Add ${item.itemsName}${selectedVariant ? ` ${selectedVariant.name}` : ""} to order`}
                        >{item.isPromo ? (isPromoExpanded ? "−" : "Choose") : "+"}</button>
                      </div>
                      {isPromoExpanded && (
                        <div className="promo-catalog-selection">
                          {variants.length ? (
                            <>
                              {[
                                ["buyMix", "Variants to buy", item.buyQuantity],
                                ["freeMix", "Free variants", item.getQuantity],
                              ].map(([mixKey, label, expected]) => {
                                const selectedQuantity = mixKey === "buyMix" ? buySelected : freeSelected;
                                return (
                                  <section className="promo-selection-group" key={mixKey}>
                                    <div className="promo-selection-heading">
                                      <strong>{label}</strong>
                                      <small>{selectedQuantity} of {expected} selected</small>
                                    </div>
                                    {variants.map((variant) => {
                                      const variantKey = String(variant.id);
                                      const quantity = Number(promoSelection[mixKey][variantKey] || 0);
                                      const pendingVariantQuantity =
                                        Number(promoSelection.buyMix[variantKey] || 0) +
                                        Number(promoSelection.freeMix[variantKey] || 0);
                                      const reserved = getReservedVariantQuantity(item.productId, variant.id);
                                      const availableStock = Math.max(
                                        0,
                                        Number(variant.itemsQuantity) - reserved - pendingVariantQuantity,
                                      );
                                      const canIncrease =
                                        selectedQuantity < expected &&
                                        reserved + pendingVariantQuantity < Number(variant.itemsQuantity);
                                      return (
                                        <div className="promo-selection-row" key={variant.id}>
                                          <span>{variant.name}<small>{availableStock} available</small></span>
                                          <div className="quantity-control">
                                            <button
                                              type="button"
                                              onClick={() => updatePromoSelection(item, mixKey === "buyMix" ? "buy" : "free", variant.id, -1)}
                                              disabled={quantity < 1}
                                              aria-label={`Remove one ${variant.name} from ${label}`}
                                            >−</button>
                                            <span>{quantity}</span>
                                            <button
                                              type="button"
                                              onClick={() => updatePromoSelection(item, mixKey === "buyMix" ? "buy" : "free", variant.id, 1)}
                                              disabled={!canIncrease}
                                              aria-label={`Add one ${variant.name} to ${label}`}
                                            >+</button>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </section>
                                );
                              })}
                            </>
                          ) : (
                            <div className="promo-fixed-components">
                              <span>Buy {item.buyQuantity} × {item.productName}</span>
                              <span>Get {item.getQuantity} × {item.productName} free</span>
                            </div>
                          )}
                          <GenericButton
                            className="promo-confirm-button"
                            type="button"
                            disabled={!selectionComplete || getAvailablePromoBundles(item) < 1}
                            onClick={() => addPromoToCart(item, promoSelection)}
                          >
                            Add bundle to order
                          </GenericButton>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <ItemsBanner
              className="catalog-empty"
              icon="＋"
              title={catalogItems.length ? "No items match your search" : "No items to sell yet"}
              description={catalogItems.length ? "Try another search or category." : "Add items or promo bundles to start a sale."}
            >
              {!catalogItems.length && (
                <GenericButton variant="secondary" onClick={() => setPage("items")}>
                  Go to items
                </GenericButton>
              )}
            </ItemsBanner>
          )}
        </section>

        <form className="order-panel panel-card" onSubmit={handleCheckout}>
          <div className="order-panel-heading">
            <div><h3>Current order</h3><span>{totalQuantityWithFree} {totalQuantityWithFree === 1 ? "item" : "items"}</span></div>
            {!!cartItems.length && <button className="text-button text-button-subtle" type="button" onClick={() => { setCartItems([]); setMessage(""); }}>Clear</button>}
          </div>
          <div className="cart-line-items">
            {cartItems.length ? cartItems.map((item) => (
            <div className="cart-line" key={item.cartKey}>
                {item.image ? (
                  <img className="cart-item-avatar cart-item-image" src={item.image} alt="" />
                ) : (
                  <div className="cart-item-avatar">{item.itemsName.slice(0, 2).toUpperCase()}</div>
                )}
                <div className="cart-item-detail">
                  <strong>{item.itemsName}</strong>
                  {!item.isPromo && item.variantName && (
                    <small className="cart-item-variant">Variant: {item.variantName}</small>
                  )}
                  <small>{formatCurrency(item.itemsPrice)} {item.isPromo ? "per bundle" : "each"}</small>
                  {item.isPromo && (
                    <div className="promo-cart-components">
                      <small>Buy: {formatPromoMix(item, item.buyMix)}</small>
                      <small>Get free: {formatPromoMix(item, item.freeMix)}</small>
                    </div>
                  )}
                  <div className="quantity-control">
                    <button type="button" onClick={() => updateCartQuantity(item.cartKey, -1)} aria-label={`Remove one ${item.itemsName}`}>−</button>
                    <span>{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => item.isPromo
                        ? updateCartQuantity(item.cartKey, 1)
                        : addToCart(item, item.variantId)}
                      disabled={item.isPromo ? getAvailablePromoBundles(item) < 1 : getReservedVariantQuantity(item.id, item.variantId) >= Number(item.itemsQuantity)}
                      aria-label={`Add one ${item.itemsName}`}
                    >+</button>
                  </div>
                </div>
                <strong className="cart-line-total">
                  {formatCurrency(item.itemsPrice * item.quantity)}
                </strong>
              </div>
            )) : (
              <div className="cart-empty">Your cart is empty. Select an item to add it to this order.</div>
            )}
          </div>
          {cartValidationError && <p className="cart-deal-error" role="alert">{cartValidationError}</p>}

          <label className="form-field customer-field">
            <span>Customer <small>Optional</small></span>
            <GenericInput
              placeholder="Name or email address"
              value={customer}
              onChange={(event) => setCustomer(event.target.value)}
            />
          </label>

          <fieldset className="payment-methods">
            <legend>Payment method</legend>
            <div>
              {["GCash", "PayMaya", "Cash", "Other"].map((method) => (
                <button
                  type="button"
                  key={method}
                  className={paymentMethod === method ? "is-selected" : ""}
                  onClick={() => setPaymentMethod(method)}
                >{method}</button>
              ))}
            </div>
          </fieldset>

          <div className="order-totals">
            <div><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
            <div><span>Total</span><strong>{formatCurrency(subtotal)}</strong></div>
          </div>
          <Banner
            message={message}
            variant={message.startsWith("Sale") ? "success" : "error"}
          />
          <GenericButton className="checkout-button" type="submit" disabled={!cartItems.length || isCheckingOut || Boolean(cartValidationError)}>
            {isCheckingOut ? "Saving sale..." : <>Complete sale <span>{formatCurrency(subtotal)}</span></>}
          </GenericButton>
        </form>
      </div>

      <section className="section-block sales-history">
        <div className="section-heading">
          <div><h3>Recent sales</h3><p>Completed orders from this session.</p></div>
          <span className="count-pill">{allOrders.length} {allOrders.length === 1 ? "order" : "orders"}</span>
        </div>
        {allOrders.length ? (
          <div className="table-scroll panel-card">
            <table className="data-table">
              <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Date</th><th>Payment</th><th className="align-right">Amount</th></tr></thead>
              <tbody>
                {allOrders.map((order, index) => {
                  const hasMoreItems = order.Item.length > 3 ||
                    order.Item.some((line) => line.dealComponents?.length);
                  const isExpanded = expandedSaleId === order.id;
                  const receiptId = `sales-history-receipt-${order.id}`;
                  return (
                    <Fragment key={`${order.checkoutDate}-${index}`}>
                      <tr
                        className={hasMoreItems ? "sales-history-row" : undefined}
                        tabIndex={hasMoreItems ? 0 : undefined}
                        aria-expanded={hasMoreItems ? isExpanded : undefined}
                        aria-controls={hasMoreItems ? receiptId : undefined}
                        onClick={hasMoreItems ? () => setExpandedSaleId(isExpanded ? null : order.id) : undefined}
                        onKeyDown={hasMoreItems ? (event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setExpandedSaleId(isExpanded ? null : order.id);
                          }
                        } : undefined}
                      >
                        <td className="table-strong">#{String(order.id).padStart(4, "0")}</td>
                        <td>{order.customer || "Walk-in customer"}</td>
                        <td>
                          {order.Item.slice(0, 3).map((line) => `${line.isFree ? "FREE " : ""}${line.name}${line.variantName ? ` (${line.variantName})` : ""} × ${line.qty}`).join(", ")}
                          {hasMoreItems && (
                            <span className="recent-sale-more">
                              {order.Item.length > 3 ? ` +${order.Item.length - 3} more · ` : " · "}
                              Click for receipt
                            </span>
                          )}
                        </td>
                        <td>{formatDate(order.checkoutDate, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                        <td><span className="status-pill">{order.paymentMethod || "Paid"}</span></td>
                        <td className="align-right table-strong">{formatCurrency(order.totalPrice)}</td>
                      </tr>
                      {hasMoreItems && (
                        <tr className="sales-history-receipt-row" hidden={!isExpanded}>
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
                                    <span>
                                      {line.name}{line.variantName ? ` (${line.variantName})` : ""}
                                      <small>× {line.qty}{line.isFree ? ` · Free with ${line.dealName}` : ""}</small>
                                      {line.dealComponents?.length > 0 && (
                                        <small className="receipt-deal-components">
                                          {line.dealComponents.map((component) =>
                                            `${component.type === "free" ? "Free" : "Buy"} ${component.variantName || line.name} × ${component.quantity}`,
                                          ).join(" · ")}
                                        </small>
                                      )}
                                    </span>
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
            title="No completed sales yet"
            description="Orders will appear here after checkout."
          />
        )}
      </section>
    </section>
  );
}

export default Buy;

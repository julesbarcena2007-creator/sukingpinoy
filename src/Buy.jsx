import { Fragment, useMemo, useState } from "react";
import {
  formatCurrency,
  formatDate,
  getTimestamp,
} from "./Global/salesMetrics";
import { getAvailableBundleQuantity } from "./Global/dealRules";
import {
  calculatePercentageOff,
  promotionAppliesToVariant,
} from "../shared/promotionRules.js";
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

  const catalogItems = items.map((item) => ({
    ...item,
    catalogKey: `product:${item.id}`,
    promotions: deals.filter(
      (deal) => String(deal.productId) === String(item.id) && deal.isAvailable,
    ),
  })).sort((first, second) =>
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

  function getReservedVariantQuantity(productId, variantId, excludedCartKey = null) {
    const key = variantId == null ? "base" : String(variantId);
    return cartItems.reduce((total, cartItem) => {
      if (cartItem.cartKey === excludedCartKey) return total;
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

  function getPromoSelection(deal, cartItem) {
    const selectionKey = `${cartItem.cartKey}:${deal.id}`;
    const stored = promoSelections[selectionKey];
    if (stored) return stored;
    const buyMix = makeMix(deal.variants, 0);
    const freeMix = makeMix(deal.variants, 0);
    if (deal.variants.length) {
      const selectedVariantKey = String(cartItem.variantId ?? deal.variants[0].id);
      if (buyMix[selectedVariantKey] !== undefined) {
        buyMix[selectedVariantKey] = deal.buyQuantity;
        freeMix[selectedVariantKey] = deal.getQuantity;
      } else {
        buyMix[String(deal.variants[0].id)] = deal.buyQuantity;
        freeMix[String(deal.variants[0].id)] = deal.getQuantity;
      }
    } else {
      buyMix.base = deal.buyQuantity;
      freeMix.base = deal.getQuantity;
    }
    return {
      buyMix,
      freeMix,
    };
  }

  function togglePromoSelection(cartItem, deal) {
    const key = `${cartItem.cartKey}:${deal.id}`;
    setExpandedPromoId((current) => current === key ? null : key);
    setPromoSelections((current) => current[key]
      ? current
      : {
        ...current,
        [key]: getPromoSelection(deal, cartItem),
      });
    setMessage("");
  }

  function updatePromoSelection(cartItem, deal, componentType, variantId, change) {
    const selection = getPromoSelection(deal, cartItem);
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

    const nextQuantity = Math.max(0, currentQuantity + change);
    const nextMix = { ...selection[mixKey], [variantKey]: nextQuantity };
    const regularVariantQuantity = cartItems.reduce(
      (sum, line) => sum + (
        !line.isPromo &&
        String(line.id) === String(deal.productId) &&
        String(line.variantId ?? "base") === variantKey
          ? line.quantity
          : 0
      ),
      0,
    );
    if (mixKey === "buyMix" && nextQuantity > regularVariantQuantity) {
      return;
    }

    if (mixKey === "freeMix") {
      const variant = deal.variants.find((choice) => String(choice.id) === variantKey);
      const sourceItem = items.find((item) => String(item.id) === String(deal.productId));
      const stock = Number(variant?.itemsQuantity ?? sourceItem?.itemsQuantity ?? 0);
      const reservedOutsideRegular = Math.max(
        0,
        getReservedVariantQuantity(deal.productId, variant?.id ?? null) - regularVariantQuantity,
      );
      const unconvertedRegular =
        regularVariantQuantity - Number(selection.buyMix[variantKey] || 0);
      if (reservedOutsideRegular + unconvertedRegular + Number(selection.buyMix[variantKey] || 0) + nextQuantity > stock) {
        setMessage(`Not enough stock for ${variant?.name || sourceItem?.itemsName || "this item"}.`);
        return;
      }
    }

    setMessage("");
    const selectionKey = `${cartItem.cartKey}:${deal.id}`;
    setPromoSelections((current) => {
      const existing = current[selectionKey] || selection;
      return {
        ...current,
        [selectionKey]: {
          ...existing,
          [mixKey]: {
            ...existing[mixKey],
            [variantKey]: nextMix[variantKey],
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

  function getProductCartQuantity(productId) {
    return cartItems.reduce(
      (total, cartItem) => total + (
        !cartItem.isPromo && String(cartItem.id) === String(productId)
          ? cartItem.quantity
          : 0
      ),
      0,
    );
  }

  function applyPromoToCart(cartItem, deal) {
    const selection = getPromoSelection(deal, cartItem);
    const buyTotal = Object.values(selection.buyMix).reduce((sum, amount) => sum + Number(amount), 0);
    const freeTotal = Object.values(selection.freeMix).reduce((sum, amount) => sum + Number(amount), 0);
    if (buyTotal !== deal.buyQuantity || freeTotal !== deal.getQuantity) {
      setMessage(`Choose exactly ${deal.buyQuantity} paid and ${deal.getQuantity} free variant units.`);
      return;
    }

    const normalLines = cartItems.filter(
      (line) => !line.isPromo && String(line.id) === String(deal.productId),
    );
    const normalQuantity = normalLines.reduce((total, line) => total + line.quantity, 0);
    if (normalQuantity < deal.buyQuantity) {
      setMessage(`Add at least ${deal.buyQuantity} ${cartItem.itemsName} to the cart before applying this promotion.`);
      return;
    }

    const normalByVariant = new Map();
    for (const line of normalLines) {
      const key = String(line.variantId ?? "base");
      normalByVariant.set(key, (normalByVariant.get(key) || 0) + line.quantity);
    }
    const existingFreeQuantity = cartItems.reduce(
      (total, line) => total + (
        line.isPromo && String(line.dealId) === String(deal.id)
          ? line.quantity * deal.getQuantity
          : 0
      ),
      0,
    );
    if (existingFreeQuantity + deal.getQuantity > deal.maxFreeQuantity) {
      setMessage(`${cartItem.itemsName} exceeds its maximum free quantity per checkout.`);
      return;
    }

    const variantKeys = deal.variants.length
      ? deal.variants.map((variant) => String(variant.id))
      : ["base"];
    for (const variantKey of variantKeys) {
      const paidQuantity = Number(selection.buyMix[variantKey] || 0);
      const freeQuantity = Number(selection.freeMix[variantKey] || 0);
      if (paidQuantity > (normalByVariant.get(variantKey) || 0)) {
        setMessage(`Add the selected paid variants of ${cartItem.itemsName} to the cart before applying this promotion.`);
        return;
      }

      const variant = deal.variants.find((choice) => String(choice.id) === variantKey);
      const stock = Number(variant?.itemsQuantity ?? cartItem.itemsQuantity);
      const reserved = getReservedVariantQuantity(
        deal.productId,
        variant?.id ?? null,
      );
      const remainingNormal = (normalByVariant.get(variantKey) || 0) - paidQuantity;
      if (reserved - (normalByVariant.get(variantKey) || 0) + remainingNormal + paidQuantity + freeQuantity > stock) {
        setMessage(`Not enough stock for ${variant?.name || cartItem.itemsName}.`);
        return;
      }
    }

    const mixSignature = variantKeys.map((key) =>
      `${key}:${selection.buyMix[key] || 0}:${selection.freeMix[key] || 0}`,
    ).join("|");
    const promoCartKey = `promo:${deal.id}:${mixSignature}`;
    setCartItems((current) => {
      const remainingPaidByVariant = { ...selection.buyMix };
      const next = [];
      for (const line of current) {
        if (!line.isPromo && String(line.id) === String(deal.productId)) {
          const variantKey = String(line.variantId ?? "base");
          const used = Math.min(line.quantity, Number(remainingPaidByVariant[variantKey] || 0));
          remainingPaidByVariant[variantKey] = Number(remainingPaidByVariant[variantKey] || 0) - used;
          if (line.quantity > used) next.push({ ...line, quantity: line.quantity - used });
        } else {
          next.push(line);
        }
      }

      const existing = next.find((line) => line.cartKey === promoCartKey);
      if (existing) {
        return next.map((line) => line.cartKey === promoCartKey
          ? { ...line, quantity: line.quantity + 1 }
          : line);
      }
      return [...next, {
        ...cartItem,
        cartKey: promoCartKey,
        isPromo: true,
        dealId: deal.id,
        productId: cartItem.id,
        productName: cartItem.itemsName,
        itemsName: cartItem.itemsName,
        itemsPrice: Number(deal.itemsPrice),
        buyQuantity: deal.buyQuantity,
        getQuantity: deal.getQuantity,
        maxFreeQuantity: deal.maxFreeQuantity,
        variants: deal.variants,
        quantity: 1,
        buyMix: { ...selection.buyMix },
        freeMix: { ...selection.freeMix },
      }];
    });
    setExpandedPromoId(null);
    setMessage("");
  }

  function addToCart(item, variantId = null) {
    const variant = item.variants?.find(
      (choice) => String(choice.id) === String(variantId),
    );
    if (item.variants?.length && !variant) {
      setMessage(`Choose a variant for ${item.itemsName}.`);
      return;
    }

    const cartKey = `${item.id}:${variant?.id ?? "base"}`;
    const availableStock = Number(variant?.itemsQuantity ?? item.itemsQuantity);
    if (getReservedVariantQuantity(item.id, variant?.id ?? null) >= availableStock) {
      setMessage(`There is not enough stock${variant ? ` for ${variant.name}` : ""}.`);
      return;
    }

    const originalPrice = Number(variant?.itemsPrice ?? item.itemsPrice);
    const percentPromotion = item.promotions?.find((deal) =>
      promotionAppliesToVariant(deal, variant?.name ?? null),
    );
    const discountedPrice = percentPromotion
      ? calculatePercentageOff(originalPrice, percentPromotion.discountPercent)
      : null;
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
        itemsPrice: discountedPrice?.price ?? originalPrice,
        originalPrice,
        discountAmount: discountedPrice?.discountAmount ?? 0,
        percentPromotion: percentPromotion || null,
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
          if (deal.promoType === "percent_off") return deal;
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
      setPromoSelections({});
      setExpandedPromoId(null);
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
                const stock = Number(selectedVariant?.itemsQuantity ?? item.itemsQuantity) || 0;
                const totalStock = Number(item.itemsQuantity) || 0;
                const disabled = stock < 1;
                const productImage = selectedVariant?.image || item.image;
                const originalPrice = Number(selectedVariant?.itemsPrice ?? item.itemsPrice);
                const percentPromotion = item.promotions.find((deal) =>
                  promotionAppliesToVariant(deal, selectedVariant?.name ?? null),
                );
                const discountedPrice = percentPromotion
                  ? calculatePercentageOff(originalPrice, percentPromotion.discountPercent)
                  : null;
                return (
                  <article className={`product-card ${variants.length ? "product-card-has-variants" : ""}`} key={item.catalogKey}>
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
                        <small>{`${item.category || "Others"} · ${variants.length
                          ? `${totalStock} in stock · ${variants.length} variants`
                          : `${stock} in stock`}`}</small>
                        {item.promotions.map((deal) => (
                          <small key={deal.id}>
                            {deal.promoType === "percent_off"
                              ? `Promo: ${deal.discountPercent}% off${deal.variantName
                                ? ` · ${deal.variantName} variant`
                                : variants.length ? " · all variants" : " · all units"}`
                              : `Promo: Buy ${deal.buyQuantity}, get ${deal.getQuantity} free`}
                          </small>
                        ))}
                      </div>
                      {variants.length > 0 && (
                        <label className="product-variant-field">
                          <span className="sr-only">Choose a variant for {item.itemsName}</span>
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
                        <div className="product-price-info">
                          <b>{formatCurrency(discountedPrice?.price ?? originalPrice)}</b>
                          {discountedPrice && (
                            <small>
                              <s>{formatCurrency(originalPrice)}</s> · {percentPromotion.discountPercent}% off
                            </small>
                          )}
                        </div>
                        <button
                          type="button"
                          className="add-product-button"
                          onClick={() => addToCart(item, selectedVariant?.id ?? null)}
                          disabled={disabled || (variants.length > 0 && !selectedVariant)}
                          aria-label={`Add ${item.itemsName}${selectedVariant ? ` ${selectedVariant.name}` : ""} to order`}
                        >+</button>
                      </div>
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
              description={catalogItems.length ? "Try another search or category." : "Add items to start a sale."}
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
            {!!cartItems.length && <button className="text-button text-button-subtle" type="button" onClick={() => { setCartItems([]); setPromoSelections({}); setExpandedPromoId(null); setMessage(""); }}>Clear</button>}
          </div>
          <div className="cart-line-items">
            {cartItems.length ? cartItems.map((item) => {
              const itemPromotions = item.isPromo ? [] : (item.promotions || []);
              return (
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
                    {!item.isPromo && item.percentPromotion && (
                      <div className="cart-promo-offer cart-promo-percent">
                        <small>
                          {item.percentPromotion.discountPercent}% off applied
                          {item.percentPromotion.variantName
                            ? ` to ${item.percentPromotion.variantName}`
                            : item.variants?.length ? " to all variants" : " to all units"} · Saved {formatCurrency(item.discountAmount)} each
                        </small>
                      </div>
                    )}
                    {item.isPromo && (
                      <div className="promo-cart-components">
                        <small>Buy: {formatPromoMix(item, item.buyMix)}</small>
                        <small>Get free: {formatPromoMix(item, item.freeMix)}</small>
                      </div>
                    )}
                    {!item.isPromo && itemPromotions.map((deal) => {
                      if (deal.promoType === "percent_off") return null;
                      const selectionKey = `${item.cartKey}:${deal.id}`;
                      const selection = getPromoSelection(deal, item);
                      const isExpanded = expandedPromoId === selectionKey;
                      const buySelected = Object.values(selection.buyMix)
                        .reduce((sum, amount) => sum + Number(amount), 0);
                      const freeSelected = Object.values(selection.freeMix)
                        .reduce((sum, amount) => sum + Number(amount), 0);
                      const selectionComplete =
                        buySelected === deal.buyQuantity && freeSelected === deal.getQuantity;
                      return (
                        <div className="cart-promo-offer" key={deal.id}>
                          <small>
                            Promotion: Buy {deal.buyQuantity}, get {deal.getQuantity} free · Bundle price {formatCurrency(deal.itemsPrice)}
                          </small>
                          <button
                            className="text-button"
                            type="button"
                            onClick={() => togglePromoSelection(item, deal)}
                          >
                            {isExpanded ? "Cancel" : "Choose promotion"}
                          </button>
                          {isExpanded && (
                            <div className="promo-catalog-selection">
                              {deal.variants.length ? (
                                <>
                                  {[
                                    ["buyMix", "Variants to buy", deal.buyQuantity],
                                    ["freeMix", "Free variants", deal.getQuantity],
                                  ].map(([mixKey, label, expected]) => {
                                    const selectedQuantity = mixKey === "buyMix" ? buySelected : freeSelected;
                                    return (
                                      <section className="promo-selection-group" key={mixKey}>
                                        <div className="promo-selection-heading">
                                          <strong>{label}</strong>
                                          <small>{selectedQuantity} of {expected} selected</small>
                                        </div>
                                        {deal.variants.map((variant) => {
                                          const variantKey = String(variant.id);
                                          const quantity = Number(selection[mixKey][variantKey] || 0);
                                          const pendingVariantQuantity =
                                            Number(selection.buyMix[variantKey] || 0) +
                                            Number(selection.freeMix[variantKey] || 0);
                                          const regularVariantQuantity = cartItems.reduce(
                                            (total, line) => total + (
                                              !line.isPromo &&
                                              String(line.id) === String(item.id) &&
                                              String(line.variantId ?? "base") === variantKey
                                                ? line.quantity
                                                : 0
                                            ),
                                            0,
                                          );
                                          const reserved = getReservedVariantQuantity(item.id, variant.id);
                                          const reservedOutsideRegular = Math.max(
                                            0,
                                            reserved - regularVariantQuantity,
                                          );
                                          const unconvertedRegular =
                                            regularVariantQuantity - Number(selection.buyMix[variantKey] || 0);
                                          const stockAvailable = Math.max(
                                            0,
                                            Number(variant.itemsQuantity) -
                                            reservedOutsideRegular -
                                            unconvertedRegular -
                                            pendingVariantQuantity,
                                          );
                                          const canIncrease = selectedQuantity < expected && (
                                            mixKey === "buyMix"
                                              ? quantity < regularVariantQuantity
                                              : reservedOutsideRegular +
                                                unconvertedRegular +
                                                pendingVariantQuantity <
                                                  Number(variant.itemsQuantity)
                                          );
                                          return (
                                            <div className="promo-selection-row" key={variant.id}>
                                              <span>{variant.name}<small>{stockAvailable} available</small></span>
                                              <div className="quantity-control">
                                                <button
                                                  type="button"
                                                  onClick={() => updatePromoSelection(item, deal, mixKey === "buyMix" ? "buy" : "free", variant.id, -1)}
                                                  disabled={quantity < 1}
                                                  aria-label={`Remove one ${variant.name} from ${label}`}
                                                >−</button>
                                                <span>{quantity}</span>
                                                <button
                                                  type="button"
                                                  onClick={() => updatePromoSelection(item, deal, mixKey === "buyMix" ? "buy" : "free", variant.id, 1)}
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
                                  <span>Buy {deal.buyQuantity} × {item.itemsName}</span>
                                  <span>Get {deal.getQuantity} × {item.itemsName} free</span>
                                </div>
                              )}
                              {getProductCartQuantity(item.id) < deal.buyQuantity && (
                                <small>Add {deal.buyQuantity - getProductCartQuantity(item.id)} more to apply this promotion.</small>
                              )}
                              <GenericButton
                                className="promo-confirm-button"
                                type="button"
                                disabled={!selectionComplete || getProductCartQuantity(item.id) < deal.buyQuantity}
                                onClick={() => applyPromoToCart(item, deal)}
                              >
                                Apply promotion
                              </GenericButton>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    <div className="quantity-control">
                      <button type="button" onClick={() => updateCartQuantity(item.cartKey, -1)} aria-label={`Remove one ${item.itemsName}`}>−</button>
                      <span>{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => addToCart(item, item.variantId)}
                        disabled={getReservedVariantQuantity(item.id, item.variantId) >= Number(item.itemsQuantity)}
                        aria-label={`Add one ${item.itemsName}`}
                      >+</button>
                    </div>
                  </div>
                  <strong className="cart-line-total">
                    {formatCurrency(item.itemsPrice * item.quantity)}
                  </strong>
                </div>
              );
            }) : (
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
              {["GCash", "Cash", "Other"].map((method) => (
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

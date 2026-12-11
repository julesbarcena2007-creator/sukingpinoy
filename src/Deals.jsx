import { useState } from "react";
import { apiRequest } from "./Global/api";
import Banner from "./Global/Banner";
import GenericButton from "./Global/GenericButton";
import GenericInput from "./Global/GenericInput";

function getLocalDate() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getDealStatus(deal) {
  if (!deal.isActive) return "Inactive";
  const today = getLocalDate();
  if (deal.startsOn && deal.startsOn > today) return "Scheduled";
  if (deal.endsOn && deal.endsOn < today) return "Expired";
  return deal.isAvailable ? "Active" : "Unavailable";
}

function Deals({ item, deals, setDeals }) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingDealId, setEditingDealId] = useState(null);
  const [promoType, setPromoType] = useState(null);
  const [buyQuantity, setBuyQuantity] = useState("1");
  const [getQuantity, setGetQuantity] = useState("1");
  const [maxFreeQuantity, setMaxFreeQuantity] = useState("100");
  const [promoPrice, setPromoPrice] = useState("");
  const [discountPercent, setDiscountPercent] = useState("");
  const [variantName, setVariantName] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [updatingDealId, setUpdatingDealId] = useState(null);
  const itemDeals = deals.filter((deal) => String(deal.productId) === String(item?.id));

  function resetForm() {
    setIsFormOpen(false);
    setEditingDealId(null);
    setPromoType(null);
    setBuyQuantity("1");
    setGetQuantity("1");
    setMaxFreeQuantity("100");
    setPromoPrice("");
    setDiscountPercent("");
    setVariantName("");
    setStartsOn("");
    setEndsOn("");
    setError("");
  }

  function startNewPromotion() {
    resetForm();
    setIsFormOpen(true);
  }

  function editDeal(deal) {
    setEditingDealId(deal.id);
    setPromoType(deal.promoType || "buy_get");
    setBuyQuantity(String(deal.buyQuantity || 1));
    setGetQuantity(String(deal.getQuantity || 1));
    setMaxFreeQuantity(String(deal.maxFreeQuantity || 100));
    setPromoPrice(deal.promoType === "percent_off" ? "" : String(deal.itemsPrice));
    setDiscountPercent(deal.discountPercent == null ? "" : String(deal.discountPercent));
    setVariantName(deal.variantName || "");
    setStartsOn(deal.startsOn || "");
    setEndsOn(deal.endsOn || "");
    setError("");
    setIsFormOpen(true);
  }

  function choosePromoType(type) {
    setPromoType(type);
    setError("");
  }

  async function handleSubmit() {
    if (!promoType) {
      setError("Choose a promotion type.");
      return;
    }
    if (startsOn && endsOn && endsOn < startsOn) {
      setError("The end date must be on or after the start date.");
      return;
    }

    const numericBuyQuantity = Number(buyQuantity);
    const numericGetQuantity = Number(getQuantity);
    const numericMaxFreeQuantity = Number(maxFreeQuantity);
    const numericPromoPrice = Number(promoPrice);
    const numericDiscountPercent = Number(discountPercent);
    if (promoType === "buy_get") {
      if (
        !Number.isSafeInteger(numericBuyQuantity) ||
        numericBuyQuantity < 1 ||
        numericBuyQuantity > 4294967295
      ) {
        setError("Buy quantity must be a positive whole number.");
        return;
      }
      if (
        !Number.isSafeInteger(numericGetQuantity) ||
        numericGetQuantity < 1 ||
        numericGetQuantity > 4294967295
      ) {
        setError("Free quantity must be a positive whole number.");
        return;
      }
      if (
        !Number.isSafeInteger(numericMaxFreeQuantity) ||
        numericMaxFreeQuantity < 1 ||
        numericMaxFreeQuantity > 4294967295
      ) {
        setError("Maximum free quantity must be a positive whole number.");
        return;
      }
      if (numericMaxFreeQuantity < numericGetQuantity) {
        setError("Maximum free quantity must allow at least one complete bundle.");
        return;
      }
      if (
        promoPrice === "" ||
        !Number.isFinite(numericPromoPrice) ||
        numericPromoPrice < 0 ||
        numericPromoPrice > 99999999.99
      ) {
        setError("Enter a valid bundle price.");
        return;
      }
    } else if (
      !Number.isFinite(numericDiscountPercent) ||
      numericDiscountPercent <= 0 ||
      numericDiscountPercent > 100 ||
      Number(numericDiscountPercent.toFixed(2)) !== numericDiscountPercent
    ) {
      setError("Enter a percentage greater than 0 and no more than 100, with up to 2 decimal places.");
      return;
    }

    setError("");
    setIsSaving(true);
    try {
      const payload = {
        productId: Number(item.id),
        promoType,
        promoName: item.itemsName,
        promoSku: "",
        promoDescription: item.description || "",
        promoPrice: promoType === "buy_get" ? numericPromoPrice : 0,
        imageUrl: item.image || null,
        buyQuantity: promoType === "buy_get" ? numericBuyQuantity : 0,
        getQuantity: promoType === "buy_get" ? numericGetQuantity : 0,
        maxFreeQuantity: promoType === "buy_get" ? numericMaxFreeQuantity : 0,
        discountPercent: promoType === "percent_off" ? numericDiscountPercent : null,
        variantName: promoType === "percent_off" && variantName ? variantName : null,
        startsOn: startsOn || null,
        endsOn: endsOn || null,
      };
      const { deal } = editingDealId
        ? await apiRequest(`/deals/${editingDealId}`, { method: "PUT", body: payload })
        : await apiRequest("/deals", { method: "POST", body: payload });
      setDeals((current) => editingDealId
        ? current.map((choice) => choice.id === deal.id ? deal : choice)
        : [deal, ...current]);
      resetForm();
    } catch (requestError) {
      setError(
        promoType === "percent_off" &&
        requestError.message === "Buy quantity must be a positive whole number."
          ? "The sales server is still using the old promotion rules. Apply migration 007, restart the server, and try again."
          : requestError.message,
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function toggleDeal(deal) {
    setUpdatingDealId(deal.id);
    setError("");
    try {
      const { deal: updatedDeal } = await apiRequest(`/deals/${deal.id}`, {
        method: "PATCH",
        body: { isActive: !deal.isActive },
      });
      setDeals((current) =>
        current.map((choice) => choice.id === updatedDeal.id ? updatedDeal : choice),
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUpdatingDealId(null);
    }
  }

  return (
    <section
      className="item-promotion-manager"
      onKeyDown={(event) => {
        if (event.key === "Enter") event.preventDefault();
      }}
    >
      <div className="drawer-section-title">
        <h3>Promotions</h3>
        <p>Each item can have one promotion. Percentage discounts are applied automatically to eligible variants.</p>
      </div>
      {itemDeals.length > 0 && (
        <div className="deal-list">
          {itemDeals.map((deal) => (
            <article className="deal-card panel-card" key={deal.id}>
              <div className="deal-card-details">
                <span className={`deal-status ${deal.isAvailable ? "is-available" : ""}`}>
                  {getDealStatus(deal)}
                </span>
                {deal.promoType === "percent_off" ? (
                  <>
                    <h4>{Number(deal.discountPercent)}% off</h4>
                    <small>
                      Applies to {deal.variantName
                        ? `variant: ${deal.variantName}`
                        : item.variants?.length ? "all variants" : "all units"}
                    </small>
                  </>
                ) : (
                  <>
                    <h4>Buy {deal.buyQuantity}, get {deal.getQuantity} free</h4>
                    <small>Bundle price: {Number(deal.itemsPrice).toFixed(2)} · Up to {deal.maxFreeQuantity} free per checkout</small>
                  </>
                )}
                {(deal.startsOn || deal.endsOn) && (
                  <small>{deal.startsOn || "No start date"} – {deal.endsOn || "No end date"}</small>
                )}
              </div>
              <div className="deal-card-actions">
                <GenericButton variant="secondary" onClick={() => editDeal(deal)}>Edit</GenericButton>
                <GenericButton
                  variant="secondary"
                  onClick={() => toggleDeal(deal)}
                  disabled={updatingDealId === deal.id}
                >
                  {updatingDealId === deal.id
                    ? "Saving..."
                    : deal.isActive ? "Deactivate" : "Activate"}
                </GenericButton>
              </div>
            </article>
          ))}
        </div>
      )}
      {!isFormOpen && !itemDeals.length && (
        <GenericButton type="button" variant="secondary" onClick={startNewPromotion}>
          Add promotion
        </GenericButton>
      )}
      {isFormOpen && (
        <div className="deal-form">
          <div className="promotion-type-options" role="group" aria-label="Promotion type">
            <button
              type="button"
              className={`promotion-type-option ${promoType === "buy_get" ? "is-selected" : ""}`}
              onClick={() => choosePromoType("buy_get")}
            >
              <strong>Buy 1, take 1</strong>
              <small>Configure a buy/get offer and its bundle price.</small>
            </button>
            <button
              type="button"
              className={`promotion-type-option ${promoType === "percent_off" ? "is-selected" : ""}`}
              onClick={() => choosePromoType("percent_off")}
            >
              <strong>% off promo</strong>
              <small>Automatically discount this item or a selected variant.</small>
            </button>
          </div>
          {promoType === "buy_get" && (
            <>
              <div className="form-field-row">
                <label className="form-field">
                  <span>Buy quantity</span>
                  <GenericInput type="number" min="1" max="4294967295" step="1" value={buyQuantity} onChange={(event) => setBuyQuantity(event.target.value)} />
                </label>
                <label className="form-field">
                  <span>Free quantity</span>
                  <GenericInput type="number" min="1" max="4294967295" step="1" value={getQuantity} onChange={(event) => setGetQuantity(event.target.value)} />
                </label>
                <label className="form-field">
                  <span>Maximum free quantity per checkout</span>
                  <GenericInput type="number" min="1" max="4294967295" step="1" value={maxFreeQuantity} onChange={(event) => setMaxFreeQuantity(event.target.value)} />
                </label>
              </div>
              <label className="form-field">
                <span>Bundle price</span>
                <GenericInput type="number" min="0" max="99999999.99" step="0.01" value={promoPrice} onChange={(event) => setPromoPrice(event.target.value)} />
              </label>
            </>
          )}
          {promoType === "percent_off" && (
            <>
              <div className="form-field-row">
                <label className="form-field">
                  <span>Discount percentage</span>
                  <GenericInput type="number" min="0.01" max="100" step="0.01" value={discountPercent} onChange={(event) => setDiscountPercent(event.target.value)} />
                </label>
                <label className="form-field">
                  <span>Apply to</span>
                  {item.variants?.length ? (
                    <select value={variantName || ""} onChange={(event) => setVariantName(event.target.value)}>
                      <option value="">All variants</option>
                      {item.variants.map((variant) => (
                        <option key={variant.id} value={variant.name}>{variant.name}</option>
                      ))}
                    </select>
                  ) : (
                    <small>This item (all units)</small>
                  )}
                </label>
              </div>
              <small className="promotion-form-hint">Only one promotion can apply to this item at a time.</small>
            </>
          )}
          {promoType && (
            <div className="form-field-row">
              <label className="form-field">
                <span>Start date <small>Optional</small></span>
                <GenericInput type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} />
              </label>
              <label className="form-field">
                <span>End date <small>Optional</small></span>
                <GenericInput type="date" value={endsOn} onChange={(event) => setEndsOn(event.target.value)} />
              </label>
            </div>
          )}
          <Banner message={error} />
          <div className="deal-form-actions">
            <GenericButton type="button" onClick={handleSubmit} disabled={isSaving || !promoType}>
              {isSaving ? "Saving..." : editingDealId ? "Save promotion" : "Create promotion"}
            </GenericButton>
            <GenericButton type="button" variant="secondary" onClick={resetForm}>
              Cancel
            </GenericButton>
          </div>
        </div>
      )}
      {!itemDeals.length && !isFormOpen && (
        <p className="muted">No promotions on this item yet.</p>
      )}
    </section>
  );
}

export default Deals;

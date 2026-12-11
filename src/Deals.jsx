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
  const [buyQuantity, setBuyQuantity] = useState("1");
  const [getQuantity, setGetQuantity] = useState("1");
  const [maxFreeQuantity, setMaxFreeQuantity] = useState("100");
  const [promoPrice, setPromoPrice] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [updatingDealId, setUpdatingDealId] = useState(null);
  const itemDeals = deals.filter((deal) => String(deal.productId) === String(item?.id));

  function resetForm() {
    setIsFormOpen(false);
    setEditingDealId(null);
    setBuyQuantity("1");
    setGetQuantity("1");
    setMaxFreeQuantity("100");
    setPromoPrice("");
    setStartsOn("");
    setEndsOn("");
    setError("");
  }

  function editDeal(deal) {
    setEditingDealId(deal.id);
    setBuyQuantity(String(deal.buyQuantity));
    setGetQuantity(String(deal.getQuantity));
    setMaxFreeQuantity(String(deal.maxFreeQuantity));
    setPromoPrice(String(deal.itemsPrice));
    setStartsOn(deal.startsOn || "");
    setEndsOn(deal.endsOn || "");
    setError("");
    setIsFormOpen(true);
  }

  async function handleSubmit() {
    const numericBuyQuantity = Number(buyQuantity);
    const numericGetQuantity = Number(getQuantity);
    const numericMaxFreeQuantity = Number(maxFreeQuantity);
    const numericPromoPrice = Number(promoPrice);
    if (startsOn && endsOn && endsOn < startsOn) {
      setError("The end date must be on or after the start date.");
      return;
    }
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

    setError("");
    setIsSaving(true);
    try {
      const payload = {
        productId: Number(item.id),
        promoName: item.itemsName,
        promoSku: "",
        promoDescription: item.description || "",
        promoPrice: Number(promoPrice),
        imageUrl: item.image || null,
        buyQuantity: Number(buyQuantity),
        getQuantity: Number(getQuantity),
        maxFreeQuantity: Number(maxFreeQuantity),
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
      setError(requestError.message);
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
        <p>Attach buy/get offers to this item. The offer appears in the cart with the bundle price you set.</p>
      </div>
      {itemDeals.length > 0 && (
        <div className="deal-list">
          {itemDeals.map((deal) => (
            <article className="deal-card panel-card" key={deal.id}>
              <div className="deal-card-details">
                <span className={`deal-status ${deal.isAvailable ? "is-available" : ""}`}>
                  {getDealStatus(deal)}
                </span>
                <h4>Buy {deal.buyQuantity}, get {deal.getQuantity} free</h4>
                <small>Bundle price: {Number(deal.itemsPrice).toFixed(2)} · Up to {deal.maxFreeQuantity} free per checkout</small>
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
      {!isFormOpen ? (
        <GenericButton
          type="button"
          variant="secondary"
          onClick={() => {
            setError("");
            setIsFormOpen(true);
          }}
        >
          Add promotion
        </GenericButton>
      ) : (
        <div className="deal-form">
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
          <Banner message={error} />
          <div className="deal-form-actions">
            <GenericButton type="button" onClick={handleSubmit} disabled={isSaving}>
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

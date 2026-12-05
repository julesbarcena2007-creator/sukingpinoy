import { useState } from "react";
import { apiRequest, uploadProductImage } from "./Global/api";
import Banner from "./Global/Banner";
import GenericButton from "./Global/GenericButton";
import GenericInput from "./Global/GenericInput";
import ItemsBanner from "./Global/ItemsBanner";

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

function Deals({ items, deals, setDeals }) {
  const [editingDealId, setEditingDealId] = useState(null);
  const [productId, setProductId] = useState(items[0] ? String(items[0].id) : "");
  const [promoName, setPromoName] = useState("");
  const [promoSku, setPromoSku] = useState("");
  const [promoDescription, setPromoDescription] = useState("");
  const [promoPrice, setPromoPrice] = useState("");
  const [promoImageUrl, setPromoImageUrl] = useState("");
  const [promoImageFile, setPromoImageFile] = useState(null);
  const [buyQuantity, setBuyQuantity] = useState("");
  const [getQuantity, setGetQuantity] = useState("");
  const [maxFreeQuantity, setMaxFreeQuantity] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [updatingDealId, setUpdatingDealId] = useState(null);

  function resetForm() {
    setEditingDealId(null);
    setProductId(items[0] ? String(items[0].id) : "");
    setPromoName("");
    setPromoSku("");
    setPromoDescription("");
    setPromoPrice("");
    setPromoImageUrl("");
    setPromoImageFile(null);
    setBuyQuantity("");
    setGetQuantity("");
    setMaxFreeQuantity("");
    setStartsOn("");
    setEndsOn("");
  }

  function editDeal(deal) {
    setEditingDealId(deal.id);
    setProductId(String(deal.productId));
    setPromoName(deal.itemsName);
    setPromoSku(deal.sku || "");
    setPromoDescription(deal.description || "");
    setPromoPrice(String(deal.itemsPrice));
    setPromoImageUrl(deal.image || "");
    setPromoImageFile(null);
    setBuyQuantity(String(deal.buyQuantity));
    setGetQuantity(String(deal.getQuantity));
    setMaxFreeQuantity(String(deal.maxFreeQuantity));
    setStartsOn(deal.startsOn || "");
    setEndsOn(deal.endsOn || "");
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (startsOn && endsOn && endsOn < startsOn) {
      setError("The end date must be on or after the start date.");
      return;
    }
    if (Number(maxFreeQuantity) < Number(getQuantity)) {
      setError("Maximum free quantity must allow at least one complete bundle.");
      return;
    }

    setError("");
    setIsSaving(true);
    try {
      const imageUrl = promoImageFile
        ? (await uploadProductImage(promoImageFile)).imageUrl
        : promoImageUrl;
      const payload = {
        productId: Number(productId),
        promoName: promoName.trim(),
        promoSku: promoSku.trim(),
        promoDescription: promoDescription.trim(),
        promoPrice: Number(promoPrice),
        imageUrl: imageUrl || null,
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
    <section className="page-content deals-page">
      <div className="page-intro inventory-intro">
        <div>
          <p className="eyebrow">Promotions</p>
          <h2>Buy more, get more.</h2>
          <p className="muted">Each deal is a separate sales item with inventory linked to its source item.</p>
        </div>
      </div>

      <section className="panel-card deal-form-panel">
        <div className="section-heading">
          <div>
            <h3>{editingDealId ? "Edit promo item" : "Create a promo item"}</h3>
            <p>Set the promo item details and the variant quantities required in each bundle.</p>
          </div>
        </div>
        {items.length ? (
          <form className="deal-form" onSubmit={handleSubmit}>
            <label className="form-field">
              <span>Source item</span>
              <select value={productId} onChange={(event) => setProductId(event.target.value)} required>
                <option value="" disabled>Select an item</option>
                {[...items]
                  .sort((first, second) => first.itemsName.localeCompare(second.itemsName, undefined, { sensitivity: "base" }))
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.itemsName}{item.variants?.length ? ` · ${item.variants.length} variants` : ""}
                    </option>
                  ))}
              </select>
            </label>
            <div className="form-field-row">
              <label className="form-field">
                <span>Promo item name</span>
                <GenericInput value={promoName} onChange={(event) => setPromoName(event.target.value)} maxLength={150} required />
              </label>
              <label className="form-field">
                <span>Promo SKU <small>Optional</small></span>
                <GenericInput value={promoSku} onChange={(event) => setPromoSku(event.target.value)} maxLength={64} />
              </label>
              <label className="form-field">
                <span>Bundle price</span>
                <GenericInput type="number" min="0" max="99999999.99" step="0.01" value={promoPrice} onChange={(event) => setPromoPrice(event.target.value)} required />
              </label>
            </div>
            <label className="form-field">
              <span>Description <small>Optional</small></span>
              <textarea value={promoDescription} onChange={(event) => setPromoDescription(event.target.value)} maxLength={60000} rows={3} />
            </label>
            <label className="form-field">
              <span>Promo image <small>Optional</small></span>
              <GenericInput
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(event) => setPromoImageFile(event.target.files?.[0] || null)}
              />
              {promoImageUrl && !promoImageFile && <img className="deal-image-preview" src={promoImageUrl} alt="Current promo item" />}
              {promoImageFile && <span className="muted">{promoImageFile.name}</span>}
            </label>
            <div className="form-field-row">
              <label className="form-field">
                <span>Buy quantity per bundle</span>
                <GenericInput type="number" min="1" step="1" value={buyQuantity} onChange={(event) => setBuyQuantity(event.target.value)} required />
              </label>
              <label className="form-field">
                <span>Free quantity per bundle</span>
                <GenericInput type="number" min="1" step="1" value={getQuantity} onChange={(event) => setGetQuantity(event.target.value)} required />
              </label>
              <label className="form-field">
                <span>Maximum free quantity per checkout</span>
                <GenericInput type="number" min="1" step="1" value={maxFreeQuantity} onChange={(event) => setMaxFreeQuantity(event.target.value)} required />
              </label>
            </div>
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
              <GenericButton type="submit" disabled={isSaving}>
                {isSaving ? "Saving..." : editingDealId ? "Save promo item" : "Create promo item"}
              </GenericButton>
              {editingDealId && (
                <GenericButton type="button" variant="secondary" onClick={resetForm}>
                  Cancel
                </GenericButton>
              )}
            </div>
          </form>
        ) : (
          <ItemsBanner
            title="Add an item before creating a promo"
            description="Promo inventory is deducted from the source item and its variants."
          />
        )}
      </section>

      <section className="section-block deals-list">
        <div className="section-heading">
          <div>
            <h3>Your promo items</h3>
            <p>Promo quantity is the available number of complete bundles from linked stock.</p>
          </div>
          <span className="count-pill">{deals.length} {deals.length === 1 ? "promo" : "promos"}</span>
        </div>
        {deals.length ? (
          <div className="deal-list">
            {deals.map((deal) => (
              <article className="deal-card panel-card" key={deal.id}>
                {deal.image ? (
                  <img className="deal-image-preview" src={deal.image} alt="" />
                ) : null}
                <div className="deal-card-details">
                  <span className={`deal-status ${deal.isAvailable ? "is-available" : ""}`}>
                    {getDealStatus(deal)}
                  </span>
                  <h4>{deal.itemsName}</h4>
                  <p>{deal.productName} · Buy {deal.buyQuantity}, get {deal.getQuantity} free</p>
                  <small>{deal.sku ? `SKU ${deal.sku} · ` : ""}Bundle price: {Number(deal.itemsPrice).toFixed(2)}</small>
                  <small>{deal.itemsQuantity} complete bundles available · Up to {deal.maxFreeQuantity} free per checkout</small>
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
        ) : (
          <ItemsBanner
            className="compact-empty"
            title="No promo items yet"
            description="Create a buy/get promo item to offer bundles in the Sales catalog."
          />
        )}
      </section>
    </section>
  );
}

export default Deals;

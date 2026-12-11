import { useMemo, useRef, useState } from "react";
import { formatItemPrice } from "./Global/productMetrics";
import { apiRequest, uploadProductImage } from "./Global/api";
import Banner from "./Global/Banner";
import Deals from "./Deals";
import GenericButton from "./Global/GenericButton";
import GenericInput from "./Global/GenericInput";
import ItemsBanner from "./Global/ItemsBanner";

function Sell({
  items,
  setItems,
  deals,
  setDeals,
  categories,
  setCategories,
  isDrawerOpen,
  setIsDrawerOpen,
}) {
  const [itemName, setItemName] = useState("");
  const [description, setDescription] = useState("");
  const [sku, setSku] = useState("");
  const [category, setCategory] = useState("");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const [hasVariants, setHasVariants] = useState(false);
  const [variants, setVariants] = useState([]);
  const [newCategory, setNewCategory] = useState("");
  const [image, setImage] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [isReadingImage, setIsReadingImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [stockAdjustment, setStockAdjustment] = useState(0);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const imageInputRef = useRef(null);
  const imageReaderRef = useRef(null);
  const variantImageReadersRef = useRef(new Map());
  const variantDraftIdRef = useRef(0);

  const categoryOptions = useMemo(
    () => [...new Set([...categories.map((choice) => choice.name), ...items.map((item) => item.category).filter(Boolean)])],
    [categories, items],
  );
  const filteredItems = items.filter((item) => {
    const matchesSearch = `${item.itemsName} ${item.sku || ""}`
      .toLowerCase()
      .includes(search.trim().toLowerCase());
    const matchesCategory =
      selectedCategory === "All" || item.category === selectedCategory;
    return matchesSearch && matchesCategory;
  }).sort((first, second) =>
    first.itemsName.localeCompare(second.itemsName, undefined, { sensitivity: "base" }),
  );
  const totalStock = items.reduce(
    (total, item) => total + (Number(item.itemsQuantity) || 0),
    0,
  );
  const lowStockCount = items.filter(
    (item) => item.variants?.length
      ? item.variants.some((variant) => Number(variant.itemsQuantity) <= 10)
      : Number(item.itemsQuantity) <= 10,
  ).length;
  const isAnyImageReading = isReadingImage || variants.some((variant) => variant.isReadingImage);

  function createVariantDraft(variant = {}) {
    variantDraftIdRef.current += 1;
    return {
      draftId: variantDraftIdRef.current,
      name: variant.name || "",
      unitPrice: variant.unitPrice ?? "",
      stockQuantity: variant.stockQuantity ?? "",
      existingStockQuantity: variant.existingStockQuantity ?? null,
      stockAddition: variant.stockAddition ?? "0",
      image: variant.image || "",
      imageFile: null,
      isReadingImage: false,
    };
  }

  function resetForm() {
    variantImageReadersRef.current.forEach((reader) => reader.abort());
    variantImageReadersRef.current.clear();
    setEditingItem(null);
    setStockAdjustment(0);
    setItemName("");
    setDescription("");
    setSku("");
    setCategory("");
    setPrice("");
    setStock("");
    setHasVariants(false);
    setVariants([]);
    setNewCategory("");
    setImage("");
    setImageFile(null);
    if (imageReaderRef.current?.readyState === FileReader.LOADING) {
      imageReaderRef.current.abort();
    }
    imageReaderRef.current = null;
    setIsReadingImage(false);
    if (imageInputRef.current) imageInputRef.current.value = "";
    setError("");
    setNotice("");
  }

  function openEditItem(item) {
    resetForm();
    setEditingItem(item);
    setItemName(item.itemsName);
    setDescription(item.description || "");
    setImage(item.image || "");
    setPrice(String(item.itemsPrice));
    setStock(String(item.itemsQuantity));
    setHasVariants(Boolean(item.variants?.length));
    setVariants((item.variants || []).map((variant) => createVariantDraft({
      name: variant.name,
      unitPrice: String(variant.itemsPrice),
      existingStockQuantity: Number(variant.itemsQuantity),
      stockAddition: "0",
      image: variant.image,
    })));
    setStockAdjustment(0);
    setIsDrawerOpen(true);
  }

  function handleVariantToggle(enabled) {
    setHasVariants(enabled);
    if (enabled && !variants.length) {
      setVariants([createVariantDraft({
        name: "",
        unitPrice: editingItem ? String(editingItem.itemsPrice) : price,
        existingStockQuantity: editingItem ? Number(editingItem.itemsQuantity) : null,
        stockAddition: "0",
        stockQuantity: editingItem ? "" : stock,
      })]);
    }
  }

  function updateVariant(draftId, field, value) {
    setVariants((current) =>
      current.map((variant) =>
        variant.draftId === draftId ? { ...variant, [field]: value } : variant,
      ),
    );
  }

  function handleVariantImageChange(draftId, event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file.");
      return;
    }

    variantImageReadersRef.current.get(draftId)?.abort();
    const reader = new FileReader();
    variantImageReadersRef.current.set(draftId, reader);
    updateVariant(draftId, "isReadingImage", true);
    setError("");
    reader.onload = () => {
      if (variantImageReadersRef.current.get(draftId) !== reader) return;
      variantImageReadersRef.current.delete(draftId);
      if (typeof reader.result !== "string") {
        updateVariant(draftId, "isReadingImage", false);
        setError("The selected image could not be read.");
        return;
      }
      updateVariant(draftId, "image", reader.result);
      updateVariant(draftId, "imageFile", file);
      updateVariant(draftId, "isReadingImage", false);
    };
    reader.onerror = () => {
      if (variantImageReadersRef.current.get(draftId) !== reader) return;
      variantImageReadersRef.current.delete(draftId);
      updateVariant(draftId, "isReadingImage", false);
      setError("The selected image could not be read.");
    };
    reader.onabort = () => {
      if (variantImageReadersRef.current.get(draftId) !== reader) return;
      variantImageReadersRef.current.delete(draftId);
      updateVariant(draftId, "isReadingImage", false);
    };
    reader.readAsDataURL(file);
  }

  function removeVariant(draftId) {
    variantImageReadersRef.current.get(draftId)?.abort();
    variantImageReadersRef.current.delete(draftId);
    setVariants((current) => current.filter((variant) => variant.draftId !== draftId));
  }

  function removeVariantImage(draftId) {
    variantImageReadersRef.current.get(draftId)?.abort();
    variantImageReadersRef.current.delete(draftId);
    updateVariant(draftId, "image", "");
    updateVariant(draftId, "imageFile", null);
    updateVariant(draftId, "isReadingImage", false);
  }

  function handleImageChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (imageReaderRef.current?.readyState === FileReader.LOADING) {
      imageReaderRef.current.abort();
    }
    imageReaderRef.current = null;
    setIsReadingImage(false);
    if (!file.type.startsWith("image/")) {
      setImageFile(null);
      setError("Choose an image file.");
      event.target.value = "";
      return;
    }

    const reader = new FileReader();
    imageReaderRef.current = reader;
    setIsReadingImage(true);
    setError("");
    reader.onload = () => {
      if (imageReaderRef.current !== reader) return;
      imageReaderRef.current = null;
      setIsReadingImage(false);
      if (typeof reader.result !== "string") {
        setImageFile(null);
        setError("The selected image could not be read.");
        return;
      }
      setImageFile(file);
      setImage(reader.result);
      setError("");
    };
    reader.onerror = () => {
      if (imageReaderRef.current !== reader) return;
      imageReaderRef.current = null;
      setIsReadingImage(false);
      setImageFile(null);
      setError("The selected image could not be read.");
    };
    reader.onabort = () => {
      if (imageReaderRef.current !== reader) return;
      imageReaderRef.current = null;
      setIsReadingImage(false);
    };
    reader.readAsDataURL(file);
  }

  async function handleAddCategory() {
    const value = newCategory.trim();
    if (!value) {
      setError("Enter a category name first.");
      return;
    }
    if (categoryOptions.some((existing) => existing.toLowerCase() === value.toLowerCase())) {
      setError("That category already exists.");
      return;
    }
    try {
      const { category: createdCategory } = await apiRequest("/categories", {
        method: "POST",
        body: { name: value },
      });
      setCategories((current) => [...current, createdCategory]);
      setCategory(createdCategory.name);
      setNewCategory("");
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isAnyImageReading) {
      setError("Wait for the image to finish loading.");
      return;
    }

    if (!editingItem) {
      if (!itemName.trim()) {
        setError("Enter an item name.");
        return;
      }
      if (!sku.trim()) {
        setError("Enter a SKU for this item.");
        return;
      }
      if (!hasVariants) {
        const numericPrice = Number(price);
        const numericStock = Number(stock);
        if (price === "" || !Number.isFinite(numericPrice) || numericPrice < 0 || numericPrice > 99999999.99) {
          setError("Enter a valid price of zero or more.");
          return;
        }
        if (stock === "" || !Number.isInteger(numericStock) || numericStock < 0 || numericStock > 4294967295) {
          setError("Enter a whole-number opening stock of zero or more.");
          return;
        }
      }

      const selectedCategory = categories.find((choice) => choice.name === category);
      if (!selectedCategory) {
        setError("Choose or create a category before saving.");
        return;
      }
    }

    if (editingItem && !hasVariants) {
      const currentStock = Number(editingItem.itemsQuantity);
      if (!Number.isSafeInteger(stockAdjustment) || stockAdjustment < 0) {
        setError("Enter a whole-number quantity of new stock to add.");
        return;
      }
      if (currentStock + stockAdjustment > 4294967295) {
        setError("The updated stock cannot exceed 4,294,967,295.");
        return;
      }
    }

    if (hasVariants) {
      if (!variants.length) {
        setError("Add at least one flavor variant.");
        return;
      }
      const variantNames = new Set();
      let totalVariantStock = 0;
      for (const variant of variants) {
        const name = variant.name.trim();
        const unitPrice = Number(variant.unitPrice);
        const stockAddition = editingItem
          ? Number(variant.stockAddition)
          : Number(variant.stockQuantity);
        const stockQuantity = editingItem
          ? Number(variant.existingStockQuantity || 0) + stockAddition
          : stockAddition;
        if (!name || name.length > 100) {
          setError("Enter a variant name of 1 to 100 characters.");
          return;
        }
        if (variantNames.has(name.toLowerCase())) {
          setError("Variant names must be unique for this item.");
          return;
        }
        variantNames.add(name.toLowerCase());
        if (variant.unitPrice === "" || !Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 99999999.99) {
          setError(`Enter a valid price for the ${name} variant.`);
          return;
        }
        if (
          (editingItem ? variant.stockAddition : variant.stockQuantity) === "" ||
          !Number.isSafeInteger(stockAddition) ||
          stockAddition < 0 ||
          !Number.isSafeInteger(stockQuantity) ||
          stockQuantity > 4294967295
        ) {
          setError(editingItem
            ? `Enter a valid whole-number stock addition for the ${name} variant.`
            : `Enter a whole-number stock quantity for the ${name} variant.`);
          return;
        }
        totalVariantStock += stockQuantity;
      }
      if (totalVariantStock > 4294967295) {
        setError("Total item stock cannot exceed 4,294,967,295.");
        return;
      }
    }

    setIsSaving(true);
    setError("");
    setNotice("");
    try {
      let createdProduct = null;
      const imageUrl = imageFile
        ? (await uploadProductImage(imageFile)).imageUrl
        : image;
      const variantPayload = [];
      if (hasVariants) {
        for (const variant of variants) {
          const variantImageUrl = variant.imageFile
            ? (await uploadProductImage(variant.imageFile)).imageUrl
            : variant.image;
          variantPayload.push({
            name: variant.name.trim(),
            unitPrice: Number(variant.unitPrice),
            stockQuantity: editingItem
              ? Number(variant.existingStockQuantity || 0) + Number(variant.stockAddition)
              : Number(variant.stockQuantity),
            imageUrl: variantImageUrl || null,
          });
        }
      }
      if (editingItem) {
        const { product } = await apiRequest(`/products/${editingItem.id}`, {
          method: "PUT",
          body: {
            description: description.trim(),
            imageUrl: imageUrl || null,
            stockAdjustment: hasVariants ? 0 : stockAdjustment,
            ...(hasVariants
              ? { variants: variantPayload }
              : editingItem.variants?.length
                ? { variants: [], unitPrice: Number(price) }
                : {}),
          },
        });
        setItems((current) =>
          current.map((item) => item.id === product.id ? product : item),
        );
      } else {
        const numericPrice = hasVariants
          ? Math.min(...variants.map((variant) => Number(variant.unitPrice)))
          : Number(price);
        const numericStock = hasVariants
          ? variants.reduce((total, variant) => total + Number(variant.stockQuantity), 0)
          : Number(stock);
        const selectedCategory = categories.find((choice) => choice.name === category);
        const { product } = await apiRequest("/products", {
          method: "POST",
          body: {
            name: itemName.trim(),
            description: description.trim(),
            sku: sku.trim(),
            categoryId: selectedCategory?.id ?? null,
            unitPrice: numericPrice,
            stockQuantity: numericStock,
            imageUrl,
            variants: variantPayload,
          },
        });
        setItems((current) => [...current, product]);
        createdProduct = product;
      }
      if (createdProduct) {
        openEditItem(createdProduct);
        setNotice("Item created. Add a promotion below or close this panel.");
      } else {
        resetForm();
        setIsDrawerOpen(false);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(itemId) {
    setError("");
    try {
      await apiRequest(`/products/${itemId}`, { method: "DELETE" });
      setItems((current) => current.filter((item) => item.id !== itemId));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <section className="page-content inventory-page">
      <div className="page-intro inventory-intro">
        <div>
          <p className="eyebrow">Inventory</p>
          <h2>Your products, all in one place.</h2>
          <p className="muted">Find items quickly, monitor stock, and keep your catalog current.</p>
        </div>
        <GenericButton className="desktop-add-button" onClick={() => { resetForm(); setIsDrawerOpen(true); }}>
          <span aria-hidden="true">＋</span> Add item
        </GenericButton>
      </div>

      <div className="inventory-summary">
        <article className="summary-card"><span>Active items</span><strong>{items.length}</strong></article>
        <article className="summary-card"><span>Units in stock</span><strong>{totalStock}</strong></article>
        <article className="summary-card"><span>Low stock</span><strong className={lowStockCount ? "text-danger" : ""}>{lowStockCount}</strong></article>
      </div>

      <section className="inventory-list panel-card">
        <div className="inventory-list-controls">
          <label className="search-field">
            <span className="sr-only">Search by item or SKU</span>
            <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></svg>
            <GenericInput
              type="search"
              placeholder="Search by item or SKU..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <label className="filter-field">
            <span>Category</span>
            <select value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)}>
              <option>All</option>
              {categoryOptions.map((choice) => <option key={choice}>{choice}</option>)}
            </select>
          </label>
        </div>
        {!isDrawerOpen && <Banner message={error} />}

        {filteredItems.length ? (
          <div className="table-scroll">
            <table className="data-table inventory-table">
              <thead><tr><th>Item</th><th>Category</th><th className="align-right">Price</th><th className="align-right">Stock</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {filteredItems.map((item, index) => {
                  const quantity = Number(item.itemsQuantity) || 0;
                  const lowVariantCount = (item.variants || []).filter(
                    (variant) => Number(variant.itemsQuantity) <= 10,
                  ).length;
                  const isLowStock = item.variants?.length
                    ? lowVariantCount > 0
                    : quantity <= 10;
                  return (
                    <tr key={item.id}>
                      <td data-label="Item">
                        <div className="inventory-item-cell">
                          {item.image ? (
                            <img className="item-avatar item-image" src={item.image} alt="" />
                          ) : (
                            <span className={`item-avatar item-tone-${index % 4}`}>{item.itemsName.slice(0, 2).toUpperCase()}</span>
                          )}
                          <span><strong>{item.itemsName}</strong><small>{[item.sku || "No SKU", item.variants?.length ? `${item.variants.length} flavors` : ""].filter(Boolean).join(" · ")}</small></span>
                        </div>
                      </td>
                      <td data-label="Category"><span className="category-badge">{item.category || "Uncategorized"}</span></td>
                      <td data-label="Price" className="align-right">{formatItemPrice(item)}</td>
                      <td data-label="Stock" className={`align-right stock-cell ${isLowStock ? "stock-low" : ""}`}>
                        <span className="stock-dot" />{quantity} in stock
                        {lowVariantCount > 0 && ` · ${lowVariantCount} low flavor${lowVariantCount === 1 ? "" : "s"}`}
                      </td>
                      <td data-label="Actions" className="align-right">
                        <div className="inventory-row-actions">
                          <button
                            className="icon-button edit-button"
                            type="button"
                            onClick={() => openEditItem(item)}
                            aria-label={`Edit ${item.itemsName}`}
                          >
                            <svg aria-hidden="true" viewBox="0 0 24 24">
                              <path d="m14 5 5 5M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z" />
                            </svg>
                          </button>
                          <button
                            className="icon-button delete-button"
                            type="button"
                            onClick={() => handleDelete(item.id)}
                            aria-label={`Delete ${item.itemsName}`}
                          >
                            ×
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <ItemsBanner
            className="inventory-empty"
            icon="▦"
            title={items.length ? "No items match these filters" : "Your inventory is empty"}
            description={items.length ? "Try a different search or category." : "Add your first product to start tracking stock and sales."}
          >
            {!items.length && (
              <GenericButton
                variant="secondary"
                onClick={() => { resetForm(); setIsDrawerOpen(true); }}
              >
                Add your first item
              </GenericButton>
            )}
          </ItemsBanner>
        )}
      </section>

      {isDrawerOpen && (
        <div className="drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setIsDrawerOpen(false); setError(""); } }}>
          <section className="item-drawer" role="dialog" aria-modal="true" aria-labelledby="item-drawer-title">
            <div className="drawer-header">
              <div>
                <p className="eyebrow">{editingItem ? "Update inventory item" : "New inventory item"}</p>
                <h2 id="item-drawer-title">{editingItem ? `Edit ${editingItem.itemsName}` : "Add an item"}</h2>
                <p>{editingItem ? "Update its description, image, or stock." : "Add the essentials now. You can update them later."}</p>
              </div>
              <button className="icon-button drawer-close" type="button" onClick={() => { setIsDrawerOpen(false); setError(""); }} aria-label="Close add item form">×</button>
            </div>
            <form className="drawer-form" onSubmit={handleSubmit}>
              <section className="drawer-form-section">
                <div className="drawer-section-title"><h3>Basic information</h3><p>How this item will appear in your catalog.</p></div>
                {!editingItem && (
                  <label className="form-field">
                    <span>Item name</span>
                    <GenericInput autoFocus placeholder="e.g. Linen desk pad" value={itemName} onChange={(event) => setItemName(event.target.value)} />
                  </label>
                )}
                <label className="form-field">
                  <span>Description <small>Optional</small></span>
                  <textarea rows="3" placeholder="Add a short item description" value={description} onChange={(event) => setDescription(event.target.value)} />
                </label>
                <div className="form-field image-field">
                  <span>Product image <small>Optional</small></span>
                  <div className="image-upload-row">
                    {image ? (
                      <img className="image-preview" src={image} alt={`Preview of ${itemName || "new product"}`} />
                    ) : (
                      <span className="image-preview image-preview-placeholder" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m5 17 5-4 3 3 3-2 3 3" /></svg>
                      </span>
                    )}
                    <div className="image-upload-controls">
                      <input
                        ref={imageInputRef}
                        id="product-image"
                        type="file"
                        accept="image/*"
                        onChange={handleImageChange}
                        aria-label="Upload product image"
                      />
                      <small>{isReadingImage ? "Loading image..." : "Choose an image from your device."}</small>
                    </div>
                    {image && (
                      <button
                        className="text-button image-remove-button"
                        type="button"
                        onClick={() => {
                          setImage("");
                          setImageFile(null);
                          if (imageInputRef.current) imageInputRef.current.value = "";
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
                {!editingItem && (
                  <>
                    <div className="form-field category-form-field">
                      <label htmlFor="item-category">Category <span aria-hidden="true">*</span></label>
                      <select id="item-category" value={category} onChange={(event) => setCategory(event.target.value)} required>
                        <option value="">Select category</option>
                        {categories.map((choice) => <option key={choice.id} value={choice.name}>{choice.name}</option>)}
                      </select>
                      <div className="new-category-row">
                        <label className="sr-only" htmlFor="new-category">New category name</label>
                        <GenericInput id="new-category" placeholder="New category name" value={newCategory} onChange={(event) => setNewCategory(event.target.value)} />
                        <GenericButton variant="secondary" onClick={handleAddCategory}>Add</GenericButton>
                      </div>
                    </div>
                    <label className="form-field">
                      <span>SKU <small>Required</small></span>
                      <GenericInput maxLength={64} required placeholder="e.g. LDP-041" value={sku} onChange={(event) => setSku(event.target.value)} />
                    </label>
                  </>
                )}
              </section>

              <section className="drawer-form-section">
                <div className="drawer-section-title">
                  <h3>Pricing &amp; inventory</h3>
                  <p>{editingItem ? "Update the item price, flavors, or stock." : "Set the selling price and available quantity."}</p>
                </div>
                <label className="variant-toggle">
                  <input
                    type="checkbox"
                    checked={hasVariants}
                    onChange={(event) => handleVariantToggle(event.target.checked)}
                  />
                  <span>{editingItem ? "Add flavor variants to this item" : "This item has flavor variants"}</span>
                </label>
                {editingItem && !hasVariants && (
                  <p className="variant-toggle-help">
                    Turn this on to add flavors, prices, and stock to an item already in your inventory.
                  </p>
                )}
                {hasVariants ? (
                  <div className="variant-editor-list">
                    {variants.map((variant, index) => (
                      <div className="variant-editor" key={variant.draftId}>
                        <label className="form-field">
                          <span>Flavor name</span>
                          <GenericInput
                            maxLength={100}
                            placeholder="e.g. Spicy"
                            value={variant.name}
                            onChange={(event) => updateVariant(variant.draftId, "name", event.target.value)}
                          />
                        </label>
                        <div className="form-field-row">
                          <label className="form-field">
                            <span>Price</span>
                            <div className="currency-input"><span>₱</span><GenericInput type="number" min="0" step="0.01" placeholder="0.00" value={variant.unitPrice} onChange={(event) => updateVariant(variant.draftId, "unitPrice", event.target.value)} /></div>
                          </label>
                          <label className="form-field">
                            <span>
                              {editingItem ? "New stocks to add" : "Opening stock"}
                              {editingItem && <small>Current: {variant.existingStockQuantity ?? 0}</small>}
                            </span>
                            <GenericInput
                              type="number"
                              min="0"
                              step="1"
                              placeholder="0"
                              value={editingItem ? variant.stockAddition : variant.stockQuantity}
                              onChange={(event) => updateVariant(
                                variant.draftId,
                                editingItem ? "stockAddition" : "stockQuantity",
                                event.target.value,
                              )}
                            />
                          </label>
                        </div>
                        <div className="form-field image-field">
                          <span>Variant image <small>Optional</small></span>
                          <div className="image-upload-row">
                            {variant.image ? (
                              <img className="image-preview" src={variant.image} alt={`Preview of ${variant.name || `variant ${index + 1}`}`} />
                            ) : (
                              <span className="image-preview image-preview-placeholder" aria-hidden="true">
                                <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m5 17 5-4 3 3 3-2 3 3" /></svg>
                              </span>
                            )}
                            <div className="image-upload-controls">
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(event) => handleVariantImageChange(variant.draftId, event)}
                                aria-label={`Upload image for ${variant.name || `variant ${index + 1}`}`}
                              />
                              <small>{variant.isReadingImage ? "Loading image..." : "Choose an image for this variant."}</small>
                            </div>
                            {variant.image && (
                              <button
                                className="text-button image-remove-button"
                                type="button"
                                onClick={() => removeVariantImage(variant.draftId)}
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                        <button
                          className="text-button variant-remove-button"
                          type="button"
                          onClick={() => removeVariant(variant.draftId)}
                          aria-label={`Remove ${variant.name || `variant ${index + 1}`}`}
                        >
                          Remove flavor
                        </button>
                      </div>
                    ))}
                    <GenericButton
                      variant="secondary"
                      disabled={variants.length >= 50}
                      onClick={() => setVariants((current) => [...current, createVariantDraft()])}
                    >
                      Add flavor
                    </GenericButton>
                  </div>
                ) : editingItem ? (
                  <div className="stock-addition-editor">
                    <div className="stock-on-hand-field">
                      <span>Current stock</span>
                      <strong>{editingItem.itemsQuantity}</strong>
                    </div>
                    <label className="form-field">
                      <span>New stocks to add</span>
                      <GenericInput
                        type="number"
                        min="0"
                        step="1"
                        value={stockAdjustment}
                        onChange={(event) => setStockAdjustment(
                          event.target.value === "" ? "" : Number(event.target.value),
                        )}
                      />
                    </label>
                    <p className="stock-addition-result">
                      Stock after update: {Number(editingItem.itemsQuantity) + Number(stockAdjustment || 0)}
                    </p>
                  </div>
                ) : (
                  <div className="form-field-row">
                    <label className="form-field">
                      <span>Unit price</span>
                      <div className="currency-input"><span>₱</span><GenericInput type="number" min="0" step="0.01" placeholder="0.00" value={price} onChange={(event) => setPrice(event.target.value)} /></div>
                    </label>
                    <label className="form-field">
                      <span>Opening stock</span>
                      <GenericInput type="number" min="0" step="1" placeholder="0" value={stock} onChange={(event) => setStock(event.target.value)} />
                    </label>
                  </div>
                )}
              </section>
              {editingItem && (
                <Deals
                  item={editingItem}
                  deals={deals}
                  setDeals={setDeals}
                />
              )}
              <Banner message={notice} variant="success" />
              <Banner message={error} />
              <div className="drawer-footer">
                <GenericButton variant="secondary" onClick={() => { resetForm(); setIsDrawerOpen(false); }} disabled={isSaving}>Cancel</GenericButton>
                <GenericButton type="submit" disabled={isSaving || isAnyImageReading}>{isSaving ? "Saving..." : <>{editingItem ? "Save changes" : "Add item"} <span aria-hidden="true">→</span></>}</GenericButton>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}

export default Sell;

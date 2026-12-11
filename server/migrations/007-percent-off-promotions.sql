ALTER TABLE deals
  ADD COLUMN promo_type ENUM('buy_get', 'percent_off') NOT NULL DEFAULT 'buy_get',
  ADD COLUMN discount_percent DECIMAL(5, 2) NULL,
  ADD COLUMN promo_variant_name VARCHAR(100) NULL,
  ADD COLUMN is_archived TINYINT(1) NOT NULL DEFAULT 0;

UPDATE deals AS d
JOIN (
  SELECT
    account_id,
    product_id,
    COALESCE(MAX(CASE WHEN is_active = 1 THEN deal_id END), MAX(deal_id)) AS keep_deal_id
  FROM deals
  GROUP BY account_id, product_id
) AS selected_promos
  ON selected_promos.account_id = d.account_id
  AND selected_promos.product_id = d.product_id
SET d.is_active = 0,
    d.is_archived = 1
WHERE d.deal_id <> selected_promos.keep_deal_id;

ALTER TABLE deals
  ADD COLUMN current_product_id INT UNSIGNED
    GENERATED ALWAYS AS (CASE WHEN is_archived = 0 THEN product_id ELSE NULL END) STORED,
  ADD UNIQUE KEY uq_deals_one_current_promo (account_id, current_product_id);

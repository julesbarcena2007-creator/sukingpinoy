ALTER TABLE deals
  ADD COLUMN promo_name VARCHAR(150) NULL,
  ADD COLUMN promo_sku VARCHAR(64) NULL,
  ADD COLUMN promo_description TEXT NULL,
  ADD COLUMN promo_image_url VARCHAR(255) NULL,
  ADD COLUMN promo_unit_price DECIMAL(10, 2) NULL;

UPDATE deals d
JOIN products p
  ON p.account_id = d.account_id AND p.product_id = d.product_id
SET d.promo_name = CONCAT('Buy ', d.buy_quantity, ', get ', d.get_quantity, ' free - ', p.name),
    d.promo_sku = CONCAT('PROMO-', d.deal_id),
    d.promo_description = CONCAT('Buy ', d.buy_quantity, ', get ', d.get_quantity, ' free.'),
    d.promo_image_url = p.image_url,
    d.promo_unit_price = LEAST(99999999.99, p.unit_price * d.buy_quantity);

ALTER TABLE deals
  MODIFY COLUMN promo_name VARCHAR(150) NOT NULL,
  MODIFY COLUMN promo_unit_price DECIMAL(10, 2) NOT NULL;

ALTER TABLE sale_items
  ADD COLUMN deal_components TEXT NULL;

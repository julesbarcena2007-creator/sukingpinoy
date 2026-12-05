CREATE TABLE deals (
  deal_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  buy_quantity INT UNSIGNED NOT NULL,
  get_quantity INT UNSIGNED NOT NULL,
  max_free_quantity INT UNSIGNED NOT NULL,
  starts_on DATE NULL,
  ends_on DATE NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (deal_id),
  KEY idx_deals_account_product (account_id, product_id, is_active)
) ENGINE=InnoDB;

ALTER TABLE sale_items
  ADD COLUMN deal_id INT UNSIGNED NULL,
  ADD COLUMN deal_name VARCHAR(150) NULL,
  ADD COLUMN discount_amount DECIMAL(10, 2) NOT NULL DEFAULT 0;

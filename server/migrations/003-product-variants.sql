CREATE TABLE product_variants (
  variant_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  unit_price DECIMAL(10, 2) NOT NULL,
  stock_quantity INT UNSIGNED NOT NULL,
  PRIMARY KEY (variant_id),
  UNIQUE KEY uq_product_variants_name (account_id, product_id, name)
) ENGINE=InnoDB;

ALTER TABLE sale_items
  ADD COLUMN variant_id INT UNSIGNED NULL,
  ADD COLUMN variant_name VARCHAR(100) NULL;

ALTER TABLE sales
  ADD CONSTRAINT chk_sales_payment_method
  CHECK (payment_method IN ('Card', 'GCash', 'PayMaya', 'Cash', 'Other'));

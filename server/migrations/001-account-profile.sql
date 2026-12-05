ALTER TABLE accounts
  ADD COLUMN store_name VARCHAR(150) NOT NULL DEFAULT 'My Store',
  ADD COLUMN profile_image_url VARCHAR(255) NULL;

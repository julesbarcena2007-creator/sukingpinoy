# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.

## Database migration

Store profile settings require the migration in
[`server/migrations/001-account-profile.sql`](./server/migrations/001-account-profile.sql).
Apply it to the MySQL database configured in `.env` before deploying this version.
Existing accounts keep their data and receive the default store name `My Store`.

Product variants require
[`server/migrations/003-product-variants.sql`](./server/migrations/003-product-variants.sql).
Apply it to the same database before deploying this version. Existing products remain
single-variant items until variants are added.

Separate images for product variants require
[`server/migrations/004-product-variant-images.sql`](./server/migrations/004-product-variant-images.sql).
Apply it to the same database before deploying this version.

Buy/get deals and deal details on sale lines require
[`server/migrations/005-buy-get-deals.sql`](./server/migrations/005-buy-get-deals.sql).
Apply it to the same database before deploying this version.

Buy/get promotions are attached to their source product. Their metadata and sale
component snapshots require
[`server/migrations/006-promo-catalog-items.sql`](./server/migrations/006-promo-catalog-items.sql).
Apply it after the earlier deal migration.

Percentage-off promotions, per-variant discount scope, and a single current
promotion per item require
[`server/migrations/007-percent-off-promotions.sql`](./server/migrations/007-percent-off-promotions.sql).
Apply it after the earlier promo migrations. If an item has multiple existing
promotions, the migration keeps the latest active one (or latest one if none are
active) and archives the others.

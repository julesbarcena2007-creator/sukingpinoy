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

Product flavor variants require
[`server/migrations/003-product-variants.sql`](./server/migrations/003-product-variants.sql).
Apply it to the same database before deploying this version. Existing products remain
single-variant items until flavors are added.

Separate images for product variants require
[`server/migrations/004-product-variant-images.sql`](./server/migrations/004-product-variant-images.sql).
Apply it to the same database before deploying this version.

Buy/get deals and deal details on sale lines require
[`server/migrations/005-buy-get-deals.sql`](./server/migrations/005-buy-get-deals.sql).
Apply it to the same database before deploying this version.

Promo items are separate editable Sales catalog entries whose bundle quantities
are deducted from their source product and variant inventory. Their metadata and
sale component snapshots require
[`server/migrations/006-promo-catalog-items.sql`](./server/migrations/006-promo-catalog-items.sql).
Apply it after the earlier deal migration.

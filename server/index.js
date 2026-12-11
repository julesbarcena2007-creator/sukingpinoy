import 'dotenv/config';
import cookieParser from 'cookie-parser';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import mysql from 'mysql2/promise';
import { getAvailableBundleQuantity } from '../src/Global/dealRules.js';
import {
  calculatePercentageOff,
  promotionAppliesToVariant,
} from '../shared/promotionRules.js';

const requiredEnvironment = [
  'DB_HOST',
  'DB_USER',
  'DB_PASSWORD',
  'DB_NAME',
  'JWT_SECRET',
];
const missingEnvironment = requiredEnvironment.filter(
  (key) => process.env[key] === undefined || process.env[key] === '',
);

if (missingEnvironment.length) {
  throw new Error(
    `Missing environment variables: ${missingEnvironment.join(', ')}. Configure them in .env.`,
  );
}

if (Buffer.byteLength(process.env.JWT_SECRET) < 32) {
  throw new Error('JWT_SECRET must be at least 32 bytes long.');
}

const databasePort = Number(process.env.DB_PORT || 3306);
const serverPort = Number(process.env.PORT || 3001);

if (!Number.isInteger(databasePort) || databasePort < 1 || databasePort > 65535) {
  throw new Error('DB_PORT must be a valid port number.');
}

if (!Number.isInteger(serverPort) || serverPort < 1 || serverPort > 65535) {
  throw new Error('PORT must be a valid port number.');
}

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: databasePort,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
});

const app = express();
const cookieName = 'sales_tracking_session';
const sessionDurationMs = 12 * 60 * 60 * 1000;
const useSecureCookies = process.env.NODE_ENV === 'production';
const uploadDirectory = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'uploads',
  'products',
);
const profileUploadDirectory = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'uploads',
  'profiles',
);
const imageExtensions = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
]);
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function asyncRoute(handler) {
  return (request, response, next) => {
    Promise.resolve(handler(request, response, next)).catch(next);
  };
}

function requireAuth(request, _response, next) {
  const token = request.cookies[cookieName];
  if (!token) {
    next(new HttpError(401, 'Please sign in to continue.'));
    return;
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const accountId = Number(payload.sub);
    if (!Number.isSafeInteger(accountId) || accountId < 1) {
      throw new Error('Invalid account identifier.');
    }
    request.accountId = accountId;
    next();
  } catch {
    next(new HttpError(401, 'Your session has expired. Please sign in again.'));
  }
}

function setSessionCookie(response, accountId) {
  const token = jwt.sign(
    { sub: String(accountId) },
    process.env.JWT_SECRET,
    { expiresIn: '12h' },
  );
  response.cookie(cookieName, token, {
    httpOnly: true,
    secure: useSecureCookies,
    sameSite: 'lax',
    maxAge: sessionDurationMs,
    path: '/',
  });
}

function accountResponse(row) {
  return {
    id: row.account_id,
    email: row.email,
    storeName: row.store_name || 'My Store',
    profileImage: row.profile_image_url || '',
  };
}

function variantResponse(row) {
  return {
    id: row.variant_id,
    name: row.name,
    itemsPrice: Number(row.unit_price),
    itemsQuantity: Number(row.stock_quantity),
    image: row.image_url || '',
  };
}

function productResponse(row, variantRows = []) {
  return {
    id: row.product_id,
    itemsName: row.name,
    description: row.description || '',
    sku: row.sku || '',
    category: row.category_name || 'Others',
    categoryId: row.category_id,
    itemsPrice: Number(row.unit_price),
    itemsQuantity: row.stock_quantity,
    image: row.image_url || '',
    variants: variantRows.map(variantResponse),
  };
}

function dateOnly(value) {
  if (!value) return null;
  if (!(value instanceof Date)) return String(value).slice(0, 10);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDealComponents(value) {
  if (!value) return null;
  const parsed = JSON.parse(value);
  if (!Array.isArray(parsed)) {
    throw new Error('Stored promo components are not a valid list.');
  }
  return parsed;
}

function dealResponse(row) {
  const promoType = row.promo_type || 'buy_get';
  return {
    id: row.deal_id,
    productId: row.product_id,
    promoType,
    discountPercent: row.discount_percent == null ? null : Number(row.discount_percent),
    variantName: row.promo_variant_name || null,
    productName: row.product_name,
    itemsName: row.product_name,
    sku: row.promo_sku || '',
    description: row.promo_description || '',
    image: row.promo_image_url || '',
    category: row.category_name || 'Others',
    itemsPrice: Number(row.promo_unit_price),
    itemsQuantity: promoType === 'percent_off'
      ? Number(row.stock_quantity)
      : getAvailableBundleQuantity(
        Number(row.stock_quantity),
        Number(row.buy_quantity),
        Number(row.get_quantity),
        Number(row.max_free_quantity),
      ),
    buyQuantity: Number(row.buy_quantity),
    getQuantity: Number(row.get_quantity),
    maxFreeQuantity: Number(row.max_free_quantity),
    startsOn: dateOnly(row.starts_on),
    endsOn: dateOnly(row.ends_on),
    isActive: Boolean(Number(row.is_active)),
    isAvailable: Boolean(Number(row.is_available)),
  };
}

function normalizeDeal(body) {
  const productId = Number(body?.productId);
  const promoType = body?.promoType == null || body.promoType === ''
    ? 'buy_get'
    : body.promoType;
  const buyQuantity = promoType === 'buy_get' ? Number(body?.buyQuantity) : 0;
  const getQuantity = promoType === 'buy_get' ? Number(body?.getQuantity) : 0;
  const maxFreeQuantity = promoType === 'buy_get' ? Number(body?.maxFreeQuantity) : 0;
  const discountPercent = body?.discountPercent == null || String(body.discountPercent).trim() === ''
    ? Number.NaN
    : Number(body.discountPercent);
  const promoVariantName = body?.variantName == null || body.variantName === ''
    ? null
    : typeof body.variantName === 'string'
      ? body.variantName.trim()
      : Number.NaN;
  const promoName = typeof body?.promoName === 'string' ? body.promoName.trim() : '';
  const promoSku = typeof body?.promoSku === 'string' ? body.promoSku.trim() : '';
  const promoDescription = typeof body?.promoDescription === 'string'
    ? body.promoDescription.trim()
    : '';
  const promoUnitPrice = promoType === 'percent_off'
    ? 0
    : body?.promoPrice == null || String(body.promoPrice).trim() === ''
      ? Number.NaN
      : Number(body.promoPrice);
  const promoImageUrl = body?.imageUrl == null || body.imageUrl === ''
    ? null
    : body.imageUrl;
  const startsOn = body?.startsOn == null || body.startsOn === ''
    ? null
    : body.startsOn;
  const endsOn = body?.endsOn == null || body.endsOn === ''
    ? null
    : body.endsOn;

  if (!Number.isSafeInteger(productId) || productId < 1) {
    throw new HttpError(400, 'Choose a valid item for this deal.');
  }
  if (!['buy_get', 'percent_off'].includes(promoType)) {
    throw new HttpError(400, 'Choose a valid promotion type.');
  }
  if (promoType === 'buy_get') {
    if (!Number.isSafeInteger(buyQuantity) || buyQuantity < 1 || buyQuantity > 4294967295) {
      throw new HttpError(400, 'Buy quantity must be a positive whole number.');
    }
    if (!Number.isSafeInteger(getQuantity) || getQuantity < 1 || getQuantity > 4294967295) {
      throw new HttpError(400, 'Get quantity must be a positive whole number.');
    }
    if (!Number.isSafeInteger(maxFreeQuantity) || maxFreeQuantity < 1 || maxFreeQuantity > 4294967295) {
      throw new HttpError(400, 'Maximum free quantity must be a positive whole number.');
    }
    if (maxFreeQuantity < getQuantity) {
      throw new HttpError(400, 'Maximum free quantity must allow at least one complete bundle.');
    }
  } else {
    if (!Number.isFinite(discountPercent) || discountPercent <= 0 || discountPercent > 100) {
      throw new HttpError(400, 'Discount percentage must be greater than 0 and no more than 100.');
    }
    if (
      Number.isNaN(promoVariantName) ||
      (promoVariantName !== null && (!promoVariantName || promoVariantName.length > 100))
    ) {
      throw new HttpError(400, 'Choose a valid item variant for this percentage promotion.');
    }
  }
  if (!promoName || promoName.length > 150) {
    throw new HttpError(400, 'Promo item name must be between 1 and 150 characters.');
  }
  if (promoSku.length > 64) {
    throw new HttpError(400, 'Promo item SKU must be 64 characters or fewer.');
  }
  if (promoDescription.length > 60000) {
    throw new HttpError(400, 'Promo item description is too long.');
  }
  if (!Number.isFinite(promoUnitPrice) || promoUnitPrice < 0 || promoUnitPrice > 99999999.99) {
    throw new HttpError(400, 'Enter a valid promo item price.');
  }
  if (
    promoImageUrl !== null &&
    (typeof promoImageUrl !== 'string' ||
      !/^\/uploads\/products\/[0-9a-f-]+\.(jpg|png|webp|gif)$/.test(promoImageUrl))
  ) {
    throw new HttpError(400, 'Upload a valid promo item image.');
  }
  for (const [label, value] of [['start', startsOn], ['end', endsOn]]) {
    if (
      value !== null &&
      (typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) ||
        new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) !== value)
    ) {
      throw new HttpError(400, `Enter a valid deal ${label} date.`);
    }
  }
  if (startsOn && endsOn && startsOn > endsOn) {
    throw new HttpError(400, 'The deal end date must be on or after its start date.');
  }

  return {
    productId,
    promoType,
    buyQuantity,
    getQuantity,
    maxFreeQuantity,
    discountPercent: promoType === 'percent_off' ? discountPercent : null,
    promoVariantName: promoType === 'percent_off' ? promoVariantName : null,
    startsOn,
    endsOn,
    promoName,
    promoSku,
    promoDescription,
    promoImageUrl,
    promoUnitPrice,
  };
}

function normalizeSaleVariantMix(value, expectedQuantity, productVariants, productName, label) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 50) {
    throw new HttpError(400, `Choose the ${label} variant quantities for ${productName}.`);
  }
  const variantsById = new Map(productVariants.map((variant) => [
    Number(variant.variant_id),
    variant,
  ]));
  const seenVariantIds = new Set();
  let totalQuantity = 0;
  const mix = value.map((choice) => {
    const rawVariantId = choice?.variantId;
    const variantId = rawVariantId == null || rawVariantId === ''
      ? null
      : Number(rawVariantId);
    const quantity = Number(choice?.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 4294967295) {
      throw new HttpError(400, `Enter valid ${label} variant quantities for ${productName}.`);
    }
    if (productVariants.length) {
      if (!Number.isSafeInteger(variantId) || !variantsById.has(variantId)) {
        throw new HttpError(400, `Choose a valid ${label} variant for ${productName}.`);
      }
      if (seenVariantIds.has(variantId)) {
        throw new HttpError(400, `A ${label} variant can only be listed once.`);
      }
      seenVariantIds.add(variantId);
    } else if (variantId !== null) {
      throw new HttpError(400, `${productName} does not have variants.`);
    }

    totalQuantity += quantity;
    if (!Number.isSafeInteger(totalQuantity) || totalQuantity > 4294967295) {
      throw new HttpError(400, `The ${label} quantity for ${productName} is too large.`);
    }
    const variant = variantId === null ? null : variantsById.get(variantId);
    return {
      variantId: variant?.variant_id ?? null,
      variantName: variant?.name ?? null,
      quantity,
    };
  });
  if (totalQuantity !== expectedQuantity) {
    throw new HttpError(
      400,
      `The ${label} variant quantities for ${productName} must total ${expectedQuantity}.`,
    );
  }
  return mix;
}

async function loadDeals(db, accountId) {
  const [rows] = await db.execute(
    `SELECT d.deal_id, d.product_id, p.name AS product_name, c.name AS category_name,
            p.stock_quantity,
            d.buy_quantity, d.get_quantity, d.max_free_quantity,
            d.starts_on, d.ends_on, d.is_active, d.promo_name,
            d.promo_sku, d.promo_description, d.promo_image_url, d.promo_unit_price,
            d.promo_type, d.discount_percent, d.promo_variant_name,
            CASE
              WHEN d.is_active = 1
                AND (d.starts_on IS NULL OR d.starts_on <= CURRENT_DATE())
                AND (d.ends_on IS NULL OR d.ends_on >= CURRENT_DATE())
              THEN 1 ELSE 0
            END AS is_available
     FROM deals d
     JOIN products p
       ON p.account_id = d.account_id AND p.product_id = d.product_id
     LEFT JOIN categories c
       ON c.account_id = p.account_id AND c.category_id = p.category_id
     WHERE d.account_id = ? AND d.is_archived = 0
     ORDER BY d.created_at DESC, d.deal_id DESC`,
    [accountId],
  );
  const productIds = [...new Set(rows.map((row) => row.product_id))];
  const variantsByProductId = new Map();
  if (productIds.length) {
    const placeholders = productIds.map(() => '?').join(', ');
    const [variantRows] = await db.execute(
      `SELECT variant_id, product_id, name, unit_price, stock_quantity, image_url
       FROM product_variants
       WHERE account_id = ? AND product_id IN (${placeholders})
       ORDER BY product_id, variant_id`,
      [accountId, ...productIds],
    );
    for (const row of variantRows) {
      const variants = variantsByProductId.get(row.product_id) || [];
      variants.push(variantResponse(row));
      variantsByProductId.set(row.product_id, variants);
    }
  }
  return rows.map((row) => ({
    ...dealResponse(row),
    variants: variantsByProductId.get(row.product_id) || [],
  }));
}

async function ensurePromoSkuAvailable(db, accountId, sku, excludeDealId = null) {
  if (!sku) return;
  const [products] = await db.execute(
    'SELECT product_id FROM products WHERE account_id = ? AND sku = ? LIMIT 1',
    [accountId, sku],
  );
  const [deals] = await db.execute(
    `SELECT deal_id FROM deals
     WHERE account_id = ? AND promo_sku = ? AND deal_id <> ?
       AND is_archived = 0 LIMIT 1`,
    [accountId, sku, excludeDealId ?? 0],
  );
  if (products.length || deals.length) {
    throw new HttpError(409, 'That SKU is already used by another item or promo.');
  }
}

async function ensurePromoVariantExists(db, accountId, deal) {
  if (deal.promoType !== 'percent_off' || deal.promoVariantName === null) return;
  const [variants] = await db.execute(
    `SELECT variant_id
     FROM product_variants
     WHERE account_id = ? AND product_id = ? AND name = ?
     LIMIT 1`,
    [accountId, deal.productId, deal.promoVariantName],
  );
  if (!variants.length) {
    throw new HttpError(400, 'The selected variant does not belong to this item.');
  }
}

function normalizeVariants(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 50) {
    throw new HttpError(400, 'Add between 1 and 50 variants.');
  }

  const names = new Set();
  return value.map((variant) => {
    const name = typeof variant?.name === 'string' ? variant.name.trim() : '';
    const rawPrice = variant?.unitPrice;
    const rawStock = variant?.stockQuantity;
    const unitPrice = rawPrice == null || String(rawPrice).trim() === ''
      ? Number.NaN
      : Number(rawPrice);
    const stockQuantity = rawStock == null || String(rawStock).trim() === ''
      ? Number.NaN
      : Number(rawStock);
    const imageUrl = variant?.imageUrl == null || variant.imageUrl === ''
      ? null
      : variant.imageUrl;
    const normalizedName = name.toLowerCase();

    if (!name || name.length > 100) {
      throw new HttpError(400, 'Variant names must be between 1 and 100 characters.');
    }
    if (names.has(normalizedName)) {
      throw new HttpError(400, 'Variant names must be unique for each item.');
    }
    names.add(normalizedName);
    if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 99999999.99) {
      throw new HttpError(400, `Enter a valid price for the ${name} variant.`);
    }
    if (!Number.isSafeInteger(stockQuantity) || stockQuantity < 0 || stockQuantity > 4294967295) {
      throw new HttpError(400, `Enter a valid stock quantity for the ${name} variant.`);
    }
    if (
      imageUrl !== null &&
      (typeof imageUrl !== 'string' ||
        !/^\/uploads\/products\/[0-9a-f-]+\.(jpg|png|webp|gif)$/.test(imageUrl))
    ) {
      throw new HttpError(400, `Upload a valid image for the ${name} variant.`);
    }

    return { name, unitPrice, stockQuantity, imageUrl };
  });
}

async function loadProduct(db, accountId, productId) {
  const [rows] = await db.execute(
    `SELECT p.product_id, p.name, p.description, p.sku, p.category_id,
            p.unit_price, p.stock_quantity, p.image_url, c.name AS category_name
     FROM products p
     LEFT JOIN categories c
       ON c.account_id = p.account_id AND c.category_id = p.category_id
     WHERE p.account_id = ? AND p.product_id = ?`,
    [accountId, productId],
  );
  if (!rows.length) return null;

  const [variantRows] = await db.execute(
    `SELECT variant_id, name, unit_price, stock_quantity, image_url
     FROM product_variants
     WHERE account_id = ? AND product_id = ?
     ORDER BY variant_id`,
    [accountId, productId],
  );
  return productResponse(rows[0], variantRows);
}

function isDuplicateEntry(error) {
  return error.code === 'ER_DUP_ENTRY';
}

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/uploads/products', express.static(uploadDirectory, {
  fallthrough: false,
  index: false,
}));
app.use('/uploads/profiles', express.static(profileUploadDirectory, {
  fallthrough: false,
  index: false,
}));

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok' });
});

app.get('/api/health/db', asyncRoute(async (_request, response) => {
  await pool.query('SELECT 1');
  response.json({ status: 'ok', database: 'connected' });
}));

app.post('/api/auth/register', asyncRoute(async (request, response) => {
  const email = typeof request.body?.email === 'string'
    ? request.body.email.trim().toLowerCase()
    : '';
  const password = typeof request.body?.password === 'string'
    ? request.body.password
    : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  if (Buffer.byteLength(password, 'utf8') < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new HttpError(400, 'Password must be between 8 and 72 bytes.');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  let result;
  try {
    [result] = await pool.execute(
      'INSERT INTO accounts (email, password_hash) VALUES (?, ?)',
      [email, passwordHash],
    );
  } catch (error) {
    if (isDuplicateEntry(error)) {
      throw new HttpError(409, 'An account with that email already exists.');
    }
    throw error;
  }

  setSessionCookie(response, result.insertId);
  response.status(201).json({
    account: {
      id: result.insertId,
      email,
      storeName: 'My Store',
      profileImage: '',
    },
  });
}));

app.post('/api/auth/login', asyncRoute(async (request, response) => {
  const email = typeof request.body?.email === 'string'
    ? request.body.email.trim().toLowerCase()
    : '';
  const password = typeof request.body?.password === 'string'
    ? request.body.password
    : '';
  const [rows] = await pool.execute(
    `SELECT account_id, email, password_hash, store_name, profile_image_url
     FROM accounts WHERE email = ? LIMIT 1`,
    [email],
  );

  if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) {
    throw new HttpError(401, 'Email or password is incorrect.');
  }

  setSessionCookie(response, rows[0].account_id);
  response.json({ account: accountResponse(rows[0]) });
}));

app.get('/api/auth/me', requireAuth, asyncRoute(async (request, response) => {
  const [rows] = await pool.execute(
    `SELECT account_id, email, store_name, profile_image_url
     FROM accounts WHERE account_id = ? LIMIT 1`,
    [request.accountId],
  );
  if (!rows.length) {
    throw new HttpError(401, 'Please sign in to continue.');
  }
  response.json({ account: accountResponse(rows[0]) });
}));

app.put('/api/account/profile', requireAuth, imageUpload.single('image'), asyncRoute(async (request, response) => {
  const storeName = typeof request.body?.storeName === 'string'
    ? request.body.storeName.trim()
    : '';
  if (!storeName || storeName.length > 150) {
    throw new HttpError(400, 'Store name must be between 1 and 150 characters.');
  }

  const extension = request.file
    ? imageExtensions.get(request.file.mimetype)
    : null;
  if (request.file && !extension) {
    throw new HttpError(400, 'Use a JPEG, PNG, WebP, or GIF image.');
  }

  const [rows] = await pool.execute(
    `SELECT account_id, email, store_name, profile_image_url
     FROM accounts WHERE account_id = ? LIMIT 1`,
    [request.accountId],
  );
  if (!rows.length) {
    throw new HttpError(401, 'Please sign in to continue.');
  }

  let profileImageUrl = rows[0].profile_image_url || null;
  if (request.file) {
    const filename = `${randomUUID()}${extension}`;
    await writeFile(
      join(profileUploadDirectory, filename),
      request.file.buffer,
      { flag: 'wx' },
    );
    profileImageUrl = `/uploads/profiles/${filename}`;
  }

  await pool.execute(
    `UPDATE accounts
     SET store_name = ?, profile_image_url = ?
     WHERE account_id = ?`,
    [storeName, profileImageUrl, request.accountId],
  );

  const [updatedRows] = await pool.execute(
    `SELECT account_id, email, store_name, profile_image_url
     FROM accounts WHERE account_id = ? LIMIT 1`,
    [request.accountId],
  );
  response.json({ account: accountResponse(updatedRows[0]) });
}));

app.post('/api/auth/logout', (_request, response) => {
  response.clearCookie(cookieName, {
    httpOnly: true,
    secure: useSecureCookies,
    sameSite: 'lax',
    path: '/',
  });
  response.status(204).end();
});

app.get('/api/workspace', requireAuth, asyncRoute(async (request, response) => {
  const [categoryRows] = await pool.execute(
    'SELECT category_id, name FROM categories WHERE account_id = ? ORDER BY name',
    [request.accountId],
  );
  const [productRows] = await pool.execute(
    `SELECT p.product_id, p.name, p.description, p.sku, p.category_id,
            p.unit_price, p.stock_quantity, p.image_url, c.name AS category_name
     FROM products p
     LEFT JOIN categories c
       ON c.account_id = p.account_id AND c.category_id = p.category_id
     WHERE p.account_id = ?
     ORDER BY p.name`,
    [request.accountId],
  );
  const [variantRows] = await pool.execute(
    `SELECT variant_id, product_id, name, unit_price, stock_quantity, image_url
     FROM product_variants
     WHERE account_id = ?
     ORDER BY product_id, variant_id`,
    [request.accountId],
  );
  const variantsByProductId = new Map();
  for (const row of variantRows) {
    const variants = variantsByProductId.get(row.product_id) || [];
    variants.push(row);
    variantsByProductId.set(row.product_id, variants);
  }
  const [saleRows] = await pool.execute(
    `SELECT s.sale_id, s.customer_name, s.payment_method, s.total_amount, s.sold_at,
            si.sale_item_id, si.product_id, si.product_name, si.variant_id, si.deal_id,
            si.variant_name, si.quantity, si.unit_price, si.deal_name,
            si.discount_amount, si.deal_components
     FROM sales s
     LEFT JOIN sale_items si
       ON si.account_id = s.account_id AND si.sale_id = s.sale_id
     WHERE s.account_id = ?
     ORDER BY s.sold_at DESC, s.sale_id DESC, si.sale_item_id`,
    [request.accountId],
  );

  const salesById = new Map();
  for (const row of saleRows) {
    let sale = salesById.get(row.sale_id);
    if (!sale) {
      sale = {
        id: row.sale_id,
        checkoutDate: row.sold_at,
        customer: row.customer_name || '',
        paymentMethod: row.payment_method,
        totalPrice: Number(row.total_amount),
        totalQty: 0,
        Item: [],
      };
      salesById.set(row.sale_id, sale);
    }
    if (row.sale_item_id !== null) {
      sale.Item.push({
        productId: row.product_id,
        name: row.product_name,
        variantId: row.variant_id,
        variantName: row.variant_name || '',
        price: Number(row.unit_price),
        isFree: row.deal_id !== null &&
          row.deal_components == null &&
          Number(row.discount_amount) === 0 &&
          Number(row.unit_price) === 0,
        dealName: row.deal_name || '',
        discountAmount: Number(row.discount_amount),
        qty: row.quantity,
        dealId: row.deal_id,
        dealComponents: parseDealComponents(row.deal_components),
      });
      sale.totalQty += row.quantity;
    }
  }

  response.json({
    categories: categoryRows.map((row) => ({
      id: row.category_id,
      name: row.name,
    })),
    deals: await loadDeals(pool, request.accountId),
    items: productRows.map((row) =>
      productResponse(row, variantsByProductId.get(row.product_id)),
    ),
    checkoutHistory: [...salesById.values()],
  });
}));

app.post('/api/deals', requireAuth, asyncRoute(async (request, response) => {
  const deal = normalizeDeal(request.body);
  const connection = await pool.getConnection();
  let transactionStarted = false;
  let dealId;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [products] = await connection.execute(
      `SELECT product_id
       FROM products
       WHERE account_id = ? AND product_id = ?
       FOR UPDATE`,
      [request.accountId, deal.productId],
    );
    if (!products.length) {
      throw new HttpError(404, 'The selected item was not found.');
    }
    const [existingPromos] = await connection.execute(
      `SELECT deal_id
       FROM deals
       WHERE account_id = ? AND product_id = ? AND is_archived = 0
       FOR UPDATE`,
      [request.accountId, deal.productId],
    );
    if (existingPromos.length) {
      throw new HttpError(409, 'This item already has a promotion. Edit its existing promotion.');
    }
    await ensurePromoVariantExists(connection, request.accountId, deal);
    await ensurePromoSkuAvailable(
      connection,
      request.accountId,
      deal.promoSku,
    );
    const [result] = await connection.execute(
      `INSERT INTO deals
         (account_id, product_id, buy_quantity, get_quantity, max_free_quantity,
          starts_on, ends_on, is_active, promo_name, promo_sku, promo_description,
          promo_image_url, promo_unit_price, promo_type, discount_percent,
          promo_variant_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        request.accountId,
        deal.productId,
        deal.buyQuantity,
        deal.getQuantity,
        deal.maxFreeQuantity,
        deal.startsOn,
        deal.endsOn,
        deal.promoName,
        deal.promoSku || null,
        deal.promoDescription || null,
        deal.promoImageUrl,
        deal.promoUnitPrice.toFixed(2),
        deal.promoType,
        deal.discountPercent === null ? null : deal.discountPercent.toFixed(2),
        deal.promoVariantName,
      ],
    );
    dealId = result.insertId;
    await connection.commit();
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Failed to roll back deal creation:', rollbackError.message);
      }
    }
    if (isDuplicateEntry(error)) {
      throw new HttpError(409, 'This item already has a promotion. Edit its existing promotion.');
    }
    throw error;
  } finally {
    connection.release();
  }

  const deals = await loadDeals(pool, request.accountId);
  const createdDeal = deals.find((choice) => choice.id === dealId);
  if (!createdDeal) throw new HttpError(500, 'The deal was created but could not be loaded.');
  response.status(201).json({ deal: createdDeal });
}));

app.put('/api/deals/:dealId', requireAuth, asyncRoute(async (request, response) => {
  const dealId = Number(request.params.dealId);
  if (!Number.isSafeInteger(dealId) || dealId < 1) {
    throw new HttpError(400, 'Invalid deal identifier.');
  }
  const deal = normalizeDeal(request.body);
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [existingDeals] = await connection.execute(
      `SELECT deal_id, is_archived
       FROM deals
       WHERE account_id = ? AND deal_id = ?
       FOR UPDATE`,
      [request.accountId, dealId],
    );
    if (!existingDeals.length || Number(existingDeals[0].is_archived)) {
      throw new HttpError(404, 'Promotion not found.');
    }
    const [products] = await connection.execute(
      `SELECT product_id
       FROM products
       WHERE account_id = ? AND product_id = ?
       FOR UPDATE`,
      [request.accountId, deal.productId],
    );
    if (!products.length) {
      throw new HttpError(404, 'The selected item was not found.');
    }
    const [existingTargetPromos] = await connection.execute(
      `SELECT deal_id
       FROM deals
       WHERE account_id = ? AND product_id = ? AND deal_id <> ? AND is_archived = 0
       FOR UPDATE`,
      [request.accountId, deal.productId, dealId],
    );
    if (existingTargetPromos.length) {
      throw new HttpError(409, 'This item already has a promotion. Edit its existing promotion.');
    }
    await ensurePromoVariantExists(connection, request.accountId, deal);
    await ensurePromoSkuAvailable(
      connection,
      request.accountId,
      deal.promoSku,
      dealId,
    );
    await connection.execute(
      `UPDATE deals
       SET product_id = ?, buy_quantity = ?, get_quantity = ?, max_free_quantity = ?,
           starts_on = ?, ends_on = ?, promo_name = ?, promo_sku = ?,
           promo_description = ?, promo_image_url = ?, promo_unit_price = ?,
           promo_type = ?, discount_percent = ?, promo_variant_name = ?
       WHERE account_id = ? AND deal_id = ?`,
      [
        deal.productId,
        deal.buyQuantity,
        deal.getQuantity,
        deal.maxFreeQuantity,
        deal.startsOn,
        deal.endsOn,
        deal.promoName,
        deal.promoSku || null,
        deal.promoDescription || null,
        deal.promoImageUrl,
        deal.promoUnitPrice.toFixed(2),
        deal.promoType,
        deal.discountPercent === null ? null : deal.discountPercent.toFixed(2),
        deal.promoVariantName,
        request.accountId,
        dealId,
      ],
    );
    await connection.commit();
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Failed to roll back deal update:', rollbackError.message);
      }
    }
    if (isDuplicateEntry(error)) {
      throw new HttpError(409, 'This item already has a promotion. Edit its existing promotion.');
    }
    throw error;
  } finally {
    connection.release();
  }

  const deals = await loadDeals(pool, request.accountId);
  const updatedDeal = deals.find((choice) => choice.id === dealId);
  if (!updatedDeal) throw new HttpError(404, 'Deal not found.');
  response.json({ deal: updatedDeal });
}));

app.patch('/api/deals/:dealId', requireAuth, asyncRoute(async (request, response) => {
  const dealId = Number(request.params.dealId);
  const isActive = request.body?.isActive;
  if (!Number.isSafeInteger(dealId) || dealId < 1) {
    throw new HttpError(400, 'Invalid deal identifier.');
  }
  if (typeof isActive !== 'boolean') {
    throw new HttpError(400, 'Choose whether the deal is active.');
  }

  const [result] = await pool.execute(
    `UPDATE deals
     SET is_active = ?
     WHERE account_id = ? AND deal_id = ? AND is_archived = 0`,
    [isActive ? 1 : 0, request.accountId, dealId],
  );
  if (!result.affectedRows) {
    const [rows] = await pool.execute(
      'SELECT deal_id FROM deals WHERE account_id = ? AND deal_id = ? AND is_archived = 0',
      [request.accountId, dealId],
    );
    if (!rows.length) throw new HttpError(404, 'Promotion not found.');
  }

  const deals = await loadDeals(pool, request.accountId);
  const updatedDeal = deals.find((choice) => choice.id === dealId);
  if (!updatedDeal) throw new HttpError(404, 'Deal not found.');
  response.json({ deal: updatedDeal });
}));

app.post('/api/categories', requireAuth, asyncRoute(async (request, response) => {
  const name = typeof request.body?.name === 'string'
    ? request.body.name.trim()
    : '';
  if (!name || name.length > 100) {
    throw new HttpError(400, 'Category name must be between 1 and 100 characters.');
  }

  let result;
  try {
    [result] = await pool.execute(
      'INSERT INTO categories (account_id, name) VALUES (?, ?)',
      [request.accountId, name],
    );
  } catch (error) {
    if (isDuplicateEntry(error)) {
      throw new HttpError(409, 'That category already exists.');
    }
    throw error;
  }

  response.status(201).json({
    category: { id: result.insertId, name },
  });
}));

app.post('/api/uploads/products', requireAuth, imageUpload.single('image'), asyncRoute(async (request, response) => {
  if (!request.file) {
    throw new HttpError(400, 'Choose an image to upload.');
  }
  const extension = imageExtensions.get(request.file.mimetype);
  if (!extension) {
    throw new HttpError(400, 'Use a JPEG, PNG, WebP, or GIF image.');
  }

  const filename = `${randomUUID()}${extension}`;
  await writeFile(join(uploadDirectory, filename), request.file.buffer, { flag: 'wx' });
  response.status(201).json({
    imageUrl: `/uploads/products/${filename}`,
  });
}));

app.post('/api/products', requireAuth, asyncRoute(async (request, response) => {
  const body = request.body || {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const sku = typeof body.sku === 'string' ? body.sku.trim() : '';
  const categoryId = body.categoryId == null || body.categoryId === ''
    ? null
    : Number(body.categoryId);
  if (body.variants !== undefined && !Array.isArray(body.variants)) {
    throw new HttpError(400, 'Variants must be provided as a list.');
  }
  const variants = body.variants?.length ? normalizeVariants(body.variants) : [];
  const unitPrice = variants.length
    ? Math.min(...variants.map((variant) => variant.unitPrice))
    : Number(body.unitPrice);
  const stockQuantity = variants.length
    ? variants.reduce((total, variant) => total + variant.stockQuantity, 0)
    : Number(body.stockQuantity);
  const imageUrl = body.imageUrl == null || body.imageUrl === '' ? null : body.imageUrl;

  if (!name || name.length > 150) {
    throw new HttpError(400, 'Item name must be between 1 and 150 characters.');
  }
  if (description.length > 60000) {
    throw new HttpError(400, 'Description is too long.');
  }
  if (!sku) {
    throw new HttpError(400, 'SKU is required.');
  }
  if (sku.length > 64) {
    throw new HttpError(400, 'SKU must be 64 characters or fewer.');
  }
  if (categoryId === null) {
    throw new HttpError(400, 'Choose a category before saving.');
  }
  if (!Number.isSafeInteger(categoryId) || categoryId < 1) {
    throw new HttpError(400, 'Choose a valid category.');
  }
  if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 99999999.99) {
    throw new HttpError(400, 'Enter a valid price.');
  }
  if (!Number.isSafeInteger(stockQuantity) || stockQuantity < 0 || stockQuantity > 4294967295) {
    throw new HttpError(400, 'The total item stock must not exceed 4,294,967,295.');
  }
  if (
    imageUrl !== null &&
    (typeof imageUrl !== 'string' ||
      !/^\/uploads\/products\/[0-9a-f-]+\.(jpg|png|webp|gif)$/.test(imageUrl))
  ) {
    throw new HttpError(400, 'Upload a product image using the image upload form.');
  }

  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [result] = await connection.execute(
      `INSERT INTO products
         (account_id, name, description, sku, category_id, unit_price, stock_quantity, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        request.accountId,
        name,
        description || null,
        sku || null,
        categoryId,
        unitPrice.toFixed(2),
        stockQuantity,
        imageUrl,
      ],
    );
    for (const variant of variants) {
      try {
        await connection.execute(
          `INSERT INTO product_variants
             (account_id, product_id, name, unit_price, stock_quantity, image_url)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            request.accountId,
            result.insertId,
            variant.name,
            variant.unitPrice.toFixed(2),
            variant.stockQuantity,
            variant.imageUrl,
          ],
        );
      } catch (error) {
        if (isDuplicateEntry(error)) {
          throw new HttpError(409, 'That variant already exists for this item.');
        }
        throw error;
      }
    }

    const product = await loadProduct(connection, request.accountId, result.insertId);
    await connection.commit();
    transactionStarted = false;
    response.status(201).json({ product });
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Failed to roll back product creation:', rollbackError.message);
      }
    }
    if (isDuplicateEntry(error)) {
      throw new HttpError(409, 'That SKU is already used by another item.');
    }
    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
      throw new HttpError(400, 'Choose a category belonging to this store.');
    }
    throw error;
  } finally {
    connection.release();
  }
}));

app.put('/api/products/:productId', requireAuth, asyncRoute(async (request, response) => {
  const productId = Number(request.params.productId);
  if (!Number.isSafeInteger(productId) || productId < 1) {
    throw new HttpError(400, 'Invalid product identifier.');
  }

  const body = request.body || {};
  const description = typeof body.description === 'string'
    ? body.description.trim()
    : null;
  const imageUrl = body.imageUrl === '' ? null : body.imageUrl;
  const stockAdjustment = body.stockAdjustment;
  const maximumStock = 4294967295;
  const hasVariantsField = Object.prototype.hasOwnProperty.call(body, 'variants');
  if (hasVariantsField && !Array.isArray(body.variants)) {
    throw new HttpError(400, 'Variants must be provided as a list.');
  }
  const variants = hasVariantsField && body.variants.length
    ? normalizeVariants(body.variants)
    : [];
  const requestedUnitPrice = Number(body.unitPrice);

  if (description === null || description.length > 60000) {
    throw new HttpError(400, 'Enter a valid description of 60,000 characters or fewer.');
  }
  if (
    hasVariantsField &&
    !variants.length &&
    (!Number.isFinite(requestedUnitPrice) || requestedUnitPrice < 0 || requestedUnitPrice > 99999999.99)
  ) {
    throw new HttpError(400, 'Enter a valid item price.');
  }
  if (
    imageUrl !== null &&
    (typeof imageUrl !== 'string' ||
      !/^\/uploads\/products\/[0-9a-f-]+\.(jpg|png|webp|gif)$/.test(imageUrl))
  ) {
    throw new HttpError(400, 'Upload a product image using the image upload form.');
  }
  if (
    !Number.isSafeInteger(stockAdjustment) ||
    Math.abs(stockAdjustment) > maximumStock
  ) {
    throw new HttpError(400, 'Use the stock controls to add or remove whole units.');
  }

  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const [existingRows] = await connection.execute(
      `SELECT stock_quantity, unit_price
       FROM products
       WHERE account_id = ? AND product_id = ?
       FOR UPDATE`,
      [request.accountId, productId],
    );
    if (!existingRows.length) {
      throw new HttpError(404, 'Item not found.');
    }

    const stockQuantity = variants.length
      ? variants.reduce((total, variant) => total + variant.stockQuantity, 0)
      : Number(existingRows[0].stock_quantity) + stockAdjustment;
    if (!Number.isSafeInteger(stockQuantity) || stockQuantity < 0 || stockQuantity > maximumStock) {
      throw new HttpError(400, 'Stock quantity must remain between 0 and 4,294,967,295.');
    }
    const unitPrice = variants.length
      ? Math.min(...variants.map((variant) => variant.unitPrice))
      : hasVariantsField
        ? requestedUnitPrice
        : Number(existingRows[0].unit_price);

    if (hasVariantsField) {
      const [scopedPromos] = await connection.execute(
        `SELECT promo_variant_name
         FROM deals
         WHERE account_id = ? AND product_id = ? AND is_archived = 0
           AND promo_type = 'percent_off' AND promo_variant_name IS NOT NULL
         FOR UPDATE`,
        [request.accountId, productId],
      );
      if (scopedPromos.some((promo) =>
        !variants.some((variant) =>
          variant.name.toLowerCase() === String(promo.promo_variant_name).toLowerCase(),
        ),
      )) {
        throw new HttpError(
          409,
          'A percentage promotion targets a variant being removed or renamed. Update the promotion before changing variants.',
        );
      }
      await connection.execute(
        'DELETE FROM product_variants WHERE account_id = ? AND product_id = ?',
        [request.accountId, productId],
      );
      for (const variant of variants) {
        await connection.execute(
          `INSERT INTO product_variants
             (account_id, product_id, name, unit_price, stock_quantity, image_url)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            request.accountId,
            productId,
            variant.name,
            variant.unitPrice.toFixed(2),
            variant.stockQuantity,
            variant.imageUrl,
          ],
        );
      }
    }

    await connection.execute(
      `UPDATE products
       SET description = ?, image_url = ?, unit_price = ?, stock_quantity = ?
       WHERE account_id = ? AND product_id = ?`,
      [
        description || null,
        imageUrl,
        unitPrice.toFixed(2),
        stockQuantity,
        request.accountId,
        productId,
      ],
    );
    const product = await loadProduct(connection, request.accountId, productId);

    await connection.commit();
    transactionStarted = false;
    response.json({ product });
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Failed to roll back product update:', rollbackError.message);
      }
    }
    if (isDuplicateEntry(error)) {
      throw new HttpError(409, 'That variant already exists for this item.');
    }
    throw error;
  } finally {
    connection.release();
  }
}));

app.delete('/api/products/:productId', requireAuth, asyncRoute(async (request, response) => {
  const productId = Number(request.params.productId);
  if (!Number.isSafeInteger(productId) || productId < 1) {
    throw new HttpError(400, 'Invalid product identifier.');
  }

  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [existingRows] = await connection.execute(
      `SELECT product_id
       FROM products
       WHERE account_id = ? AND product_id = ?
       FOR UPDATE`,
      [request.accountId, productId],
    );
    if (!existingRows.length) {
      throw new HttpError(404, 'Item not found.');
    }
    await connection.execute(
      'DELETE FROM product_variants WHERE account_id = ? AND product_id = ?',
      [request.accountId, productId],
    );
    await connection.execute(
      'DELETE FROM products WHERE account_id = ? AND product_id = ?',
      [request.accountId, productId],
    );
    await connection.commit();
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Failed to roll back product deletion:', rollbackError.message);
      }
    }
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
      throw new HttpError(409, 'This item has sales history and cannot be deleted.');
    }
    throw error;
  } finally {
    connection.release();
  }

  response.status(204).end();
}));

app.post('/api/sales', requireAuth, asyncRoute(async (request, response) => {
  const body = request.body || {};
  const customerName = typeof body.customerName === 'string'
    ? body.customerName.trim()
    : '';
  const paymentMethod = body.paymentMethod;
  const requestedItems = body.items;

  if (customerName.length > 150) {
    throw new HttpError(400, 'Customer name must be 150 characters or fewer.');
  }
  if (!['GCash', 'Cash', 'Other'].includes(paymentMethod)) {
    throw new HttpError(400, 'Choose a valid payment method.');
  }
  if (!Array.isArray(requestedItems) || requestedItems.length < 1 || requestedItems.length > 100) {
    throw new HttpError(400, 'A sale must contain between 1 and 100 items.');
  }
  const itemsByProductVariant = new Map();
  const promoApplications = [];
  for (const item of requestedItems) {
    if (item?.dealId != null) {
      const dealId = Number(item.dealId);
      const quantity = Number(item.quantity);
      if (
        !Number.isSafeInteger(dealId) || dealId < 1 ||
        !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 4294967295
      ) {
        throw new HttpError(400, 'Each promo item needs a valid promo and bundle quantity.');
      }
      promoApplications.push({
        dealId,
        quantity,
        buyVariants: item.buyVariants,
        freeVariants: item.freeVariants,
      });
      continue;
    }

    const productId = Number(item?.productId);
    const quantity = Number(item?.quantity);
    const variantId = item?.variantId == null || item.variantId === ''
      ? null
      : Number(item.variantId);
    if (!Number.isSafeInteger(productId) || productId < 1 ||
        !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 4294967295 ||
        (variantId !== null && (!Number.isSafeInteger(variantId) || variantId < 1))) {
      throw new HttpError(400, 'Each sale item needs a valid product and quantity.');
    }
    const key = `${productId}:${variantId ?? 'base'}`;
    const existing = itemsByProductVariant.get(key);
    const totalQuantity = (existing?.quantity || 0) + quantity;
    if (!Number.isSafeInteger(totalQuantity) || totalQuantity > 4294967295) {
      throw new HttpError(400, 'The quantity for each sale item is too large.');
    }
    itemsByProductVariant.set(key, { productId, variantId, quantity: totalQuantity });
  }

  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const requestedDealIds = [...new Set(promoApplications.map((application) => application.dealId))];
    let dealRows = [];
    if (requestedDealIds.length) {
      const dealPlaceholders = requestedDealIds.map(() => '?').join(', ');
      [dealRows] = await connection.execute(
        `SELECT d.deal_id, d.product_id, p.name AS product_name, p.stock_quantity,
                d.buy_quantity, d.get_quantity, d.max_free_quantity,
                d.is_active, d.starts_on, d.ends_on,
                d.promo_unit_price, d.promo_type,
                CASE
                  WHEN d.is_active = 1
                    AND (d.starts_on IS NULL OR d.starts_on <= CURRENT_DATE())
                    AND (d.ends_on IS NULL OR d.ends_on >= CURRENT_DATE())
                  THEN 1 ELSE 0
                END AS is_available
         FROM deals d
         JOIN products p
           ON p.account_id = d.account_id AND p.product_id = d.product_id
         WHERE d.account_id = ? AND d.deal_id IN (${dealPlaceholders})
           AND d.is_archived = 0
         FOR UPDATE`,
        [request.accountId, ...requestedDealIds],
      );
      if (dealRows.length !== requestedDealIds.length) {
        throw new HttpError(404, 'One or more selected deals were not found.');
      }
    }

    const dealsById = new Map(dealRows.map((deal) => [deal.deal_id, deal]));
    const explicitPromoProductIds = new Set();
    for (const dealId of requestedDealIds) {
      const deal = dealsById.get(dealId);
      if (deal.promo_type !== 'buy_get') {
        throw new HttpError(400, 'Percentage promotions are applied automatically to eligible items.');
      }
      if (!Number(deal.is_available)) {
        throw new HttpError(409, 'One of the selected deals is not currently active.');
      }
      if (explicitPromoProductIds.has(deal.product_id)) {
        throw new HttpError(409, 'Only one promotion can be applied to an item in a sale.');
      }
      explicitPromoProductIds.add(deal.product_id);
    }

    const productIds = [...new Set([
      ...[...itemsByProductVariant.values()].map((item) => item.productId),
      ...dealRows.map((deal) => deal.product_id),
    ])];
    if (!productIds.length) {
      throw new HttpError(400, 'A sale must contain at least one valid item.');
    }
    const placeholders = productIds.map(() => '?').join(', ');
    const [products] = await connection.execute(
      `SELECT product_id, name, unit_price, stock_quantity
       FROM products
       WHERE account_id = ? AND product_id IN (${placeholders})
       FOR UPDATE`,
      [request.accountId, ...productIds],
    );
    if (products.length !== productIds.length) {
      throw new HttpError(404, 'One or more items were not found in this store.');
    }

    const productsById = new Map(products.map((product) => [product.product_id, product]));
    const [variantRows] = await connection.execute(
      `SELECT variant_id, product_id, name, unit_price, stock_quantity
       FROM product_variants
       WHERE account_id = ? AND product_id IN (${placeholders})
       FOR UPDATE`,
      [request.accountId, ...productIds],
    );
    const variantsByProductId = new Map();
    for (const variant of variantRows) {
      const variants = variantsByProductId.get(variant.product_id) || [];
      variants.push(variant);
      variantsByProductId.set(variant.product_id, variants);
    }
    const [percentagePromoRows] = await connection.execute(
      `SELECT deal_id, product_id, discount_percent, promo_variant_name
       FROM deals
       WHERE account_id = ? AND is_archived = 0 AND is_active = 1
         AND promo_type = 'percent_off'
         AND (starts_on IS NULL OR starts_on <= CURRENT_DATE())
         AND (ends_on IS NULL OR ends_on >= CURRENT_DATE())
         AND product_id IN (${placeholders})
       FOR UPDATE`,
      [request.accountId, ...productIds],
    );
    const percentagePromosByProduct = new Map(
      percentagePromoRows.map((promo) => [promo.product_id, promo]),
    );

    const saleItems = [];
    const stockByProductVariant = new Map();
    const addStockDemand = (productId, variantId, quantity) => {
      const key = `${productId}:${variantId ?? 'base'}`;
      const totalQuantity = (stockByProductVariant.get(key)?.quantity || 0) + quantity;
      if (!Number.isSafeInteger(totalQuantity) || totalQuantity > 4294967295) {
        throw new HttpError(400, 'The quantity for each item is too large.');
      }
      stockByProductVariant.set(key, { productId, variantId, quantity: totalQuantity });
    };

    for (const requestedItem of itemsByProductVariant.values()) {
      const product = productsById.get(requestedItem.productId);
      const productVariants = variantsByProductId.get(requestedItem.productId) || [];
      let variant = null;
      let unitPrice = Number(product.unit_price);

      if (productVariants.length) {
        if (requestedItem.variantId === null) {
          throw new HttpError(400, `Choose a variant for ${product.name}.`);
        }
        variant = productVariants.find(
          (choice) => Number(choice.variant_id) === requestedItem.variantId,
        );
        if (!variant) {
          throw new HttpError(400, `Choose a valid variant for ${product.name}.`);
        }
        unitPrice = Number(variant.unit_price);
      } else if (requestedItem.variantId !== null) {
        throw new HttpError(400, `${product.name} does not have variants.`);
      }

      const percentPromo = percentagePromosByProduct.get(requestedItem.productId);
      if (percentPromo && explicitPromoProductIds.has(requestedItem.productId)) {
        throw new HttpError(409, 'Only one promotion can be applied to an item in a sale.');
      }
      const appliesPercentPromo = percentPromo && promotionAppliesToVariant({
        promoType: 'percent_off',
        variantName: percentPromo.promo_variant_name,
      }, variant?.name ?? null);
      const discountedPrice = appliesPercentPromo
        ? calculatePercentageOff(unitPrice, Number(percentPromo.discount_percent))
        : null;
      const saleItem = {
        productId: requestedItem.productId,
        productName: product.name,
        variantId: variant?.variant_id ?? null,
        variantName: variant?.name ?? null,
        price: discountedPrice?.price ?? unitPrice,
        qty: requestedItem.quantity,
        dealId: appliesPercentPromo ? percentPromo.deal_id : null,
        dealName: appliesPercentPromo ? `${Number(percentPromo.discount_percent)}% off` : '',
        discountAmount: discountedPrice?.discountAmount ?? 0,
        isFree: false,
        dealComponents: null,
      };
      saleItems.push(saleItem);
      addStockDemand(saleItem.productId, saleItem.variantId, saleItem.qty);
    }

    const freeQuantityByDeal = new Map();
    for (const application of promoApplications) {
      const dealId = application.dealId;
      const deal = dealsById.get(dealId);
      const product = productsById.get(deal.product_id);
      const productVariants = variantsByProductId.get(deal.product_id) || [];
      const buyQuantity = Number(deal.buy_quantity);
      const getQuantity = Number(deal.get_quantity);
      const freeQuantity = application.quantity * getQuantity;
      const totalFreeQuantity = (freeQuantityByDeal.get(dealId) || 0) + freeQuantity;
      if (
        !Number.isSafeInteger(totalFreeQuantity) ||
        totalFreeQuantity > Number(deal.max_free_quantity)
      ) {
        throw new HttpError(409, 'This promo exceeds its maximum free-item quantity per checkout.');
      }
      freeQuantityByDeal.set(dealId, totalFreeQuantity);
      const buyMix = normalizeSaleVariantMix(
        application.buyVariants,
        buyQuantity,
        productVariants,
        product.name,
        'paid',
      );
      const freeMix = normalizeSaleVariantMix(
        application.freeVariants,
        getQuantity,
        productVariants,
        product.name,
        'free',
      );
      const dealComponents = [
        ...buyMix.map((component) => ({ ...component, type: 'buy' })),
        ...freeMix.map((component) => ({ ...component, type: 'free' })),
      ];
      for (const component of dealComponents) {
        const totalComponentQuantity = component.quantity * application.quantity;
        if (!Number.isSafeInteger(totalComponentQuantity) || totalComponentQuantity > 4294967295) {
          throw new HttpError(400, 'The promo component quantity is too large.');
        }
        addStockDemand(deal.product_id, component.variantId, totalComponentQuantity);
        component.quantity = totalComponentQuantity;
      }
      saleItems.push({
        productId: deal.product_id,
        productName: deal.product_name,
        variantId: null,
        variantName: null,
        price: Number(deal.promo_unit_price),
        qty: application.quantity,
        dealId: deal.deal_id,
        dealName: `Buy ${deal.buy_quantity}, get ${deal.get_quantity} free`,
        discountAmount: 0,
        isFree: false,
        dealComponents,
      });
    }

    const stockByProduct = new Map();
    for (const requestedStock of stockByProductVariant.values()) {
      const product = productsById.get(requestedStock.productId);
      const productVariants = variantsByProductId.get(requestedStock.productId) || [];
      const variant = requestedStock.variantId === null
        ? null
        : productVariants.find(
          (choice) => Number(choice.variant_id) === requestedStock.variantId,
        );
      const availableStock = Number(variant?.stock_quantity ?? product.stock_quantity);
      if (requestedStock.quantity > availableStock) {
        throw new HttpError(
          409,
          `Not enough stock for ${product.name}${variant ? ` (${variant.name})` : ''}.`,
        );
      }
      stockByProduct.set(
        requestedStock.productId,
        (stockByProduct.get(requestedStock.productId) || 0) + requestedStock.quantity,
      );
    }
    for (const [productId, quantity] of stockByProduct) {
      const product = productsById.get(productId);
      if (quantity > Number(product.stock_quantity)) {
        throw new HttpError(409, `Not enough stock for ${product.name}.`);
      }
    }

    const totalCents = saleItems.reduce(
      (total, item) => total + Math.round(item.price * 100) * item.qty,
      0,
    );
    const totalAmount = (totalCents / 100).toFixed(2);
    const [saleResult] = await connection.execute(
      `INSERT INTO sales (account_id, customer_name, payment_method, total_amount)
       VALUES (?, ?, ?, ?)`,
      [request.accountId, customerName || null, paymentMethod, totalAmount],
    );

    for (const item of saleItems) {
      await connection.execute(
        `INSERT INTO sale_items
           (account_id, sale_id, product_id, product_name, variant_id,
            variant_name, quantity, unit_price, deal_id, deal_name, discount_amount,
            deal_components)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          request.accountId,
          saleResult.insertId,
          item.productId,
          item.productName,
          item.variantId,
          item.variantName,
          item.qty,
          item.price.toFixed(2),
          item.dealId,
          item.dealName || null,
          item.discountAmount.toFixed(2),
          item.dealComponents ? JSON.stringify(item.dealComponents) : null,
        ],
      );
    }
    for (const item of stockByProductVariant.values()) {
      if (item.variantId === null) continue;
      await connection.execute(
        `UPDATE product_variants
         SET stock_quantity = stock_quantity - ?
         WHERE account_id = ? AND product_id = ? AND variant_id = ?`,
        [item.quantity, request.accountId, item.productId, item.variantId],
      );
    }
    for (const [productId, quantity] of stockByProduct) {
      await connection.execute(
        `UPDATE products
         SET stock_quantity = stock_quantity - ?
         WHERE account_id = ? AND product_id = ?`,
        [quantity, request.accountId, productId],
      );
    }

    const [saleRows] = await connection.execute(
      'SELECT sold_at FROM sales WHERE account_id = ? AND sale_id = ?',
      [request.accountId, saleResult.insertId],
    );
    await connection.commit();
    transactionStarted = false;

    response.status(201).json({
      sale: {
        id: saleResult.insertId,
        checkoutDate: saleRows[0].sold_at,
        customer: customerName,
        paymentMethod,
        totalPrice: Number(totalAmount),
        totalQty: saleItems.reduce((total, item) => total + item.qty, 0),
        stockDeductions: [...stockByProductVariant.values()].map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity,
        })),
        Item: saleItems.map((item) => ({
          productId: item.productId,
          name: item.productName,
          variantId: item.variantId,
          variantName: item.variantName || '',
          price: item.price,
          isFree: item.isFree,
          dealName: item.dealName,
          discountAmount: item.discountAmount,
          qty: item.qty,
          dealId: item.dealId,
          dealComponents: item.dealComponents,
        })),
      },
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Failed to roll back sale transaction:', rollbackError.message);
      }
    }
    throw error;
  } finally {
    connection.release();
  }
}));

app.use('/api', (_request, response) => {
  response.status(404).json({ message: 'API endpoint not found.' });
});

app.use((error, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  if (error instanceof HttpError) {
    response.status(error.status).json({ message: error.message });
    return;
  }
  if (error instanceof multer.MulterError) {
    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    response.status(status).json({
      message: error.code === 'LIMIT_FILE_SIZE'
        ? 'Images must be 5 MB or smaller.'
        : 'The image upload could not be processed.',
    });
    return;
  }
  if (error.status === 400 && error.type === 'entity.parse.failed') {
    response.status(400).json({ message: 'Request body must contain valid JSON.' });
    return;
  }
  console.error('API request failed:', error.message);
  response.status(500).json({ message: 'An unexpected server error occurred.' });
});

await mkdir(uploadDirectory, { recursive: true });
await mkdir(profileUploadDirectory, { recursive: true });
app.listen(serverPort, '0.0.0.0', () => {
  console.log(`API server listening on port ${serverPort}`);
});
import crypto from 'node:crypto';
import mysql, { Pool, RowDataPacket } from 'mysql2/promise';
import {
  AlgorithmSettings,
  InteractionAction,
  InteractionEvent,
  InteractionSource,
  ManagedCustomerRecord,
  Order,
  OrderStatus,
  Product,
  ProductCategory,
  TastePreferences,
  UserProfile,
} from '../types';
import { PRODUCTS as DEFAULT_PRODUCTS } from '../data/dauData';
import {
  DEFAULT_ALGORITHM_SETTINGS,
  getProductAttributes,
} from '../utils/recommendationEngine';

export interface MysqlInitSeed {
  products: Product[];
  users: ManagedCustomerRecord[];
  orders: Order[];
  interactions: InteractionEvent[];
  settings: AlgorithmSettings;
}

export interface MysqlLoadedState {
  connected: boolean;
  products?: Product[];
  users?: ManagedCustomerRecord[];
  orders?: Order[];
  interactions?: InteractionEvent[];
  settings?: AlgorithmSettings;
}

let pool: Pool | null = null;
let isMysqlConnected = false;

export function getMysqlStatus(): boolean {
  return isMysqlConnected;
}

export function hashPassword(rawPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(rawPassword, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function getDbConfig() {
  return {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME || 'datn',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    connectTimeout: 2000,
    charset: 'utf8mb4',
  };
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

async function ensureColumn(
  dbPool: Pool,
  tableName: string,
  columnName: string,
  alterDefinition: string
): Promise<void> {
  const [rows] = await dbPool.query<RowDataPacket[]>(
    `SHOW COLUMNS FROM \`${tableName}\` LIKE ?`,
    [columnName]
  );
  if (rows.length === 0) {
    await dbPool.query(`ALTER TABLE \`${tableName}\` ADD COLUMN ${alterDefinition}`);
  }
}

async function ensureSchema(dbPool: Pool): Promise<void> {
  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS \`users\` (
      \`id\` VARCHAR(50) PRIMARY KEY,
      \`phone\` VARCHAR(15) UNIQUE NOT NULL,
      \`name\` VARCHAR(100) NOT NULL,
      \`password_hash\` VARCHAR(255) NOT NULL,
      \`tier\` VARCHAR(30) DEFAULT 'Thành viên mới',
      \`points\` INT DEFAULT 0,
      \`taste_tags\` JSON DEFAULT NULL,
      \`taste_preferences\` JSON DEFAULT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS \`products\` (
      \`id\` VARCHAR(50) PRIMARY KEY,
      \`name\` VARCHAR(150) NOT NULL,
      \`category\` VARCHAR(50) NOT NULL,
      \`base_price\` INT NOT NULL,
      \`image\` VARCHAR(500),
      \`short_desc\` TEXT,
      \`is_best_seller\` BOOLEAN DEFAULT FALSE,
      \`is_new_arrival\` BOOLEAN DEFAULT FALSE,
      \`is_out_of_stock\` BOOLEAN DEFAULT FALSE,
      \`sweetness_level\` TINYINT DEFAULT 3,
      \`caffeine_level\` TINYINT DEFAULT 3,
      \`sourness_level\` TINYINT DEFAULT 1,
      \`creaminess_level\` TINYINT DEFAULT 1,
      \`flavor_tags\` JSON DEFAULT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS \`orders\` (
      \`id\` VARCHAR(50) PRIMARY KEY,
      \`user_id\` VARCHAR(50) DEFAULT NULL,
      \`total_amount\` INT NOT NULL,
      \`status\` VARCHAR(30) DEFAULT 'delivered',
      \`recipient_name\` VARCHAR(120) DEFAULT NULL,
      \`recipient_phone\` VARCHAR(20) DEFAULT NULL,
      \`delivery_address\` VARCHAR(255) DEFAULT NULL,
      \`payment_method\` VARCHAR(80) DEFAULT NULL,
      \`subtotal\` INT DEFAULT 0,
      \`shipping_fee\` INT DEFAULT 0,
      \`discount\` INT DEFAULT 0,
      \`order_date_label\` VARCHAR(50) DEFAULT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX \`idx_orders_user_id\` (\`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS \`order_items\` (
      \`id\` INT AUTO_INCREMENT PRIMARY KEY,
      \`order_id\` VARCHAR(50) NOT NULL,
      \`product_id\` VARCHAR(50) NOT NULL,
      \`quantity\` INT NOT NULL,
      \`price\` INT NOT NULL,
      \`options_summary\` VARCHAR(255) DEFAULT NULL,
      INDEX \`idx_order_items_order\` (\`order_id\`),
      INDEX \`idx_order_items_product\` (\`product_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS \`interactions\` (
      \`id\` BIGINT AUTO_INCREMENT PRIMARY KEY,
      \`user_id\` VARCHAR(100) NOT NULL,
      \`product_id\` VARCHAR(50) NOT NULL,
      \`action\` ENUM('view', 'click', 'add_to_cart', 'purchase') NOT NULL,
      \`source\` VARCHAR(50) DEFAULT 'home_recommend',
      \`is_recommended\` BOOLEAN DEFAULT FALSE,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX \`idx_user_action\` (\`user_id\`, \`action\`),
      INDEX \`idx_created_at\` (\`created_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS \`algorithm_settings\` (
      \`id\` INT PRIMARY KEY DEFAULT 1,
      \`content_weight\` INT DEFAULT 40,
      \`collab_weight\` INT DEFAULT 40,
      \`bestseller_weight\` INT DEFAULT 20,
      \`enabled_modules\` JSON DEFAULT NULL,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Bổ sung cột mở rộng an toàn nếu user đã chạy script DDL 6 bảng gốc trong phpMyAdmin
  await ensureColumn(dbPool, 'users', 'taste_preferences', '`taste_preferences` JSON DEFAULT NULL AFTER `taste_tags`');
  await ensureColumn(dbPool, 'orders', 'recipient_name', '`recipient_name` VARCHAR(120) DEFAULT NULL AFTER `status`');
  await ensureColumn(dbPool, 'orders', 'recipient_phone', '`recipient_phone` VARCHAR(20) DEFAULT NULL AFTER `recipient_name`');
  await ensureColumn(dbPool, 'orders', 'delivery_address', '`delivery_address` VARCHAR(255) DEFAULT NULL AFTER `recipient_phone`');
  await ensureColumn(dbPool, 'orders', 'payment_method', '`payment_method` VARCHAR(80) DEFAULT NULL AFTER `delivery_address`');
  await ensureColumn(dbPool, 'orders', 'subtotal', '`subtotal` INT DEFAULT 0 AFTER `payment_method`');
  await ensureColumn(dbPool, 'orders', 'shipping_fee', '`shipping_fee` INT DEFAULT 0 AFTER `subtotal`');
  await ensureColumn(dbPool, 'orders', 'discount', '`discount` INT DEFAULT 0 AFTER `shipping_fee`');
  await ensureColumn(dbPool, 'orders', 'order_date_label', '`order_date_label` VARCHAR(50) DEFAULT NULL AFTER `discount`');
  await ensureColumn(
    dbPool,
    'order_items',
    'price',
    '`price` INT NOT NULL DEFAULT 0 AFTER `quantity`'
  );
}

function getCategoryLabel(cat: ProductCategory): string {
  if (cat === 'drinks') return 'Trà & Đồ uống';
  if (cat === 'pastries') return 'Bánh ngọt';
  if (cat === 'tea-gifts') return 'Trà khô & Quà tặng';
  return 'Phụ kiện';
}

function formatDateLabelFromDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())} - ${pad(d.getDate())}/${pad(
    d.getMonth() + 1
  )}/${d.getFullYear()}`;
}

async function seedIfEmpty(dbPool: Pool, seed: MysqlInitSeed): Promise<void> {
  const [[userCnt]] = await dbPool.query<RowDataPacket[]>(
    'SELECT COUNT(*) AS cnt FROM `users`'
  );
  if (Number(userCnt?.cnt || 0) === 0) {
    const demoPassHash = hashPassword('DauTea@Member2025');
    for (const u of seed.users) {
      await dbPool.execute(
        `INSERT IGNORE INTO \`users\`
         (\`id\`, \`phone\`, \`name\`, \`password_hash\`, \`tier\`, \`points\`, \`taste_tags\`, \`taste_preferences\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          u.id,
          u.phone.slice(0, 15),
          u.name,
          demoPassHash,
          u.tier.slice(0, 30),
          u.points,
          JSON.stringify(u.tasteTags || []),
          u.tastePreferences ? JSON.stringify(u.tastePreferences) : null,
        ]
      );
    }
  }

  const [[prodCnt]] = await dbPool.query<RowDataPacket[]>(
    'SELECT COUNT(*) AS cnt FROM `products`'
  );
  if (Number(prodCnt?.cnt || 0) === 0) {
    for (const p of seed.products) {
      const attr = getProductAttributes(p);
      await dbPool.execute(
        `INSERT IGNORE INTO \`products\`
         (\`id\`, \`name\`, \`category\`, \`base_price\`, \`image\`, \`short_desc\`,
          \`is_best_seller\`, \`is_new_arrival\`, \`is_out_of_stock\`,
          \`sweetness_level\`, \`caffeine_level\`, \`sourness_level\`, \`creaminess_level\`, \`flavor_tags\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          p.id,
          p.name,
          p.category,
          p.basePrice,
          p.image.slice(0, 500),
          p.shortDesc,
          Boolean(p.isBestSeller),
          Boolean(p.isNewArrival),
          Boolean(p.isOutOfStock),
          p.sweetnessLevel ?? attr.sweetness,
          p.caffeineScore ?? (attr.hasCaffeine ? attr.strength : 1),
          p.sournessLevel ?? (attr.flavorProfile === 'Trái cây' ? 4 : 1),
          p.creaminessLevel ?? (p.milkType && p.milkType !== 'none' ? 4 : 1),
          JSON.stringify(p.flavorTags || [attr.flavorProfile]),
        ]
      );
    }
  }

  const [[setCnt]] = await dbPool.query<RowDataPacket[]>(
    'SELECT COUNT(*) AS cnt FROM `algorithm_settings`'
  );
  if (Number(setCnt?.cnt || 0) === 0) {
    await dbPool.execute(
      `INSERT INTO \`algorithm_settings\`
       (\`id\`, \`content_weight\`, \`collab_weight\`, \`bestseller_weight\`, \`enabled_modules\`)
       VALUES (1, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
       \`content_weight\` = VALUES(\`content_weight\`),
       \`collab_weight\` = VALUES(\`collab_weight\`),
       \`bestseller_weight\` = VALUES(\`bestseller_weight\`),
       \`enabled_modules\` = VALUES(\`enabled_modules\`)`,
      [
        seed.settings.contentWeight,
        seed.settings.collabWeight,
        seed.settings.bestsellerWeight,
        JSON.stringify(seed.settings.homeModules),
      ]
    );
  }

  const [[ordCnt]] = await dbPool.query<RowDataPacket[]>(
    'SELECT COUNT(*) AS cnt FROM `orders`'
  );
  if (Number(ordCnt?.cnt || 0) === 0) {
    for (const ord of seed.orders) {
      let seededOrder = ord;
      if (ord.userId) {
        const [userRows] = await dbPool.execute<RowDataPacket[]>(
          'SELECT `id` FROM `users` WHERE `id` = ?',
          [ord.userId]
        );
        if (userRows.length === 0) {
          console.warn(
            `[MySQL] Seed order ${ord.id} references missing user ${ord.userId}; saving it without a user link.`
          );
          seededOrder = { ...ord, userId: undefined };
        }
      }
      await insertOrderMysqlInternal(dbPool, seededOrder);
    }
  }

  const [[intCnt]] = await dbPool.query<RowDataPacket[]>(
    'SELECT COUNT(*) AS cnt FROM `interactions`'
  );
  if (Number(intCnt?.cnt || 0) === 0) {
    for (const ev of seed.interactions.slice(0, 450)) {
      const dt = new Date(ev.timestamp);
      const validDt = Number.isNaN(dt.getTime()) ? new Date() : dt;
      await dbPool.execute(
        `INSERT INTO \`interactions\`
         (\`user_id\`, \`product_id\`, \`action\`, \`source\`, \`is_recommended\`, \`created_at\`)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          ev.user_id,
          ev.product_id,
          ev.action,
          ev.source,
          Boolean(ev.is_recommended),
          validDt,
        ]
      );
    }
  }
}

async function insertOrderMysqlInternal(dbPool: Pool, order: Order): Promise<void> {
  const conn = await dbPool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute(
      `INSERT IGNORE INTO \`orders\`
       (\`id\`, \`user_id\`, \`total_amount\`, \`status\`, \`recipient_name\`, \`recipient_phone\`,
        \`delivery_address\`, \`payment_method\`, \`subtotal\`, \`shipping_fee\`, \`discount\`, \`order_date_label\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        order.id,
        order.userId || null,
        order.total,
        order.status,
        order.recipientName || null,
        order.recipientPhone || null,
        order.deliveryAddress || null,
        order.paymentMethod || null,
        order.subtotal || order.total,
        order.shippingFee || 0,
        order.discount || 0,
        order.date || null,
      ]
    );

    const [[existingItems]] = await conn.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS cnt FROM `order_items` WHERE `order_id` = ?',
      [order.id]
    );
    if (Number(existingItems?.cnt || 0) === 0) {
      for (const it of order.items) {
        await conn.execute(
          `INSERT INTO \`order_items\`
           (\`order_id\`, \`product_id\`, \`quantity\`, \`price\`, \`options_summary\`)
           VALUES (?, ?, ?, ?, ?)`,
          [
            order.id,
            it.productId,
            it.quantity,
            it.unitPrice,
            (it.optionsSummary || 'Phần tiêu chuẩn').slice(0, 255),
          ]
        );
      }
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function initMysqlStore(seed: MysqlInitSeed): Promise<MysqlLoadedState> {
  try {
    const nextPool = mysql.createPool(getDbConfig());
    await nextPool.query('SELECT 1');
    await ensureSchema(nextPool);
    await seedIfEmpty(nextPool, seed);

    pool = nextPool;
    isMysqlConnected = true;

    const loaded = await loadStateFromMysql(seed);
    console.log(
      `[MySQL:datn] Kết nối thành công (${process.env.DB_HOST || '127.0.0.1'}:${
        Number(process.env.DB_PORT) || 3306
      }) — ${loaded.products?.length ?? 0} sản phẩm, ${loaded.orders?.length ?? 0} đơn hàng, ${
        loaded.interactions?.length ?? 0
      } interactions.`
    );
    return loaded;
  } catch (err) {
    isMysqlConnected = false;
    pool = null;
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(
      `[MySQL:datn] Không thể kết nối XAMPP MySQL (${msg}). Hệ thống dùng JSON Fallback Store để vận hành liên tục.`
    );
    return { connected: false };
  }
}

export async function loadStateFromMysql(seed: MysqlInitSeed): Promise<MysqlLoadedState> {
  if (!pool || !isMysqlConnected) return { connected: false };

  const defaultProdMap = new Map<string, Product>(
    [...DEFAULT_PRODUCTS, ...seed.products].map((p) => [p.id, p])
  );
  const defaultUserMap = new Map<string, ManagedCustomerRecord>(
    seed.users.map((u) => [u.id, u])
  );

  // 1. Products
  const [prodRows] = await pool.query<RowDataPacket[]>('SELECT * FROM `products`');
  const products: Product[] = prodRows.map((row) => {
    const id = String(row.id);
    const base = defaultProdMap.get(id);
    const category = (String(row.category || base?.category || 'drinks') as ProductCategory);
    const flavorTags = parseJsonSafe<string[]>(row.flavor_tags, base?.flavorTags || []);
    const primaryFlavor = flavorTags[0] || base?.attributes?.flavorProfile || 'Trà nguyên bản';
    const sweetness = Math.min(5, Math.max(1, Number(row.sweetness_level ?? 3))) as 1 | 2 | 3 | 4 | 5;
    const strength = Math.min(5, Math.max(1, Number(row.caffeine_level ?? 3))) as 1 | 2 | 3 | 4 | 5;
    const sourness = Math.min(5, Math.max(1, Number(row.sourness_level ?? 1))) as 1 | 2 | 3 | 4 | 5;
    const creaminess = Math.min(5, Math.max(1, Number(row.creaminess_level ?? 1))) as 1 | 2 | 3 | 4 | 5;

    if (base) {
      return {
        ...base,
        name: String(row.name || base.name),
        category,
        basePrice: Number(row.base_price ?? base.basePrice),
        image: String(row.image || base.image),
        shortDesc: String(row.short_desc || base.shortDesc),
        isBestSeller: Boolean(row.is_best_seller),
        isNewArrival: Boolean(row.is_new_arrival),
        isOutOfStock: Boolean(row.is_out_of_stock),
        sweetnessLevel: sweetness,
        caffeineScore: strength,
        sournessLevel: sourness,
        creaminessLevel: creaminess,
        flavorTags,
      };
    }

    return {
      id,
      slug: id,
      name: String(row.name),
      category,
      categoryLabel: getCategoryLabel(category),
      subCategory: primaryFlavor,
      basePrice: Number(row.base_price || 45000),
      image: String(row.image || DEFAULT_PRODUCTS[0].image),
      shortDesc: String(row.short_desc || ''),
      description: String(row.short_desc || ''),
      tags: flavorTags,
      flavorTags,
      sweetnessLevel: sweetness,
      caffeineScore: strength,
      sournessLevel: sourness,
      creaminessLevel: creaminess,
      rating: 4.8,
      reviewCount: 12,
      isBestSeller: Boolean(row.is_best_seller),
      isNewArrival: Boolean(row.is_new_arrival),
      isOutOfStock: Boolean(row.is_out_of_stock),
      isDrinkCustomizable: category === 'drinks',
      attributes: {
        strength,
        sweetness,
        flavorProfile: primaryFlavor as NonNullable<Product['attributes']>['flavorProfile'],
        hasCaffeine: strength > 1,
      },
    };
  });

  // 2. Users
  const [userRows] = await pool.query<RowDataPacket[]>('SELECT * FROM `users`');
  const users: ManagedCustomerRecord[] = userRows.map((row) => {
    const id = String(row.id);
    const base = defaultUserMap.get(id);
    const tags = parseJsonSafe<string[]>(row.taste_tags, base?.tasteTags || []);
    const prefs = parseJsonSafe<TastePreferences | undefined>(
      row.taste_preferences,
      base?.tastePreferences
    );
    return {
      id,
      phone: String(row.phone),
      name: String(row.name),
      email: base?.email || 'member@dau.vn',
      tier: String(row.tier || base?.tier || 'Thành viên DAU Mới'),
      points: Number(row.points ?? 0),
      status: base?.status || 'active',
      joinedDate:
        base?.joinedDate ||
        (row.created_at ? new Date(row.created_at).toLocaleDateString('vi-VN') : 'Hôm nay'),
      favoriteDrink: base?.favoriteDrink || 'Trà Đào Cam Sả',
      tasteTags: tags,
      tastePreferences: prefs,
      segmentOverride: base?.segmentOverride,
    };
  });

  // 3. Orders + Order Items (Giữ toàn bộ lịch sử đơn hàng, KHÔNG cắt ngắn!)
  const [orderRows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM `orders` ORDER BY `created_at` DESC'
  );
  const [itemRows] = await pool.query<RowDataPacket[]>('SELECT * FROM `order_items`');
  const prodLookup = new Map<string, Product>(products.map((p) => [p.id, p]));
  const itemsByOrder = new Map<string, Order['items']>();

  for (const it of itemRows) {
    const oid = String(it.order_id);
    const pid = String(it.product_id);
    const prod = prodLookup.get(pid);
    const arr = itemsByOrder.get(oid) || [];
    arr.push({
      productId: pid,
      name: prod?.name || pid,
      image: prod?.image || DEFAULT_PRODUCTS[0].image,
      quantity: Number(it.quantity || 1),
      unitPrice: Number(it.price || prod?.basePrice || 0),
      optionsSummary: String(it.options_summary || 'Phần tiêu chuẩn'),
    });
    itemsByOrder.set(oid, arr);
  }

  const orders: Order[] = orderRows.map((row) => {
    const id = String(row.id);
    const status = (String(row.status || 'delivered') as OrderStatus);
    const createdDt = row.created_at ? new Date(row.created_at) : new Date();
    const total = Number(row.total_amount || 0);
    const subtotal = Number(row.subtotal || total);
    const shippingFee = Number(row.shipping_fee || 0);
    const discount = Number(row.discount || 0);

    return {
      id,
      userId: row.user_id ? String(row.user_id) : undefined,
      date: String(row.order_date_label || formatDateLabelFromDate(createdDt)),
      status,
      statusLabel:
        status === 'cancelled'
          ? 'Đã hủy'
          : status === 'processing'
          ? 'Đang pha chế & Giao hàng'
          : 'Đã giao thành công',
      items: itemsByOrder.get(id) || [],
      subtotal,
      shippingFee,
      discount,
      total,
      paymentMethod: String(row.payment_method || 'Ví MoMo / ZaloPay'),
      recipientName: String(row.recipient_name || 'Khách hàng DAU'),
      recipientPhone: String(row.recipient_phone || ''),
      deliveryAddress: String(row.delivery_address || 'TP.HCM'),
    };
  });

  // 4. Interactions (Full history in DB; CF module applies 7d / 1000 cap when computing)
  const [intRows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM `interactions` ORDER BY `created_at` DESC, `id` DESC LIMIT 5000'
  );
  const interactions: InteractionEvent[] = intRows.map((row) => ({
    id: `int-db-${row.id}`,
    user_id: String(row.user_id),
    product_id: String(row.product_id),
    action: String(row.action) as InteractionAction,
    source: String(row.source || 'home_recommend') as InteractionSource,
    is_recommended: Boolean(row.is_recommended),
    timestamp: row.created_at
      ? new Date(row.created_at).toISOString()
      : new Date().toISOString(),
  }));

  // 5. Algorithm Settings
  const [setRows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM `algorithm_settings` WHERE `id` = 1'
  );
  let settings: AlgorithmSettings = DEFAULT_ALGORITHM_SETTINGS;
  if (setRows[0]) {
    const r = setRows[0];
    const mods = parseJsonSafe<AlgorithmSettings['homeModules']>(
      r.enabled_modules,
      DEFAULT_ALGORITHM_SETTINGS.homeModules
    );
    settings = {
      contentWeight: Number(r.content_weight ?? 40),
      collabWeight: Number(r.collab_weight ?? 40),
      bestsellerWeight: Number(r.bestseller_weight ?? 20),
      homeModules: {
        bestSeller: Boolean(mods.bestSeller ?? true),
        newArrivals: Boolean(mods.newArrivals ?? true),
        tasteMatch: Boolean(mods.tasteMatch ?? true),
        memberFavorites: Boolean(mods.memberFavorites ?? true),
        perfectCombo: Boolean(mods.perfectCombo ?? true),
      },
    };
  }

  return {
    connected: true,
    products: products.length > 0 ? products : seed.products,
    users: users.length > 0 ? users : seed.users,
    orders: orders.length > 0 ? orders : seed.orders,
    interactions: interactions.length > 0 ? interactions : seed.interactions,
    settings,
  };
}

export async function insertInteractionMysql(ev: InteractionEvent): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    await pool.execute(
      `INSERT INTO \`interactions\`
       (\`user_id\`, \`product_id\`, \`action\`, \`source\`, \`is_recommended\`, \`created_at\`)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        ev.user_id,
        ev.product_id,
        ev.action,
        ev.source,
        Boolean(ev.is_recommended),
        new Date(ev.timestamp),
      ]
    );
  } catch (err) {
    console.warn('[MySQL] insertInteractionMysql failed:', err instanceof Error ? err.message : err);
  }
}

export async function insertInteractionsBatchMysql(events: InteractionEvent[]): Promise<void> {
  if (!pool || !isMysqlConnected || events.length === 0) return;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const ev of events) {
      await conn.execute(
        `INSERT INTO \`interactions\`
         (\`user_id\`, \`product_id\`, \`action\`, \`source\`, \`is_recommended\`, \`created_at\`)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          ev.user_id,
          ev.product_id,
          ev.action,
          ev.source,
          Boolean(ev.is_recommended),
          new Date(ev.timestamp),
        ]
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    console.warn('[MySQL] insertInteractionsBatchMysql failed:', err instanceof Error ? err.message : err);
  } finally {
    conn.release();
  }
}

export async function mergeGuestInteractionsMysql(
  sessionId: string,
  userId: string
): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    // 1. Gộp toàn bộ log hành vi từ guestSessionId sang user.id thực (KHÔNG can thiệp giỏ hàng)
    await pool.execute(
      'UPDATE `interactions` SET `user_id` = ? WHERE `user_id` = ?',
      [userId, sessionId]
    );
    // 2. Khử trùng lặp log tracking cùng (user_id, product_id, action) trong <= 60 giây, giữ bản mới nhất
    await pool.execute(
      `DELETE i1 FROM \`interactions\` i1
       INNER JOIN \`interactions\` i2
         ON i1.user_id = i2.user_id
        AND i1.product_id = i2.product_id
        AND i1.action = i2.action
        AND i1.id < i2.id
        AND ABS(TIMESTAMPDIFF(SECOND, i1.created_at, i2.created_at)) <= 60
       WHERE i1.user_id = ?`,
      [userId]
    );
  } catch (err) {
    console.warn('[MySQL] mergeGuestInteractionsMysql failed:', err instanceof Error ? err.message : err);
  }
}

export async function upsertUserPreferencesMysql(
  userId: string,
  prefs: TastePreferences,
  tags?: string[]
): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    if (tags) {
      await pool.execute(
        'UPDATE `users` SET `taste_preferences` = ?, `taste_tags` = ? WHERE `id` = ?',
        [JSON.stringify(prefs), JSON.stringify(tags), userId]
      );
    } else {
      await pool.execute(
        'UPDATE `users` SET `taste_preferences` = ? WHERE `id` = ?',
        [JSON.stringify(prefs), userId]
      );
    }
  } catch (err) {
    console.warn('[MySQL] upsertUserPreferencesMysql failed:', err instanceof Error ? err.message : err);
  }
}

export async function saveAlgorithmSettingsMysql(settings: AlgorithmSettings): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    await pool.execute(
      `INSERT INTO \`algorithm_settings\`
       (\`id\`, \`content_weight\`, \`collab_weight\`, \`bestseller_weight\`, \`enabled_modules\`)
       VALUES (1, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
       \`content_weight\` = VALUES(\`content_weight\`),
       \`collab_weight\` = VALUES(\`collab_weight\`),
       \`bestseller_weight\` = VALUES(\`bestseller_weight\`),
       \`enabled_modules\` = VALUES(\`enabled_modules\`)`,
      [
        settings.contentWeight,
        settings.collabWeight,
        settings.bestsellerWeight,
        JSON.stringify(settings.homeModules),
      ]
    );
  } catch (err) {
    console.warn('[MySQL] saveAlgorithmSettingsMysql failed:', err instanceof Error ? err.message : err);
  }
}

export async function insertOrderMysql(order: Order): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    await insertOrderMysqlInternal(pool, order);
  } catch (err) {
    console.warn('[MySQL] insertOrderMysql failed:', err instanceof Error ? err.message : err);
  }
}

export async function syncCatalogToMysql(
  products?: Product[],
  users?: ManagedCustomerRecord[],
  activeUser?: UserProfile
): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    if (Array.isArray(products) && products.length > 0) {
      for (const p of products) {
        const attr = getProductAttributes(p);
        await pool.execute(
          `INSERT INTO \`products\`
           (\`id\`, \`name\`, \`category\`, \`base_price\`, \`image\`, \`short_desc\`,
            \`is_best_seller\`, \`is_new_arrival\`, \`is_out_of_stock\`,
            \`sweetness_level\`, \`caffeine_level\`, \`sourness_level\`, \`creaminess_level\`, \`flavor_tags\`)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
           \`name\` = VALUES(\`name\`),
           \`category\` = VALUES(\`category\`),
           \`base_price\` = VALUES(\`base_price\`),
           \`image\` = VALUES(\`image\`),
           \`short_desc\` = VALUES(\`short_desc\`),
           \`is_best_seller\` = VALUES(\`is_best_seller\`),
           \`is_new_arrival\` = VALUES(\`is_new_arrival\`),
           \`is_out_of_stock\` = VALUES(\`is_out_of_stock\`),
           \`sweetness_level\` = VALUES(\`sweetness_level\`),
           \`caffeine_level\` = VALUES(\`caffeine_level\`),
           \`sourness_level\` = VALUES(\`sourness_level\`),
           \`creaminess_level\` = VALUES(\`creaminess_level\`),
           \`flavor_tags\` = VALUES(\`flavor_tags\`)`,
          [
            p.id,
            p.name,
            p.category,
            p.basePrice,
            p.image.slice(0, 500),
            p.shortDesc,
            Boolean(p.isBestSeller),
            Boolean(p.isNewArrival),
            Boolean(p.isOutOfStock),
            p.sweetnessLevel ?? attr.sweetness,
            p.caffeineScore ?? (attr.hasCaffeine ? attr.strength : 1),
            p.sournessLevel ?? (attr.flavorProfile === 'Trái cây' ? 4 : 1),
            p.creaminessLevel ?? (p.milkType && p.milkType !== 'none' ? 4 : 1),
            JSON.stringify(p.flavorTags || [attr.flavorProfile]),
          ]
        );
      }
    }

    if (Array.isArray(users) && users.length > 0) {
      const defaultPass = hashPassword('DauTea@Member2025');
      for (const u of users) {
        await pool.execute(
          `INSERT INTO \`users\`
           (\`id\`, \`phone\`, \`name\`, \`password_hash\`, \`tier\`, \`points\`, \`taste_tags\`, \`taste_preferences\`)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
           \`name\` = VALUES(\`name\`),
           \`tier\` = VALUES(\`tier\`),
           \`points\` = VALUES(\`points\`),
           \`taste_tags\` = VALUES(\`taste_tags\`),
           \`taste_preferences\` = COALESCE(VALUES(\`taste_preferences\`), \`taste_preferences\`)`,
          [
            u.id,
            u.phone.slice(0, 15),
            u.name,
            defaultPass,
            u.tier.slice(0, 30),
            u.points,
            JSON.stringify(u.tasteTags || []),
            u.tastePreferences ? JSON.stringify(u.tastePreferences) : null,
          ]
        );
      }
    }

    if (activeUser && activeUser.isSignedIn && activeUser.id && activeUser.role !== 'admin') {
      await pool.execute(
        `UPDATE \`users\`
         SET \`name\` = ?, \`points\` = ?, \`tier\` = ?, \`taste_tags\` = ?, \`taste_preferences\` = COALESCE(?, \`taste_preferences\`)
         WHERE \`id\` = ?`,
        [
          activeUser.name,
          activeUser.points,
          activeUser.tier.slice(0, 30),
          JSON.stringify(activeUser.tasteTags || []),
          activeUser.tastePreferences ? JSON.stringify(activeUser.tastePreferences) : null,
          activeUser.id,
        ]
      );
    }
  } catch (err) {
    console.warn('[MySQL] syncCatalogToMysql failed:', err instanceof Error ? err.message : err);
  }
}

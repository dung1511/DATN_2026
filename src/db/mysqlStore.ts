import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mysql, { Pool, PoolOptions, RowDataPacket } from 'mysql2/promise';
import {
  ABAlgorithmType,
  ABTestingConfig,
  AccountStatus,
  AlgorithmSettings,
  AppNotification,
  ExperimentGroup,
  InteractionAction,
  InteractionEvent,
  InteractionSource,
  ManagedCustomerRecord,
  NotificationAudience,
  NotificationSeverity,
  NotificationType,
  Order,
  OrderStatus,
  OrderTimelineEntry,
  Product,
  ProductCategory,
  PromotionDiscountType,
  PromotionRecord,
  StaffMember,
  StaffRole,
  TastePreferences,
  UserProfile,
  ViolationLog,
} from '../types';
import { PRODUCTS as DEFAULT_PRODUCTS } from '../data/dauData';
import {
  DEFAULT_ALGORITHM_SETTINGS,
  getProductAttributes,
} from '../utils/recommendationEngine';
import { ORDER_STATUS_META } from '../utils/orderStatus';

export interface MysqlInitSeed {
  products: Product[];
  users: ManagedCustomerRecord[];
  orders: Order[];
  interactions: InteractionEvent[];
  settings: AlgorithmSettings;
  staffMembers?: StaffMember[];
  promotions?: PromotionRecord[];
}

export interface MysqlLoadedState {
  connected: boolean;
  products?: Product[];
  users?: ManagedCustomerRecord[];
  orders?: Order[];
  interactions?: InteractionEvent[];
  settings?: AlgorithmSettings;
  abTestingConfig?: ABTestingConfig;
  staffMembers?: StaffMember[];
  promotions?: PromotionRecord[];
  violationLogs?: ViolationLog[];
  notifications?: AppNotification[];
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

function normalizeCaPem(rawValue: string): string | null {
  let current = rawValue.trim();
  if (!current) return null;

  if (current.includes('BEGIN CERTIFICATE')) {
    return current.replace(/\\n/g, '\n');
  }

  // Hỗ trợ tự động giải mã 1 lớp hoặc 2 lớp base64 (trường hợp paste chuỗi base64 bị encode 2 lần)
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const compact = current.replace(/\s+/g, '');
    if (!compact || !/^[A-Za-z0-9+/=]+$/.test(compact)) {
      break;
    }
    const decoded = Buffer.from(compact, 'base64').toString('utf8').trim();
    if (decoded.includes('BEGIN CERTIFICATE')) {
      return decoded.replace(/\\n/g, '\n');
    }
    current = decoded;
  }

  return null;
}

function resolveDbSslConfig(host: string): PoolOptions['ssl'] | undefined {
  const explicitSsl = String(process.env.DB_SSL || '').trim().toLowerCase();
  const sslCaPath = String(process.env.DB_SSL_CA || '').trim();
  const sslCaBase64 = String(process.env.DB_SSL_CA_BASE64 || '').trim();
  const isLocalHost = host === '127.0.0.1' || host === 'localhost' || host === '::1';

  const shouldEnableSsl =
    explicitSsl === 'true' ||
    explicitSsl === '1' ||
    Boolean(sslCaPath) ||
    Boolean(sslCaBase64) ||
    (!isLocalHost && explicitSsl !== 'false' && explicitSsl !== '0');

  if (!shouldEnableSsl) {
    return undefined;
  }

  if (sslCaPath) {
    const inlineCa = normalizeCaPem(sslCaPath);
    if (inlineCa) {
      return {
        ca: inlineCa,
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true,
      };
    }

    const resolvedPath = path.isAbsolute(sslCaPath)
      ? sslCaPath
      : path.resolve(process.cwd(), sslCaPath);
    if (fs.existsSync(resolvedPath)) {
      return {
        ca: fs.readFileSync(resolvedPath, 'utf8'),
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true,
      };
    }
    console.warn(
      `[MySQL] Không tìm thấy file SSL CA tại "${resolvedPath}".`
    );
  }

  if (sslCaBase64) {
    const decodedCa = normalizeCaPem(sslCaBase64);
    if (decodedCa) {
      return {
        ca: decodedCa,
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true,
      };
    }
    console.warn(
      '[MySQL] DB_SSL_CA_BASE64 không đúng định dạng PEM/Base64 hợp lệ.'
    );
  }

  // Fallback: Production giữ verify TLS mặc định (Node root CAs / Render OS trust store); Dev cho phép rejectUnauthorized: false nếu thiếu file CA
  if (process.env.NODE_ENV === 'production') {
    return {
      minVersion: 'TLSv1.2',
      rejectUnauthorized: true,
    };
  }

  console.warn(
    '[MySQL] Đang dùng SSL fallback (rejectUnauthorized: false) cho môi trường dev do chưa có file DB_SSL_CA.'
  );
  return {
    minVersion: 'TLSv1.2',
    rejectUnauthorized: false,
  };
}

export function getDbConfig(): PoolOptions {
  const host = process.env.DB_HOST || '127.0.0.1';
  const port = Number(process.env.DB_PORT) || 3306;
  const ssl = resolveDbSslConfig(host);

  return {
    host,
    port,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME || 'datn',
    waitForConnections: true,
    connectionLimit: Math.max(2, Number(process.env.DB_CONNECTION_LIMIT) || 10),
    queueLimit: 0,
    connectTimeout: Math.max(3000, Number(process.env.DB_CONNECT_TIMEOUT) || 15000),
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    charset: 'utf8mb4',
    ...(ssl ? { ssl } : {}),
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
      \`violation_count\` INT DEFAULT 0,
      \`account_status\` ENUM('active', 'warning', 'suspended') DEFAULT 'active',
      \`role\` ENUM('customer', 'staff', 'admin') DEFAULT 'customer',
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
      \`guest_session_id\` VARCHAR(100) DEFAULT NULL,
      \`tracking_token\` VARCHAR(100) DEFAULT NULL,
      \`total_amount\` INT NOT NULL,
      \`status\` VARCHAR(30) DEFAULT 'pending',
      \`is_delayed\` BOOLEAN DEFAULT FALSE,
      \`staff_id\` VARCHAR(50) DEFAULT NULL,
      \`staff_name\` VARCHAR(100) DEFAULT NULL,
      \`timeline\` JSON DEFAULT NULL,
      \`recipient_name\` VARCHAR(120) DEFAULT NULL,
      \`recipient_phone\` VARCHAR(20) DEFAULT NULL,
      \`recipient_email\` VARCHAR(150) DEFAULT NULL,
      \`delivery_address\` VARCHAR(255) DEFAULT NULL,
      \`payment_method\` VARCHAR(80) DEFAULT NULL,
      \`payment_status\` VARCHAR(30) DEFAULT 'unpaid',
      \`vnpay_transaction_no\` VARCHAR(80) DEFAULT NULL,
      \`vnpay_txn_ref\` VARCHAR(100) DEFAULT NULL,
      \`vnpay_pay_date\` VARCHAR(40) DEFAULT NULL,
      \`vnpay_bank_code\` VARCHAR(40) DEFAULT NULL,
      \`vnpay_response_code\` VARCHAR(20) DEFAULT NULL,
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
      \`action\` ENUM('view', 'click', 'add_to_cart', 'purchase', 'like', 'dislike') NOT NULL,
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

  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS \`staff\` (
      \`id\` VARCHAR(50) PRIMARY KEY,
      \`name\` VARCHAR(100) NOT NULL,
      \`phone\` VARCHAR(20) UNIQUE NOT NULL,
      \`password_hash\` VARCHAR(255) NOT NULL,
      \`role\` ENUM('admin', 'staff') DEFAULT 'staff',
      \`is_active\` BOOLEAN DEFAULT TRUE,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS \`promotions\` (
      \`id\` VARCHAR(50) PRIMARY KEY,
      \`name\` VARCHAR(150) NOT NULL,
      \`code\` VARCHAR(50) UNIQUE NOT NULL,
      \`discount_type\` ENUM('percent', 'fixed') NOT NULL,
      \`discount_value\` INT NOT NULL,
      \`min_order_value\` INT DEFAULT 0,
      \`max_discount\` INT DEFAULT NULL,
      \`start_date\` DATETIME NOT NULL,
      \`end_date\` DATETIME NOT NULL,
      \`is_active\` BOOLEAN DEFAULT TRUE,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS \`ab_testing_config\` (
      \`id\` INT PRIMARY KEY DEFAULT 1,
      \`is_active\` BOOLEAN DEFAULT FALSE,
      \`group_a_algorithm\` VARCHAR(40) DEFAULT 'hybrid',
      \`group_b_algorithm\` VARCHAR(40) DEFAULT 'bestseller_only',
      \`split_ratio\` INT DEFAULT 50,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS \`violation_logs\` (
      \`id\` INT AUTO_INCREMENT PRIMARY KEY,
      \`user_id\` VARCHAR(50) NOT NULL,
      \`order_id\` VARCHAR(50) DEFAULT NULL,
      \`violation_type\` VARCHAR(50) NOT NULL,
      \`note\` TEXT,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX \`idx_violation_user_id\` (\`user_id\`),
      INDEX \`idx_violation_order_id\` (\`order_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id VARCHAR(50) NOT NULL,
      title VARCHAR(180) NOT NULL,
      message TEXT NOT NULL,
      type ENUM('order', 'alert', 'promo') NOT NULL DEFAULT 'order',
      severity ENUM('info', 'warning', 'danger') DEFAULT 'info',
      audience ENUM('customer', 'staff', 'admin') DEFAULT 'customer',
      order_id VARCHAR(50) DEFAULT NULL,
      promo_code VARCHAR(50) DEFAULT NULL,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_notifications_user_read (user_id, is_read),
      INDEX idx_notifications_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Bổ sung cột mở rộng an toàn nếu user đã chạy script DDL gốc trong phpMyAdmin
  await ensureColumn(dbPool, 'notifications', 'severity', "`severity` ENUM('info', 'warning', 'danger') DEFAULT 'info' AFTER `type`");
  await ensureColumn(dbPool, 'notifications', 'audience', "`audience` ENUM('customer', 'staff', 'admin') DEFAULT 'customer' AFTER `severity`");
  await ensureColumn(dbPool, 'notifications', 'order_id', '`order_id` VARCHAR(50) DEFAULT NULL AFTER `audience`');
  await ensureColumn(dbPool, 'notifications', 'promo_code', '`promo_code` VARCHAR(50) DEFAULT NULL AFTER `order_id`');
  await ensureColumn(dbPool, 'users', 'violation_count', '`violation_count` INT DEFAULT 0 AFTER `points`');
  await ensureColumn(dbPool, 'users', 'account_status', "`account_status` ENUM('active', 'warning', 'suspended') DEFAULT 'active' AFTER `violation_count`");
  await ensureColumn(dbPool, 'users', 'role', "`role` ENUM('customer', 'staff', 'admin') DEFAULT 'customer' AFTER `account_status`");
  await ensureColumn(dbPool, 'users', 'experiment_group', "`experiment_group` ENUM('A', 'B', 'control') DEFAULT 'control' AFTER `role`");
  await ensureColumn(dbPool, 'users', 'taste_preferences', '`taste_preferences` JSON DEFAULT NULL AFTER `taste_tags`');
  await ensureColumn(dbPool, 'interactions', 'experiment_variant', "`experiment_variant` VARCHAR(20) DEFAULT 'control' AFTER `is_recommended`");
  await ensureColumn(dbPool, 'products', 'stock_quantity', '`stock_quantity` INT DEFAULT 0 AFTER `is_out_of_stock`');
  await ensureColumn(dbPool, 'products', 'stock_unit', "`stock_unit` VARCHAR(20) DEFAULT 'ly' AFTER `stock_quantity`");
  await dbPool.query(
    'UPDATE `products` SET `stock_quantity` = 45 WHERE `stock_quantity` = 0 AND `is_out_of_stock` = FALSE'
  );
  await ensureColumn(dbPool, 'orders', 'guest_session_id', '`guest_session_id` VARCHAR(100) DEFAULT NULL AFTER `user_id`');
  await ensureColumn(dbPool, 'orders', 'tracking_token', '`tracking_token` VARCHAR(100) DEFAULT NULL AFTER `guest_session_id`');
  await ensureColumn(dbPool, 'orders', 'staff_id', '`staff_id` VARCHAR(50) DEFAULT NULL AFTER `status`');
  await ensureColumn(dbPool, 'orders', 'staff_name', '`staff_name` VARCHAR(100) DEFAULT NULL AFTER `staff_id`');
  await ensureColumn(dbPool, 'orders', 'timeline', '`timeline` JSON DEFAULT NULL AFTER `staff_name`');
  await ensureColumn(dbPool, 'orders', 'recipient_name', '`recipient_name` VARCHAR(120) DEFAULT NULL AFTER `timeline`');
  await ensureColumn(dbPool, 'orders', 'recipient_phone', '`recipient_phone` VARCHAR(20) DEFAULT NULL AFTER `recipient_name`');
  await ensureColumn(dbPool, 'orders', 'recipient_email', '`recipient_email` VARCHAR(150) DEFAULT NULL AFTER `recipient_phone`');
  await ensureColumn(dbPool, 'orders', 'delivery_address', '`delivery_address` VARCHAR(255) DEFAULT NULL AFTER `recipient_email`');
  await ensureColumn(dbPool, 'orders', 'payment_method', '`payment_method` VARCHAR(80) DEFAULT NULL AFTER `delivery_address`');
  await ensureColumn(dbPool, 'orders', 'payment_status', "`payment_status` VARCHAR(30) DEFAULT 'unpaid' AFTER `payment_method`");
  await ensureColumn(dbPool, 'orders', 'vnpay_transaction_no', '`vnpay_transaction_no` VARCHAR(80) DEFAULT NULL AFTER `payment_status`');
  await ensureColumn(dbPool, 'orders', 'vnpay_txn_ref', '`vnpay_txn_ref` VARCHAR(100) DEFAULT NULL AFTER `vnpay_transaction_no`');
  await ensureColumn(dbPool, 'orders', 'vnpay_pay_date', '`vnpay_pay_date` VARCHAR(40) DEFAULT NULL AFTER `vnpay_txn_ref`');
  await ensureColumn(dbPool, 'orders', 'vnpay_bank_code', '`vnpay_bank_code` VARCHAR(40) DEFAULT NULL AFTER `vnpay_pay_date`');
  await ensureColumn(dbPool, 'orders', 'vnpay_response_code', '`vnpay_response_code` VARCHAR(20) DEFAULT NULL AFTER `vnpay_bank_code`');
  await ensureColumn(dbPool, 'orders', 'subtotal', '`subtotal` INT DEFAULT 0 AFTER `payment_method`');
  await ensureColumn(dbPool, 'orders', 'shipping_fee', '`shipping_fee` INT DEFAULT 0 AFTER `subtotal`');
  await ensureColumn(dbPool, 'orders', 'discount', '`discount` INT DEFAULT 0 AFTER `shipping_fee`');
  await ensureColumn(dbPool, 'orders', 'promotion_id', '`promotion_id` VARCHAR(50) DEFAULT NULL AFTER `discount`');
  await ensureColumn(dbPool, 'orders', 'promotion_code', '`promotion_code` VARCHAR(50) DEFAULT NULL AFTER `promotion_id`');
  await ensureColumn(dbPool, 'orders', 'stock_deducted', '`stock_deducted` BOOLEAN DEFAULT FALSE AFTER `promotion_code`');
  await ensureColumn(dbPool, 'orders', 'cancel_reason', '`cancel_reason` VARCHAR(255) DEFAULT NULL AFTER `stock_deducted`');
  await ensureColumn(dbPool, 'orders', 'order_date_label', '`order_date_label` VARCHAR(50) DEFAULT NULL AFTER `cancel_reason`');
  await ensureColumn(dbPool, 'orders', 'is_delayed', '`is_delayed` BOOLEAN DEFAULT FALSE AFTER `status`');
  await dbPool.query("ALTER TABLE `orders` MODIFY COLUMN `status` VARCHAR(30) DEFAULT 'pending'");
  await dbPool.query(
    "ALTER TABLE `interactions` MODIFY COLUMN `action` ENUM('view', 'click', 'add_to_cart', 'purchase', 'like', 'dislike') NOT NULL"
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
         (\`id\`, \`phone\`, \`name\`, \`password_hash\`, \`tier\`, \`points\`, \`role\`, \`taste_tags\`, \`taste_preferences\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          u.id,
          u.phone.slice(0, 15),
          u.name,
          demoPassHash,
          u.tier.slice(0, 30),
          u.points,
          u.role || 'customer',
          JSON.stringify(u.tasteTags || []),
          u.tastePreferences ? JSON.stringify(u.tastePreferences) : null,
        ]
      );
    }
  }

  // Nếu cấu hình STAFF_PASSCODE hoặc ADMIN_PASSCODE trên server, tự động khởi tạo vào bảng staff
  const envStaffPass = process.env.STAFF_PASSCODE?.trim();
  const staffPass = envStaffPass || '151204';
  if (staffPass) {
    const hashed = hashPassword(staffPass);
    await dbPool.execute(
      `INSERT IGNORE INTO \`users\`
       (\`id\`, \`phone\`, \`name\`, \`password_hash\`, \`tier\`, \`points\`, \`role\`, \`taste_tags\`)
       VALUES ('staff-001', '0909999999', ' Nhân Viên', ?, 'Nhân viên DAU', 0, 'staff', JSON_ARRAY())`,
      [hashed]
    );
    await dbPool.execute(
      `UPDATE \`users\`
       SET \`name\` = ' Nhân Viên',
           \`password_hash\` = ?,
           \`tier\` = 'Nhân viên DAU',
           \`points\` = 0,
           \`role\` = 'staff',
           \`taste_tags\` = JSON_ARRAY()
       WHERE \`phone\` = '0909999999'`,
      [hashed]
    );
    await dbPool.execute(
      `INSERT IGNORE INTO \`staff\` (\`id\`, \`name\`, \`phone\`, \`password_hash\`, \`role\`, \`is_active\`)
       VALUES ('staff-001', 'Nhân Viên', '0909999999', ?, 'staff', TRUE)`,
      [hashed]
    );
    await dbPool.execute(
      `UPDATE \`staff\`
       SET \`name\` = 'Nhân Viên',
           \`password_hash\` = ?,
           \`role\` = 'staff',
           \`is_active\` = TRUE
       WHERE \`phone\` = '0909999999'`,
      [hashed]
    );
  }
  const envAdminPass = process.env.ADMIN_PASSCODE?.trim();
  const adminPass = envAdminPass || '151204';
  if (adminPass) {
    const hashedAdmin = hashPassword(adminPass);
    await dbPool.execute(
      `INSERT IGNORE INTO \`staff\` (\`id\`, \`name\`, \`phone\`, \`password_hash\`, \`role\`, \`is_active\`)
       VALUES ('adm-01', 'Quản Trị Viên DAU', '0915813465', ?, 'admin', TRUE)`,
      [hashedAdmin]
    );
  }

  const [[prodCnt]] = await dbPool.query<RowDataPacket[]>(
    'SELECT COUNT(*) AS cnt FROM `products`'
  );
  if (Number(prodCnt?.cnt || 0) === 0) {
    for (const p of seed.products) {
      const attr = getProductAttributes(p);
      const defaultUnit =
        p.stockUnit ||
        (p.category === 'pastries'
          ? 'cái'
          : p.category === 'tea-gifts' || p.category === 'accessories'
          ? 'hộp'
          : 'ly');
      const defaultStock =
        typeof p.stockQuantity === 'number'
          ? p.stockQuantity
          : p.isOutOfStock
          ? 0
          : 45;
      await dbPool.execute(
        `INSERT IGNORE INTO \`products\`
         (\`id\`, \`name\`, \`category\`, \`base_price\`, \`image\`, \`short_desc\`,
          \`is_best_seller\`, \`is_new_arrival\`, \`is_out_of_stock\`,
          \`stock_quantity\`, \`stock_unit\`,
          \`sweetness_level\`, \`caffeine_level\`, \`sourness_level\`, \`creaminess_level\`, \`flavor_tags\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
          defaultStock,
          defaultUnit,
          p.sweetnessLevel ?? attr.sweetness,
          p.caffeineScore ?? (attr.hasCaffeine ? attr.strength : 1),
          p.sournessLevel ?? (attr.flavorProfile === 'Trái cây' ? 4 : 1),
          p.creaminessLevel ?? (p.milkType && p.milkType !== 'none' ? 4 : 1),
          JSON.stringify(p.flavorTags || [attr.flavorProfile]),
        ]
      );
    }
  } else {
    for (const p of DEFAULT_PRODUCTS) {
      if (!p.image.startsWith('/images/')) continue;
      await dbPool.execute(
        `UPDATE \`products\`
         SET \`image\` = ?
         WHERE \`id\` = ?
           AND (\`image\` IS NULL OR \`image\` = '' OR \`image\` LIKE 'https://lh3.googleusercontent.com/%')`,
        [p.image.slice(0, 500), p.id]
      );
    }
  }

  const [[promoCnt]] = await dbPool.query<RowDataPacket[]>(
    'SELECT COUNT(*) AS cnt FROM `promotions`'
  );
  if (Number(promoCnt?.cnt || 0) === 0 && Array.isArray(seed.promotions)) {
    for (const pr of seed.promotions) {
      await dbPool.execute(
        `INSERT IGNORE INTO \`promotions\`
         (\`id\`, \`name\`, \`code\`, \`discount_type\`, \`discount_value\`, \`min_order_value\`, \`max_discount\`, \`start_date\`, \`end_date\`, \`is_active\`)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          pr.id,
          pr.name,
          pr.code.toUpperCase(),
          pr.discountType,
          pr.discountValue,
          pr.minOrderValue,
          pr.maxDiscount,
          new Date(pr.startDate),
          new Date(pr.endDate),
          Boolean(pr.isActive),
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
      await insertOrderMysqlInternal(dbPool, ord);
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
       (\`id\`, \`user_id\`, \`guest_session_id\`, \`tracking_token\`, \`total_amount\`, \`status\`, \`staff_id\`, \`staff_name\`, \`timeline\`,
        \`recipient_name\`, \`recipient_phone\`, \`recipient_email\`, \`delivery_address\`, \`payment_method\`, \`payment_status\`,
        \`vnpay_transaction_no\`, \`vnpay_txn_ref\`, \`vnpay_pay_date\`, \`vnpay_bank_code\`, \`vnpay_response_code\`,
        \`subtotal\`, \`shipping_fee\`, \`discount\`, \`promotion_id\`, \`promotion_code\`,
        \`stock_deducted\`, \`cancel_reason\`, \`order_date_label\`, \`created_at\`, \`is_delayed\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        order.id,
        order.userId || null,
        order.guestSessionId || null,
        order.trackingToken || null,
        order.total,
        order.status || 'pending',
        order.staffId || null,
        order.staffName || null,
        order.timeline ? JSON.stringify(order.timeline) : null,
        order.recipientName || null,
        order.recipientPhone || null,
        order.recipientEmail || null,
        order.deliveryAddress || null,
        order.paymentMethod || null,
        order.paymentStatus || 'unpaid',
        order.vnpayTransactionNo || null,
        order.vnpayTxnRef || null,
        order.vnpayPayDate || null,
        order.vnpayBankCode || null,
        order.vnpayResponseCode || null,
        order.subtotal || order.total,
        order.shippingFee || 0,
        order.discount || 0,
        order.promotionId || null,
        order.promotionCode || null,
        Boolean(order.stockDeducted),
        order.cancelReason || null,
        order.date || null,
        order.createdAt ? new Date(order.createdAt) : new Date(),
        Boolean(order.isDelayed),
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
  const dbConfig = getDbConfig();
  try {
    const nextPool = mysql.createPool(dbConfig);
    await nextPool.query('SELECT 1');
    await ensureSchema(nextPool);
    await seedIfEmpty(nextPool, seed);

    pool = nextPool;
    isMysqlConnected = true;

    const loaded = await loadStateFromMysql(seed);
    console.log(
      `[MySQL:${dbConfig.database}] Kết nối thành công (${dbConfig.host}:${dbConfig.port}${
        dbConfig.ssl ? ', SSL' : ''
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
      `[MySQL:${dbConfig.database}] Không thể kết nối MySQL/TiDB (${dbConfig.host}:${dbConfig.port}: ${msg}). Hệ thống dùng JSON Fallback Store để vận hành liên tục.`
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

    const stockQuantity =
      row.stock_quantity !== undefined && row.stock_quantity !== null
        ? Number(row.stock_quantity)
        : base?.stockQuantity ?? (Boolean(row.is_out_of_stock) ? 0 : 45);
    const defaultUnit =
      category === 'pastries'
        ? 'cái'
        : category === 'tea-gifts' || category === 'accessories'
        ? 'hộp'
        : 'ly';
    const stockUnit = String(row.stock_unit || base?.stockUnit || defaultUnit);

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
        stockQuantity,
        stockUnit,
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
      stockQuantity,
      stockUnit,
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
    const violationCount = Math.max(0, Number(row.violation_count ?? base?.violationCount ?? 0));
    const rawAccountStatus = String(row.account_status || base?.accountStatus || 'active');
    const accountStatus: AccountStatus =
      rawAccountStatus === 'suspended' || rawAccountStatus === 'warning'
        ? rawAccountStatus
        : 'active';
    return {
      id,
      phone: String(row.phone),
      name: String(row.name),
      email: base?.email || 'member@dau.vn',
      tier: String(row.tier || base?.tier || 'Thành viên DAU Mới'),
      points: Number(row.points ?? 0),
      violationCount,
      accountStatus,
      status: accountStatus === 'suspended' ? 'locked' : 'active',
      role: (row.role ? String(row.role) : base?.role || 'customer') as 'customer' | 'staff' | 'admin',
      experimentGroup: (
        row.experiment_group === 'A' || row.experiment_group === 'B'
          ? row.experiment_group
          : base?.experimentGroup || 'control'
      ) as ExperimentGroup,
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
    const status = (String(row.status || 'pending') as OrderStatus);
    const createdDt = row.created_at ? new Date(row.created_at) : new Date();
    const total = Number(row.total_amount || 0);
    const subtotal = Number(row.subtotal || total);
    const shippingFee = Number(row.shipping_fee || 0);
    const discount = Number(row.discount || 0);
    const timeline = parseJsonSafe<OrderTimelineEntry[] | undefined>(row.timeline, undefined);

    return {
      id,
      userId: row.user_id ? String(row.user_id) : null,
      guestSessionId: row.guest_session_id ? String(row.guest_session_id) : null,
      isGuestOrder: !row.user_id,
      trackingToken: row.tracking_token ? String(row.tracking_token) : null,
      date: String(row.order_date_label || formatDateLabelFromDate(createdDt)),
      createdAt: createdDt.toISOString(),
      status,
      isDelayed: Boolean(row.is_delayed),
      statusLabel:
        ORDER_STATUS_META[status]?.label ||
        (status === 'cancelled'
          ? 'Đã hủy'
          : status === 'delivered'
          ? 'Đã giao thành công'
          : 'Đang xử lý'),
      staffId: row.staff_id ? String(row.staff_id) : undefined,
      staffName: row.staff_name ? String(row.staff_name) : undefined,
      timeline,
      items: itemsByOrder.get(id) || [],
      subtotal,
      shippingFee,
      discount,
      promotionId: row.promotion_id ? String(row.promotion_id) : null,
      promotionCode: row.promotion_code ? String(row.promotion_code) : null,
      stockDeducted: Boolean(row.stock_deducted),
      cancelReason: row.cancel_reason ? String(row.cancel_reason) : undefined,
      total,
      paymentMethod: String(row.payment_method || 'Tiền mặt khi nhận hàng'),
      paymentStatus:
        row.payment_status === 'paid' || row.payment_status === 'failed'
          ? (row.payment_status as 'paid' | 'failed')
          : 'unpaid',
      paymentStatusLabel:
        row.payment_status === 'paid'
          ? 'Đã thanh toán'
          : row.payment_status === 'failed'
          ? 'Thanh toán thất bại'
          : 'Chưa thanh toán',
      vnpayTransactionNo: row.vnpay_transaction_no ? String(row.vnpay_transaction_no) : null,
      vnpayTxnRef: row.vnpay_txn_ref ? String(row.vnpay_txn_ref) : null,
      vnpayPayDate: row.vnpay_pay_date ? String(row.vnpay_pay_date) : null,
      vnpayBankCode: row.vnpay_bank_code ? String(row.vnpay_bank_code) : null,
      vnpayResponseCode: row.vnpay_response_code ? String(row.vnpay_response_code) : null,
      recipientName: String(row.recipient_name || 'Khách hàng DAU'),
      recipientPhone: String(row.recipient_phone || ''),
      recipientEmail: row.recipient_email ? String(row.recipient_email) : null,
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
    experiment_variant: row.experiment_variant ? String(row.experiment_variant) : 'control',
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

  // 5b. A/B Testing Config
  const [abRows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM `ab_testing_config` WHERE `id` = 1'
  );
  let abTestingConfig: ABTestingConfig | undefined;
  if (abRows[0]) {
    const r = abRows[0];
    abTestingConfig = {
      isActive: Boolean(r.is_active),
      groupAAlgorithm: (String(r.group_a_algorithm || 'hybrid') as ABAlgorithmType),
      groupBAlgorithm: (String(r.group_b_algorithm || 'bestseller_only') as ABAlgorithmType),
      splitRatio: Math.min(90, Math.max(10, Number(r.split_ratio ?? 50))),
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : undefined,
    };
  }

  // 6. Staff
  const [staffRows] = await pool.query<RowDataPacket[]>(
    'SELECT `id`, `name`, `phone`, `role`, `is_active`, `created_at` FROM `staff` ORDER BY `created_at` DESC'
  );
  const staffMembers: StaffMember[] = staffRows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    phone: String(r.phone),
    role: (String(r.role || 'staff') as StaffRole),
    isActive: Boolean(r.is_active),
    createdAt: r.created_at
      ? new Date(r.created_at).toISOString()
      : new Date().toISOString(),
  }));

  // 7. Promotions
  const [promoRows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM `promotions` ORDER BY `created_at` DESC'
  );
  const promotions: PromotionRecord[] = promoRows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    code: String(r.code).toUpperCase(),
    discountType: (String(r.discount_type || 'percent') as PromotionDiscountType),
    discountValue: Number(r.discount_value || 0),
    minOrderValue: Number(r.min_order_value || 0),
    maxDiscount: r.max_discount !== null && r.max_discount !== undefined ? Number(r.max_discount) : null,
    startDate: r.start_date ? new Date(r.start_date).toISOString() : new Date().toISOString(),
    endDate: r.end_date ? new Date(r.end_date).toISOString() : new Date().toISOString(),
    isActive: Boolean(r.is_active),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : undefined,
  }));

  // 8. Violation Logs
  const [violationRows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM `violation_logs` ORDER BY `created_at` DESC LIMIT 1000'
  );
  const violationLogs: ViolationLog[] = violationRows.map((r) => ({
    id: Number(r.id),
    userId: String(r.user_id),
    orderId: r.order_id ? String(r.order_id) : null,
    violationType: String(r.violation_type),
    note: String(r.note || ''),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  }));

  // 9. Notifications
  const [notifRows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM `notifications` ORDER BY `created_at` DESC, `id` DESC LIMIT 500'
  );
  const notifications: AppNotification[] = notifRows.map((r) => ({
    id: Number(r.id),
    userId: String(r.user_id),
    title: String(r.title),
    message: String(r.message || ''),
    type: (String(r.type || 'order') as NotificationType),
    severity: (String(r.severity || 'info') as NotificationSeverity),
    audience: (String(r.audience || 'customer') as NotificationAudience),
    orderId: r.order_id ? String(r.order_id) : null,
    promoCode: r.promo_code ? String(r.promo_code) : null,
    isRead: Boolean(r.is_read),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  }));

  return {
    connected: true,
    products: products.length > 0 ? products : seed.products,
    users: users.length > 0 ? users : seed.users,
    orders: orders.length > 0 ? orders : seed.orders,
    interactions: interactions.length > 0 ? interactions : seed.interactions,
    settings,
    abTestingConfig,
    staffMembers: staffMembers.length > 0 ? staffMembers : seed.staffMembers,
    promotions: promotions.length > 0 ? promotions : seed.promotions,
    violationLogs,
    notifications,
  };
}

export async function insertInteractionMysql(ev: InteractionEvent): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    await pool.execute(
      `INSERT INTO \`interactions\`
       (\`user_id\`, \`product_id\`, \`action\`, \`source\`, \`is_recommended\`, \`experiment_variant\`, \`created_at\`)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        ev.user_id,
        ev.product_id,
        ev.action,
        ev.source,
        Boolean(ev.is_recommended),
        ev.experiment_variant || 'control',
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
         (\`user_id\`, \`product_id\`, \`action\`, \`source\`, \`is_recommended\`, \`experiment_variant\`, \`created_at\`)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          ev.user_id,
          ev.product_id,
          ev.action,
          ev.source,
          Boolean(ev.is_recommended),
          ev.experiment_variant || 'control',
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

export async function updateOrderStatusMysql(
  orderId: string,
  status: OrderStatus,
  staffId: string,
  staffName: string,
  timeline: OrderTimelineEntry[],
  options?: { stockDeducted?: boolean; cancelReason?: string; isDelayed?: boolean }
): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    await pool.execute(
      `UPDATE \`orders\`
       SET \`status\` = ?,
           \`staff_id\` = ?,
           \`staff_name\` = ?,
           \`timeline\` = ?,
           \`stock_deducted\` = COALESCE(?, \`stock_deducted\`),
           \`cancel_reason\` = COALESCE(?, \`cancel_reason\`),
           \`is_delayed\` = COALESCE(?, \`is_delayed\`)
       WHERE \`id\` = ?`,
      [
        status,
        staffId || null,
        staffName || null,
        JSON.stringify(timeline),
        typeof options?.stockDeducted === 'boolean' ? options.stockDeducted : null,
        options?.cancelReason ?? null,
        typeof options?.isDelayed === 'boolean' ? options.isDelayed : null,
        orderId,
      ]
    );
  } catch (err) {
    console.warn('[MySQL] updateOrderStatusMysql failed:', err instanceof Error ? err.message : err);
  }
}

export async function updateOrderPaymentMysql(
  orderId: string,
  payment: {
    paymentStatus: 'unpaid' | 'paid' | 'failed';
    vnpayTransactionNo?: string | null;
    vnpayTxnRef?: string | null;
    vnpayPayDate?: string | null;
    vnpayBankCode?: string | null;
    vnpayResponseCode?: string | null;
    timeline?: OrderTimelineEntry[];
  }
): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    await pool.execute(
      `UPDATE \`orders\`
       SET \`payment_status\` = ?,
           \`vnpay_transaction_no\` = COALESCE(?, \`vnpay_transaction_no\`),
           \`vnpay_txn_ref\` = COALESCE(?, \`vnpay_txn_ref\`),
           \`vnpay_pay_date\` = COALESCE(?, \`vnpay_pay_date\`),
           \`vnpay_bank_code\` = COALESCE(?, \`vnpay_bank_code\`),
           \`vnpay_response_code\` = COALESCE(?, \`vnpay_response_code\`),
           \`timeline\` = COALESCE(?, \`timeline\`)
       WHERE \`id\` = ?`,
      [
        payment.paymentStatus,
        payment.vnpayTransactionNo ?? null,
        payment.vnpayTxnRef ?? null,
        payment.vnpayPayDate ?? null,
        payment.vnpayBankCode ?? null,
        payment.vnpayResponseCode ?? null,
        payment.timeline ? JSON.stringify(payment.timeline) : null,
        orderId,
      ]
    );
  } catch (err) {
    console.warn('[MySQL] updateOrderPaymentMysql failed:', err instanceof Error ? err.message : err);
  }
}

function verifyPasswordAgainstHash(rawPassword: string, storedHash: string): boolean {
  if (!storedHash) return false;
  if (storedHash.includes(':')) {
    const [salt, keyHex] = storedHash.split(':');
    if (!salt || !keyHex) return false;
    const derived = crypto.scryptSync(rawPassword, salt, 64);
    const storedBuf = Buffer.from(keyHex, 'hex');
    return storedBuf.length === derived.length && crypto.timingSafeEqual(storedBuf, derived);
  }
  const a = Buffer.from(rawPassword);
  const b = Buffer.from(storedHash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function verifyStaffLoginMysql(
  phone: string,
  password: string
): Promise<{ id: string; name: string; phone: string; role: 'staff' | 'admin' } | null> {
  if (!pool || !isMysqlConnected) return null;
  try {
    // 1. Kiểm tra bảng `staff` trước (yêu cầu is_active = TRUE)
    const [staffRows] = await pool.query<RowDataPacket[]>(
      'SELECT `id`, `name`, `phone`, `password_hash`, `role`, `is_active` FROM `staff` WHERE `phone` = ? LIMIT 1',
      [phone]
    );
    const staffRow = staffRows[0];
    if (staffRow) {
      if (!Boolean(staffRow.is_active)) return null;
      if (verifyPasswordAgainstHash(password, String(staffRow.password_hash || ''))) {
        return {
          id: String(staffRow.id),
          name: String(staffRow.name),
          phone: String(staffRow.phone),
          role: String(staffRow.role || 'staff') as 'staff' | 'admin',
        };
      }
      return null;
    }

    // 2. Dự phòng kiểm tra bảng `users`
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT `id`, `name`, `phone`, `password_hash`, `role` FROM `users` WHERE `phone` = ? AND `role` IN ('staff', 'admin') LIMIT 1",
      [phone]
    );
    const row = rows[0];
    if (!row) return null;
    if (verifyPasswordAgainstHash(password, String(row.password_hash || ''))) {
      return {
        id: String(row.id),
        name: String(row.name),
        phone: String(row.phone),
        role: String(row.role) as 'staff' | 'admin',
      };
    }
    return null;
  } catch (err) {
    console.warn('[MySQL] verifyStaffLoginMysql failed:', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function verifyAdminLoginMysql(
  phone: string,
  password: string
): Promise<{ id: string; name: string; phone: string; role: 'admin' } | null> {
  if (!pool || !isMysqlConnected) return null;
  try {
    const [staffRows] = await pool.query<RowDataPacket[]>(
      "SELECT `id`, `name`, `phone`, `password_hash`, `is_active` FROM `staff` WHERE `phone` = ? AND `role` = 'admin' LIMIT 1",
      [phone]
    );
    const sr = staffRows[0];
    if (sr && Boolean(sr.is_active) && verifyPasswordAgainstHash(password, String(sr.password_hash || ''))) {
      return {
        id: String(sr.id),
        name: String(sr.name),
        phone: String(sr.phone),
        role: 'admin',
      };
    }

    const [userRows] = await pool.query<RowDataPacket[]>(
      "SELECT `id`, `name`, `phone`, `password_hash` FROM `users` WHERE `phone` = ? AND `role` = 'admin' LIMIT 1",
      [phone]
    );
    const ur = userRows[0];
    if (ur && verifyPasswordAgainstHash(password, String(ur.password_hash || ''))) {
      return {
        id: String(ur.id),
        name: String(ur.name),
        phone: String(ur.phone),
        role: 'admin',
      };
    }
    return null;
  } catch (err) {
    console.warn('[MySQL] verifyAdminLoginMysql failed:', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function upsertStaffMysql(
  member: StaffMember,
  passwordHash?: string
): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    if (passwordHash) {
      await pool.execute(
        `INSERT INTO \`staff\` (\`id\`, \`name\`, \`phone\`, \`password_hash\`, \`role\`, \`is_active\`)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           \`name\` = VALUES(\`name\`),
           \`phone\` = VALUES(\`phone\`),
           \`password_hash\` = VALUES(\`password_hash\`),
           \`role\` = VALUES(\`role\`),
           \`is_active\` = VALUES(\`is_active\`)`,
        [member.id, member.name, member.phone, passwordHash, member.role, Boolean(member.isActive)]
      );
    } else {
      await pool.execute(
        `UPDATE \`staff\`
         SET \`name\` = ?, \`phone\` = ?, \`role\` = ?, \`is_active\` = ?
         WHERE \`id\` = ?`,
        [member.name, member.phone, member.role, Boolean(member.isActive), member.id]
      );
    }
  } catch (err) {
    console.warn('[MySQL] upsertStaffMysql failed:', err instanceof Error ? err.message : err);
  }
}

export async function deleteStaffMysql(id: string): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    await pool.execute('DELETE FROM `staff` WHERE `id` = ?', [id]);
  } catch (err) {
    console.warn('[MySQL] deleteStaffMysql failed:', err instanceof Error ? err.message : err);
  }
}

export async function upsertProductMysql(p: Product): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    const attr = getProductAttributes(p);
    const stockQuantity = p.stockQuantity ?? (p.isOutOfStock ? 0 : 45);
    const isOutOfStock = Boolean(p.isOutOfStock || stockQuantity <= 0);
    await pool.execute(
      `INSERT INTO \`products\`
       (\`id\`, \`name\`, \`category\`, \`base_price\`, \`image\`, \`short_desc\`,
        \`is_best_seller\`, \`is_new_arrival\`, \`is_out_of_stock\`,
        \`stock_quantity\`, \`stock_unit\`,
        \`sweetness_level\`, \`caffeine_level\`, \`sourness_level\`, \`creaminess_level\`, \`flavor_tags\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
       \`name\` = VALUES(\`name\`),
       \`category\` = VALUES(\`category\`),
       \`base_price\` = VALUES(\`base_price\`),
       \`image\` = VALUES(\`image\`),
       \`short_desc\` = VALUES(\`short_desc\`),
       \`is_best_seller\` = VALUES(\`is_best_seller\`),
       \`is_new_arrival\` = VALUES(\`is_new_arrival\`),
       \`is_out_of_stock\` = VALUES(\`is_out_of_stock\`),
       \`stock_quantity\` = VALUES(\`stock_quantity\`),
       \`stock_unit\` = VALUES(\`stock_unit\`),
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
        (p.image || '').slice(0, 500),
        p.shortDesc || '',
        Boolean(p.isBestSeller),
        Boolean(p.isNewArrival),
        isOutOfStock,
        stockQuantity,
        p.stockUnit || 'ly',
        p.sweetnessLevel ?? attr.sweetness,
        p.caffeineScore ?? (attr.hasCaffeine ? attr.strength : 1),
        p.sournessLevel ?? (attr.flavorProfile === 'Trái cây' ? 4 : 1),
        p.creaminessLevel ?? (p.milkType && p.milkType !== 'none' ? 4 : 1),
        JSON.stringify(p.flavorTags || [attr.flavorProfile]),
      ]
    );
  } catch (err) {
    console.warn('[MySQL] upsertProductMysql failed:', err instanceof Error ? err.message : err);
  }
}

export async function updateProductStockMysql(
  productId: string,
  stockQuantity: number,
  isOutOfStock: boolean
): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    await pool.execute(
      'UPDATE `products` SET `stock_quantity` = ?, `is_out_of_stock` = ? WHERE `id` = ?',
      [stockQuantity, Boolean(isOutOfStock), productId]
    );
  } catch (err) {
    console.warn('[MySQL] updateProductStockMysql failed:', err instanceof Error ? err.message : err);
  }
}

export async function deleteProductMysql(productId: string): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    await pool.execute('DELETE FROM `products` WHERE `id` = ?', [productId]);
  } catch (err) {
    console.warn('[MySQL] deleteProductMysql failed:', err instanceof Error ? err.message : err);
  }
}

export async function upsertPromotionMysql(pr: PromotionRecord): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    await pool.execute(
      `INSERT INTO \`promotions\`
       (\`id\`, \`name\`, \`code\`, \`discount_type\`, \`discount_value\`, \`min_order_value\`, \`max_discount\`, \`start_date\`, \`end_date\`, \`is_active\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
       \`name\` = VALUES(\`name\`),
       \`code\` = VALUES(\`code\`),
       \`discount_type\` = VALUES(\`discount_type\`),
       \`discount_value\` = VALUES(\`discount_value\`),
       \`min_order_value\` = VALUES(\`min_order_value\`),
       \`max_discount\` = VALUES(\`max_discount\`),
       \`start_date\` = VALUES(\`start_date\`),
       \`end_date\` = VALUES(\`end_date\`),
       \`is_active\` = VALUES(\`is_active\`)`,
      [
        pr.id,
        pr.name,
        pr.code.toUpperCase(),
        pr.discountType,
        pr.discountValue,
        pr.minOrderValue,
        pr.maxDiscount,
        new Date(pr.startDate),
        new Date(pr.endDate),
        Boolean(pr.isActive),
      ]
    );
  } catch (err) {
    console.warn('[MySQL] upsertPromotionMysql failed:', err instanceof Error ? err.message : err);
  }
}

export async function deletePromotionMysql(id: string): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    await pool.execute('DELETE FROM `promotions` WHERE `id` = ?', [id]);
  } catch (err) {
    console.warn('[MySQL] deletePromotionMysql failed:', err instanceof Error ? err.message : err);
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
        const unit =
          p.stockUnit ||
          (p.category === 'pastries'
            ? 'cái'
            : p.category === 'tea-gifts' || p.category === 'accessories'
            ? 'hộp'
            : 'ly');
        const stock =
          typeof p.stockQuantity === 'number'
            ? p.stockQuantity
            : p.isOutOfStock
            ? 0
            : 45;
        const isOutOfStock = Boolean(p.isOutOfStock || stock <= 0);
        await pool.execute(
          `INSERT INTO \`products\`
           (\`id\`, \`name\`, \`category\`, \`base_price\`, \`image\`, \`short_desc\`,
            \`is_best_seller\`, \`is_new_arrival\`, \`is_out_of_stock\`,
            \`stock_quantity\`, \`stock_unit\`,
            \`sweetness_level\`, \`caffeine_level\`, \`sourness_level\`, \`creaminess_level\`, \`flavor_tags\`)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
           \`name\` = VALUES(\`name\`),
           \`category\` = VALUES(\`category\`),
           \`base_price\` = VALUES(\`base_price\`),
           \`image\` = VALUES(\`image\`),
           \`short_desc\` = VALUES(\`short_desc\`),
           \`is_best_seller\` = VALUES(\`is_best_seller\`),
           \`is_new_arrival\` = VALUES(\`is_new_arrival\`),
           \`is_out_of_stock\` = VALUES(\`is_out_of_stock\`),
           \`stock_quantity\` = COALESCE(VALUES(\`stock_quantity\`), \`stock_quantity\`),
           \`stock_unit\` = COALESCE(VALUES(\`stock_unit\`), \`stock_unit\`),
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
            isOutOfStock,
            stock,
            unit,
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

export async function queryCrossSellProductsMysql(
  productId: string,
  limit = 3,
  options?: { allowedCategories?: string[]; excludeIds?: string[] }
): Promise<Array<{ productId: string; pairCount: number }>> {
  if (!pool || !isMysqlConnected) return [];
  const safeLimit = Math.min(20, Math.max(1, Math.floor(Number(limit) || 3)));
  const allowedCategories = (options?.allowedCategories || []).filter(Boolean);
  const extraExcludeIds = Array.from(
    new Set((options?.excludeIds || []).filter((id) => Boolean(id) && id !== productId))
  );

  try {
    const whereClauses: string[] = [
      'oi1.product_id = ?',
      "o.status != 'cancelled'",
      'p2.is_out_of_stock = 0',
    ];
    const params: Array<string | number> = [productId];

    if (extraExcludeIds.length > 0) {
      whereClauses.push(`oi2.product_id NOT IN (${extraExcludeIds.map(() => '?').join(', ')})`);
      params.push(...extraExcludeIds);
    }

    if (allowedCategories.length > 0) {
      whereClauses.push(`p2.category IN (${allowedCategories.map(() => '?').join(', ')})`);
      params.push(...allowedCategories);
    }

    params.push(safeLimit);

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT oi2.product_id AS productId, COUNT(DISTINCT oi1.order_id) AS freq
       FROM \`order_items\` oi1
       INNER JOIN \`order_items\` oi2
         ON oi1.order_id = oi2.order_id
         AND oi2.product_id != oi1.product_id
       INNER JOIN \`orders\` o ON o.id = oi1.order_id
       INNER JOIN \`products\` p2 ON p2.id = oi2.product_id
       WHERE ${whereClauses.join(' AND ')}
       GROUP BY oi2.product_id
       ORDER BY freq DESC
       LIMIT ?`,
      params
    );
    return rows.map((r) => ({
      productId: String(r.productId),
      pairCount: Number(r.freq || 0),
    }));
  } catch (err) {
    console.warn(
      '[MySQL] queryCrossSellProductsMysql failed:',
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

export async function queryCrossSellFallbackMysql(
  productId: string,
  limit = 3,
  options?: { allowedCategories?: string[]; excludeIds?: string[] }
): Promise<Array<{ productId: string; category: string; isBestSeller: boolean }>> {
  if (!pool || !isMysqlConnected) return [];
  const safeLimit = Math.min(20, Math.max(1, Math.floor(Number(limit) || 3)));
  const allowedCategories = (options?.allowedCategories || []).filter(Boolean);
  const allExcludeIds = Array.from(
    new Set([productId, ...(options?.excludeIds || []).filter(Boolean)])
  );

  try {
    const whereClauses: string[] = ['`is_out_of_stock` = 0'];
    const params: Array<string | number> = [];

    if (allExcludeIds.length > 0) {
      whereClauses.push(`\`id\` NOT IN (${allExcludeIds.map(() => '?').join(', ')})`);
      params.push(...allExcludeIds);
    }

    if (allowedCategories.length > 0) {
      whereClauses.push(`\`category\` IN (${allowedCategories.map(() => '?').join(', ')})`);
      params.push(...allowedCategories);
    }

    params.push(safeLimit);

    const [categoryRows] = await pool.query<RowDataPacket[]>(
      `SELECT \`id\` AS productId, \`category\`, \`is_best_seller\` AS isBestSeller
       FROM \`products\`
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY \`is_best_seller\` DESC, \`id\` ASC
       LIMIT ?`,
      params
    );

    if (categoryRows.length > 0) {
      return categoryRows.map((r) => ({
        productId: String(r.productId),
        category: String(r.category || ''),
        isBestSeller: Boolean(r.isBestSeller),
      }));
    }

    // Fallback sang Bestseller bất kỳ nếu danh mục bổ trợ hết hàng / bị loại trừ hết
    const bestWhere: string[] = ['`is_out_of_stock` = 0', '`is_best_seller` = 1'];
    const bestParams: Array<string | number> = [];
    if (allExcludeIds.length > 0) {
      bestWhere.push(`\`id\` NOT IN (${allExcludeIds.map(() => '?').join(', ')})`);
      bestParams.push(...allExcludeIds);
    }
    bestParams.push(safeLimit);

    const [bestRows] = await pool.query<RowDataPacket[]>(
      `SELECT \`id\` AS productId, \`category\`, \`is_best_seller\` AS isBestSeller
       FROM \`products\`
       WHERE ${bestWhere.join(' AND ')}
       ORDER BY \`id\` ASC
       LIMIT ?`,
      bestParams
    );

    return bestRows.map((r) => ({
      productId: String(r.productId),
      category: String(r.category || ''),
      isBestSeller: Boolean(r.isBestSeller),
    }));
  } catch (err) {
    console.warn(
      '[MySQL] queryCrossSellFallbackMysql failed:',
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

export async function querySwipeInteractedIdsMysql(actorId: string): Promise<string[]> {
  if (!pool || !isMysqlConnected || !actorId) return [];
  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT \`product_id\`
       FROM \`interactions\`
       WHERE \`user_id\` = ? AND \`action\` IN ('like', 'dislike')
       GROUP BY \`product_id\`
       ORDER BY MAX(\`created_at\`) DESC
       LIMIT 100`,
      [actorId]
    );
    return rows.map((r) => String(r.product_id));
  } catch (err) {
    console.warn(
      '[MySQL] querySwipeInteractedIdsMysql failed:',
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

export async function queryRecentlyViewedMysql(
  actorId: string,
  limit = 5
): Promise<string[]> {
  if (!pool || !isMysqlConnected || !actorId) return [];
  const safeLimit = Math.min(20, Math.max(1, Math.floor(Number(limit) || 5)));
  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT \`product_id\`
       FROM \`interactions\`
       WHERE \`user_id\` = ? AND \`action\` IN ('view', 'click')
       GROUP BY \`product_id\`
       ORDER BY MAX(\`created_at\`) DESC
       LIMIT ?`,
      [actorId, safeLimit]
    );
    return rows.map((r) => String(r.product_id));
  } catch (err) {
    console.warn(
      '[MySQL] queryRecentlyViewedMysql failed:',
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

export async function queryTrending24hMysql(
  limit = 4
): Promise<Array<{ productId: string; purchaseCount: number }>> {
  if (!pool || !isMysqlConnected) return [];
  const safeLimit = Math.min(12, Math.max(1, Math.floor(Number(limit) || 4)));
  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT \`product_id\` AS productId, COUNT(*) AS purchaseCount
       FROM \`interactions\`
       WHERE \`action\` = 'purchase'
         AND \`created_at\` >= NOW() - INTERVAL 24 HOUR
       GROUP BY \`product_id\`
       ORDER BY purchaseCount DESC
       LIMIT ?`,
      [safeLimit]
    );
    return rows.map((r) => ({
      productId: String(r.productId),
      purchaseCount: Number(r.purchaseCount || 0),
    }));
  } catch (err) {
    console.warn(
      '[MySQL] queryTrending24hMysql failed:',
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

export async function saveABTestingConfigMysql(config: ABTestingConfig): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    await pool.execute(
      `INSERT INTO \`ab_testing_config\`
       (\`id\`, \`is_active\`, \`group_a_algorithm\`, \`group_b_algorithm\`, \`split_ratio\`)
       VALUES (1, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
       \`is_active\` = VALUES(\`is_active\`),
       \`group_a_algorithm\` = VALUES(\`group_a_algorithm\`),
       \`group_b_algorithm\` = VALUES(\`group_b_algorithm\`),
       \`split_ratio\` = VALUES(\`split_ratio\`)`,
      [
        Boolean(config.isActive),
        config.groupAAlgorithm,
        config.groupBAlgorithm,
        Math.min(90, Math.max(10, Math.round(config.splitRatio))),
      ]
    );
  } catch (err) {
    console.warn('[MySQL] saveABTestingConfigMysql failed:', err instanceof Error ? err.message : err);
  }
}

export async function updateUsersExperimentGroupMysql(
  assignments: Array<{ userId: string; group: ExperimentGroup }>
): Promise<void> {
  if (!pool || !isMysqlConnected || assignments.length === 0) return;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const item of assignments) {
      await conn.execute(
        'UPDATE `users` SET `experiment_group` = ? WHERE `id` = ?',
        [item.group, item.userId]
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    console.warn(
      '[MySQL] updateUsersExperimentGroupMysql failed:',
      err instanceof Error ? err.message : err
    );
  } finally {
    conn.release();
  }
}

export async function queryABTestingStatsMysql(period: '7d' | '30d' | 'all'): Promise<{
  connected: boolean;
  variants: Record<'A' | 'B', { impressions: number; clicks: number; conversions: number; revenue: number }>;
}> {
  const empty = {
    connected: false,
    variants: {
      A: { impressions: 0, clicks: 0, conversions: 0, revenue: 0 },
      B: { impressions: 0, clicks: 0, conversions: 0, revenue: 0 },
    },
  };
  if (!pool || !isMysqlConnected) return empty;
  try {
    const days = period === '7d' ? 7 : period === '30d' ? 30 : null;
    const intSql = days
      ? `SELECT \`experiment_variant\` AS variant, \`action\`, COUNT(*) AS cnt
         FROM \`interactions\`
         WHERE \`experiment_variant\` IN ('A', 'B')
           AND \`created_at\` >= NOW() - INTERVAL ? DAY
         GROUP BY \`experiment_variant\`, \`action\``
      : `SELECT \`experiment_variant\` AS variant, \`action\`, COUNT(*) AS cnt
         FROM \`interactions\`
         WHERE \`experiment_variant\` IN ('A', 'B')
         GROUP BY \`experiment_variant\`, \`action\``;
    const [intRows] = days
      ? await pool.query<RowDataPacket[]>(intSql, [days])
      : await pool.query<RowDataPacket[]>(intSql);

    for (const row of intRows) {
      const v = String(row.variant);
      if (v !== 'A' && v !== 'B') continue;
      const act = String(row.action);
      const cnt = Number(row.cnt || 0);
      if (act === 'view') empty.variants[v].impressions += cnt;
      else if (act === 'click') empty.variants[v].clicks += cnt;
      else if (act === 'purchase') empty.variants[v].conversions += cnt;
    }

    const revSql = days
      ? `SELECT u.\`experiment_group\` AS variant, COALESCE(SUM(o.\`total_amount\`), 0) AS rev
         FROM \`orders\` o
         INNER JOIN \`users\` u ON o.\`user_id\` = u.\`id\`
         WHERE o.\`status\` != 'cancelled'
           AND u.\`experiment_group\` IN ('A', 'B')
           AND o.\`created_at\` >= NOW() - INTERVAL ? DAY
         GROUP BY u.\`experiment_group\``
      : `SELECT u.\`experiment_group\` AS variant, COALESCE(SUM(o.\`total_amount\`), 0) AS rev
         FROM \`orders\` o
         INNER JOIN \`users\` u ON o.\`user_id\` = u.\`id\`
         WHERE o.\`status\` != 'cancelled'
           AND u.\`experiment_group\` IN ('A', 'B')
         GROUP BY u.\`experiment_group\``;
    const [revRows] = days
      ? await pool.query<RowDataPacket[]>(revSql, [days])
      : await pool.query<RowDataPacket[]>(revSql);

    for (const row of revRows) {
      const v = String(row.variant);
      if (v !== 'A' && v !== 'B') continue;
      empty.variants[v].revenue += Number(row.rev || 0);
    }

    empty.connected = true;
    return empty;
  } catch (err) {
    console.warn(
      '[MySQL] queryABTestingStatsMysql failed:',
      err instanceof Error ? err.message : err
    );
    return empty;
  }
}

export async function upsertCustomerUserMysql(user: ManagedCustomerRecord): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    const passHash = hashPassword('DauTea@Member2025');
    await pool.execute(
      `INSERT INTO \`users\`
       (\`id\`, \`phone\`, \`name\`, \`password_hash\`, \`tier\`, \`points\`, \`violation_count\`, \`account_status\`, \`role\`, \`taste_tags\`, \`taste_preferences\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
       \`name\` = VALUES(\`name\`),
       \`tier\` = VALUES(\`tier\`),
       \`points\` = VALUES(\`points\`),
       \`taste_tags\` = COALESCE(VALUES(\`taste_tags\`), \`taste_tags\`),
       \`taste_preferences\` = COALESCE(VALUES(\`taste_preferences\`), \`taste_preferences\`)`,
      [
        user.id,
        user.phone.slice(0, 15),
        user.name.slice(0, 100),
        passHash,
        (user.tier || 'Thành viên mới').slice(0, 30),
        Number(user.points || 0),
        Math.max(0, Number(user.violationCount || 0)),
        user.accountStatus || 'active',
        user.role || 'customer',
        JSON.stringify(user.tasteTags || []),
        user.tastePreferences ? JSON.stringify(user.tastePreferences) : null,
      ]
    );
  } catch (err) {
    console.warn(
      '[MySQL] upsertCustomerUserMysql failed:',
      err instanceof Error ? err.message : err
    );
  }
}

export async function recordUserViolationMysql(params: {
  userId: string;
  orderId?: string | null;
  violationType: string;
  note: string;
  nextViolationCount: number;
  nextAccountStatus: AccountStatus;
}): Promise<number | null> {
  if (!pool || !isMysqlConnected) return null;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute(
      'UPDATE `users` SET `violation_count` = ?, `account_status` = ? WHERE `id` = ?',
      [params.nextViolationCount, params.nextAccountStatus, params.userId]
    );
    const [res] = await conn.execute(
      `INSERT INTO \`violation_logs\` (\`user_id\`, \`order_id\`, \`violation_type\`, \`note\`)
       VALUES (?, ?, ?, ?)`,
      [
        params.userId,
        params.orderId || null,
        params.violationType.slice(0, 50),
        params.note || '',
      ]
    );
    await conn.commit();
    const insertId = Number((res as { insertId?: number }).insertId || 0);
    return insertId || null;
  } catch (err) {
    await conn.rollback();
    console.warn(
      '[MySQL] recordUserViolationMysql failed:',
      err instanceof Error ? err.message : err
    );
    return null;
  } finally {
    conn.release();
  }
}

export async function unlockUserAccountMysql(userId: string): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  try {
    await pool.execute(
      "UPDATE `users` SET `account_status` = 'active', `violation_count` = 0 WHERE `id` = ?",
      [userId]
    );
  } catch (err) {
    console.warn(
      '[MySQL] unlockUserAccountMysql failed:',
      err instanceof Error ? err.message : err
    );
  }
}

export async function getUserViolationLogsMysql(userId: string): Promise<ViolationLog[]> {
  if (!pool || !isMysqlConnected || !userId) return [];
  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT * FROM `violation_logs` WHERE `user_id` = ? ORDER BY `created_at` DESC LIMIT 50',
      [userId]
    );
    return rows.map((r) => ({
      id: Number(r.id),
      userId: String(r.user_id),
      orderId: r.order_id ? String(r.order_id) : null,
      violationType: String(r.violation_type),
      note: String(r.note || ''),
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    }));
  } catch (err) {
    console.warn(
      '[MySQL] getUserViolationLogsMysql failed:',
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

export async function insertNotificationMysql(params: {
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  severity?: NotificationSeverity;
  audience?: NotificationAudience;
  orderId?: string | null;
  promoCode?: string | null;
  isRead?: boolean;
  createdAt?: string;
}): Promise<number | null> {
  if (!pool || !isMysqlConnected) return null;
  try {
    const [res] = await pool.execute(
      `INSERT INTO \`notifications\`
       (\`user_id\`, \`title\`, \`message\`, \`type\`, \`severity\`, \`audience\`, \`order_id\`, \`promo_code\`, \`is_read\`, \`created_at\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.userId.slice(0, 50),
        params.title.slice(0, 180),
        params.message,
        params.type,
        params.severity || 'info',
        params.audience || 'customer',
        params.orderId || null,
        params.promoCode || null,
        Boolean(params.isRead),
        params.createdAt ? new Date(params.createdAt) : new Date(),
      ]
    );
    const insertId = Number((res as { insertId?: number }).insertId || 0);
    return insertId || null;
  } catch (err) {
    console.warn(
      '[MySQL] insertNotificationMysql failed:',
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

export async function markNotificationReadMysql(
  notificationId: number | string
): Promise<void> {
  if (!pool || !isMysqlConnected) return;
  const numericId = Number(notificationId);
  if (!Number.isFinite(numericId)) return;
  try {
    await pool.execute('UPDATE `notifications` SET `is_read` = TRUE WHERE `id` = ?', [
      numericId,
    ]);
  } catch (err) {
    console.warn(
      '[MySQL] markNotificationReadMysql failed:',
      err instanceof Error ? err.message : err
    );
  }
}

export async function markAllNotificationsReadMysql(
  userIds: string[],
  audience: NotificationAudience
): Promise<void> {
  if (!pool || !isMysqlConnected || userIds.length === 0) return;
  try {
    const placeholders = userIds.map(() => '?').join(', ');
    await pool.execute(
      `UPDATE \`notifications\` SET \`is_read\` = TRUE WHERE \`audience\` = ? AND \`user_id\` IN (${placeholders})`,
      [audience, ...userIds]
    );
  } catch (err) {
    console.warn(
      '[MySQL] markAllNotificationsReadMysql failed:',
      err instanceof Error ? err.message : err
    );
  }
}


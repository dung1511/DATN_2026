import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { INITIAL_USER_PROFILE, PRODUCTS } from '../src/data/dauData';
import {
  buildSeededStoreOrders,
  INITIAL_MANAGED_CUSTOMERS,
} from '../src/data/adminConfig';
import { buildInitialInteractions, DEFAULT_ALGORITHM_SETTINGS } from '../src/utils/recommendationEngine';
import { getDbConfig, hashPassword, initMysqlStore } from '../src/db/mysqlStore';

async function run() {
  const dbConfig = getDbConfig();
  const dbName = String(dbConfig.database || 'datn');

  console.log(
    `[TiDB Import] Đang kết nối tới ${dbConfig.host}:${dbConfig.port} (database: ${dbName}, SSL: ${
      dbConfig.ssl ? 'BẬT' : 'TẮT'
    })...`
  );

  // 1. Kết nối không chỉ định database trước để tạo database nếu chưa tồn tại và chạy datn.sql
  const { database: _omitDb, ...rootPoolOptions } = dbConfig;
  const conn = await mysql.createConnection({
    ...rootPoolOptions,
    multipleStatements: true,
  });

  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await conn.query(`USE \`${dbName}\``);

    const datnSqlPath = path.resolve(process.cwd(), 'database/datn.sql');
    if (fs.existsSync(datnSqlPath)) {
      let sql = fs.readFileSync(datnSqlPath, 'utf8');
      // Thay thế tên database mặc định `datn` nếu user đặt DB_NAME khác trong .env
      if (dbName !== 'datn') {
        sql = sql
          .replace(/CREATE DATABASE IF NOT EXISTS `datn`/gi, `CREATE DATABASE IF NOT EXISTS \`${dbName}\``)
          .replace(/USE `datn`;/gi, `USE \`${dbName}\`;`);
      }
      await conn.query(sql);
      console.log('[TiDB Import] Đã chạy database/datn.sql thành công.');
    } else {
      console.warn('[TiDB Import] Không tìm thấy database/datn.sql, bỏ qua bước SQL schema thô.');
    }
  } finally {
    await conn.end();
  }

  // 2. Chạy migration cột mở rộng + seed toàn bộ sản phẩm, khách hàng, đơn hàng, hành vi vào TiDB Cloud
  const seededOrders = buildSeededStoreOrders();
  const seededUsers = [
    {
      id: INITIAL_USER_PROFILE.id,
      name: INITIAL_USER_PROFILE.name,
      phone: INITIAL_USER_PROFILE.phone,
      email: INITIAL_USER_PROFILE.email,
      tier: INITIAL_USER_PROFILE.tier,
      points: INITIAL_USER_PROFILE.points,
      status: 'active' as const,
      joinedDate: '12/01/2025',
      favoriteDrink: 'Trà đào cam sả',
      tasteTags: INITIAL_USER_PROFILE.tasteTags,
      tastePreferences: INITIAL_USER_PROFILE.tastePreferences,
    },
    ...INITIAL_MANAGED_CUSTOMERS,
  ];
  const seededInteractions = buildInitialInteractions(
    PRODUCTS,
    seededOrders
  );

  const state = await initMysqlStore({
    products: PRODUCTS.map((p) => ({
      ...p,
      stockQuantity: typeof p.stockQuantity === 'number' ? p.stockQuantity : p.isOutOfStock ? 0 : 45,
      isOutOfStock: Boolean(p.isOutOfStock),
    })),
    users: seededUsers.map((u) => ({
      ...u,
      passwordHash: hashPassword('123456'),
    })) as typeof seededUsers,
    orders: seededOrders,
    interactions: seededInteractions,
    settings: DEFAULT_ALGORITHM_SETTINGS,
  });

  if (!state.connected) {
    throw new Error('Không thể khởi tạo dữ liệu qua initMysqlStore.');
  }

  // 3. Chạy bổ sung script dữ liệu mua chung cross-sell (nếu cần)
  const crossSellSqlPath = path.resolve(process.cwd(), 'database/seed_cross_sell_orders.sql');
  if (fs.existsSync(crossSellSqlPath)) {
    const csConn = await mysql.createConnection({
      ...dbConfig,
      multipleStatements: true,
    });
    try {
      let csSql = fs.readFileSync(crossSellSqlPath, 'utf8');
      if (dbName !== 'datn') {
        csSql = csSql.replace(/USE `datn`;/gi, `USE \`${dbName}\`;`);
      }
      await csConn.query(csSql);
      console.log('[TiDB Import] Đã nạp dữ liệu mẫu cross-sell từ database/seed_cross_sell_orders.sql.');
    } finally {
      await csConn.end();
    }
  }

  console.log('[TiDB Import] Hoàn tất import schema & dữ liệu DAU Tea lên TiDB Cloud!');
  process.exit(0);
}

run().catch((err) => {
  console.error('[TiDB Import] Thất bại:', err instanceof Error ? err.message : err);
  process.exit(1);
});

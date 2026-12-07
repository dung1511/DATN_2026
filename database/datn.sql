-- CSDL ĐỒ ÁN TỐT NGHIỆP: DAU Artisan Tea (XAMPP / MySQL 8 / MariaDB)
-- Import file này vào phpMyAdmin (http://localhost/phpmyadmin)

CREATE DATABASE IF NOT EXISTS `datn`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `datn`;

-- 1. Bảng Người dùng (Tách biệt user_id và phone)
CREATE TABLE IF NOT EXISTS `users` (
  `id` VARCHAR(50) PRIMARY KEY,
  `phone` VARCHAR(15) UNIQUE NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `tier` VARCHAR(30) DEFAULT 'Thành viên mới',
  `points` INT DEFAULT 0,
  `violation_count` INT DEFAULT 0,
  `account_status` ENUM('active', 'warning', 'suspended') DEFAULT 'active',
  `taste_tags` JSON DEFAULT NULL,
  `taste_preferences` JSON DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Lệnh cập nhật nếu DB `datn` đã tạo trước đó (chạy trong phpMyAdmin):
-- ALTER TABLE `users`
--   ADD COLUMN `violation_count` INT DEFAULT 0 AFTER `points`,
--   ADD COLUMN `account_status` ENUM('active', 'warning', 'suspended') DEFAULT 'active' AFTER `violation_count`;

-- 2. Bảng Sản phẩm (Bổ sung thuộc tính số cho Content-based)
CREATE TABLE IF NOT EXISTS `products` (
  `id` VARCHAR(50) PRIMARY KEY,
  `name` VARCHAR(150) NOT NULL,
  `category` VARCHAR(50) NOT NULL,
  `base_price` INT NOT NULL,
  `image` VARCHAR(500),
  `short_desc` TEXT,
  `is_best_seller` BOOLEAN DEFAULT FALSE,
  `is_new_arrival` BOOLEAN DEFAULT FALSE,
  `is_out_of_stock` BOOLEAN DEFAULT FALSE,
  `sweetness_level` TINYINT DEFAULT 3,
  `caffeine_level` TINYINT DEFAULT 3,
  `sourness_level` TINYINT DEFAULT 1,
  `creaminess_level` TINYINT DEFAULT 1,
  `flavor_tags` JSON DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Bảng Đơn hàng
CREATE TABLE IF NOT EXISTS `orders` (
  `id` VARCHAR(50) PRIMARY KEY,
  `user_id` VARCHAR(50) DEFAULT NULL,
  `guest_session_id` VARCHAR(100) DEFAULT NULL,
  `tracking_token` VARCHAR(100) DEFAULT NULL,
  `total_amount` INT NOT NULL,
  `status` VARCHAR(30) DEFAULT 'delivered',
  `is_delayed` BOOLEAN DEFAULT FALSE,
  `recipient_name` VARCHAR(120) DEFAULT NULL,
  `recipient_phone` VARCHAR(20) DEFAULT NULL,
  `recipient_email` VARCHAR(150) DEFAULT NULL,
  `delivery_address` VARCHAR(255) DEFAULT NULL,
  `payment_method` VARCHAR(80) DEFAULT NULL,
  `payment_status` VARCHAR(30) DEFAULT 'unpaid',
  `vnpay_transaction_no` VARCHAR(80) DEFAULT NULL,
  `vnpay_txn_ref` VARCHAR(100) DEFAULT NULL,
  `vnpay_pay_date` VARCHAR(40) DEFAULT NULL,
  `vnpay_bank_code` VARCHAR(40) DEFAULT NULL,
  `vnpay_response_code` VARCHAR(20) DEFAULT NULL,
  `subtotal` INT DEFAULT 0,
  `shipping_fee` INT DEFAULT 0,
  `discount` INT DEFAULT 0,
  `order_date_label` VARCHAR(50) DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_orders_user_id` (`user_id`),
  CONSTRAINT `fk_orders_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Bảng Chi tiết đơn hàng
CREATE TABLE IF NOT EXISTS `order_items` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `order_id` VARCHAR(50) NOT NULL,
  `product_id` VARCHAR(50) NOT NULL,
  `quantity` INT NOT NULL,
  `price` INT NOT NULL,
  `options_summary` VARCHAR(255) DEFAULT NULL,
  INDEX `idx_order_items_order` (`order_id`),
  INDEX `idx_order_items_product` (`product_id`),
  CONSTRAINT `fk_order_items_order` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_order_items_product` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Bảng Nhật ký hành vi người dùng (Lưu cả user_id thực lẫn guestSessionId)
CREATE TABLE IF NOT EXISTS `interactions` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `user_id` VARCHAR(100) NOT NULL,
  `product_id` VARCHAR(50) NOT NULL,
  `action` ENUM('view', 'click', 'add_to_cart', 'purchase') NOT NULL,
  `source` VARCHAR(50) DEFAULT 'home_recommend',
  `is_recommended` BOOLEAN DEFAULT FALSE,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_user_action` (`user_id`, `action`),
  INDEX `idx_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Bảng Cấu hình Thuật toán
CREATE TABLE IF NOT EXISTS `algorithm_settings` (
  `id` INT PRIMARY KEY DEFAULT 1,
  `content_weight` INT DEFAULT 40,
  `collab_weight` INT DEFAULT 40,
  `bestseller_weight` INT DEFAULT 20,
  `enabled_modules` JSON DEFAULT NULL,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Bảng Nhật ký vi phạm tín nhiệm (Bom hàng / Không nhận hàng)
CREATE TABLE IF NOT EXISTS `violation_logs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` VARCHAR(50) NOT NULL,
  `order_id` VARCHAR(50) DEFAULT NULL,
  `violation_type` VARCHAR(50) NOT NULL,
  `note` TEXT,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_violation_user_id` (`user_id`),
  INDEX `idx_violation_order_id` (`order_id`),
  CONSTRAINT `fk_violation_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_violation_order` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Bảng Trung tâm thông báo (Notification Center)
CREATE TABLE IF NOT EXISTS `notifications` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` VARCHAR(50) NOT NULL,
  `title` VARCHAR(180) NOT NULL,
  `message` TEXT NOT NULL,
  `type` ENUM('order', 'alert', 'promo') NOT NULL DEFAULT 'order',
  `severity` ENUM('info', 'warning', 'danger') DEFAULT 'info',
  `audience` ENUM('customer', 'staff', 'admin') DEFAULT 'customer',
  `order_id` VARCHAR(50) DEFAULT NULL,
  `promo_code` VARCHAR(50) DEFAULT NULL,
  `is_read` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_notifications_user_read` (`user_id`, `is_read`),
  INDEX `idx_notifications_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cấu hình mặc định ban đầu (Đã sửa lỗi xuống dòng JSON 'tasteMatch')
INSERT INTO `algorithm_settings` (`id`, `content_weight`, `collab_weight`, `bestseller_weight`, `enabled_modules`)
VALUES (1, 40, 40, 20, '{"bestSeller": true, "newArrivals": true, "tasteMatch": true, "memberFavorites": true, "perfectCombo": true}')
ON DUPLICATE KEY UPDATE
  `content_weight` = VALUES(`content_weight`),
  `collab_weight` = VALUES(`collab_weight`),
  `bestseller_weight` = VALUES(`bestseller_weight`),
  `enabled_modules` = VALUES(`enabled_modules`);


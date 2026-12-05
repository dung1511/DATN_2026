-- ============================================================================
-- DAU Tea - Staff Dashboard & Realtime Order Status Migration (MySQL / XAMPP)
-- Database: `datn`
-- Chạy script này trong phpMyAdmin -> tab SQL
-- ============================================================================

USE `datn`;

-- 1. Thêm cột `role` phân quyền cho bảng `users`
ALTER TABLE `users`
  ADD COLUMN `role` ENUM('customer', 'staff', 'admin') NOT NULL DEFAULT 'customer' AFTER `points`;

-- 2. Mở rộng bảng `orders` để lưu nhân viên phụ trách & lịch sử timeline realtime
ALTER TABLE `orders`
  MODIFY COLUMN `status` VARCHAR(30) NOT NULL DEFAULT 'pending',
  ADD COLUMN `staff_id` VARCHAR(50) DEFAULT NULL AFTER `status`,
  ADD COLUMN `staff_name` VARCHAR(100) DEFAULT NULL AFTER `staff_id`,
  ADD COLUMN `timeline` JSON DEFAULT NULL AFTER `staff_name`;

-- 3. Tạo tài khoản Nhân viên mẫu (Staff dùng chung Pha chế & Giao hàng)
INSERT INTO `users` (`id`, `phone`, `name`, `password_hash`, `tier`, `points`, `role`, `taste_tags`)
VALUES (
  'staff-001',
  '0909999999',
  'Nguyễn Văn Nhân Viên',
  'hash_staff',
  'Nhân viên DAU',
  0,
  'staff',
  JSON_ARRAY()
)
ON DUPLICATE KEY UPDATE
  `name` = VALUES(`name`),
  `role` = 'staff',
  `password_hash` = VALUES(`password_hash`);

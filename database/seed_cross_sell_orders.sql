-- ============================================================================
-- DAU Tea - Sample Orders & Order Items for Cross-Selling (Association Rules)
-- Database: `datn`
-- Chạy script này trong phpMyAdmin -> tab SQL để bổ sung dữ liệu mua chung
-- ============================================================================

USE `datn`;

-- 1. Tạo các đơn hàng mẫu (bỏ qua nếu ID đã tồn tại)
INSERT IGNORE INTO `orders`
  (`id`, `user_id`, `total_amount`, `status`, `recipient_name`, `recipient_phone`, `delivery_address`, `payment_method`, `subtotal`, `shipping_fee`, `discount`, `order_date_label`)
VALUES
  ('#DAU-CS-001', 'cus-01', 149000, 'delivered', 'Nguyễn An Yên', '0908123456', '24 Xuân Thủy, Thảo Điền, TP. Thủ Đức, TP.HCM', 'Tiền mặt khi nhận hàng', 149000, 0, 0, 'Hôm nay'),
  ('#DAU-CS-002', 'cus-01', 129000, 'delivered', 'Nguyễn An Yên', '0908123456', '24 Xuân Thủy, Thảo Điền, TP. Thủ Đức, TP.HCM', 'Chuyển khoản ngân hàng', 129000, 0, 0, 'Hôm nay'),
  ('#DAU-CS-003', 'cus-02', 117000, 'delivered', 'Trần Minh Khôi', '0912345678', '18 Nguyễn Thị Minh Khai, Q.1, TP.HCM', 'Chuyển khoản ngân hàng', 117000, 0, 0, 'Hôm qua'),
  ('#DAU-CS-004', 'cus-03', 103000, 'delivered', 'Lê Thảo Vy', '0987654321', '88 Song Hành, An Phú, TP. Thủ Đức, TP.HCM', 'Tiền mặt khi nhận hàng', 103000, 0, 0, 'Hôm qua'),
  ('#DAU-CS-005', 'cus-05', 144000, 'delivered', 'Hoàng Mai Chi', '0977889900', '45 Lê Thánh Tôn, Q.1, TP.HCM', 'Chuyển khoản ngân hàng', 144000, 0, 0, 'Tuần này');

-- 2. Tạo các cặp sản phẩm mua chung trong `order_items`
-- Lưu ý: Chỉ chèn nếu đơn hàng chưa có dòng item nào để tránh trùng lặp khi chạy lại
INSERT INTO `order_items` (`order_id`, `product_id`, `quantity`, `price`, `options_summary`)
SELECT * FROM (
  SELECT '#DAU-CS-001' AS order_id, 'tra-dao-cam-sa' AS product_id, 2 AS quantity, 55000 AS price, 'Size M · 50% đường' AS options_summary
  UNION ALL
  SELECT '#DAU-CS-001', 'banh-quy-bo-vani', 1, 39000, 'Phần tiêu chuẩn'
  UNION ALL
  SELECT '#DAU-CS-002', 'tra-dao-cam-sa', 1, 55000, 'Size M · Ít đá'
  UNION ALL
  SELECT '#DAU-CS-002', 'banh-flan-cot-dua', 1, 25000, 'Phần tiêu chuẩn'
  UNION ALL
  SELECT '#DAU-CS-002', 'banh-bong-lan-tra-xanh', 1, 39000, 'Phần tiêu chuẩn'
  UNION ALL
  SELECT '#DAU-CS-003', 'ca-phe-pho-mai', 1, 55000, 'Size M · Ít đá'
  UNION ALL
  SELECT '#DAU-CS-003', 'banh-mi-hoa-cuc-tra-xanh', 1, 42000, 'Hâm nóng giòn'
  UNION ALL
  SELECT '#DAU-CS-004', 'matcha-latte-yen-mach', 1, 65000, 'Size M · Sữa Oatside'
  UNION ALL
  SELECT '#DAU-CS-004', 'banh-mochi-matcha', 1, 38000, 'Phần tiêu chuẩn'
  UNION ALL
  SELECT '#DAU-CS-005', 'tra-vai-hoa-hong', 1, 59000, 'Size M · 50% đường'
  UNION ALL
  SELECT '#DAU-CS-005', 'macaron-tra-moc', 1, 85000, 'Phần tiêu chuẩn'
) AS seed_items
WHERE NOT EXISTS (
  SELECT 1 FROM `order_items` oi WHERE oi.order_id = seed_items.order_id AND oi.product_id = seed_items.product_id
);

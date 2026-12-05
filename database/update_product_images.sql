-- Cập nhật hình ảnh sản phẩm DAU Tea (sửa ảnh lỗi 400/403, ảnh trùng lặp và ảnh sai mô tả)
-- Chạy trong phpMyAdmin trên database `datn` nếu dữ liệu `products` đã được seed trước đó.

USE `datn`;

UPDATE `products` SET `image` = '/images/matcha-latte-yen-mach.jpg' WHERE `id` = 'matcha-latte-yen-mach';
UPDATE `products` SET `image` = '/images/tra-sen-bach-diep.jpg' WHERE `id` = 'tra-sen-bach-diep';
UPDATE `products` SET `image` = '/images/cacao-nong-moc.jpg' WHERE `id` = 'cacao-nong-moc';
UPDATE `products` SET `image` = '/images/cacao-sua-yen-mach-da.jpg' WHERE `id` = 'cacao-sua-yen-mach-da';
UPDATE `products` SET `image` = '/images/ca-phe-cold-brew-cam-thao.jpg' WHERE `id` = 'ca-phe-cold-brew-cam-thao';
UPDATE `products` SET `image` = '/images/ca-phe-sua-yen-mach-nong.jpg' WHERE `id` = 'ca-phe-sua-yen-mach-nong';
UPDATE `products` SET `image` = '/images/ca-phe-kem-muoi-himalaya.jpg' WHERE `id` = 'ca-phe-kem-muoi-himalaya';
UPDATE `products` SET `image` = '/images/ca-phe-pho-mai.jpg' WHERE `id` = 'ca-phe-pho-mai';
UPDATE `products` SET `image` = '/images/hop-bach-tra-mau-don.jpg' WHERE `id` = 'hop-bach-tra-mau-don';
UPDATE `products` SET `image` = '/images/hu-dao-ngam-thao-moc.jpg' WHERE `id` = 'hu-dao-ngam-thao-moc';
UPDATE `products` SET `image` = '/images/voucher-e-gift-200k.jpg' WHERE `id` = 'voucher-e-gift-200k';
UPDATE `products` SET `image` = '/images/choi-danh-matcha-chasen.jpg' WHERE `id` = 'choi-danh-matcha-chasen';
UPDATE `products` SET `image` = '/images/ong-hut-inox-eco.jpg' WHERE `id` = 'ong-hut-inox-eco';

import { ManagedCustomerRecord, Order, Product } from '../types';
import { AN_YEN_AVATAR_URL, PRODUCTS } from './dauData';

/**
 * ============================================================================
 * CẤU HÌNH TÀI KHOẢN QUẢN TRỊ VIÊN CỐ ĐỊNH (ADMIN ACCOUNT)
 * ============================================================================
 * Đăng nhập bằng SĐT và Mật khẩu bên dưới tại trang Đăng nhập để vào Trang Quản trị.
 */
export const ADMIN_CREDENTIALS = {
  phone: '0915813465',
  password: '151204',
  name: 'Quản trị viên DAU',
  email: 'admin@dau.edu.vn',
  avatar: AN_YEN_AVATAR_URL,
} as const;

export function normalizePhoneDigits(raw: string): string {
  return raw.replace(/[\s.-]/g, '').trim();
}

export function verifyAdminCredentials(
  phone: string,
  password: string
): { isAdminPhone: boolean; isValid: boolean } {
  const normalized = normalizePhoneDigits(phone);
  const isAdminPhone = normalized === ADMIN_CREDENTIALS.phone;
  const isValid = isAdminPhone && password === ADMIN_CREDENTIALS.password;
  return { isAdminPhone, isValid };
}

export const INITIAL_MANAGED_CUSTOMERS: ManagedCustomerRecord[] = [
  {
    id: 'cus-01',
    name: 'Nguyễn An Yên',
    phone: '0908123456',
    email: 'anyen.zen@gmail.com',
    tier: 'Thành viên DAU Club Thân thiết',
    points: 350,
    status: 'active',
    joinedDate: '12/08/2025',
    favoriteDrink: 'Trà đào cam sả',
    tasteTags: ['#ÍtĐường', '#TràTráiCây', '#ThảoMộc'],
    tastePreferences: { caffeineStrength: 2, sweetness: 2, sourness: 4, milkType: 'plant' },
  },
  {
    id: 'cus-02',
    name: 'Trần Minh Khôi',
    phone: '0912345678',
    email: 'minhkhoi.tran@gmail.com',
    tier: 'Thành viên DAU Vàng',
    points: 520,
    status: 'active',
    joinedDate: '04/06/2025',
    favoriteDrink: 'Cà phê phô mai',
    tasteTags: ['#CàPhê', '#ĐậmVị'],
    tastePreferences: { caffeineStrength: 5, sweetness: 3, sourness: 1, milkType: 'dairy' },
  },
  {
    id: 'cus-03',
    name: 'Lê Thảo Vy',
    phone: '0987654321',
    email: 'thaovy.le@gmail.com',
    tier: 'Thành viên DAU Club Thân thiết',
    points: 290,
    status: 'active',
    joinedDate: '19/09/2025',
    favoriteDrink: 'Matcha latte yến mạch',
    tasteTags: ['#Matcha', '#KhôngSữaBò', '#ÍtĐường'],
    tastePreferences: { caffeineStrength: 3, sweetness: 2, sourness: 1, milkType: 'plant' },
  },
  {
    id: 'cus-04',
    name: 'Phạm Quốc Bảo',
    phone: '0933445566',
    email: 'quocbao.pham@gmail.com',
    tier: 'Thành viên DAU Mới',
    points: 140,
    status: 'active',
    joinedDate: '02/11/2026',
    favoriteDrink: 'Cà Phê Cold Brew Cam Thảo',
    tasteTags: ['#CàPhê', '#ÍtĐường'],
    tastePreferences: { caffeineStrength: 5, sweetness: 1, sourness: 2, milkType: 'none' },
  },
  {
    id: 'cus-05',
    name: 'Hoàng Mai Chi',
    phone: '0977889900',
    email: 'maichi.hoang@gmail.com',
    tier: 'Thành viên DAU Vàng',
    points: 480,
    status: 'active',
    joinedDate: '22/07/2025',
    favoriteDrink: 'Cacao Nóng Mộc Đắk Lắk',
    tasteTags: ['#Cacao', '#ĐậmVị', '#ÍtĐường'],
    tastePreferences: { caffeineStrength: 2, sweetness: 2, sourness: 1, milkType: 'plant' },
  },
  {
    id: 'cus-06',
    name: 'Đỗ Gia Huy',
    phone: '0945112233',
    email: 'giahuy.do@gmail.com',
    tier: 'Thành viên DAU Mới',
    points: 120,
    status: 'active',
    joinedDate: '18/11/2026',
    favoriteDrink: 'Trà sen Bách Diệp',
    tasteTags: ['#ThảoMộc', '#KhôngCaffeine'],
    tastePreferences: { caffeineStrength: 1, sweetness: 1, sourness: 1, milkType: 'none' },
  },
  {
    id: 'cus-07',
    name: 'Vũ Ngọc Lan',
    phone: '0966778899',
    email: 'ngoclan.vu@gmail.com',
    tier: 'Thành viên DAU Club Thân thiết',
    points: 210,
    status: 'active',
    joinedDate: '10/10/2025',
    favoriteDrink: 'Trà Đào Hồng Vân Nam',
    tasteTags: ['#TràTráiCây', '#ÍtĐường'],
    tastePreferences: { caffeineStrength: 3, sweetness: 2, sourness: 4, milkType: 'none' },
  },
  {
    id: 'cus-08',
    name: 'Bùi Thanh Tùng',
    phone: '0903556677',
    email: 'thanhtung.bui@gmail.com',
    tier: 'Thành viên DAU Mới',
    points: 45,
    status: 'active',
    joinedDate: '05/09/2026',
    favoriteDrink: 'Trà Gạo Lứt Cúc Mật Ong',
    tasteTags: ['#KhôngCaffeine', '#ThảoMộc'],
    tastePreferences: { caffeineStrength: 1, sweetness: 2, sourness: 1, milkType: 'none' },
  },
];

function formatDateAtOffset(
  base: Date,
  dayOffset: number,
  hour: number,
  minute: number,
  monthOffset = 0
): string {
  const d = new Date(base.getFullYear(), base.getMonth() + monthOffset, base.getDate() + dayOffset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hour)}:${pad(minute)} - ${pad(d.getDate())}/${pad(
    d.getMonth() + 1
  )}/${d.getFullYear()}`;
}

function getSafeProduct(id: string): Product {
  return PRODUCTS.find((p) => p.id === id) || PRODUCTS[0];
}

function makeOrderItem(productId: string, quantity: number, optionsSummary: string, priceOverride?: number) {
  const p = getSafeProduct(productId);
  return {
    productId: p.id,
    name: p.name,
    image: p.image,
    quantity,
    unitPrice: priceOverride ?? p.basePrice,
    optionsSummary,
  };
}

/**
 * Tạo bộ dữ liệu đơn hàng cửa hàng theo mốc thời gian thực (Hôm nay, Hôm qua, Tháng này, Tháng trước)
 * để Admin luôn thống kê được chính xác doanh thu, món mua nhiều, món đặt lại và % khách quay lại.
 */
export function buildSeededStoreOrders(referenceDate = new Date()): Order[] {
  // Đảm bảo các ngày trong "Tháng này" không tràn sang tháng trước nếu hôm nay là mùng 1-3
  const dayOfMonth = referenceDate.getDate();
  const earlierThisMonthOffset = dayOfMonth > 6 ? -5 : 0;
  const midThisMonthOffset = dayOfMonth > 12 ? -10 : earlierThisMonthOffset;

  return [
    // === HÔM NAY ===
    {
      id: '#DAU2041',
      userId: 'cus-02',
      date: formatDateAtOffset(referenceDate, 0, 8, 15),
      status: 'delivered',
      statusLabel: 'Đã giao thành công',
      items: [
        makeOrderItem('ca-phe-pho-mai', 2, 'Size L • Ít đá • Độ ngọt 100%', 45000),
        makeOrderItem('banh-mi-hoa-cuc-tra-xanh', 1, 'Hâm nóng giòn'),
      ],
      subtotal: 132000,
      shippingFee: 15000,
      discount: 0,
      total: 147000,
      paymentMethod: 'Chuyển khoản ngân hàng (Giả lập)',
      recipientName: 'Trần Minh Khôi',
      recipientPhone: '0912345678',
      deliveryAddress: '18 Nguyễn Thị Minh Khai, Đa Kao, Q.1, TP.HCM',
      deliverySpeedNote: 'Ưu tiên · 16 phút',
    },
    {
      id: '#DAU2040',
      userId: 'cus-01',
      date: formatDateAtOffset(referenceDate, 0, 9, 40),
      status: 'delivered',
      statusLabel: 'Đã giao thành công',
      items: [
        makeOrderItem('tra-dao-cam-sa', 3, 'Size M • 50% đường • Jelly đào', 57000),
        makeOrderItem('banh-quy-bo-vani', 2, 'Phần tiêu chuẩn'),
      ],
      subtotal: 227000,
      shippingFee: 0,
      discount: 22000,
      total: 205000,
      paymentMethod: 'Tiền mặt khi nhận hàng',
      recipientName: 'Nguyễn An Yên',
      recipientPhone: '0908123456',
      deliveryAddress: '24 Xuân Thủy, Thảo Điền, TP. Thủ Đức, TP.HCM',
      deliverySpeedNote: 'Nhanh · 24 phút',
    },
    {
      id: '#DAU2039',
      userId: 'cus-03',
      date: formatDateAtOffset(referenceDate, 0, 11, 10),
      status: 'delivered',
      statusLabel: 'Đã giao thành công',
      items: [
        makeOrderItem('matcha-latte-yen-mach', 2, 'Size M • Sữa Oatside • 50% đường', 71000),
        makeOrderItem('banh-mochi-matcha', 1, 'Phần tiêu chuẩn'),
      ],
      subtotal: 180000,
      shippingFee: 0,
      discount: 0,
      total: 180000,
      paymentMethod: 'Chuyển khoản ngân hàng (Giả lập)',
      recipientName: 'Lê Thảo Vy',
      recipientPhone: '0987654321',
      deliveryAddress: '88 Song Hành, An Phú, TP. Thủ Đức, TP.HCM',
      deliverySpeedNote: 'Nhanh · 24 phút',
    },
    {
      id: '#DAU2038',
      userId: 'cus-05',
      date: formatDateAtOffset(referenceDate, 0, 14, 25),
      status: 'processing',
      statusLabel: 'Đang pha chế & Giao hàng',
      items: [
        makeOrderItem('cacao-nong-moc', 1, 'Size L • Ấm nóng 65°C', 65000),
        makeOrderItem('banh-flan-cot-dua', 2, 'Phần tiêu chuẩn'),
      ],
      subtotal: 115000,
      shippingFee: 15000,
      discount: 0,
      total: 130000,
      paymentMethod: 'Tiền mặt khi nhận hàng',
      recipientName: 'Hoàng Mai Chi',
      recipientPhone: '0977889900',
      deliveryAddress: '45 Lê Thánh Tôn, Bến Nghé, Q.1, TP.HCM',
      deliverySpeedNote: 'Nhanh · 24 phút',
    },

    // === HÔM QUA ===
    {
      id: '#DAU2035',
      userId: 'cus-02',
      date: formatDateAtOffset(referenceDate, -1, 8, 50),
      status: 'delivered',
      statusLabel: 'Đã giao thành công',
      items: [
        makeOrderItem('ca-phe-pho-mai', 2, 'Size M • Bình thường', 32000),
        makeOrderItem('ca-phe-cold-brew-cam-thao', 1, 'Size M • Không đường'),
      ],
      subtotal: 122000,
      shippingFee: 15000,
      discount: 0,
      total: 137000,
      paymentMethod: 'Tiền mặt khi nhận hàng',
      recipientName: 'Trần Minh Khôi',
      recipientPhone: '0912345678',
      deliveryAddress: '18 Nguyễn Thị Minh Khai, Đa Kao, Q.1, TP.HCM',
      deliverySpeedNote: 'Nhanh · 24 phút',
    },
    {
      id: '#DAU2034',
      userId: 'cus-07',
      date: formatDateAtOffset(referenceDate, -1, 13, 15),
      status: 'delivered',
      statusLabel: 'Đã giao thành công',
      items: [
        makeOrderItem('tra-dao-cam-sa', 2, 'Size L • Ít đá • Thạch coco', 65000),
        makeOrderItem('tra-dao-hong-van-nam', 1, 'Size M • 50% đường'),
      ],
      subtotal: 189000,
      shippingFee: 0,
      discount: 15000,
      total: 174000,
      paymentMethod: 'Chuyển khoản ngân hàng (Giả lập)',
      recipientName: 'Vũ Ngọc Lan',
      recipientPhone: '0966778899',
      deliveryAddress: '102 Pasteur, Bến Nghé, Q.1, TP.HCM',
      deliverySpeedNote: 'Tiết kiệm · 40 phút',
    },
    {
      id: '#DAU2033',
      userId: 'cus-06',
      date: formatDateAtOffset(referenceDate, -1, 16, 35),
      status: 'delivered',
      statusLabel: 'Đã giao thành công',
      items: [
        makeOrderItem('tra-sen-bach-diep', 1, 'Size M • Nóng ấm'),
        makeOrderItem('banh-bo-thot-not', 2, 'Phần tiêu chuẩn'),
      ],
      subtotal: 126000,
      shippingFee: 15000,
      discount: 0,
      total: 141000,
      paymentMethod: 'Tiền mặt khi nhận hàng',
      recipientName: 'Đỗ Gia Huy',
      recipientPhone: '0945112233',
      deliveryAddress: '15 Trần Não, Bình An, TP. Thủ Đức, TP.HCM',
      deliverySpeedNote: 'Nhanh · 24 phút',
    },
    {
      id: '#DAU2032',
      userId: 'cus-05',
      date: formatDateAtOffset(referenceDate, -1, 19, 20),
      status: 'delivered',
      statusLabel: 'Đã giao thành công',
      items: [
        makeOrderItem('cacao-nong-moc', 2, 'Size M • Đường thốt nốt 30%'),
        makeOrderItem('hat-dieu-rang-cui-que', 1, 'Phần tiêu chuẩn'),
      ],
      subtotal: 161000,
      shippingFee: 0,
      discount: 0,
      total: 161000,
      paymentMethod: 'Chuyển khoản ngân hàng (Giả lập)',
      recipientName: 'Hoàng Mai Chi',
      recipientPhone: '0977889900',
      deliveryAddress: '45 Lê Thánh Tôn, Bến Nghé, Q.1, TP.HCM',
      deliverySpeedNote: 'Nhanh · 24 phút',
    },

    // === CÁC NGÀY TRƯỚC TRONG THÁNG NÀY ===
    {
      id: '#DAU2025',
      userId: 'cus-01',
      date: formatDateAtOffset(referenceDate, earlierThisMonthOffset, 10, 10),
      status: 'delivered',
      statusLabel: 'Đã giao thành công',
      items: [
        makeOrderItem('tra-dao-cam-sa', 2, 'Size M • 50% đường'),
        makeOrderItem('banh-quy-bo-vani', 1, 'Phần tiêu chuẩn'),
      ],
      subtotal: 128000,
      shippingFee: 15000,
      discount: 0,
      total: 143000,
      paymentMethod: 'Tiền mặt khi nhận hàng',
      recipientName: 'Nguyễn An Yên',
      recipientPhone: '0908123456',
      deliveryAddress: '24 Xuân Thủy, Thảo Điền, TP. Thủ Đức, TP.HCM',
      deliverySpeedNote: 'Nhanh · 24 phút',
    },
    {
      id: '#DAU2022',
      userId: 'cus-04',
      date: formatDateAtOffset(referenceDate, earlierThisMonthOffset, 15, 45),
      status: 'delivered',
      statusLabel: 'Đã giao thành công',
      items: [
        makeOrderItem('ca-phe-cold-brew-cam-thao', 2, 'Size M • Không đường'),
        makeOrderItem('ca-phe-pho-mai', 1, 'Size M • Extra phin', 37000),
      ],
      subtotal: 153000,
      shippingFee: 0,
      discount: 15000,
      total: 138000,
      paymentMethod: 'Chuyển khoản ngân hàng (Giả lập)',
      recipientName: 'Phạm Quốc Bảo',
      recipientPhone: '0933445566',
      deliveryAddress: '52 Nguyễn Cơ Thạch, An Lợi Đông, TP. Thủ Đức',
      deliverySpeedNote: 'Ưu tiên · 16 phút',
    },
    {
      id: '#DAU2018',
      userId: 'cus-03',
      date: formatDateAtOffset(referenceDate, midThisMonthOffset, 14, 5),
      status: 'delivered',
      statusLabel: 'Đã giao thành công',
      items: [
        makeOrderItem('matcha-latte-yen-mach', 2, 'Size M • Trân châu thốt nốt', 76000),
        makeOrderItem('set-qua-tang-an-yen', 1, 'Gói giấy dó'),
      ],
      subtotal: 602000,
      shippingFee: 0,
      discount: 45000,
      total: 557000,
      paymentMethod: 'Chuyển khoản ngân hàng (Giả lập)',
      recipientName: 'Lê Thảo Vy',
      recipientPhone: '0987654321',
      deliveryAddress: '88 Song Hành, An Phú, TP. Thủ Đức, TP.HCM',
      deliverySpeedNote: 'Nhanh · 24 phút',
    },

    // === THÁNG TRƯỚC ===
    {
      id: '#DAU1988',
      userId: 'cus-01',
      date: formatDateAtOffset(referenceDate, 0, 9, 15, -1),
      status: 'delivered',
      statusLabel: 'Đã giao thành công',
      items: [
        makeOrderItem('tra-dao-cam-sa', 3, 'Size M • 50% đường'),
        makeOrderItem('banh-flan-cot-dua', 2, 'Phần tiêu chuẩn'),
      ],
      subtotal: 200000,
      shippingFee: 0,
      discount: 20000,
      total: 180000,
      paymentMethod: 'Tiền mặt khi nhận hàng',
      recipientName: 'Nguyễn An Yên',
      recipientPhone: '0908123456',
      deliveryAddress: '24 Xuân Thủy, Thảo Điền, TP. Thủ Đức, TP.HCM',
      deliverySpeedNote: 'Nhanh · 24 phút',
    },
    {
      id: '#DAU1974',
      userId: 'cus-02',
      date: formatDateAtOffset(referenceDate, -4, 8, 30, -1),
      status: 'delivered',
      statusLabel: 'Đã giao thành công',
      items: [
        makeOrderItem('ca-phe-pho-mai', 3, 'Size L • Độ ngọt 100%', 45000),
        makeOrderItem('banh-mi-hoa-cuc-tra-xanh', 2, 'Hâm nóng'),
      ],
      subtotal: 219000,
      shippingFee: 0,
      discount: 15000,
      total: 204000,
      paymentMethod: 'Chuyển khoản ngân hàng (Giả lập)',
      recipientName: 'Trần Minh Khôi',
      recipientPhone: '0912345678',
      deliveryAddress: '18 Nguyễn Thị Minh Khai, Đa Kao, Q.1, TP.HCM',
      deliverySpeedNote: 'Nhanh · 24 phút',
    },
    {
      id: '#DAU1960',
      userId: 'cus-07',
      date: formatDateAtOffset(referenceDate, -7, 15, 20, -1),
      status: 'delivered',
      statusLabel: 'Đã giao thành công',
      items: [
        makeOrderItem('tra-dao-hong-van-nam', 2, 'Size M • 50% đường'),
        makeOrderItem('banh-quy-bo-vani', 2, 'Phần tiêu chuẩn'),
      ],
      subtotal: 174000,
      shippingFee: 0,
      discount: 0,
      total: 174000,
      paymentMethod: 'Tiền mặt khi nhận hàng',
      recipientName: 'Vũ Ngọc Lan',
      recipientPhone: '0966778899',
      deliveryAddress: '102 Pasteur, Bến Nghé, Q.1, TP.HCM',
      deliverySpeedNote: 'Nhanh · 24 phút',
    },
    {
      id: '#DAU1945',
      userId: 'cus-05',
      date: formatDateAtOffset(referenceDate, -10, 17, 50, -1),
      status: 'delivered',
      statusLabel: 'Đã giao thành công',
      items: [
        makeOrderItem('cacao-nong-moc', 2, 'Size M • Ấm nóng'),
        makeOrderItem('matcha-latte-yen-mach', 1, 'Size M • Ít đường'),
      ],
      subtotal: 184000,
      shippingFee: 0,
      discount: 0,
      total: 184000,
      paymentMethod: 'Chuyển khoản ngân hàng (Giả lập)',
      recipientName: 'Hoàng Mai Chi',
      recipientPhone: '0977889900',
      deliveryAddress: '45 Lê Thánh Tôn, Bến Nghé, Q.1, TP.HCM',
      deliverySpeedNote: 'Nhanh · 24 phút',
    },
    {
      id: '#DAU1932',
      userId: 'cus-09',
      date: formatDateAtOffset(referenceDate, -12, 11, 10, -1),
      status: 'cancelled',
      statusLabel: 'Đã hủy',
      items: [makeOrderItem('tra-vai-hoa-hong', 1, 'Size M • 70% đá')],
      subtotal: 58000,
      shippingFee: 15000,
      discount: 0,
      total: 73000,
      paymentMethod: 'Tiền mặt khi nhận hàng',
      recipientName: 'Trần Gia Minh',
      recipientPhone: '0909111222',
      deliveryAddress: '70 Lê Lợi, Bến Thành, Q.1, TP.HCM',
      cancelReason: 'Khách đổi khung giờ giao',
    },
  ];
}

export type AnalyticsPeriodFilter =
  | 'today'
  | 'yesterday'
  | 'this_month'
  | 'last_month'
  | 'custom'
  | 'all';

export function parseOrderDate(dateStr: string): Date | null {
  // Format: "HH:MM - DD/MM/YYYY" hoặc "DD/MM/YYYY"
  const match = dateStr.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (match) {
    const hour = Number(match[1]);
    const min = Number(match[2]);
    const day = Number(match[3]);
    const month = Number(match[4]) - 1;
    const year = Number(match[5]);
    return new Date(year, month, day, hour, min);
  }
  const shortMatch = dateStr.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (shortMatch) {
    return new Date(
      Number(shortMatch[3]),
      Number(shortMatch[2]) - 1,
      Number(shortMatch[1])
    );
  }
  return null;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

export function filterOrdersByPeriod(
  orders: Order[],
  period: AnalyticsPeriodFilter,
  customStart?: string,
  customEnd?: string,
  now = new Date()
): Order[] {
  if (period === 'all') return orders;

  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayStart = startOfDay(yesterday);
  const yesterdayEnd = endOfDay(yesterday);

  const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const thisMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

  return orders.filter((order) => {
    const dt = parseOrderDate(order.date);
    if (!dt) return false;

    if (period === 'today') return dt >= todayStart && dt <= todayEnd;
    if (period === 'yesterday') return dt >= yesterdayStart && dt <= yesterdayEnd;
    if (period === 'this_month') return dt >= thisMonthStart && dt <= thisMonthEnd;
    if (period === 'last_month') return dt >= lastMonthStart && dt <= lastMonthEnd;
    if (period === 'custom') {
      const start = customStart ? startOfDay(new Date(`${customStart}T00:00:00`)) : null;
      const end = customEnd ? endOfDay(new Date(`${customEnd}T00:00:00`)) : null;
      if (start && dt < start) return false;
      if (end && dt > end) return false;
      return true;
    }
    return true;
  });
}

export interface ProductSalesStat {
  productId: string;
  name: string;
  image: string;
  categoryLabel: string;
  subCategory: string;
  quantitySold: number;
  revenue: number;
  orderCount: number;
  /** Tổng số lần món này được khách đặt lại (cộng dồn trên lịch sử từng khách) */
  reorderCount: number;
  /** Số khách hàng duy nhất đã mua món này */
  uniqueCustomerCount: number;
  /** Số khách hàng đã mua lại món này >= 2 lần trong lịch sử */
  repeatBuyerCount: number;
  revenueSharePct: number;
}

export interface RevenueBucket {
  label: string;
  revenue: number;
  orderCount: number;
}

export interface CustomerPurchaseSummary {
  phone: string;
  name: string;
  totalOrders: number;
  validOrders: number;
  totalSpent: number;
  isReturning: boolean;
  reorderedItems: { name: string; count: number }[];
  lastOrderDate: string;
}

export interface AdminAnalyticsResult {
  totalRevenue: number;
  validOrderCount: number;
  cancelledOrderCount: number;
  averageOrderValue: number;
  totalItemsSold: number;
  topProducts: ProductSalesStat[];
  mostPurchasedProduct: ProductSalesStat | null;
  mostReorderedProduct: ProductSalesStat | null;
  returningCustomerRatePct: number;
  returningCustomerCount: number;
  totalActiveCustomersInPeriod: number;
  oneTimeCustomerCount: number;
  repeatTwiceCount: number;
  repeatThreePlusCount: number;
  revenueSeries: RevenueBucket[];
  customerSummaries: Record<string, CustomerPurchaseSummary>;
}

/**
 * Tính toán toàn bộ chỉ số thống kê Admin từ danh sách đơn hàng đã lọc theo bộ lọc thời gian
 * kết hợp lịch sử mua của từng khách hàng trên toàn hệ thống (`allOrders`).
 */
export function computeAdminAnalytics(
  allOrders: Order[],
  filteredOrders: Order[],
  products: Product[],
  period: AnalyticsPeriodFilter,
  categoryFilter: 'all' | Product['category'] = 'all'
): AdminAnalyticsResult {
  const validAllOrders = allOrders.filter((o) => o.status !== 'cancelled');
  const validFiltered = filteredOrders.filter((o) => o.status !== 'cancelled');
  const cancelledFiltered = filteredOrders.filter((o) => o.status === 'cancelled');

  // 1. Xây dựng lịch sử mua từng khách hàng dựa trên tất cả đơn hàng hợp lệ (nhóm theo SĐT chuẩn hóa)
  const customerOrderCountMap: Record<string, number> = {};
  const customerProductHistory: Record<string, Record<string, number>> = {};
  const customerSummaries: Record<string, CustomerPurchaseSummary> = {};

  for (const order of validAllOrders) {
    const phone = normalizePhoneDigits(order.recipientPhone || order.recipientName);
    customerOrderCountMap[phone] = (customerOrderCountMap[phone] || 0) + 1;

    if (!customerProductHistory[phone]) customerProductHistory[phone] = {};
    for (const item of order.items) {
      customerProductHistory[phone][item.productId] =
        (customerProductHistory[phone][item.productId] || 0) + 1;
    }

    if (!customerSummaries[phone]) {
      customerSummaries[phone] = {
        phone,
        name: order.recipientName,
        totalOrders: 0,
        validOrders: 0,
        totalSpent: 0,
        isReturning: false,
        reorderedItems: [],
        lastOrderDate: order.date,
      };
    }
    customerSummaries[phone].validOrders += 1;
    customerSummaries[phone].totalSpent += order.total;
  }

  for (const order of allOrders) {
    const phone = normalizePhoneDigits(order.recipientPhone || order.recipientName);
    if (!customerSummaries[phone]) {
      customerSummaries[phone] = {
        phone,
        name: order.recipientName,
        totalOrders: 0,
        validOrders: 0,
        totalSpent: 0,
        isReturning: false,
        reorderedItems: [],
        lastOrderDate: order.date,
      };
    }
    customerSummaries[phone].totalOrders += 1;
  }

  for (const phone of Object.keys(customerSummaries)) {
    const s = customerSummaries[phone];
    s.isReturning = s.validOrders >= 2;
    const pHist = customerProductHistory[phone] || {};
    s.reorderedItems = Object.entries(pHist)
      .filter(([, count]) => count >= 2)
      .map(([pid, count]) => ({
        name: products.find((p) => p.id === pid)?.name || pid,
        count,
      }))
      .sort((a, b) => b.count - a.count);
  }

  // 2. Tính tổng doanh thu, số món, top sản phẩm & tổng tiền bán được theo từng món trong kỳ lọc
  let totalRevenue = 0;
  let totalItemsSold = 0;
  let validMatchingOrderCount = 0;

  const productStatMap: Record<
    string,
    {
      productId: string;
      name: string;
      image: string;
      categoryLabel: string;
      subCategory: string;
      quantitySold: number;
      revenue: number;
      orderIds: Set<string>;
      customerCountsInPeriod: Record<string, number>;
    }
  > = {};

  for (const order of validFiltered) {
    let orderMatchedCategory = false;
    let orderCategoryRevenue = 0;

    for (const item of order.items) {
      const catalogProduct = products.find((p) => p.id === item.productId);
      const itemCategory = catalogProduct?.category || 'drinks';
      if (categoryFilter !== 'all' && itemCategory !== categoryFilter) {
        continue;
      }

      orderMatchedCategory = true;
      const lineRevenue = item.unitPrice * item.quantity;
      orderCategoryRevenue += lineRevenue;
      totalItemsSold += item.quantity;

      if (!productStatMap[item.productId]) {
        productStatMap[item.productId] = {
          productId: item.productId,
          name: catalogProduct?.name || item.name,
          image: catalogProduct?.image || item.image,
          categoryLabel: catalogProduct?.categoryLabel || 'Thực đơn DAU',
          subCategory: catalogProduct?.subCategory || 'Khác',
          quantitySold: 0,
          revenue: 0,
          orderIds: new Set(),
          customerCountsInPeriod: {},
        };
      }

      const entry = productStatMap[item.productId];
      entry.quantitySold += item.quantity;
      entry.revenue += lineRevenue;
      entry.orderIds.add(order.id);

      const phone = normalizePhoneDigits(order.recipientPhone || order.recipientName);
      entry.customerCountsInPeriod[phone] =
        (entry.customerCountsInPeriod[phone] || 0) + 1;
    }

    if (categoryFilter === 'all') {
      totalRevenue += order.total;
      validMatchingOrderCount += 1;
    } else if (orderMatchedCategory) {
      totalRevenue += orderCategoryRevenue;
      validMatchingOrderCount += 1;
    }
  }

  // Tính số lần đặt lại cho từng món dựa trên lịch sử từng khách hàng
  const totalProductSalesSum = Object.values(productStatMap).reduce(
    (sum, p) => sum + p.revenue,
    0
  );

  const topProducts: ProductSalesStat[] = Object.values(productStatMap)
    .map((entry) => {
      const buyerPhones = Object.keys(entry.customerCountsInPeriod);
      let repeatBuyerCount = 0;
      let reorderCount = 0;

      for (const phone of buyerPhones) {
        const lifetimePurchasesOfProduct =
          customerProductHistory[phone]?.[entry.productId] || 1;
        if (lifetimePurchasesOfProduct >= 2) {
          repeatBuyerCount += 1;
          reorderCount += lifetimePurchasesOfProduct - 1;
        }
      }

      return {
        productId: entry.productId,
        name: entry.name,
        image: entry.image,
        categoryLabel: entry.categoryLabel,
        subCategory: entry.subCategory,
        quantitySold: entry.quantitySold,
        revenue: entry.revenue,
        orderCount: entry.orderIds.size,
        reorderCount,
        uniqueCustomerCount: buyerPhones.length,
        repeatBuyerCount,
        revenueSharePct:
          totalProductSalesSum > 0
            ? Math.round((entry.revenue / totalProductSalesSum) * 1000) / 10
            : 0,
      };
    })
    .sort((a, b) => b.revenue - a.revenue || b.quantitySold - a.quantitySold);

  const mostPurchasedProduct =
    [...topProducts].sort((a, b) => b.quantitySold - a.quantitySold)[0] || null;

  const mostReorderedProduct =
    [...topProducts].sort(
      (a, b) =>
        b.reorderCount - a.reorderCount ||
        b.repeatBuyerCount - a.repeatBuyerCount ||
        b.quantitySold - a.quantitySold
    )[0] || null;

  // 3. Thống kê % khách quay lại mua trong kỳ dựa vào lịch sử mua của từng khách hàng
  const periodCustomerPhones = new Set<string>();
  for (const order of validFiltered) {
    periodCustomerPhones.add(
      normalizePhoneDigits(order.recipientPhone || order.recipientName)
    );
  }

  let returningCustomerCount = 0;
  let oneTimeCustomerCount = 0;
  let repeatTwiceCount = 0;
  let repeatThreePlusCount = 0;

  for (const phone of periodCustomerPhones) {
    const lifetimeCount = customerOrderCountMap[phone] || 1;
    if (lifetimeCount >= 2) {
      returningCustomerCount += 1;
      if (lifetimeCount === 2) repeatTwiceCount += 1;
      else repeatThreePlusCount += 1;
    } else {
      oneTimeCustomerCount += 1;
    }
  }

  const totalActiveCustomersInPeriod = periodCustomerPhones.size;
  const returningCustomerRatePct =
    totalActiveCustomersInPeriod > 0
      ? Math.round((returningCustomerCount / totalActiveCustomersInPeriod) * 1000) /
        10
      : 0;

  // 4. Chuỗi biểu đồ doanh thu theo khung giờ (Hôm nay/Hôm qua) hoặc theo ngày
  let revenueSeries: RevenueBucket[] = [];
  if (period === 'today' || period === 'yesterday') {
    const slots = [
      { label: '07h–10h', minH: 7, maxH: 9 },
      { label: '10h–13h', minH: 10, maxH: 12 },
      { label: '13h–16h', minH: 13, maxH: 15 },
      { label: '16h–19h', minH: 16, maxH: 18 },
      { label: '19h–22h', minH: 19, maxH: 23 },
    ];
    revenueSeries = slots.map((slot) => {
      let rev = 0;
      let cnt = 0;
      for (const order of validFiltered) {
        const dt = parseOrderDate(order.date);
        if (!dt) continue;
        const h = dt.getHours();
        if (h >= slot.minH && h <= slot.maxH) {
          rev += order.total;
          cnt += 1;
        }
      }
      return { label: slot.label, revenue: rev, orderCount: cnt };
    });
  } else {
    const dayMap: Record<string, { sortTime: number; revenue: number; count: number }> =
      {};
    for (const order of validFiltered) {
      const dt = parseOrderDate(order.date);
      if (!dt) continue;
      const pad = (n: number) => String(n).padStart(2, '0');
      const key = `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}`;
      if (!dayMap[key]) {
        dayMap[key] = {
          sortTime: startOfDay(dt).getTime(),
          revenue: 0,
          count: 0,
        };
      }
      dayMap[key].revenue += order.total;
      dayMap[key].count += 1;
    }
    revenueSeries = Object.entries(dayMap)
      .sort((a, b) => a[1].sortTime - b[1].sortTime)
      .map(([label, val]) => ({
        label,
        revenue: val.revenue,
        orderCount: val.count,
      }));
  }

  return {
    totalRevenue,
    validOrderCount: validMatchingOrderCount,
    cancelledOrderCount: cancelledFiltered.length,
    averageOrderValue:
      validMatchingOrderCount > 0
        ? Math.round(totalRevenue / validMatchingOrderCount)
        : 0,
    totalItemsSold,
    topProducts,
    mostPurchasedProduct,
    mostReorderedProduct,
    returningCustomerRatePct,
    returningCustomerCount,
    totalActiveCustomersInPeriod,
    oneTimeCustomerCount,
    repeatTwiceCount,
    repeatThreePlusCount,
    revenueSeries,
    customerSummaries,
  };
}

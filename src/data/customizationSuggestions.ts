import { CartItem, Product } from '../types';

/**
 * ============================================================================
 * FILE CẤU HÌNH TRUNG TÂM: GỢI Ý TÙY CHỌN & MÓN MUA KÈM THEO TỪNG LOẠI SẢN PHẨM
 * ============================================================================
 * Để thêm, sửa hoặc xóa các mục gợi ý (Sữa hạt, Size, Độ ngọt, Độ đá, Topping,
 * Add-on tăng vị và Món mua kèm), bạn chỉ cần chỉnh sửa trực tiếp trong object
 * `SUGGESTION_CONFIG_BY_GROUP` bên dưới.
 */

export type SuggestionGroupKey =
  | 'coffee'
  | 'fruit_tea'
  | 'pure_tea'
  | 'milk_cacao_matcha'
  | 'pastry'
  | 'tea_gift'
  | 'accessory';

export interface SizeOptionRule {
  code: 'M' | 'L' | 'Std';
  label: string;
  surcharge: number;
}

export interface SweetnessOptionRule {
  label: string;
  note?: string;
}

export interface ToppingOptionRule {
  id: string;
  label: string;
  price: number;
  unavailable?: boolean;
}

export interface AddonOptionRule {
  id: string;
  sectionTitle: string;
  label: string;
  price: number;
}

export interface CategorySuggestionConfig {
  groupKey: SuggestionGroupKey;
  groupLabel: string;
  /** Giải thích logic vì sao nhóm món này nhận bộ gợi ý tương ứng */
  rationale: string;
  /** Mục đổi sang sữa hạt (chỉ áp dụng cho Cà phê & Sữa hạt/Matcha-Cacao) */
  milkSwapOption: {
    sectionTitle: string;
    sectionHint: string;
    optionLabel: string;
    price: number;
  } | null;
  /** Các lựa chọn Size món (bỏ trống với Bánh/Quà tặng/Phụ kiện) */
  sizeOptions: SizeOptionRule[];
  /** Tùy chỉnh độ ngọt phù hợp từng dòng (sữa đặc vs đường phèn vs mật ong) */
  sweetnessSection: {
    title: string;
    defaultLabel: string;
    options: SweetnessOptionRule[];
  } | null;
  /** Tùy chỉnh độ đá / nhiệt độ / cách chuẩn bị */
  temperatureSection: {
    title: string;
    defaultLabel: string;
    hotDefaultLabel?: string;
    options: string[];
  } | null;
  /** Tùy chọn miễn phí kèm theo đặc trưng (VD: Trà đá cho Cà phê, Dao nĩa gỗ cho Bánh) */
  freeCompanionCheckbox: {
    title: string;
    hint: string;
    label: string;
    badgeText: string;
  } | null;
  /** Danh sách Topping hợp vị với nhóm món này */
  toppingSectionTitle: string;
  toppingSectionHint: string;
  toppings: ToppingOptionRule[];
  /** Các Add-on đặc trưng riêng của từng dòng (VD: +10ml Phin cho Cà phê, Mật ong cho Trà) */
  signatureAddons: AddonOptionRule[];
  /** Gợi ý placeholder cho ô lưu ý */
  notePlaceholder: string;
  /** Danh sách ID các món mua kèm gợi ý trong Modal & Giỏ hàng */
  pairedProductIds: string[];
  /** Tiêu đề hiển thị ở khu vực gợi ý mua kèm trong Giỏ hàng */
  cartCrossSellEyebrow: string;
  cartCrossSellTitle: string;
}

export const SUGGESTION_CONFIG_BY_GROUP: Record<
  SuggestionGroupKey,
  CategorySuggestionConfig
> = {
  // 1. NHÓM CÀ PHÊ
  coffee: {
    groupKey: 'coffee',
    groupLabel: 'Cà phê',
    rationale:
      'Dòng Cà phê ưu tiên các tùy chỉnh sữa hạt (Oatside), độ ngọt sữa đặc, trà đá miễn phí, thạch cà phê và extra +10ml cà phê phin đậm vị.',
    milkSwapOption: {
      sectionTitle: 'Sữa yến mạch (Oatside)',
      sectionHint: 'Không bắt buộc, tối đa 1',
      optionLabel: 'Đổi sang Sữa yến mạch Oatside',
      price: 3000,
    },
    sizeOptions: [
      { code: 'M', label: 'Size M (Tiêu chuẩn)', surcharge: 0 },
      { code: 'L', label: 'Size L (Lớn)', surcharge: 13000 },
    ],
    sweetnessSection: {
      title: 'Độ ngọt sữa đặc',
      defaultLabel: '100%',
      options: [
        { label: '120%', note: 'Đậm ngọt' },
        { label: '100%', note: 'Chuẩn quán' },
        { label: '50%', note: 'Ít ngọt' },
        { label: '0%', note: 'Không đường / Không sữa đặc' },
      ],
    },
    temperatureSection: {
      title: 'Độ đá',
      defaultLabel: 'Bình thường',
      hotDefaultLabel: 'Nóng ấm (65°C)',
      options: [
        'Nhiều đá',
        'Bình thường',
        'Ít đá',
        'Không đá',
        'Đá riêng',
        'Nóng ấm (65°C)',
      ],
    },
    freeCompanionCheckbox: {
      title: 'Trà đá',
      hint: 'Tùy chọn kèm chuẩn quán cà phê',
      label: 'Kèm 1 ly Trà đá',
      badgeText: 'Miễn phí',
    },
    toppingSectionTitle: 'Thêm topping hợp Cà phê',
    toppingSectionHint: 'Không bắt buộc · Chọn nhiều loại',
    toppings: [
      { id: 'suong-sao', label: 'Sương sáo', price: 7000 },
      { id: 'thach-ca-phe', label: 'Thạch cà phê', price: 7000 },
      { id: 'kem-pho-mai-muoi', label: 'Kem phô mai muối hồng', price: 10000 },
      { id: 'kem-miso', label: 'Kem Miso', price: 10000, unavailable: true },
      {
        id: 'tran-chau-gao-rang',
        label: 'Trân châu gạo rang',
        price: 8000,
        unavailable: true,
      },
    ],
    signatureAddons: [
      {
        id: 'extra-ca-phe-phin',
        sectionTitle: 'Extra Cà phê phin Quốc Dân (+10ml)',
        label: 'Thêm 10ml Cà phê phin Quốc Dân',
        price: 5000,
      },
    ],
    notePlaceholder:
      'Ví dụ: Ít sữa đặc, đánh kem phô mai riêng, không lấy ống hút nhựa...',
    pairedProductIds: [
      'banh-mi-hoa-cuc-tra-xanh',
      'banh-flan-cot-dua',
      'banh-quy-bo-vani',
      'hat-dieu-rang-cui-que',
    ],
    cartCrossSellEyebrow: 'Cặp đôi sáng tỉnh táo cùng Cà phê',
    cartCrossSellTitle: 'Bánh mộc & hạt rang hợp vị Cà phê',
  },

  // 2. NHÓM TRÀ TRÁI CÂY (Không có sữa hạt, không có +10ml cà phê, không trà đá)
  fruit_tea: {
    groupKey: 'fruit_tea',
    groupLabel: 'Trà trái cây',
    rationale:
      'Trà trái cây thanh mát không dùng sữa động vật/sữa hạt hay cà phê, nên hệ thống chỉ gợi ý đường phèn thanh, độ đá, các loại thạch trái cây (Jelly đào, Thạch coco, Hạt chia) và tăng lượng trái cây tươi.',
    milkSwapOption: null,
    sizeOptions: [
      { code: 'M', label: 'Size M (Tiêu chuẩn)', surcharge: 0 },
      { code: 'L', label: 'Size L (Lớn)', surcharge: 10000 },
    ],
    sweetnessSection: {
      title: 'Độ ngọt đường phèn',
      defaultLabel: '50%',
      options: [
        { label: '100%', note: 'Ngọt dịu chuẩn' },
        { label: '70%', note: 'Thanh vừa' },
        { label: '50%', note: 'Ít ngọt (Khuyên dùng)' },
        { label: '30%', note: 'Rất ít ngọt' },
        { label: '0%', note: 'Không thêm đường' },
      ],
    },
    temperatureSection: {
      title: 'Độ đá',
      defaultLabel: 'Bình thường',
      options: ['Nhiều đá', 'Bình thường', 'Ít đá', 'Không đá', 'Đá riêng'],
    },
    freeCompanionCheckbox: null,
    toppingSectionTitle: 'Thêm topping cho Trà trái cây',
    toppingSectionHint: 'Không bắt buộc · Tươi giòn thanh mát',
    toppings: [
      { id: 'jelly-dao', label: 'Jelly đào giòn', price: 7000 },
      { id: 'thach-coco', label: 'Thạch coco', price: 7000 },
      { id: 'dao-mieng-gion', label: 'Thêm lát đào ngâm mật ong', price: 10000 },
      { id: 'hat-chia', label: 'Hạt chia hữu cơ', price: 5000 },
      {
        id: 'tran-chau-trang',
        label: 'Trân châu trắng hoa nhài',
        price: 8000,
      },
      {
        id: 'tran-chau-gao-rang',
        label: 'Trân châu gạo rang',
        price: 8000,
        unavailable: true,
      },
    ],
    signatureAddons: [
      {
        id: 'extra-trai-cay-tuoi',
        sectionTitle: 'Tăng hương trái cây tươi',
        label: 'Gấp đôi tép trái cây tươi & lát cam sả',
        price: 10000,
      },
    ],
    notePlaceholder:
      'Ví dụ: Để đào miếng riêng, ít đá vừa uống, không lấy ống hút nhựa...',
    pairedProductIds: [
      'banh-quy-bo-vani',
      'banh-flan-cot-dua',
      'macaron-tra-moc',
      'banh-bong-lan-tra-xanh',
    ],
    cartCrossSellEyebrow: 'Cân bằng vị chua thanh của Trà trái cây',
    cartCrossSellTitle: 'Bánh ngọt nhẹ gợi ý cùng Trà trái cây',
  },

  // 3. NHÓM TRÀ NGUYÊN BẢN & THẢO MỘC
  pure_tea: {
    groupKey: 'pure_tea',
    groupLabel: 'Trà nguyên bản & Thảo mộc',
    rationale:
      'Trà cổ thụ & thảo mộc giữ trọn hương lá trà nguyên thủy, vì vậy ưu tiên mức 0% đường, tùy chọn nhiệt độ nóng ấm/ủ lạnh và phối kèm mật ong rừng hoặc táo đỏ kỷ tử thay vì topping kem béo.',
    milkSwapOption: null,
    sizeOptions: [
      { code: 'M', label: 'Size M (Tiêu chuẩn)', surcharge: 0 },
      { code: 'L', label: 'Size L (Lớn)', surcharge: 8000 },
    ],
    sweetnessSection: {
      title: 'Độ ngọt tự nhiên',
      defaultLabel: '0%',
      options: [
        { label: '0%', note: 'Nguyên bản không đường (Khuyên dùng)' },
        { label: '30%', note: 'Mật ong hoa nhẹ' },
        { label: '50%', note: 'Đường phèn thanh' },
      ],
    },
    temperatureSection: {
      title: 'Nhiệt độ thưởng thức',
      defaultLabel: 'Nóng ấm (65°C)',
      hotDefaultLabel: 'Nóng ấm (65°C)',
      options: [
        'Nóng ấm (65°C)',
        'Ủ lạnh - Không đá',
        'Ủ lạnh - Ít đá (30%)',
        'Ủ lạnh - Bình thường (50% đá)',
      ],
    },
    freeCompanionCheckbox: null,
    toppingSectionTitle: 'Phối hương thảo mộc (Tùy chọn)',
    toppingSectionHint: 'Giữ trọn vị thanh tao của trà lá',
    toppings: [
      { id: 'tao-do-ky-tu', label: 'Táo đỏ & Kỷ tử đỏ', price: 8000 },
      { id: 'hat-chia', label: 'Hạt chia hữu cơ', price: 5000 },
      {
        id: 'tran-chau-trang',
        label: 'Trân châu trắng hoa nhài',
        price: 8000,
      },
    ],
    signatureAddons: [
      {
        id: 'extra-mat-ong-rung',
        sectionTitle: 'Thêm Mật ong rừng Tây Nguyên',
        label: 'Thêm 10ml Mật ong hoa rừng nguyên chất',
        price: 6000,
      },
    ],
    notePlaceholder:
      'Ví dụ: Hãm nước ấm vừa 65°C, tách riêng túi thảo mộc hoặc mật ong...',
    pairedProductIds: [
      'banh-bo-thot-not',
      'hat-dieu-rang-cui-que',
      'macaron-tra-moc',
      'banh-chuoi-nuong-cot-dua',
    ],
    cartCrossSellEyebrow: 'Thức quà mộc mạc dùng cùng Trà nguyên bản',
    cartCrossSellTitle: 'Bánh truyền thống & hạt rang hợp vị Trà',
  },

  // 4. NHÓM SỮA HẠT, CACAO & MATCHA
  milk_cacao_matcha: {
    groupKey: 'milk_cacao_matcha',
    groupLabel: 'Sữa hạt, Cacao & Matcha',
    rationale:
      'Các món nền sữa hạt, Matcha Uji và Cacao Đắk Lắk phù hợp đổi sữa thực vật (Oatside), điều chỉnh đường thốt nốt, chọn nóng/đá và thêm trân châu thốt nốt, sương sáo hoặc extra bột Matcha/Cacao nguyên chất.',
    milkSwapOption: {
      sectionTitle: 'Tùy chọn Sữa thực vật (Oatside)',
      sectionHint: 'Thuần chay, bùi béo tự nhiên',
      optionLabel: 'Tăng cường / Đổi sang Sữa yến mạch Oatside',
      price: 3000,
    },
    sizeOptions: [
      { code: 'M', label: 'Size M (Tiêu chuẩn)', surcharge: 0 },
      { code: 'L', label: 'Size L (Lớn)', surcharge: 10000 },
    ],
    sweetnessSection: {
      title: 'Độ ngọt đường thốt nốt',
      defaultLabel: '50%',
      options: [
        { label: '100%', note: 'Vừa vị' },
        { label: '50%', note: 'Ít ngọt thanh (Khuyên dùng)' },
        { label: '30%', note: 'Đậm vị nguyên bản' },
        { label: '0%', note: 'Không đường' },
      ],
    },
    temperatureSection: {
      title: 'Nhiệt độ & Độ đá',
      defaultLabel: 'Bình thường (50% đá)',
      hotDefaultLabel: 'Ấm nóng (65°C)',
      options: [
        'Ấm nóng (65°C)',
        'Ít đá (30%)',
        'Bình thường (50% đá)',
        'Đá riêng',
      ],
    },
    freeCompanionCheckbox: null,
    toppingSectionTitle: 'Thêm topping hợp Sữa hạt & Matcha/Cacao',
    toppingSectionHint: 'Không bắt buộc · Bùi dẻo thanh nhẹ',
    toppings: [
      {
        id: 'tran-chau-thot-not',
        label: 'Trân châu đường thốt nốt',
        price: 8000,
      },
      { id: 'suong-sao', label: 'Sương sáo', price: 7000 },
      { id: 'thach-coco', label: 'Thạch coco', price: 7000 },
      { id: 'kem-pho-mai-muoi', label: 'Kem phô mai muối hồng', price: 10000 },
      { id: 'kem-miso', label: 'Kem Miso', price: 10000, unavailable: true },
    ],
    signatureAddons: [
      {
        id: 'extra-matcha-cacao',
        sectionTitle: 'Tăng độ đậm Matcha / Cacao',
        label: 'Extra +5g Bột Matcha Uji / Cacao nguyên chất',
        price: 10000,
      },
    ],
    notePlaceholder:
      'Ví dụ: Đánh bọt mịn, ít đá hoặc giữ nhiệt độ ấm vừa cho bé/người lớn tuổi...',
    pairedProductIds: [
      'banh-mochi-matcha',
      'banh-tiramisu-matcha',
      'banh-chuoi-nuong-cot-dua',
      'banh-quy-bo-vani',
    ],
    cartCrossSellEyebrow: 'Hòa quyện cùng Sữa hạt, Cacao & Matcha',
    cartCrossSellTitle: 'Bánh mềm dịu hợp gu Matcha & Cacao',
  },

  // 5. NHÓM BÁNH NGỌT THỦ CÔNG
  pastry: {
    groupKey: 'pastry',
    groupLabel: 'Bánh ngọt thủ công',
    rationale:
      'Bánh ngọt không có Size/Đá/Đường của đồ uống; thay vào đó hệ thống gợi ý cách chuẩn bị bánh (hâm nóng giòn/cắt sẵn), sốt chấm ăn kèm, bộ dao nĩa gỗ và gợi ý đồ uống giải ngấy.',
    milkSwapOption: null,
    sizeOptions: [],
    sweetnessSection: null,
    temperatureSection: {
      title: 'Chuẩn bị bánh trước khi giao',
      defaultLabel: 'Để nhiệt độ phòng (Chuẩn vị)',
      options: [
        'Để nhiệt độ phòng (Chuẩn vị)',
        'Hâm nóng giòn trước khi giao',
        'Cắt sẵn thành miếng vừa ăn',
      ],
    },
    freeCompanionCheckbox: {
      title: 'Dụng cụ ăn kèm',
      hint: 'Tùy chọn thân thiện môi trường',
      label: 'Kèm bộ dao nĩa gỗ & giấy ăn',
      badgeText: 'Miễn phí',
    },
    toppingSectionTitle: 'Sốt chấm & Đóng gói thêm',
    toppingSectionHint: 'Không bắt buộc',
    toppings: [
      { id: 'sot-matcha', label: 'Hũ sốt kem Matcha Uji (30ml)', price: 8000 },
      {
        id: 'sot-cot-dua',
        label: 'Hũ nước cốt dừa lá dứa (30ml)',
        price: 6000,
      },
      { id: 'hop-qua-no', label: 'Đóng hộp quà thắt nơ ruy-băng', price: 5000 },
    ],
    signatureAddons: [],
    notePlaceholder:
      'Ví dụ: Viết lời chúc lên hộp bánh, để sốt riêng, giao giờ nghỉ trưa...',
    pairedProductIds: [
      'tra-dao-cam-sa',
      'tra-sen-bach-diep',
      'matcha-latte-yen-mach',
      'ca-phe-pho-mai',
    ],
    cartCrossSellEyebrow: 'Đừng quên đồ uống cân bằng vị bánh ngọt',
    cartCrossSellTitle: 'Thức uống thanh mát gợi ý kèm Bánh',
  },

  // 6. NHÓM TRÀ KHÔ & QUÀ TẶNG
  tea_gift: {
    groupKey: 'tea_gift',
    groupLabel: 'Trà khô & Quà tặng',
    rationale:
      'Trà lá khô & hộp quà ưu tiên tùy chọn gói giấy dó, chia túi lọc tiện pha tại văn phòng và gợi ý mua kèm ấm/tách gốm Bát Tràng.',
    milkSwapOption: null,
    sizeOptions: [],
    sweetnessSection: null,
    temperatureSection: {
      title: 'Quy cách đóng gói quà tặng',
      defaultLabel: 'Gói giấy dó DAU tối giản (Chuẩn)',
      options: [
        'Gói giấy dó DAU tối giản (Chuẩn)',
        'Đóng gói riêng từng hộp kèm túi giấy',
      ],
    },
    freeCompanionCheckbox: {
      title: 'Thiệp tay An Yên',
      hint: 'Quà tặng kèm miễn phí từ DAU',
      label: 'Kèm thiệp chúc viết tay (nhập lời chúc ở ô lưu ý)',
      badgeText: 'Miễn phí',
    },
    toppingSectionTitle: 'Dịch vụ chuẩn bị trà & Hộp quà',
    toppingSectionHint: 'Không bắt buộc',
    toppings: [
      {
        id: 'chia-tui-loc',
        label: 'Chia sẵn thành 15 túi lọc tam giác tiện lợi',
        price: 10000,
      },
      {
        id: 'hop-qua-cung',
        label: 'Nâng cấp hộp quà cứng cao cấp & túi vải',
        price: 25000,
      },
    ],
    signatureAddons: [],
    notePlaceholder:
      'Ví dụ: Nội dung lời chúc cần viết lên thiệp tay, xuất hóa đơn công ty...',
    pairedProductIds: [
      'am-tra-gom-moc',
      'tach-gom-men-ngoc-doi',
      'banh-quy-bo-vani',
      'ly-giu-nhiet-dau',
    ],
    cartCrossSellEyebrow: 'Trọn bộ thưởng trà tại gia & quà biếu tinh tế',
    cartCrossSellTitle: 'Trà cụ gốm Bát Tràng & Bánh dùng kèm',
  },

  // 7. NHÓM PHỤ KIỆN
  accessory: {
    groupKey: 'accessory',
    groupLabel: 'Phụ kiện sống xanh',
    rationale:
      'Phụ kiện gốm & đồ dùng tái sử dụng không có tùy chọn pha chế, tập trung vào bọc chống sốc an toàn, thiệp tặng và gợi ý trà lá khô đi kèm.',
    milkSwapOption: null,
    sizeOptions: [],
    sweetnessSection: null,
    temperatureSection: null,
    freeCompanionCheckbox: {
      title: 'Đóng gói an toàn',
      hint: 'Bảo vệ đồ gốm / bình giữ nhiệt',
      label: 'Bọc giấy tổ ong chống sốc thân thiện môi trường',
      badgeText: 'Miễn phí',
    },
    toppingSectionTitle: 'Cá nhân hóa quà tặng',
    toppingSectionHint: 'Không bắt buộc',
    toppings: [
      {
        id: 'khac-ten-the-go',
        label: 'Thẻ gỗ khắc tên / lời nhắn cá nhân',
        price: 15000,
      },
    ],
    signatureAddons: [],
    notePlaceholder:
      'Ví dụ: Tên cần khắc lên thẻ gỗ, giao hàng ngoài giờ hành chính...',
    pairedProductIds: [
      'hop-tra-non-tom',
      'hop-tra-sen-thuong-hang',
      'set-qua-tang-song-cham',
      'tra-dao-cam-sa',
    ],
    cartCrossSellEyebrow: 'Kết hợp cùng trà lá nguyên bản của DAU',
    cartCrossSellTitle: 'Trà thượng hạng gợi ý dùng với Trà cụ',
  },
};

/**
 * Hàm phân loại tự động 1 sản phẩm bất kỳ vào đúng nhóm cấu hình gợi ý.
 * Thứ tự kiểm tra ưu tiên từ danh mục lớn (Bánh, Quà tặng, Phụ kiện)
 * sau đó phân tách chi tiết từng dòng Đồ uống (Cà phê / Trà trái cây / Sữa hạt & Matcha-Cacao / Trà nguyên bản).
 */
export function resolveProductSuggestionGroup(
  product: Product
): SuggestionGroupKey {
  if (product.category === 'pastries') return 'pastry';
  if (product.category === 'tea-gifts') return 'tea_gift';
  if (product.category === 'accessories') return 'accessory';

  const groups = [
    product.subCategory || '',
    ...(product.subCategories || []),
  ].map((g) => g.toLowerCase());
  const lowerName = product.name.toLowerCase();

  if (groups.includes('cà phê') || lowerName.includes('cà phê')) {
    return 'coffee';
  }
  if (groups.includes('trà trái cây')) {
    return 'fruit_tea';
  }
  if (
    groups.includes('cacao & matcha') ||
    groups.includes('sữa hạt') ||
    lowerName.includes('matcha') ||
    lowerName.includes('cacao') ||
    lowerName.includes('trà sữa') ||
    lowerName.includes('sữa')
  ) {
    return 'milk_cacao_matcha';
  }
  return 'pure_tea';
}

/**
 * Lấy toàn bộ cấu hình gợi ý cho 1 sản phẩm cụ thể
 */
export function getCustomizationConfigForProduct(
  product: Product
): CategorySuggestionConfig {
  const key = resolveProductSuggestionGroup(product);
  return SUGGESTION_CONFIG_BY_GROUP[key];
}

/**
 * Gợi ý danh sách món mua kèm thông minh cho Giỏ hàng (`CartPage`)
 * dựa trên món mới thêm / món chính đang có trong giỏ hàng.
 */
export function getCartCrossSellByConfig(
  cart: CartItem[],
  allProducts: Product[],
  limit = 4
): {
  config: CategorySuggestionConfig;
  anchorProduct: Product | null;
  suggestions: Product[];
} {
  const inCartIds = new Set(cart.map((c) => c.productId));
  const anchorCartItem = cart[cart.length - 1];
  const anchorProduct = anchorCartItem
    ? allProducts.find((p) => p.id === anchorCartItem.productId) || null
    : null;

  const activeConfig = anchorProduct
    ? getCustomizationConfigForProduct(anchorProduct)
    : SUGGESTION_CONFIG_BY_GROUP.fruit_tea;

  // Thu thập danh sách ID gợi ý theo thứ tự ưu tiên từ món mới nhất trong giỏ trở về trước
  const prioritizedIds: string[] = [];
  for (let i = cart.length - 1; i >= 0; i--) {
    const p = allProducts.find((item) => item.id === cart[i].productId);
    if (!p) continue;
    const cfg = getCustomizationConfigForProduct(p);
    for (const pid of cfg.pairedProductIds) {
      if (!inCartIds.has(pid) && !prioritizedIds.includes(pid)) {
        prioritizedIds.push(pid);
      }
    }
  }

  // Nếu giỏ hàng trống hoặc chưa đủ số lượng thẻ hiển thị, bổ sung theo cấu hình mặc định
  for (const pid of activeConfig.pairedProductIds) {
    if (!inCartIds.has(pid) && !prioritizedIds.includes(pid)) {
      prioritizedIds.push(pid);
    }
  }

  const matched = prioritizedIds
    .map((id) => allProducts.find((p) => p.id === id))
    .filter((p): p is Product => Boolean(p));

  if (matched.length < limit) {
    for (const candidate of allProducts) {
      if (
        !inCartIds.has(candidate.id) &&
        !matched.some((m) => m.id === candidate.id)
      ) {
        matched.push(candidate);
      }
      if (matched.length >= limit) break;
    }
  }

  return {
    config: activeConfig,
    anchorProduct,
    suggestions: matched.slice(0, limit),
  };
}

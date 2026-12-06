import React, { useState, useMemo } from 'react';
import { Address, Order, Product, UserProfile } from '../types';
import { formatVnd, PRODUCTS } from '../data/dauData';
import { SafeImage } from './SafeImage';

/* ============================================================================
 * 1. SEARCH MODAL
 * ============================================================================ */
interface SearchModalProps {
  open: boolean;
  products?: Product[];
  onClose: () => void;
  onSelectProduct: (productId: string) => void;
}

function normalizeVietnamese(str: string) {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export const SearchModal: React.FC<SearchModalProps> = ({
  open,
  products,
  onClose,
  onSelectProduct,
}) => {
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const source = (products || PRODUCTS).filter((p) => !p.isOutOfStock);
    const q = normalizeVietnamese(query.trim());
    if (!q) return source.slice(0, 6);
    return source.filter((p) => {
      const target = normalizeVietnamese(
        `${p.name} ${p.shortDesc} ${p.categoryLabel} ${p.tags.join(' ')}`
      );
      return target.includes(q);
    });
  }, [products, query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-on-surface/45 backdrop-blur-sm flex items-start justify-center p-4 pt-16 sm:pt-24">
      <div className="w-full max-w-2xl bg-surface-container-lowest rounded-3xl shadow-zen-lg overflow-hidden border border-outline-variant/30 animate-slide-in-up">
        <div className="p-4 sm:p-5 border-b border-outline-variant/25 flex items-center gap-3">
          <span className="material-symbols-outlined text-primary text-[22px]">search</span>
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm trà đào cam sả, matcha, bánh quy, ấm gốm..."
            className="flex-1 bg-transparent text-sm sm:text-base text-on-surface placeholder:text-outline focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs font-semibold text-on-surface-variant hover:text-primary cursor-pointer"
            >
              Xóa
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center text-on-surface-variant cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant px-2 mb-2">
            {query.trim() ? `Kết quả (${results.length})` : 'Gợi ý phổ biến tại DAU'}
          </p>
          {results.length === 0 ? (
            <div className="py-10 text-center text-sm text-on-surface-variant">
              Không tìm thấy món phù hợp với &ldquo;{query}&rdquo;. Hãy thử từ khóa khác như
              &ldquo;trà đào&rdquo;, &ldquo;matcha&rdquo; hoặc &ldquo;bánh&rdquo;.
            </div>
          ) : (
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectProduct(item.id);
                  onClose();
                }}
                className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-surface-container-low transition-colors text-left cursor-pointer"
              >
                <div className="w-14 h-14 rounded-2xl overflow-hidden bg-surface-container shrink-0">
                  <SafeImage
                    src={item.image}
                    alt={item.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-semibold text-sm text-on-surface truncate">{item.name}</h4>
                  <p className="text-xs text-on-surface-variant truncate">{item.shortDesc}</p>
                </div>
                <span className="text-sm font-bold text-primary tabular-nums shrink-0">
                  {formatVnd(item.basePrice)}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. AUTH / MEMBER SWITCHER MODAL
 * ============================================================================ */
interface AuthModalProps {
  open: boolean;
  user: UserProfile;
  onClose: () => void;
  onToggleSignIn: (signedIn: boolean, customName?: string, customEmail?: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  user,
  onClose,
  onToggleSignIn,
}) => {
  const [nameInput, setNameInput] = useState(user.name);
  const [emailInput, setEmailInput] = useState(user.email);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-surface-container-lowest rounded-3xl shadow-zen-lg p-6 sm:p-7 border border-outline-variant/30 animate-slide-in-up">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-full bg-secondary-container text-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">eco</span>
            </span>
            <h3 className="text-lg font-bold text-on-surface">
              {user.isSignedIn ? 'Chế độ thành viên DAU Club' : 'Đăng nhập DAU Club'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {user.isSignedIn ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-surface-container-low flex items-center gap-3.5">
              <SafeImage
                src={user.avatar}
                alt={user.name}
                className="w-12 h-12 rounded-full object-cover border border-primary/25"
              />
              <div>
                <p className="font-bold text-sm text-on-surface">{user.name}</p>
                <p className="text-xs text-primary font-medium">{user.tier}</p>
              </div>
            </div>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              Bạn đang trải nghiệm DAU với tư cách thành viên thân thiết (có lịch sử mua hàng,
              350 điểm DAU và hồ sơ vị giác AI). Bạn có thể chuyển sang chế độ Khách vãng lai
              để xem giao diện đăng nhập.
            </p>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  onToggleSignIn(false);
                  onClose();
                }}
                className="flex-1 py-2.5 rounded-full border border-outline-variant text-sm font-semibold text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
              >
                Chuyển sang Khách
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 rounded-full bg-primary text-on-primary text-sm font-semibold hover:bg-on-primary-container transition-colors cursor-pointer"
              >
                Tiếp tục với An Yên
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onToggleSignIn(true, nameInput.trim() || 'Nguyễn An Yên', emailInput.trim() || 'anyen.zen@gmail.com');
              onClose();
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Họ và tên
              </label>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="w-full px-4 py-2.5 rounded-2xl border border-outline-variant/50 bg-surface-container-low/50 text-sm focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Email thành viên
              </label>
              <input
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="w-full px-4 py-2.5 rounded-2xl border border-outline-variant/50 bg-surface-container-low/50 text-sm focus:outline-none focus:border-primary"
              />
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-full bg-primary text-on-primary font-semibold text-sm hover:bg-on-primary-container transition-colors cursor-pointer"
            >
              Đăng nhập &amp; Mở khóa Gu Thưởng Thức
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. ORDER DETAIL MODAL (code_fe8d8e1e.html)
 * ============================================================================ */
interface OrderDetailModalProps {
  order: Order | null;
  disableOrdering?: boolean;
  onClose: () => void;
  onReorder: (order: Order) => void;
  onDownloadReceipt: (order: Order) => void;
}

export const OrderDetailModal: React.FC<OrderDetailModalProps> = ({
  order,
  disableOrdering = false,
  onClose,
  onReorder,
  onDownloadReceipt,
}) => {
  if (!order) return null;

  const isDelivered = order.status === 'delivered';
  const isCancelled = order.status === 'cancelled';

  return (
    <div className="fixed inset-0 z-50 bg-on-surface/55 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-surface-container-lowest rounded-3xl shadow-zen-lg border border-outline-variant/30 animate-slide-in-up">
        {/* Header */}
        <div className="sticky top-0 bg-surface-container-lowest/95 backdrop-blur-md px-6 py-5 border-b border-outline-variant/25 flex items-center justify-between gap-4 z-10">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-lg sm:text-xl font-bold text-on-surface">
                Chi tiết đơn hàng {order.id}
              </h3>
              <span
                className={`px-3 py-1 rounded-full text-xs font-semibold ${
                  isDelivered
                    ? 'bg-secondary-container text-primary'
                    : isCancelled
                    ? 'bg-error-container text-on-error-container'
                    : 'bg-primary-fixed text-on-primary-container'
                }`}
              >
                {order.statusLabel}
              </span>
            </div>
            <p className="text-xs text-on-surface-variant mt-1">
              Đặt lúc {order.date} • Thanh toán qua {order.paymentMethod}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-surface-container-low hover:bg-surface-container flex items-center justify-center text-on-surface-variant cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Recipient & Delivery Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-surface-container-low/70 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                <span className="material-symbols-outlined text-[16px]">location_on</span>
                <span>Thông tin người nhận</span>
              </div>
              <p className="text-sm font-bold text-on-surface">
                {order.recipientName} • {order.recipientPhone}
              </p>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                {order.deliveryAddress}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-surface-container-low/70 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                <span className="material-symbols-outlined text-[16px]">local_shipping</span>
                <span>Vận chuyển &amp; Trạng thái</span>
              </div>
              <p className="text-sm font-bold text-on-surface">
                {order.deliverySpeedNote || order.statusLabel}
              </p>
              {order.cancelReason ? (
                <p className="text-xs text-error leading-relaxed">Lý do: {order.cancelReason}</p>
              ) : (
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Đóng gói giữ lạnh bằng túi giấy kraft phân hủy sinh học DAU.
                </p>
              )}
            </div>
          </div>

          {/* Itemized list */}
          <div>
            <h4 className="text-sm font-bold text-on-surface mb-3">
              Danh sách món đã đặt ({order.items.reduce((s, i) => s + i.quantity, 0)} phần)
            </h4>
            <div className="divide-y divide-outline-variant/25 border border-outline-variant/25 rounded-2xl overflow-hidden">
              {order.items.map((item, idx) => (
                <div key={idx} className="p-3.5 flex items-center gap-3.5 bg-surface-container-lowest">
                  <div className="w-14 h-14 rounded-2xl overflow-hidden bg-surface-container shrink-0">
                    <SafeImage
                      src={item.image}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-on-surface truncate">{item.name}</p>
                    <p className="text-xs text-on-surface-variant mt-0.5">{item.optionsSummary}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs text-on-surface-variant">x{item.quantity}</p>
                    <p className="text-sm font-bold text-on-surface tabular-nums">
                      {formatVnd(item.unitPrice * item.quantity)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Totals */}
          <div className="p-4 rounded-2xl bg-surface-container-low/60 space-y-2 text-sm">
            <div className="flex justify-between text-on-surface-variant">
              <span>Tạm tính</span>
              <span className="tabular-nums">{formatVnd(order.subtotal)}</span>
            </div>
            <div className="flex justify-between text-on-surface-variant">
              <span>Phí giao hàng Xanh</span>
              <span className="tabular-nums text-primary font-medium">
                {order.shippingFee === 0 ? 'Miễn phí' : formatVnd(order.shippingFee)}
              </span>
            </div>
            {order.discount > 0 && (
              <div className="flex justify-between text-primary">
                <span>Ưu đãi DAU Club</span>
                <span className="tabular-nums">-{formatVnd(order.discount)}</span>
              </div>
            )}
            <div className="pt-2 border-t border-outline-variant/30 flex justify-between items-center text-base font-bold text-on-surface">
              <span>Tổng thanh toán</span>
              <span className="text-primary text-lg tabular-nums">{formatVnd(order.total)}</span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              onClick={() => onDownloadReceipt(order)}
              className="flex-1 py-3 px-4 rounded-full border border-outline-variant text-sm font-semibold text-on-surface hover:bg-surface-container-low transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">receipt</span>
              <span>Tải hóa đơn VAT điện tử</span>
            </button>
            {!disableOrdering && (
              <button
                type="button"
                onClick={() => {
                  onReorder(order);
                  onClose();
                }}
                className="flex-1 py-3 px-4 rounded-full bg-primary text-on-primary text-sm font-semibold hover:bg-on-primary-container transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">replay</span>
                <span>Mua lại đơn này</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. ADDRESS ADD / EDIT MODAL (code_f3b177da.html)
 * ============================================================================ */
interface AddressModalProps {
  open: boolean;
  editingAddress: Address | null;
  onClose: () => void;
  onSave: (addr: Omit<Address, 'id'>, existingId?: string) => void;
}

export const AddressModal: React.FC<AddressModalProps> = ({
  open,
  editingAddress,
  onClose,
  onSave,
}) => {
  const [label, setLabel] = useState(editingAddress?.label || '');
  const [icon, setIcon] = useState<'home' | 'work' | 'location_on'>(
    editingAddress?.icon || 'home'
  );
  const [recipientName, setRecipientName] = useState(
    editingAddress?.recipientName || 'Nguyễn An Yên'
  );
  const [phone, setPhone] = useState(editingAddress?.phone || '0908 123 456');
  const [street, setStreet] = useState(editingAddress?.street || '');
  const [wardDistrictCity, setWardDistrictCity] = useState(
    editingAddress?.wardDistrictCity || 'Phường Thảo Điền, Thành phố Thủ Đức, TP.HCM'
  );
  const [note, setNote] = useState(editingAddress?.note || '');
  const [isDefault, setIsDefault] = useState(editingAddress?.isDefault || false);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !street.trim() || !recipientName.trim()) return;
    onSave(
      {
        label: label.trim(),
        icon,
        recipientName: recipientName.trim(),
        phone: phone.trim(),
        street: street.trim(),
        wardDistrictCity: wardDistrictCity.trim(),
        note: note.trim(),
        isDefault,
      },
      editingAddress?.id
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-surface-container-lowest rounded-3xl shadow-zen-lg border border-outline-variant/30 p-6 sm:p-7 animate-slide-in-up">
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-lg font-bold text-on-surface">
            {editingAddress ? 'Chỉnh sửa địa chỉ' : 'Thêm địa chỉ nhận hàng mới'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Tên gợi nhớ địa chỉ *
            </label>
            <input
              required
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ví dụ: Nhà riêng, Văn phòng, Studio..."
              className="w-full px-4 py-2.5 rounded-2xl border border-outline-variant/50 bg-surface-container-low/40 text-sm focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Loại địa điểm
            </label>
            <div className="flex gap-2">
              {[
                { id: 'home', label: 'Nhà riêng', icon: 'home' },
                { id: 'work', label: 'Văn phòng', icon: 'work' },
                { id: 'location_on', label: 'Khác', icon: 'location_on' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIcon(opt.id as 'home' | 'work' | 'location_on')}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                    icon === opt.id
                      ? 'bg-secondary-container border-primary text-primary'
                      : 'border-outline-variant/40 text-on-surface-variant'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">{opt.icon}</span>
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Người nhận *
              </label>
              <input
                required
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-2xl border border-outline-variant/50 bg-surface-container-low/40 text-sm focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Số điện thoại *
              </label>
              <input
                required
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-4 py-2.5 rounded-2xl border border-outline-variant/50 bg-surface-container-low/40 text-sm focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Số nhà, tên đường *
            </label>
            <input
              required
              type="text"
              value={street}
              onChange={(e) => setStreet(e.target.value)}
              placeholder="Số 24, Đường Xuân Thủy"
              className="w-full px-4 py-2.5 rounded-2xl border border-outline-variant/50 bg-surface-container-low/40 text-sm focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Phường/Xã, Quận/Huyện, Tỉnh/Thành phố *
            </label>
            <input
              required
              type="text"
              value={wardDistrictCity}
              onChange={(e) => setWardDistrictCity(e.target.value)}
              className="w-full px-4 py-2.5 rounded-2xl border border-outline-variant/50 bg-surface-container-low/40 text-sm focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Ghi chú cho người giao hàng
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: Giao tại sảnh lễ tân, gọi trước 5 phút..."
              className="w-full px-4 py-2.5 rounded-2xl border border-outline-variant/50 bg-surface-container-low/40 text-sm focus:outline-none focus:border-primary resize-none"
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm text-on-surface cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="w-4 h-4 accent-primary rounded"
            />
            <span>Đặt làm địa chỉ giao hàng mặc định</span>
          </label>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-full border border-outline-variant text-sm font-semibold text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-full bg-primary text-on-primary text-sm font-semibold hover:bg-on-primary-container transition-colors cursor-pointer"
            >
              Lưu địa chỉ
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. PASSWORD CHANGE MODAL (code_aa71c7a3.html)
 * ============================================================================ */
interface PasswordModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const PasswordModal: React.FC<PasswordModalProps> = ({
  open,
  onClose,
  onSuccess,
}) => {
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [err, setErr] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass.length < 6) {
      setErr('Mật khẩu mới cần ít nhất 6 ký tự.');
      return;
    }
    if (newPass !== confirmPass) {
      setErr('Mật khẩu xác nhận chưa trùng khớp.');
      return;
    }
    setErr('');
    setOldPass('');
    setNewPass('');
    setConfirmPass('');
    onSuccess();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-surface-container-lowest rounded-3xl shadow-zen-lg border border-outline-variant/30 p-6 sm:p-7 animate-slide-in-up">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-on-surface">Đổi mật khẩu tài khoản</h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Mật khẩu hiện tại
            </label>
            <input
              required
              type="password"
              value={oldPass}
              onChange={(e) => setOldPass(e.target.value)}
              className="w-full px-4 py-2.5 rounded-2xl border border-outline-variant/50 bg-surface-container-low/40 text-sm focus:outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Mật khẩu mới (tối thiểu 6 ký tự)
            </label>
            <input
              required
              type="password"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              className="w-full px-4 py-2.5 rounded-2xl border border-outline-variant/50 bg-surface-container-low/40 text-sm focus:outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Nhập lại mật khẩu mới
            </label>
            <input
              required
              type="password"
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              className="w-full px-4 py-2.5 rounded-2xl border border-outline-variant/50 bg-surface-container-low/40 text-sm focus:outline-none focus:border-primary"
            />
          </div>

          {err && <p className="text-xs text-error font-medium">{err}</p>}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-full border border-outline-variant text-sm font-semibold text-on-surface hover:bg-surface-container cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-full bg-primary text-on-primary text-sm font-semibold hover:bg-on-primary-container cursor-pointer"
            >
              Cập nhật mật khẩu
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

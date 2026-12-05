import { Order, OrderStatus, OrderTimelineEntry } from '../types';

export interface OrderStepDefinition {
  status: Exclude<OrderStatus, 'delivered' | 'cancelled'>;
  label: string;
  emoji: string;
  materialIcon: string;
}

export const ORDER_WORKFLOW_STEPS: OrderStepDefinition[] = [
  { status: 'pending', label: 'Chờ xác nhận', emoji: '⏳', materialIcon: 'hourglass_top' },
  { status: 'confirmed', label: 'Đã xác nhận đơn', emoji: '✅', materialIcon: 'check_circle' },
  { status: 'preparing', label: 'Đang pha chế món', emoji: '☕', materialIcon: 'local_cafe' },
  { status: 'ready', label: 'Món đã sẵn sàng', emoji: '🍵', materialIcon: 'takeout_dining' },
  { status: 'delivering', label: 'Đang giao món', emoji: '🛵', materialIcon: 'two_wheeler' },
  { status: 'arrived', label: 'Đã đến nơi', emoji: '📍', materialIcon: 'location_on' },
  { status: 'completed', label: 'Đã giao thành công', emoji: '🎉', materialIcon: 'celebration' },
];

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string; stepIndex: number }
> = {
  pending: {
    label: 'Chờ xác nhận',
    badgeClass: 'bg-[#FFF4E5] text-[#9A5B00] border-[#F5C57B]',
    stepIndex: 0,
  },
  confirmed: {
    label: 'Đã xác nhận đơn',
    badgeClass: 'bg-[#E6F2FF] text-[#0958A6] border-[#9EC8F5]',
    stepIndex: 1,
  },
  preparing: {
    label: 'Đang pha chế món',
    badgeClass: 'bg-[#F3ECE1] text-[#6B4423] border-[#D8C2A6]',
    stepIndex: 2,
  },
  ready: {
    label: 'Món đã sẵn sàng',
    badgeClass: 'bg-[#E6F4EA] text-[#1E6B38] border-[#9FD4AF]',
    stepIndex: 3,
  },
  delivering: {
    label: 'Đang giao món',
    badgeClass: 'bg-[#E3F5F4] text-[#0D6E6E] border-[#97D8D6]',
    stepIndex: 4,
  },
  arrived: {
    label: 'Đã đến nơi',
    badgeClass: 'bg-[#EEF0FF] text-[#3F48B8] border-[#B8BEF7]',
    stepIndex: 5,
  },
  completed: {
    label: 'Đã giao thành công',
    badgeClass: 'bg-[#E8EFE5] text-[#2C4C35] border-[#7FA882]',
    stepIndex: 6,
  },
  delivered: {
    label: 'Đã giao thành công',
    badgeClass: 'bg-[#E8EFE5] text-[#2C4C35] border-[#7FA882]',
    stepIndex: 6,
  },
  cancelled: {
    label: 'Đã hủy đơn',
    badgeClass: 'bg-[#FDECEC] text-[#B42318] border-[#F5B5B0]',
    stepIndex: -1,
  },
};

export interface StaffNextAction {
  nextStatus: OrderStatus;
  buttonLabel: string;
  buttonClass: string;
}

export const STAFF_NEXT_ACTION_MAP: Partial<Record<OrderStatus, StaffNextAction>> = {
  pending: {
    nextStatus: 'confirmed',
    buttonLabel: '✅ Xác nhận đơn',
    buttonClass: 'bg-[#2C4C35] hover:bg-[#1b2f21] text-[#FAF6EE]',
  },
  confirmed: {
    nextStatus: 'preparing',
    buttonLabel: '☕ Bắt đầu pha chế',
    buttonClass: 'bg-[#6B4423] hover:bg-[#4e3119] text-[#FAF6EE]',
  },
  preparing: {
    nextStatus: 'ready',
    buttonLabel: '🍵 Món đã xong',
    buttonClass: 'bg-[#1E6B38] hover:bg-[#15522a] text-white',
  },
  ready: {
    nextStatus: 'delivering',
    buttonLabel: '🛵 Bắt đầu giao',
    buttonClass: 'bg-[#0D6E6E] hover:bg-[#085252] text-white',
  },
  delivering: {
    nextStatus: 'arrived',
    buttonLabel: '📍 Đã đến nơi',
    buttonClass: 'bg-[#3F48B8] hover:bg-[#2d3591] text-white',
  },
  arrived: {
    nextStatus: 'completed',
    buttonLabel: '🎉 Hoàn thành',
    buttonClass: 'bg-[#00b14f] hover:bg-[#009441] text-white',
  },
};

export function isBaristaStatus(status: OrderStatus): boolean {
  return status === 'pending' || status === 'confirmed' || status === 'preparing';
}

export function isDeliveryStatus(status: OrderStatus): boolean {
  return status === 'ready' || status === 'delivering' || status === 'arrived';
}

export function isTerminalOrderStatus(status: OrderStatus): boolean {
  return status === 'completed' || status === 'delivered' || status === 'cancelled';
}

export function buildStatusTimelineMessage(
  status: OrderStatus,
  staffName: string,
  note?: string
): string {
  const safeStaff = staffName.trim() || 'DAU Tea';
  switch (status) {
    case 'pending':
      return 'Đơn hàng đã được tạo, chờ nhân viên xác nhận';
    case 'confirmed':
      return `Nhân viên ${safeStaff} đã xác nhận đơn hàng`;
    case 'preparing':
      return `Nhân viên ${safeStaff} đang pha chế món của bạn`;
    case 'ready':
      return 'Món đã sẵn sàng, chờ nhân viên giao hàng';
    case 'delivering':
      return `Nhân viên ${safeStaff} đang giao món đến bạn`;
    case 'arrived':
      return 'Nhân viên đã đến nơi, vui lòng nhận hàng';
    case 'completed':
    case 'delivered':
      return 'Đơn hàng đã giao thành công. Cảm ơn bạn!';
    case 'cancelled':
      return note?.trim() || 'Đơn hàng đã bị hủy';
    default:
      return `Cập nhật trạng thái: ${status}`;
  }
}

export function formatTimelineTime(rawTime: string): string {
  if (!rawTime) return '';
  const parsed = Date.parse(rawTime);
  if (Number.isNaN(parsed)) return rawTime;
  return new Date(parsed).toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    day: '2-digit',
    month: '2-digit',
  });
}

export function ensureOrderTimeline(order: Order): OrderTimelineEntry[] {
  if (Array.isArray(order.timeline) && order.timeline.length > 0) {
    return order.timeline;
  }
  const fallback: OrderTimelineEntry[] = [
    {
      status: 'pending',
      time: order.date,
      message: 'Đơn hàng đã được tạo, chờ nhân viên xác nhận',
    },
  ];
  if (order.status !== 'pending') {
    fallback.push({
      status: order.status,
      time: order.date,
      message: buildStatusTimelineMessage(
        order.status,
        order.staffName || 'DAU Tea',
        order.cancelReason
      ),
      staffName: order.staffName,
    });
  }
  return fallback;
}

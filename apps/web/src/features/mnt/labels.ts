import type { components } from '../../api/schema';

export type Task = components['schemas']['TaskDto'];
export type Plan = components['schemas']['PlanDto'];
export type AssetChange = components['schemas']['AssetChangeDto'];
export type WorkOrder = components['schemas']['WorkOrderDetailDto'];
export type Asset = components['schemas']['AssetDto'];
export type AssetQr = components['schemas']['AssetQrDto'];

export const TASK_LABEL: Record<Task['status'], string> = {
  due: 'Đến hạn',
  assigned: 'Đã giao',
  submitted: 'Đã báo hoàn tất',
  done: 'Hoàn tất',
  overdue: 'Quá hạn',
};

export const TASK_TONE: Record<Task['status'], 'neutral' | 'warning' | 'success' | 'danger'> = {
  due: 'warning',
  assigned: 'neutral',
  submitted: 'warning',
  done: 'success',
  overdue: 'danger',
};

export const WO_LABEL: Record<WorkOrder['status'], string> = {
  assigned: 'Đã giao',
  in_progress: 'Đang làm',
  submitted: 'Đã báo hoàn tất',
  confirmed: 'Đã xác nhận',
};

export const APPROVAL_LABEL: Record<Plan['status'], string> = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Bị từ chối',
  cancelled: 'Đã hủy',
};

export const ACTION_LABEL: Record<AssetChange['action'], string> = {
  create: 'Thêm thiết bị',
  update: 'Sửa thiết bị',
  end: 'Ngừng dùng thiết bị',
};

export const MAX_PHOTO = 5 * 1024 * 1024;
export const MAX_DOC = 10 * 1024 * 1024;
export const idem = () => ({ 'Idempotency-Key': crypto.randomUUID() });

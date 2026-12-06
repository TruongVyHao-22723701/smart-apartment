// Public surface of NTF. Other modules import from here only; they use NotificationPort.
export {
  type AnnounceRequest,
  NotificationPort,
  noticeScope,
  type NoticeScope,
  type RaiseAlertRequest,
  type TicketUpdateRequest,
} from './notification.port';
export { NtfModule } from './ntf.module';
export {
  type NotifyRolesRequest,
  type NotifyUserRequest,
  type UserMessage,
} from './user-notification.service';
export { SimChannel, type ChannelResult } from './delivery.service';
export { type AlertKind } from './ntf.dto';
export { KIND_ADJUSTMENT, KIND_FEE, KIND_GENERAL, KIND_URGENT } from './ntf.common';

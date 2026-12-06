// Public surface of TKT. Other modules import from here only (S10 links incidents, S11 creates work orders).
export { TktModule } from './tkt.module';
export {
  TicketService,
  TICKET_OBJECT_TYPE,
  TICKET_ACTIONS,
  type TriageFacts,
} from './ticket.service';
export { IncidentService } from './incident.service';
export { TICKET_STATUSES, TICKET_SCOPES, WO_STATUSES, type TicketStatus } from './tkt.dto';
export { WorkOrderService, type MaintenanceWorkOrder } from './work-order.service';
export { TicketHooks, type CategorySetEvent, type StatusChangedEvent } from './ticket-hooks';
export { TicketBoardReader, type BoardTicket } from './ticket-board.reader';

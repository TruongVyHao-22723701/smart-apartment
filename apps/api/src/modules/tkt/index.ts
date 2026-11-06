// Public surface of TKT. Other modules import from here only (S10 links incidents, S11 creates work orders).
export { TktModule } from './tkt.module';
export { TicketService } from './ticket.service';
export { IncidentService } from './incident.service';
export { TICKET_STATUSES, TICKET_SCOPES, WO_STATUSES, type TicketStatus } from './tkt.dto';

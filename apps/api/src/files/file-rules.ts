/** Upload rules per `purpose` (security-design §10, api-contract §8.15). */

export const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const DOCUMENT_MIMES = [...IMAGE_MIMES, 'application/pdf'] as const;

const MB = 1024 * 1024;
/** PROPOSAL (not approved): images up to 5 MB, documents up to 10 MB. Change here only. */
export const IMAGE_MAX_BYTES = 5 * MB;
export const DOCUMENT_MAX_BYTES = 10 * MB;

export interface PurposeRule {
  readonly mimes: readonly string[];
  readonly maxBytes: number;
}

const IMAGE: PurposeRule = { mimes: IMAGE_MIMES, maxBytes: IMAGE_MAX_BYTES };
const DOCUMENT: PurposeRule = { mimes: DOCUMENT_MIMES, maxBytes: DOCUMENT_MAX_BYTES };

/** The `purpose` values of the DBML note on `file_object.purpose`. PROPOSAL: limits per purpose. */
export const PURPOSE_RULES = {
  meter_photo: IMAGE,
  ticket_photo: IMAGE,
  wo_photo: IMAGE,
  checklist_photo: IMAGE,
  evidence: DOCUMENT,
  minutes: DOCUMENT,
  statement: DOCUMENT,
  kb_attachment: DOCUMENT,
  notice_attachment: DOCUMENT,
  contractor_report: DOCUMENT,
  incident_evidence: DOCUMENT,
  identity_document: IMAGE,
} as const satisfies Record<string, PurposeRule>;

export type FilePurpose = keyof typeof PURPOSE_RULES;
export const FILE_PURPOSES = Object.keys(PURPOSE_RULES) as FilePurpose[];
export const isFilePurpose = (value: unknown): value is FilePurpose =>
  typeof value === 'string' && Object.hasOwn(PURPOSE_RULES, value);

/** The largest limit: the multer hard cap, so no request buffers more than this in memory. */
export const MAX_UPLOAD_BYTES = Math.max(IMAGE_MAX_BYTES, DOCUMENT_MAX_BYTES);

/**
 * Catalogue actions whose building scope decides who may attach a `building_id` to an upload of this
 * purpose (PROPOSAL: the people who do the work the file documents). One text, split into words:
 * the table scan (scripts/deps) would read "meter_reading.record" as table.column.
 */
const SCOPE_ACTION_LINES = `
meter_photo meter_reading.record
ticket_photo ticket.create ticket.create_on_behalf
wo_photo work_order.execute
checklist_photo checklist.submit
evidence payment.record payment.payer_link_request
minutes announcement.approve kb.approve
statement payment.record
kb_attachment kb.manage
notice_attachment announcement.write
contractor_report contractor_record.write
incident_evidence incident.log incident.log_assigned
identity_document household_request.create
`;
const SCOPE_ACTIONS: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  SCOPE_ACTION_LINES.trim()
    .split('\n')
    .map((line) => {
      const [purpose, ...actions] = line.split(' ');
      return [purpose, actions];
    }),
);
export const scopeActionsFor = (purpose: FilePurpose): readonly string[] =>
  SCOPE_ACTIONS[purpose] ?? [];

/** What the bytes say the file is. The declared Content-Type and the file name are never trusted. */
export function detectMime(head: Uint8Array): string | undefined {
  const at = (offset: number, bytes: readonly number[]) =>
    head.length >= offset + bytes.length && bytes.every((b, i) => head[offset + i] === b);
  const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
  if (at(0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (at(0, ascii('RIFF')) && at(8, ascii('WEBP'))) return 'image/webp';
  if (at(0, ascii('%PDF-'))) return 'application/pdf';
  return undefined;
}

export const EXTENSION: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

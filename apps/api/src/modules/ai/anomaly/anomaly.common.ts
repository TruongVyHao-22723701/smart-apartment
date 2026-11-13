export { RULE_CODES } from './rules';
export const CONCLUSIONS = ['confirmed', 'false_alarm', 'unknown'] as const;
export type Conclusion = (typeof CONCLUSIONS)[number];
/** BR-773 / SC-304: the label shown with every flag; it never says "leak". */
export const FLAG_LABEL = 'Cần kiểm tra';

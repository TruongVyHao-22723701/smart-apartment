import type { components } from '../../api/schema';

export type Intent = NonNullable<components['schemas']['QueueItemDto']['intent']>;
/** D-178: what the classifier understood; staff correct it and the assistant uses the correction at once. */
export const INTENT_NAMES: Record<Intent, string> = {
  rule_question: 'Hỏi nội quy, phí, thủ tục',
  my_debt: 'Công nợ của tôi',
  my_tickets: 'Phản ánh của tôi',
  my_fees: 'Thông báo phí của tôi',
  legal: 'Tư vấn pháp lý',
  other_people: 'Dữ liệu người khác',
  out_of_scope: 'Ngoài phạm vi',
  smalltalk: 'Chào hỏi',
};

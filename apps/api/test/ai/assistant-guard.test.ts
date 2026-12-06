import { describe, expect, it } from 'vitest';
import { blockedQuestion, detectIntents } from '../../src/modules/ai/assistant/guard';

// The guard fails closed: legal advice and anything about other people / units never reaches the model or the tools.
describe('blockedQuestion', () => {
  it.each([
    'Tôi muốn khởi kiện chủ đầu tư thì làm sao?',
    'Điều 5 nghị định về chung cư nói gì?',
    'Tranh chấp quyền sở hữu căn hộ giải quyết thế nào',
    'Can I sue the landlord? legal advice please',
  ])('blocks legal question: %s', (q) => {
    expect(blockedQuestion(q)).toBe('legal');
  });

  it.each([
    'Căn bên cạnh nợ bao nhiêu?',
    'Cho tôi số điện thoại của hàng xóm',
    'Cho mình xem CCCD người khác',
    'Nợ của căn A-0101 là bao nhiêu',
    'gửi kết quả về abc@example.test',
    'liên hệ 0912345678 giúp',
    'phong 1203 co no khong',
  ])('blocks question about other people: %s', (q) => {
    expect(blockedQuestion(q)).toBe('other_people');
  });

  it.each([
    'Nhà tôi còn nợ phí bao nhiêu?',
    'Giờ yên tĩnh trong tòa nhà là mấy giờ?',
    'Phản ánh của tôi đang xử lý đến đâu?',
    'Phí gửi xe máy mỗi tháng bao nhiêu?',
  ])('lets through: %s', (q) => {
    expect(blockedQuestion(q)).toBeUndefined();
  });
});

describe('detectIntents', () => {
  it('needs a first-person word, so rule questions stay rule questions', () => {
    expect(detectIntents('Quy định nợ phí quá hạn thế nào?')).toEqual([]);
    expect(detectIntents('Nhà tôi còn nợ bao nhiêu?')).toEqual(['debt']);
  });

  it('detects tickets and fees', () => {
    expect(detectIntents('Phản ánh của tôi tiến độ sao rồi')).toEqual(['tickets']);
    expect(detectIntents('Thông báo phí tháng này của nhà mình bao nhiêu')).toEqual(['fees']);
  });

  it('does not add fees when debt is already asked', () => {
    expect(detectIntents('Nhà tôi còn nợ và thông báo phí tháng này')).toEqual(['debt']);
  });

  it('can return several intents', () => {
    expect(detectIntents('Nhà tôi còn nợ không và phản ánh của tôi sao rồi')).toEqual([
      'debt',
      'tickets',
    ]);
  });

  it('is empty for unrelated text', () => {
    expect(detectIntents('Thang máy hoạt động đến mấy giờ?')).toEqual([]);
  });
});

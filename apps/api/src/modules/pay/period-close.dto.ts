import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

/** api §8.6 `POST /billing-periods/{id}/reconciliation`: the signed reconciliation report (an uploaded file). */
export class PrepareReconciliationDto {
  @ApiProperty({
    description: 'Tệp báo cáo đối soát đã tải lên (POST /files, purpose=evidence, không gắn tòa)',
  })
  @IsString()
  @Matches(/^\d{1,18}$/)
  file_id!: string;
}

/** Ledger total of the period, by line type and account (signed, VND). */
export class PeriodLedgerTotalDto {
  @ApiProperty() entry_type!: string;
  @ApiProperty({ enum: ['receivable', 'unit_credit'] }) account!: string;
  @ApiProperty() amount_vnd!: number;
  @ApiProperty() lines!: number;
}

/** The checklist of FR-PAY-18 at the time of the answer (each true = satisfied). */
export class CloseChecklistDto {
  @ApiProperty({
    description: 'Mọi thông báo của kỳ đã phát hành (không còn nháp/chờ duyệt/lô đang phát hành)',
  })
  notices_issued!: boolean;
  @ApiProperty({ description: 'Không còn điều chỉnh chờ duyệt sẽ ghi vào kỳ' })
  no_pending_adjustments!: boolean;
  @ApiProperty({ description: 'Hàng chờ chưa định danh đến ngày chốt đã xử lý hết' })
  unidentified_reviewed!: boolean;
  @ApiProperty({ description: 'Đã đính kèm báo cáo đối soát' })
  reconciliation_attached!: boolean;
}

/** A period's financial state: reconciliation report, close, ledger totals and what is still owed. */
export class PeriodFinanceDto {
  @ApiProperty() id!: string;
  @ApiProperty({ description: 'YYYY-MM' }) code!: string;
  @ApiProperty({ type: String, nullable: true }) financial_closed_at!: string | null;
  @ApiProperty({ type: String, nullable: true }) financial_closed_by!: string | null;
  @ApiProperty({ type: String, nullable: true }) reconciliation_file_id!: string | null;
  @ApiProperty({ type: CloseChecklistDto }) checklist!: CloseChecklistDto;
  @ApiProperty({ type: [PeriodLedgerTotalDto] }) totals!: PeriodLedgerTotalDto[];
  @ApiProperty({
    description:
      'Nợ còn mở của các khoản phải thu thuộc kỳ (không chặn đóng sổ, vẫn thu ở kỳ chưa đóng sớm nhất)',
  })
  open_receivable_vnd!: number;
}

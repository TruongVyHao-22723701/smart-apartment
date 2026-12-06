import { ApiProperty } from '@nestjs/swagger';

export class RetrainRunDto {
  @ApiProperty() id!: string;
  @ApiProperty() run_at!: string;
  @ApiProperty({ description: 'Số lần CSKH sửa nhóm (đã che PII) dùng làm bộ nhớ kNN' })
  examples!: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Độ chính xác chỉ hồi quy (leave-one-out)',
  })
  accuracy_before!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Độ chính xác hồi quy + kNN (leave-one-out)',
  })
  accuracy_after!: number | null;
  @ApiProperty({ description: 'Số phiếu bộ nhớ sửa đúng thêm' }) fixed!: number;
  @ApiProperty({ description: 'Số phiếu bộ nhớ làm sai đi' }) broken!: number;
}

export class RetrainRunListDto {
  @ApiProperty({ type: [RetrainRunDto] }) items!: RetrainRunDto[];
}

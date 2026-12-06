import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';

export class LeakCheckBodyDto {
  @ApiProperty({ description: 'Tòa của căn (trong phạm vi Trưởng BQL)' })
  @Matches(/^\d{1,18}$/)
  building_id!: string;
  @ApiProperty({ description: 'Căn đang bị dự báo đánh dấu "cần kiểm tra"' })
  @Matches(/^\d{1,18}$/)
  unit_id!: string;
}

export class LeakCheckDto {
  @ApiProperty() ticket_id!: string;
  @ApiProperty({ description: 'false: căn đã có phiếu kiểm tra rò rỉ đang mở, trả lại phiếu đó' })
  created!: boolean;
}

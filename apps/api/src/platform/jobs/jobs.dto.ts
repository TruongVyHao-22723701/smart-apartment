import { ApiProperty } from '@nestjs/swagger';

const STATUSES = ['queued', 'running', 'done', 'failed', 'dead'];

export class JobChildrenDto {
  @ApiProperty() total!: number;
  @ApiProperty() active!: number;
  @ApiProperty() done!: number;
  @ApiProperty() failed!: number;
  @ApiProperty() dead!: number;
}

/** api-contract §8.17; mirrors `JobResponse`. */
export class JobResponseDto {
  @ApiProperty({ example: '42' }) id!: string;
  @ApiProperty({ example: 'fee.generate' }) kind!: string;
  @ApiProperty({ enum: STATUSES }) status!: string;
  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true })
  result!: Record<string, unknown> | null;
  @ApiProperty({ type: JobChildrenDto }) children!: JobChildrenDto;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
  @ApiProperty({ format: 'date-time', nullable: true }) finished_at!: string | null;
}

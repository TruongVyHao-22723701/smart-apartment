import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import { FILE_PURPOSES, type FilePurpose } from './file-rules';

/** Text fields of the multipart body of `POST /files`; the file itself is the `file` part. */
export class UploadFileDto {
  @ApiProperty({ enum: FILE_PURPOSES })
  @IsIn(FILE_PURPOSES)
  purpose!: FilePurpose;

  @ApiProperty({ required: false, example: '1' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{1,18}$/)
  building_id?: string;
}

export class FileViewDto {
  @ApiProperty({ example: '1001' })
  id!: string;

  @ApiProperty({ enum: FILE_PURPOSES })
  purpose!: string;

  @ApiProperty({ example: 'image/png' })
  mime_type!: string;

  @ApiProperty({ example: 20480 })
  size_bytes!: number;

  @ApiProperty({ description: 'SHA-256 (hex) của nội dung' })
  sha256!: string;

  @ApiProperty({ format: 'date-time' })
  created_at!: string;
}

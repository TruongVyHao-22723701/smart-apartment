import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiResponse } from '@nestjs/swagger';

/** One `errors[]` item (api-contract §3). Documentation shape only; the filter builds the data. */
export class FieldErrorDto {
  @ApiProperty({ example: 'login_id' })
  field!: string;

  @ApiProperty({ example: 'is_string' })
  code!: string;
}

/** `application/problem+json` body (api-contract §3, RFC 9457). */
export class ProblemDto {
  @ApiProperty({ example: 'https://smart-apartment.local/errors/validation-failed' })
  type!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ example: 422 })
  status!: number;

  @ApiProperty({ example: 'VALIDATION_FAILED' })
  code!: string;

  @ApiProperty({ required: false })
  detail?: string;

  @ApiProperty({ required: false })
  request_id?: string;

  @ApiProperty({ type: [FieldErrorDto], required: false })
  errors?: FieldErrorDto[];
}

/** Documents error statuses of an operation, all answered as problem+json. */
export const ApiProblemResponses = (...statuses: number[]) =>
  applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({
        status,
        description: 'Lỗi (application/problem+json, api-contract §3)',
        content: {
          'application/problem+json': { schema: { $ref: '#/components/schemas/ProblemDto' } },
        },
      }),
    ),
  );

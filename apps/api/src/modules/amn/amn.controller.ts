import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { type Actor, CurrentActor, SessionOnly } from '../../auth';
import { ApiProblemResponses } from '../../platform';
import { AmenityService } from './amenity.service';
import type { RequestInfo } from './amn.common';
import {
  AmenityDto,
  AmenityListDto,
  AvailabilityDto,
  AvailabilityQuery,
  BookingDto,
  BookingListDto,
  CreateAmenityDto,
  CreateAmenityRuleDto,
  CreateBookingDto,
  CreateBookingResultDto,
  ListBookingsQuery,
  MaintenanceCloseDto,
  MaintenanceCloseResultDto,
} from './amn.dto';
import { BookingService } from './booking.service';

interface AmnRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
}

const info = (req: AmnRequest, idempotencyKey?: string): RequestInfo => ({
  method: req.method,
  url: req.originalUrl,
  requestId: req.id === undefined ? undefined : String(req.id),
  idempotencyKey,
});

/**
 * api-contract §8.11 (FR-AMN-01…09). Every route is `SessionOnly` and checks its action in the
 * service, against the stored object. There is no route that opens a door or calls a device (FR-AMN-09).
 */
@ApiTags('amn')
@Controller()
export class AmnController {
  constructor(
    private readonly amenities: AmenityService,
    private readonly bookings: BookingService,
  ) {}

  @SessionOnly()
  @Get('amenities')
  @ApiOperation({ summary: 'Danh mục tiện ích (cư dân và Trưởng BQL: theo tòa của mình)' })
  @ApiOkResponse({ type: AmenityListDto })
  @ApiProblemResponses(401, 403)
  list(@CurrentActor() actor: Actor, @Req() req: AmnRequest): Promise<AmenityListDto> {
    return this.amenities.list(actor, info(req).requestId);
  }

  @SessionOnly()
  @Post('amenities')
  @HttpCode(201)
  @ApiOperation({ summary: 'Thêm tiện ích' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: AmenityDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  create(
    @CurrentActor() actor: Actor,
    @Body() body: CreateAmenityDto,
    @Req() req: AmnRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AmenityDto> {
    return this.amenities.create(actor, body, info(req, key));
  }

  @SessionOnly()
  @Post('amenities/:id/rules')
  @HttpCode(201)
  @ApiOperation({ summary: 'Thêm phiên bản cấu hình có ngày hiệu lực' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: AmenityDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  addRule(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: CreateAmenityRuleDto,
    @Req() req: AmnRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<AmenityDto> {
    return this.amenities.addRule(actor, id, body, info(req, key));
  }

  @SessionOnly()
  @Post('amenities/:id/maintenance-close')
  @HttpCode(200)
  @ApiOperation({
    summary: 'BQL đóng/mở tiện ích để bảo trì (đóng: hủy lượt tương lai, thông báo)',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: MaintenanceCloseResultDto })
  @ApiProblemResponses(400, 401, 403, 404, 409)
  maintenanceClose(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: MaintenanceCloseDto,
    @Req() req: AmnRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<MaintenanceCloseResultDto> {
    return this.amenities.maintenanceClose(actor, id, body, info(req, key));
  }

  @SessionOnly()
  @Get('amenities/:id/availability')
  @ApiOperation({ summary: 'Slot/chỗ trống trong một ngày' })
  @ApiOkResponse({ type: AvailabilityDto })
  @ApiProblemResponses(400, 401, 403, 404, 422)
  availability(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Query() query: AvailabilityQuery,
    @Req() req: AmnRequest,
  ): Promise<AvailabilityDto> {
    return this.amenities.availability(actor, id, query.date, info(req).requestId);
  }

  @SessionOnly()
  @Post('amenity-bookings')
  @HttpCode(201)
  @ApiOperation({ summary: 'Đặt tiện ích (xác nhận tự động; không phí, không chặn vì nợ)' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiCreatedResponse({ type: CreateBookingResultDto })
  @ApiProblemResponses(400, 401, 403, 404, 409, 422)
  book(
    @CurrentActor() actor: Actor,
    @Body() body: CreateBookingDto,
    @Req() req: AmnRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<CreateBookingResultDto> {
    return this.bookings.book(actor, body, info(req, key));
  }

  @SessionOnly()
  @Post('amenity-bookings/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hủy lượt đặt trước hạn (trả chỗ và quota)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: BookingDto })
  @ApiProblemResponses(401, 403, 404, 422)
  cancel(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: AmnRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<BookingDto> {
    return this.bookings.cancel(actor, id, info(req, key));
  }

  @SessionOnly()
  @Post('amenity-bookings/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Duyệt tay lượt đặt (tiện ích cấu hình cần duyệt)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: BookingDto })
  @ApiProblemResponses(401, 403, 404, 409)
  approve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: AmnRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<BookingDto> {
    return this.bookings.approve(actor, id, info(req, key));
  }

  @SessionOnly()
  @Post('amenity-bookings/:id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Từ chối lượt đặt đang chờ duyệt (trả chỗ và quota)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: BookingDto })
  @ApiProblemResponses(401, 403, 404, 409)
  reject(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: AmnRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<BookingDto> {
    return this.bookings.reject(actor, id, info(req, key));
  }

  @SessionOnly()
  @Post('amenity-bookings/:id/no-show')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ghi nhận không đến (giữ quota đã dùng)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: BookingDto })
  @ApiProblemResponses(401, 403, 404, 409)
  noShow(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Req() req: AmnRequest,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<BookingDto> {
    return this.bookings.markNoShow(actor, id, info(req, key));
  }

  @SessionOnly()
  @Get('amenity-bookings')
  @ApiOperation({ summary: 'Danh sách lượt đặt theo phạm vi; BQL thấy cảnh báo nợ' })
  @ApiOkResponse({ type: BookingListDto })
  @ApiProblemResponses(400, 401, 403)
  listBookings(
    @CurrentActor() actor: Actor,
    @Query() query: ListBookingsQuery,
    @Req() req: AmnRequest,
  ): Promise<BookingListDto> {
    return this.bookings.list(actor, query, info(req).requestId);
  }
}

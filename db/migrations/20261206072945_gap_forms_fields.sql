-- G5/G6 (D-175): fields real move/renovation and vehicle forms carry. Add-only, every column nullable (existing rows stay valid).
ALTER TABLE move_request
  ADD COLUMN contractor_name varchar(120),
  ADD COLUMN contact_phone varchar(20),
  ADD COLUMN people_count smallint,
  ADD COLUMN cargo_plate varchar(20),
  ADD COLUMN items_note varchar(300),
  ADD COLUMN end_date date,
  ADD COLUMN rules_accepted boolean,
  ADD CONSTRAINT move_request_people_check CHECK (people_count IS NULL OR people_count BETWEEN 1 AND 100),
  ADD CONSTRAINT move_request_end_check CHECK (end_date IS NULL OR (kind = 'construction' AND end_date >= planned_date AND end_date <= planned_date + 60));
COMMENT ON COLUMN move_request.contractor_name IS 'G5: đơn vị vận chuyển/thi công (tên tổ chức).';
COMMENT ON COLUMN move_request.contact_phone IS 'G5: số liên hệ công việc của người phụ trách tại hiện trường; dữ liệu tổng hợp, không dùng tra cứu cư dân.';
COMMENT ON COLUMN move_request.cargo_plate IS 'G5: biển số xe chở hàng (PII trực tiếp), chuẩn hóa chữ hoa; bảo vệ xem để cho xe vào.';
COMMENT ON COLUMN move_request.end_date IS 'G5: ngày kết thúc thi công nhiều ngày (chỉ construction, tối đa 60 ngày); mã QR có hiệu lực đến hết ca cuối.';
ALTER TABLE vehicle
  ADD COLUMN brand varchar(40),
  ADD COLUMN color varchar(30);
COMMENT ON COLUMN vehicle.brand IS 'G6: hãng/loại xe (văn bản tự do ngắn).';
COMMENT ON COLUMN vehicle.color IS 'G6: màu xe; bảo vệ tra cứu thấy để đối chiếu tại cổng.';

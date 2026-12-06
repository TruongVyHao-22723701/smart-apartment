-- G12 (D-175): what a visitor's pass tells the guard. Add-only, nullable (existing passes stay valid).
ALTER TABLE access_pass
  ADD COLUMN guest_count smallint,
  ADD COLUMN guest_plate varchar(20),
  ADD COLUMN visit_purpose varchar(120),
  ADD CONSTRAINT access_pass_guest_count_check CHECK (guest_count IS NULL OR guest_count BETWEEN 1 AND 50);
COMMENT ON COLUMN access_pass.guest_count IS 'G12: số người đi cùng (khách, shipper).';
COMMENT ON COLUMN access_pass.guest_plate IS 'G12: biển số xe của khách (PII trực tiếp), chuẩn hóa chữ hoa; chỉ lưu khi người dùng nhập, bảo vệ xem lúc quét.';
COMMENT ON COLUMN access_pass.visit_purpose IS 'G12: mục đích ghé thăm, văn bản ngắn (không ghi dữ liệu cá nhân).';

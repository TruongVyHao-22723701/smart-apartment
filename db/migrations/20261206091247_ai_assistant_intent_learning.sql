-- Up Migration
-- D-173/D-178 (bước C): trợ lý học từ sử dụng. BQL/CSKH sửa nhãn ý định của câu bị 👎 → mẫu đã sửa (kNN dùng ngay);
-- QTHT bấm "huấn luyện lại" → trọng số softmax mới (lưu từng phiên bản, có số liệu trước/sau). Chỉ THÊM.
-- Văn bản mẫu lấy từ câu hỏi ĐÃ CHE PII trong assistant_message (D-022); vector e5 tính trong tiến trình, không gửi ra ngoài.

ALTER TABLE assistant_message
  ADD COLUMN intent varchar(20);
COMMENT ON COLUMN assistant_message.intent IS 'D-178: nhãn ý định mô hình đoán cho lượt hỏi (chỉ dòng assistant); BQL thấy trong hàng chờ 👎 để sửa.';

CREATE TABLE assistant_intent_example (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  text varchar(500) NOT NULL CONSTRAINT assistant_intent_example_text_check CHECK (length(btrim(text)) > 0),
  label varchar(20) NOT NULL CONSTRAINT assistant_intent_example_label_check CHECK (
    label IN ('rule_question', 'my_debt', 'my_tickets', 'my_fees', 'legal', 'other_people', 'out_of_scope', 'smalltalk')
  ),
  predicted varchar(20),
  -- float32 little-endian, chuẩn hóa L2 (vector "query" của e5).
  embedding bytea NOT NULL,
  embedding_version varchar(60) NOT NULL,
  message_id bigint NOT NULL REFERENCES assistant_message (id),
  created_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE assistant_intent_example IS 'D-178: câu hỏi (đã che PII) trong hàng chờ 👎 mà BQL/CSKH sửa nhãn ý định; trộn kNN vào bộ phân loại và dùng khi huấn luyện lại. Không sửa, không xóa.';
CREATE UNIQUE INDEX assistant_intent_example_message_uidx ON assistant_intent_example (message_id);

CREATE TABLE assistant_intent_model (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  weights jsonb NOT NULL,
  embedding_version varchar(60) NOT NULL,
  train_n integer NOT NULL CONSTRAINT assistant_intent_model_train_n_check CHECK (train_n > 0),
  examples_n integer NOT NULL CONSTRAINT assistant_intent_model_examples_n_check CHECK (examples_n >= 0),
  -- {before: {accuracy, macro_f1}, after: {...}, test_n} trên tập kiểm thử tổng hợp đi kèm.
  metrics jsonb NOT NULL,
  trained_by bigint NOT NULL REFERENCES user_account (id),
  trained_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE assistant_intent_model IS 'D-178: mỗi lần QTHT huấn luyện lại bộ phân loại ý định; dòng mới nhất cùng embedding_version được dùng.';

GRANT SELECT, INSERT ON assistant_intent_example TO sa_app;
GRANT SELECT, INSERT ON assistant_intent_model TO sa_app;

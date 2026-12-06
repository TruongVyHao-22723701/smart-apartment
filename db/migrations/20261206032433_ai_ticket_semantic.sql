-- P1-2 (D-171, audit I1): semantic triage. Two additive tables, no change to existing data.
--  * ai_ticket_embedding: the e5 vector of a ticket description (cache for duplicate detection) plus the category the
--    model predicted at that time. A vector, a label and a version: no text.
--  * ai_category_correction: what CSKH changed a category to, versus what the model predicted. Holds the MASKED text
--    (phone, email, id numbers and unit codes replaced before storing; D-022), the label and the vector, so the
--    classifier can learn from it (LR + kNN) without keeping resident PII.
CREATE TABLE ai_ticket_embedding (
  ticket_id bigint PRIMARY KEY REFERENCES ticket (id),
  model_version varchar(50) NOT NULL,
  embedding jsonb NOT NULL,
  predicted_category varchar(40),
  predicted_confidence numeric(5, 4),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_ticket_embedding_conf_check CHECK (predicted_confidence IS NULL OR (predicted_confidence >= 0 AND predicted_confidence <= 1))
);
COMMENT ON TABLE ai_ticket_embedding IS 'P1-2: vector e5 của mô tả phản ánh (phát hiện trùng) + nhóm mô hình đã đoán. Không chứa văn bản.';

CREATE TABLE ai_category_correction (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id bigint NOT NULL UNIQUE REFERENCES ticket (id),
  category varchar(40) NOT NULL,
  predicted_category varchar(40),
  text_masked text NOT NULL,
  embedding jsonb NOT NULL,
  model_version varchar(50) NOT NULL,
  corrected_by bigint NOT NULL REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_category_correction_cat_check CHECK (category IN
    ('electric', 'water', 'elevator', 'security', 'cleaning', 'noise', 'parking', 'facility', 'other')),
  CONSTRAINT ai_category_correction_text_len CHECK (char_length(text_masked) BETWEEN 3 AND 2000)
);
COMMENT ON TABLE ai_category_correction IS 'P1-2: ví dụ CSKH sửa nhóm so với dự đoán; văn bản đã che PII + nhãn + vector. Một dòng mỗi phản ánh (sửa lại thì ghi đè).';
CREATE INDEX ai_category_correction_created_idx ON ai_category_correction (created_at);

GRANT SELECT, INSERT ON ai_ticket_embedding TO sa_app;
GRANT UPDATE (model_version, embedding, predicted_category, predicted_confidence) ON ai_ticket_embedding TO sa_app;
GRANT SELECT, INSERT ON ai_category_correction TO sa_app;
GRANT UPDATE (category, predicted_category, text_masked, embedding, model_version, corrected_by, created_at) ON ai_category_correction TO sa_app;

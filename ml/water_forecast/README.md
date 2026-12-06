# ml/water_forecast — dự báo + bất thường nước (STANDOUT-01, PROPOSAL)

Đề xuất và kết quả: `docs/plan/standout-feature-proposal.md`. Python chỉ để huấn luyện và đánh giá; mô hình chạy trong Node
(`apps/api/src/modules/ai/forecast`). Không dùng dữ liệu tổng hợp để học.

```powershell
pip install -r ml/requirements.txt pandas   # numpy, scikit-learn, pandas
python ml/water_forecast/fetch_data.py      # LEAD1.0 small + BDG2 water vào ml/water_forecast/data/ (git-ignore, SHA-256 ghim)
python ml/water_forecast/bench_lead.py      # ~10 phút: luật A3 vs Isolation Forest vs dự báo-phần dư trên nhãn chuyên gia
python ml/water_forecast/train_monthly.py   # ~1 phút: mô hình tháng trên BDG2 -> out/model.json, out/parity.json, water-model.ts
```

| Tệp                        | Nội dung                                                                      |
| -------------------------- | ----------------------------------------------------------------------------- |
| `wf_common.py`             | Đặc trưng (giữ đồng bộ với `model.ts`), Huber, σ co rút, luật A3 port, chỉ số |
| `out/lead_metrics.json`    | Kiểm chứng phương pháp trên LEAD1.0 (CC BY-NC-ND, chỉ số liệu, không dữ liệu) |
| `out/monthly_metrics.json` | Dự báo tháng (MAE, sMAPE, MASE) + kiểm tra cài lỗi trên chuỗi thật            |
| `out/model.json`           | Trọng số (phỏng theo BDG2, CC BY-SA, ghi nguồn)                               |
| `out/parity.json`          | Chuỗi tự đặt để test TS tái tạo đúng số của Python                            |

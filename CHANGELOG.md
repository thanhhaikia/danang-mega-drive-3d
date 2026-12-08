# Changelog

## v5 (0.5.0) – PR #4

### QA
- Phím **F3**: bảng QA (phiên bản + SHA, FPS, thời gian khung hình, ms mỗi bước vật lý, draw calls, tam giác, collider gần xe, tổng body, biển báo ≤45 m / đã đổ, số xe AI, tốc độ, hướng, x/y/z).
- Khi bảng QA mở: phím **1–5** dịch chuyển tới 5 điểm test, phím **L** chép tọa độ + hướng xe.
- `window.__QA_STATS__` (JSON, cập nhật 5 lần/giây) và `window.__game` cho test headless; `window.__game.runPhysicsSmoke()` chạy bộ test vật lý.
- Tham số URL: `?spawn=x,z,độ`, `&cam=0..2`, `&clean`, `&qa`, `&low`.

### Hiệu năng và vật lý
- ~2.750 biển báo vẽ bằng `THREE.InstancedMesh` theo ô, ẩn theo khoảng cách; không còn rigid body cho từng biển.
- Biển báo chỉ xét va chạm trong 45 m quanh xe; từ 15 km/h trở lên biển đổ và xe giữ ~87 % tốc độ.
- Bó vỉa và dải phân cách có mép vát, leo chéo không bị hất.
- Collider nhà ống khớp mặt tiền, không lấn ra lòng đường.
- Xe AI: tuyến chạy theo mạng đường thật, va chạm nhà/cây trong 70 m, phanh/né khi có vật cản phía trước, kẹt quá 4,5 giây thì lùi hoặc respawn khuất tầm nhìn.
- Kiểm tra chồng lấn khi spawn xe AI, xe máy và người đi bộ.
- Dịch chuyển xe không còn bị hất tung (xóa lực/mô-men và tiếp xúc bánh cũ).

### Hình ảnh
- Cột biển chỉ dẫn xanh (Cầu Rồng – Biển Mỹ Khê...) đứng trên vỉa hè/đảo giao thông, bảng vươn ra bằng tay đỡ.
- Bỏ hình người low-poly tạm và các tuyến đi bộ cũ cắt ngang lòng đường; người đi bộ chỉ hiện khi model thật đã tải, không đi xuyên nhau.
- Nón lá gắn vào xương đầu, không còn lơ lửng.
- Cây sát mép bó vỉa, có bồn cây, lối đi bộ lùi vào trong.
- Xe người chơi không còn hiện hộp xanh trong lúc chờ GLB.
- VF 5/6/7/8 dùng thân VF 9 thu theo chiều dài (không còn dáng G-Wagen, lốp dự phòng, logo Mercedes); BMW X3 dùng thân X5, CX-8 dùng thân CX-5, Soluto dùng thân K3. Mô tả xe ghi rõ là thân tạm.
- Kia K200: đổi tên thành "Thùng Lửng" đúng với model, biển 43C che biển gốc.
- Nhựa đường mịn hơn (2,4 m mỗi ô), bóng đổ nét hơn quanh xe, chữ cyan trên HUD tương phản hơn.

### Chưa làm trong bản này
- Mặt tiền nhà ống thêm biến thể, đồng bộ minimap với HUD.
- Thay model xe máy / IK tay người lái.
- Còn ~1,07 km tuyến xe AI đi qua chỗ có vật cản (xử lý bằng phanh/né/respawn).

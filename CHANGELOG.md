# Changelog

## v0.6.1 – chốt pre-merge

- Dịch chuyển và reset R: ngoài vận tốc, lực và mô-men, 4 bánh cũng được xóa trạng thái cũ (tiếp xúc, quay, nhún, lực máy/phanh). Sau mỗi lần đáp xe miễn nhiễm va chạm 2,5 giây (`SPAWN_IMMUNITY_S`), không trừ độ bền và không tăng truy nã. Xe AI và CSGT trong 15 m quanh điểm đáp được chuyển chỗ khác.
- Dịch chuyển Sơn Trà chỉ snap vào làn trên bán đảo (x > 1200, z < -1000), không còn rơi về phố trong thành phố.
- Reset R: điểm cứu hộ bị loại nếu thân xe 4,8 × 2,1 m chạm nhà, cây hay cột.
- Nút ? và phím H mở hộp thoại hướng dẫn điều khiển (đóng bằng Esc, nút Đóng hoặc bấm ra ngoài). Khi có hộp thoại, giao diện nằm trên bảng F3.
- Xe AI: tuyến không còn chạy thẳng xuyên khối nhà khi điểm mốc nằm ở chiều đường ngược lại của đường có dải phân cách (Võ Văn Kiệt phía đông Cầu Rồng). QL1A: xe tới cuối một chiều quay lại ở đoạn trống thay vì băng qua dải phân cách. Cầu Trần Thị Lý: ô tô chạy cách tim cầu 4,6 m, xe máy 9,4 m.

## v0.6.0 – PR #5 (phụ lục 12)

- Pop-in: ô bản đồ và ô cây vừa vào tầm nhìn hiện dần trong 0,3 giây bằng dither trong shader (`src/render/ditherFade.js`), không bật trong suốt nên không thêm draw call sắp xếp.
- Cầu Rồng: thân rồng hạ theo `BRIDGE_DECK_Y`; mỗi đáy sóng tựa lên một bệ đặt trên mặt cầu, 17 thanh chống chạm mặt cầu. Tuyến xe AI trên cầu chạy theo đúng tim cầu để không chạm bệ.
- Grounding audit: `window.__game.runGroundingAudit()` tách mọi mesh tĩnh thành từng khối liền, đo khe hở đáy so với mặt đất hoặc vật đỡ bên dưới (ngưỡng 0,03 m). Đã hạ bồn nước mái, áp biển hiệu vào mặt tiền, thêm chân cho giá biển QL1A và cần barrier sân bay, bỏ một vạch sang đường nằm ngoài mặt đường.
- Người đi bộ không còn spawn vào trong vật cản (lỗi lẻ tẻ của test headless).

## v0.6.0 – PR #5 (hotfix lô cuối)

- CSGT: xe CSGT phanh 6 m/s² để dừng cách tâm xe đứng yên 8 m; với xe đang chạy, tốc độ áp sát không quá 4 m/s. Khi xe CSGT tỳ vào xe người chơi chỉ trừ độ bền một lần, lần kế tiếp phải sau khi rời nhau 1,5 giây.
- Cầu Rồng: bỏ hẹn giờ tự phun lửa/nước, chỉ phím F/G bật. Tia nước là một ống parabol từ miệng rồng (vươn 54 m, cao 5,9 m), giọt nước bay theo cùng quỹ đạo.
- Đèn pha: SpotLight nhắm điểm cách xe 24 m, cường độ 110, thêm vệt sáng dài 28 m trên mặt đường.
- Dịch chuyển/spawn: ưu tiên làn không có vật cản và không có xe AI/CSGT trong bán kính 4 m.
- Biển số: chữ tự thu nhỏ cho vừa khung; biển bám theo điểm nhô nhất của cản trong cả chiều cao biển nên không còn chìm mép vào thân xe. Biển xe máy nằm trên chắn bùn sau và tự dời ra ngoài đuôi thân xe của từng mẫu.

## v0.6.0 – PR #5 (phụ lục 5)

- Tỉ lệ 1 đơn vị = 1 m: `src/world/geo.js` là phép đổi duy nhất giữa thế giới 3D và lat/lng; khung ảnh vệ tinh của bản đồ lấy từ tọa độ ô tile thay vì số ghi cứng. Console ghi bước vật lý 1/60 s và maxSubSteps khi vào game; F3 hiện lat/lng của xe.
- Đồng hồ tốc độ hiện tốc độ mặt đất `hypot(vx, vz) × 3,6` đọc ngay sau bước vật lý (trước là tốc độ dọc thân xe).
- Cầu Trần Thị Lý: một trụ 118 m nghiêng 12° với 12 dây văng (9 dây nhịp chính, 3 dây neo) thay cho 18 dây cũ.
- Mỹ Khê: 170 cây dừa có tàu lá dọc Võ Nguyên Giáp, xen kẽ dải cỏ ven đường và mép cát.
- QL1A: xe AI chạy 70–95 km/h theo loại xe, đi làn phải, vượt bằng làn trái rồi về lại, nhường làn khi xe nhanh hơn áp sát; bỏ đèn tín hiệu giữa đồng; 2 trạm dừng có bãi đỗ; biển tốc độ 90.
- Biển báo: mặt in giờ quay về phía xe đang chạy tới (trước đó quay lưng lại), mặt sau xám đục; biển người đi bộ là tấm dày 3 cm; bỏ các biển một mặt phẳng dọc QL1A.
- Bãi đỗ xe: 8 bãi trong phố và 2 trạm dừng QL1A, ô 2,6 × 5,4 m có vạch, biển P ở lối vào, xe đỗ là một InstancedMesh có collider.

## v0.6.0 – PR #5 (phụ lục 4)

- Dịch chuyển: mọi GPS và click bản đồ đi qua `snapToNearestRoadLane`: quét 5 phố gần nhất theo bước 5 m, lấy điểm làn phải đầu tiên trống (không nước, không tường/cây trong 1,5 m, không xe AI, không trên dốc, không trên nhịp quay Cầu Sông Hàn), đầu xe theo hướng làn. Click bản đồ lớn (phím M) dịch chuyển tới POI gần điểm click hoặc tới chính điểm đó.
- Độ bền về 100 khi đổi xe, GPS, click bản đồ, reset và tải lại trang.
- Tên xe: "Mazda 6 Signature (dáng Xiaomi SU7)"; thêm Mercedes-Benz GLC 300 (thân tạm BMW X5).
- VF 5–VF 9: biển số sau to hơn và che biển gốc của model.
- Piaggio Liberty, Piaggio Medley, Honda Vision: tỉ lệ thân và vị trí hông/tay/chân người lái riêng, biển 43-K1.
- Sửa theo review: cứu hộ không đặt xe lên nhịp quay Cầu Sông Hàn; bỏ vạch sang đường có đầu nằm trong lòng phố khác; xe máy xếp hàng sau ô tô ở phố có dải phân cách; quệt được tính theo tốc độ toàn phần.

## v0.6.0 – PR #5 (phụ lục 3)

- Cứu hộ: xe rơi nước/kẹt được đưa về waypoint giao thông gần nhất cao hơn mặt nước 0,5 m, cách tường/cây 1,5 m và không có xe AI; cứu hộ lần 2 trong 5 giây đưa về điểm neo vùng gần nhất. Mỗi lần đều có banner.
- Vòng lặp: bỏ giới hạn 50 ms mỗi khung; khung chậm được chạy bù bằng các lát 1/30 s (2 bước vật lý 1/60 s), tối đa 8 lát. F3 thêm CPU, rAF và số bước mỗi khung.
- Hư hại: mỗi cú đâm trừ tối đa 12, cách nhau 0,6 s; quệt tường/cây dưới 12 km/h không trừ.
- Đèn pha tắt ban ngày, bật lúc hoàng hôn và đêm.
- VF 3: biển số che biển gốc của model, thêm đèn hậu sáng. Ferrari: kính chắn gió trong để thấy tài xế. Lửa nitro bám đuôi theo chiều dài từng xe.
- Người đi bộ sang đường trên vạch có đèn, chỉ bước xuống khi làn xe bị cắt đang đỏ đủ lâu để qua hết.
- Xe máy AI bị giữ ở đèn đỏ xếp sau xe đang chờ thay vì len lên.

## v0.6.0 – PR #5 (HOTFIX P0)

- GPS Mỹ Khê: một định nghĩa duy nhất `MYKHE_SPAWN` cho danh sách vùng (dịch chuyển, cột sáng GPS, kiểm tra tới đích, chấm minimap) và nút đồ thị GPS; chấm vùng trên bản đồ GPS đặt tại điểm spawn; tuyến GPS kết thúc đúng điểm spawn.
- Reset: phím R và nút Reset dùng chung `resetPlayerCar()`: đưa xe về đường, sao truy nã về 0, tắt lửa/nước Cầu Rồng, giữ 3 giây bảo vệ.
- Xe CSGT: model được vẽ trước một lần ngoài màn hình; đèn nóc không còn làm đổi số nguồn sáng (hết biên dịch lại shader khi xe xuất hiện); LOD gần 26.000 tam giác/xe nhờ hàn đỉnh trước khi giản lược (Mazda 3 trước đây 476.000); LOD xa của xe AI 4.000 tam giác. Ở mức đồ họa thấp, ô bản đồ 900 m bị ẩn khi mép gần nhất của nhà/đường trong ô cách xe hơn 620 m (trước đây tính theo tâm ô, 1.250 m).
- Ban đêm tối thật (ánh trời 0,14, trăng 0,22, HDRI 0,3); hạt lửa/nước `frustumCulled=false`.
- Kính chắn gió xe dựng sẵn và chụp đèn nóc CSGT: `depthWrite=false`.
- Review PR: ngã tư không còn kẹt vì hàng xe ngược chiều; cầu Sông Hàn chờ xe đang lăn tới; xe máy không giữ camera nắp capo của ô tô trước; tuyến GPS kết thúc tại điểm spawn.

## v0.6.0 – PR #5 (phụ lục 2)

### P0
- Kia Carnival: điểm GPS Sơn Trà dời từ mặt nước lên đường khô (đây là nơi xe "chìm"); camera nắp capo tự nâng lên trên nóc của model đã tải nên không còn nằm trong thân xe (màn hình đen/cam).
- Biển báo: chỉ xét biển trong bán kính 12 m, so với hộp thân xe đã xoay theo hướng xe. Từ 12 km/h trở lên biển đổ; dưới ngưỡng cột chỉ nghiêng, rung rồi bật lại, xe không bị khựng.
- Camera đuổi: 3 điểm dò (giữa, trái, phải) trên mặt bằng tường/cây; xe máy dùng khoảng dò hẹp hơn và được kéo camera lại gần hơn (1,4 m).

### P1
- Xe AI ở ngã tư: vạch dừng lùi 3,5 m trước vạch bộ hành; đèn xanh nhưng lối ra chưa trống thì chờ trước vạch, không dừng giữa ngã tư; xe chạy ngược hướng làn (tích vô hướng với hướng làn âm) bị quay đầu hoặc đặt lại.
- Cầu Sông Hàn (phím B): quay đều 90° trong 7 giây, giữ mở cho tới khi bấm B lần nữa; xe AI dừng chờ ngoài nhịp quay khi cầu đang quay hoặc đang mở; cầu không quay khi còn xe trên nhịp.
- Cầu Rồng: không đổi. Thân, đuôi rồng đã là `TubeGeometry` và lửa/nước F/G đã là hạt phun từ miệng rồng từ bản trước.

### P2
- Mẫu chưa có model riêng ghi rõ trong tên, ví dụ "VinFast VF 5 Plus (dáng VF 9)". BMW X5 dùng đúng model X5 (G05). Danh sách xe không có VinFast Lux.
- Kia Sorento: biển số trước/sau trước đây nằm dưới gầm do hình thừa trong file model; nay bám đúng cản. Đèn đỏ sau xe người chơi lùi ra sau cản và dịu hơn nên không còn vệt đỏ trên cốp/logo.
- Honda Lead, Vespa, VinFast Evo200: tỉ lệ thân khác nhau và thêm chi tiết riêng (yếm + cốp Lead, chắn bùn vòm + đuôi tròn Vespa, yên phẳng + dải LED + mô-tơ bánh sau Evo200). Chân người lái đặt lên sàn để chân bằng IK 2 khớp.
- Test headless thêm 4 mục (biển dưới 12 km/h, Carnival, ngã tư, Cầu Sông Hàn): 31 mục.

## v0.6.0 – PR #5 (phụ lục)

### P0
- Xe CSGT: bị húc chỉ trượt và xoay quanh trục đứng, không lật/chúi, không nhấc quá 20 cm; xuất hiện cách người chơi tối thiểu 75 m, ô đặt xe phải trống (không nhà/cây/cột, không xe khác trong 14 m).
- Phím R: 3 giây bảo vệ. Xe CSGT trong bán kính 25 m đứng yên, xe ở xa giảm tốc dần khi tới gần; va chạm trong lúc này không cộng truy nã.
- Truy nã tự giảm: sau 12 giây không vi phạm thì mỗi 10 giây bớt 1 sao. Bị xe CSGT/xe AI húc khi mình không lao vào họ không bị tính là vi phạm.
- Camera đuổi dừng trước tường nhà/cây thay vì chui vào trong.

### P1
- Menu chọn xe bỏ các mục dùng thân xe tạm của mẫu khác; khi đang tải model thì không hiện khối thân tạm và biển số trôi.
- Đổi xe liên tiếp: model cũ bị gỡ ngay, lượt tải cũ bị hủy theo token.
- G63, CX-5: biển số bám mặt cản (dò 5 tia, lấy trung vị); CX-5 kính nóc/kính lái màu khói; Peugeot 2008 bỏ biển "I LOVE" gốc.
- Phím P: xe người chơi clone vật liệu sơn trước lần đổi màu đầu tiên.
- Ban đêm: vệt sáng mặt đường dưới mỗi cột đèn (một instanced mesh mỗi ô, không thêm nguồn sáng thật); thân rồng phát sáng vàng.
- Phím F/G: lửa và nước phun ra từ đầu mõm rồng, bay vượt vòm cầu nên thấy được từ điểm xuất phát phía tây.
- GPS Mỹ Khê: xe quay mũi ra biển; 370 dù che cắm trên dải cát.
- Test headless thêm 6 mục (CSGT spawn, CSGT phẳng, bảo vệ R, truy nã giảm, camera, Mỹ Khê).

## v0.6.0 – PR #5 (bổ sung nghiệm thu)

### Vật lý
- Thời gian trò chơi không chạy nhanh hơn 2 bước con `1/60 s` của `world.step`; code không có giới hạn FPS nào, tốc độ khung hình chỉ phụ thuộc máy.
- Teleport, đổi xe và phím R: vận tốc và vận tốc góc về 0, xe dựng thẳng đúng hướng, độ bền 100 %, mức truy nã 0, xe CSGT đang đuổi được thu hồi. Game không ghi gì vào `localStorage`.
- Biển báo đổ từ 1 km/h; xe mất 3–13 % tốc độ theo tốc độ va chạm.
- Chạm xe AI: sau mỗi bước con, vận tốc đứng của cả hai xe bị chặn ở 0,6 m/s, lắc ngang/dọc bị hãm và không xe nào được nâng quá 12 cm so với lúc chạm. Mục test "light AI bump" trước đây đạt/trượt thất thường (2/6 lần trượt ở bản `54b4109`); nay 8/8 lần đạt với ngưỡng chặt hơn.
- Test headless thêm 2 mục: "biển đổ khi chạm chậm" và "teleport/đổi xe reset xe".

### Hiệu năng
- Các chi tiết xe không có texture (hàng chục vật liệu mỗi xe) vẽ bằng 3 vật liệu dùng chung có màu theo đỉnh: BMW M4 của người chơi từ 86 xuống 40 mesh.
- Bảng F3 trước đây hiển thị thời gian khung hình đã bị chặn ở 50 ms nên không bao giờ xuống dưới 20 FPS; nay hiển thị thời gian khung hình thật.

### Xe và camera
- Kia K200: bỏ mảng hồng trên cabin/đuôi và decal chữ ngược trên cửa; biển trước nâng lên che biển gốc; camera nắp capo đặt trước cabin.
- Camera đuôi xe rút lại gần khi nhà/tường chắn giữa camera và xe.
- VF 5/6/7/8 vẫn dùng thân VF 9 (không còn dáng G-Wagen hay logo Mercedes); chưa có model VF 8 riêng.

### Cầu Rồng, bản đồ, POI
- Cầu Rồng: thêm đuôi rồng phía tây, 42 cột đèn trên cầu; bỏ 3 biển tên lơ lửng trên Cầu Rồng, Cầu Sông Hàn, Cầu Trần Thị Lý.
- `public/gis/danang_pois.json`: 26 địa điểm theo tọa độ OpenStreetMap (Nominatim) và 19 đoạn Đường 2 Tháng 9; vẽ trên bản đồ GPS và minimap.
- Minimap: QL1A có viền, nền cam và nhãn "QL1A".

## v0.6.0 – PR #5

### Hiệu năng và vật lý
- Collider tĩnh (nhà ống, bó vỉa, dải phân cách, cây, cột) gộp thành một body `STATIC` cho mỗi ô 36 m và mỗi nhóm va chạm; chỉ làm mới khi xe đi quá 15 m.
- Broadphase dạng lưới (`GridBroadphase`) thay `SAPBroadphase`, bỏ qua cặp tĩnh–tĩnh.
- `world.step(1 / 60, Math.min(dt, 0.05), 2)`.
- Mesh tĩnh của phố và công trình gộp theo vật liệu trong ô 160 m; xe AI và cây có LOD; tối đa 14 người đi bộ được vẽ trong 110 m.
- Đo ở `?qa&low`, Chrome SwiftShader: (-415, 14) 348 draw calls, 1,00 triệu tam giác, 1,6 ms/bước, 47 collider; (-1140, 364) 352 draw calls, 1,11 triệu tam giác, 1,2 ms/bước, 52 collider.

### Xe
- Xe CSGT: thân Mazda 3 trắng, tem, đèn nóc, biển xanh (file `oc_police_car.glb` cũ bị cắt cụt).
- Tài xế nửa thân trên ở ghế trái xe người chơi, tay và vai xoay theo góc lái; xe AI có bóng tài xế.
- Nội thất tối màu, kính khói (xe người chơi ~0,64, xe AI ~0,85).
- Biển số Việt Nam 43A (ô tô) / 43C (xe tải) đặt nổi trên cản, ẩn hoặc che biển nước ngoài có sẵn trong model.

### Người đi bộ
- Bỏ hẳn nón lá; test headless kiểm tra 0 nón lá trên mọi người đi bộ đã tải.
- Tuyến đi bộ nằm giữa phần vỉa hè trống, cách bồn cây ≥ 0,8 m và tường nhà ≥ 1,0 m.

### Nhà ống
- Atlas mặt tiền 24 kiểu trong một texture: 20 biển hiệu (Cà Phê, Hải Sản, Bánh Mì, Bún Chả Cá, Nhà Thuốc, Điện Thoại, Tạp Hóa, Thời Trang...), vân vữa tường, cửa lùi sâu có bóng. Hai nhà liền kề không trùng kiểu.

### Giao diện
- Bảng QA F3 dời xuống `top: 130px`, không chặn chuột; thẻ trợ giúp ẩn khi bảng QA mở.
- Nút cảm ứng ảo chỉ hiện trên thiết bị cảm ứng hoặc khi bấm nút "Cảm Ứng".

### Chưa làm trong bản này
- Tài xế chưa có IK tay; tay xoay cùng vô lăng theo góc lái.
- Khoảng 1,08 km tuyến xe AI vẫn cắt qua vật cản (xe phanh, lùi hoặc respawn).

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

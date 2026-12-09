// Vietnam showroom lineup (codes follow the "Bảng thống kê các dòng xe" sheet) + VinFast EVs.
// A dedicated GLB for a model goes in /public/models/lineup/<id>.glb and its id is listed in
// /public/models/lineup/manifest.json; until then the closest realistic body (`fallbackId`) is
// rescaled to the real length.

const car = (o) => ({
  groundOffsetY: -0.68,
  paintMatchers: ['carpaint', 'car_paint', 'paint', 'body', 'exterior'],
  nitroSpeed: o.maxSpeed + 40,
  nitroTorque: Math.round(o.torque * 1.55),
  ...o,
});

const bmw = (o) => car({ brand: 'BMW', group: 'BMW', defaultColor: 0x1e3a8a, ...o });
const mazda = (o) => car({ brand: 'Mazda', group: 'Mazda', defaultColor: 0x9f1239, fallbackId: 'mazda', ...o });
const kia = (o) => car({ brand: 'Kia', group: 'Kia', defaultColor: 0xe2e8f0, ...o });
const peugeot = (o) => car({ brand: 'Peugeot', group: 'Peugeot', defaultColor: 0x334155, ...o });
const vinfast = (o) =>
  car({ brand: 'VinFast', group: 'VinFast', isElectric: true, defaultColor: 0x0f766e, ...(o.id === 'vf3' ? {} : { plateY: -0.02, plateScale: 1.35 }), ...o });

export const VN_LINEUP = [
  bmw({ id: 'bmw_g20', code: 1, name: 'BMW 3 Series 330i (G20)', badge: 'ĐỨC • SEDAN HẠNG D', fallbackId: 'bmw', lengthMeters: 4.71, mass: 1550, maxSpeed: 250, torque: 9800, plate: '43A - 320.20', desc: 'Sedan thể thao "chuẩn mực" của BMW, cân bằng 50:50 và dẫn động cầu sau.' }),
  bmw({ id: 'bmw_g05', code: 2, name: 'BMW X5 xDrive40i (G05)', badge: 'ĐỨC • SAV CỠ LỚN', fallbackId: 'mercedes', lengthMeters: 4.92, mass: 2135, maxSpeed: 243, torque: 12800, plate: '43A - 505.05', desc: 'SUV hạng sang 7 chỗ, lưới tản nhiệt quả thận lớn và hệ dẫn động xDrive.' }),
  bmw({ id: 'bmw_g45', bodyFrom: 'bmw_g05', code: 3, name: 'BMW X3 M50 (G45)', badge: 'ĐỨC • SAV THẾ HỆ MỚI', fallbackId: 'mercedes', lengthMeters: 4.76, mass: 1980, maxSpeed: 250, torque: 12200, plate: '43A - 345.45', desc: 'X3 thế hệ thứ tư 2025, đèn LED kiểu mới và cụm màn hình cong. (Thân xe tạm: dùng dáng BMW X5 thu theo đúng chiều dài.)' }),
  bmw({ id: 'bmw_g60', code: 4, name: 'BMW 5 Series 530i (G60)', badge: 'ĐỨC • SEDAN DOANH NHÂN', fallbackId: 'bmw', lengthMeters: 5.06, mass: 1720, maxSpeed: 250, torque: 10400, plate: '43A - 530.60', desc: 'Sedan hạng E thế hệ mới, viền lưới tản nhiệt phát sáng Iconic Glow.' }),

  mazda({ id: 'mazda3', code: 5, name: 'New Mazda 3 Sedan', badge: 'NHẬT BẢN • SEDAN HẠNG C', lengthMeters: 4.66, mass: 1330, maxSpeed: 210, torque: 8600, plate: '43A - 333.33', desc: 'Thiết kế KODO tối giản, sedan hạng C bán chạy tại Đà Nẵng.' }),
  mazda({ id: 'mazda_cx5', plateFrontScale: 1.5, plateFrontY: 0.42, plateY: 0.17, code: 6, name: 'Mazda CX-5 Premium', badge: 'NHẬT BẢN • CUV 5 CHỖ', fallbackId: 'mercedes', lengthMeters: 4.55, mass: 1600, maxSpeed: 200, torque: 9400, plate: '43A - 555.55', desc: 'Mẫu CUV quốc dân, gầm cao vừa phải, vận hành êm.' }),
  mazda({ id: 'mazda_cx8', bodyFrom: 'mazda_cx5', code: 7, name: 'Mazda CX-8 Premium AWD', badge: 'NHẬT BẢN • SUV 7 CHỖ', fallbackId: 'mercedes', lengthMeters: 4.9, mass: 1830, maxSpeed: 196, torque: 10200, plate: '43A - 888.08', desc: 'SUV 3 hàng ghế cho gia đình, khoang rộng và cách âm tốt. (Thân xe tạm: dùng dáng CX-5 thu theo đúng chiều dài.)' }),
  mazda({ id: 'mazda_cx3', code: 8, name: 'Mazda CX-3 Luxury', badge: 'NHẬT BẢN • CUV ĐÔ THỊ', fallbackId: 'kia', lengthMeters: 4.28, mass: 1280, maxSpeed: 190, torque: 8000, plate: '43A - 303.03', desc: 'CUV cỡ nhỏ linh hoạt trong phố, xoay trở dễ dàng.' }),

  car({ id: 'mercedes_glc', bodyFrom: 'bmw_g05', inMenu: true, brand: 'Mercedes-Benz', group: 'Mercedes', code: null, name: 'Mercedes-Benz GLC 300 4MATIC (X254)', badge: 'ĐỨC • SUV HẠNG D', fallbackId: 'mercedes', lengthMeters: 4.72, mass: 1925, maxSpeed: 240, torque: 11800, defaultColor: 0xe2e8f0, plate: '43A - 300.54', desc: 'SUV hạng sang cỡ trung bán chạy nhất của Mercedes tại Việt Nam. (Thân xe tạm: dùng dáng BMW X5 thu theo đúng chiều dài, chưa có model GLC.)' }),

  kia({ id: 'kia_sorento_pe', code: 9, name: 'Kia Sorento (MQ4 PE)', badge: 'HÀN QUỐC • SUV 7 CHỖ 2024', fallbackId: 'mercedes', lengthMeters: 4.815, mass: 1850, maxSpeed: 205, torque: 10600, plate: '43A - 909.09', desc: 'Sorento nâng cấp với đèn LED dọc hình chữ T-shape mới.' }),
  kia({ id: 'kia_morning', code: 10, name: 'Kia Morning (JA PE)', badge: 'HÀN QUỐC • HATCHBACK HẠNG A', fallbackId: 'kia', lengthMeters: 3.595, mass: 960, maxSpeed: 165, torque: 6200, plate: '43A - 101.01', desc: 'Xe đô thị hạng A nhỏ gọn, dễ luồn lách trong hẻm.' }),
  kia({ id: 'kia_k3', code: 12, name: 'Kia K3 (BD)', badge: 'HÀN QUỐC • SEDAN HẠNG C', fallbackId: 'kia', lengthMeters: 4.64, mass: 1280, maxSpeed: 200, torque: 8200, plate: '43A - 121.21', desc: 'Sedan hạng C trẻ trung, mặt ca-lăng mũi hổ.' }),
  kia({ id: 'kia_sportage', code: 13, name: 'Kia Sportage (NQ5)', badge: 'HÀN QUỐC • CUV HẠNG C', fallbackId: 'mercedes', lengthMeters: 4.66, mass: 1600, maxSpeed: 200, torque: 9400, plate: '43A - 131.31', desc: 'Đèn boomerang, màn hình cong kép, SUV cỡ C hiện đại.' }),
  kia({ id: 'kia_carens', code: 14, name: 'Kia Carens (KY)', badge: 'HÀN QUỐC • MPV 7 CHỖ', fallbackId: 'mercedes', lengthMeters: 4.54, mass: 1500, maxSpeed: 185, torque: 8800, plate: '43A - 141.41', desc: 'MPV lai SUV 7 chỗ cho gia đình và chạy dịch vụ.' }),
  kia({ id: 'kia_soluto', bodyFrom: 'kia_k3', code: 15, name: 'Kia Soluto (AB)', badge: 'HÀN QUỐC • SEDAN HẠNG B', fallbackId: 'kia', lengthMeters: 4.3, mass: 1080, maxSpeed: 175, torque: 7000, plate: '43A - 151.51', desc: 'Sedan hạng B giá mềm, lựa chọn phổ biến cho taxi. (Thân xe tạm: dùng dáng Kia K3 thu theo đúng chiều dài.)' }),
  kia({ id: 'kia_seltos', code: 16, name: 'Kia Seltos (SP2i)', badge: 'HÀN QUỐC • SUV HẠNG B', fallbackId: 'mercedes', lengthMeters: 4.365, mass: 1350, maxSpeed: 190, torque: 8400, plate: '43A - 161.61', desc: 'SUV đô thị hạng B cá tính, đèn LED Star Map.' }),
  kia({ id: 'kia_sonet', code: 17, name: 'Kia Sonet (QY)', badge: 'HÀN QUỐC • SUV HẠNG A', fallbackId: 'kia', lengthMeters: 4.12, mass: 1180, maxSpeed: 175, torque: 7400, plate: '43A - 171.71', desc: 'SUV cỡ nhỏ gầm cao, gọn gàng cho phố đông.' }),
  kia({ id: 'kia_carnival', code: 18, name: 'Kia Carnival (KA4)', badge: 'HÀN QUỐC • MPV HẠNG SANG', fallbackId: 'mercedes', lengthMeters: 5.155, mass: 2050, maxSpeed: 200, torque: 11200, plate: '43A - 181.81', desc: 'MPV cỡ lớn cửa trượt điện, "chuyên cơ mặt đất" của gia đình Việt.' }),
  kia({ id: 'kia_sorento', code: 19, name: 'Kia Sorento (MQ4)', badge: 'HÀN QUỐC • SUV 7 CHỖ', fallbackId: 'mercedes', lengthMeters: 4.81, mass: 1830, maxSpeed: 205, torque: 10400, plate: '43A - 191.91', desc: 'Sorento thế hệ 4 với đèn hổ và hông xe vuốt cơ bắp.' }),

  peugeot({ id: 'peugeot_2008', code: 20, name: 'Peugeot 2008 GT (P24)', badge: 'PHÁP • SUV HẠNG B', fallbackId: 'kia', lengthMeters: 4.3, mass: 1300, maxSpeed: 195, torque: 8000, plate: '43A - 200.08', desc: 'Đèn LED "nanh sư tử" ba vạch, buồng lái i-Cockpit.' }),
  peugeot({ id: 'peugeot_5008', code: 21, name: 'Peugeot 5008 (P87)', badge: 'PHÁP • SUV 7 CHỖ', fallbackId: 'mercedes', lengthMeters: 4.64, mass: 1580, maxSpeed: 200, torque: 9200, plate: '43A - 500.08', desc: 'SUV 7 chỗ phong cách Pháp, ghế hàng ba linh hoạt.' }),
  peugeot({ id: 'peugeot_3008', code: 22, name: 'Peugeot 3008 (P84)', badge: 'PHÁP • SUV HẠNG C', fallbackId: 'mercedes', lengthMeters: 4.45, mass: 1500, maxSpeed: 200, torque: 9000, plate: '43A - 300.08', desc: 'SUV hạng C nổi bật với vô-lăng nhỏ và đèn hậu móng vuốt.' }),
  peugeot({ id: 'peugeot_408', code: 23, name: 'Peugeot 408 GT (P54)', badge: 'PHÁP • FASTBACK CROSSOVER', fallbackId: 'kia', lengthMeters: 4.69, mass: 1430, maxSpeed: 215, torque: 8800, plate: '43A - 408.08', desc: 'Crossover dáng fastback độc đáo, mâm xe hình cánh quạt.' }),

  { id: 'piaggio_liberty', code: 24, group: 'Xe máy', brand: 'Piaggio Liberty', name: 'Piaggio Liberty 125 ABS', badge: 'Ý • TAY GA BÁNH LỚN', isScooter: true, scooterVariant: 'piaggio_liberty', lengthMeters: 1.95, groundOffsetY: -0.68, mass: 1450, maxSpeed: 122, nitroSpeed: 160, torque: 8000, nitroTorque: 12800, defaultColor: 0xf1f5f9, plate: '43-K1 241.24', paintMatchers: [], desc: 'Tay ga bánh lớn 16 inch, sàn để chân phẳng, dáng thanh lịch.' },
  { id: 'piaggio_medley', code: 25, group: 'Xe máy', brand: 'Piaggio Medley', name: 'Piaggio Medley 150 S', badge: 'Ý • TAY GA CAO CẤP', isScooter: true, scooterVariant: 'piaggio_medley', lengthMeters: 2.01, groundOffsetY: -0.68, mass: 1450, maxSpeed: 132, nitroSpeed: 172, torque: 8400, nitroTorque: 13400, defaultColor: 0x18181b, plate: '43-K1 251.25', paintMatchers: [], desc: 'Tay ga cao cấp cốp rộng chứa vừa 2 mũ bảo hiểm, phanh ABS.' },
  { id: 'honda_vision', code: 27, group: 'Xe máy', brand: 'Honda Vision', name: 'Honda Vision 110 Smart Key', badge: 'XE TAY GA • HONDA VIỆT NAM', isScooter: true, scooterVariant: 'honda_vision', lengthMeters: 1.87, groundOffsetY: -0.68, mass: 1450, maxSpeed: 110, nitroSpeed: 148, torque: 7600, nitroTorque: 12200, defaultColor: 0xdc2626, plate: '43-K1 271.27', paintMatchers: [], desc: 'Tay ga nhỏ gọn bán chạy nhất Việt Nam, tiết kiệm xăng.' },

  { id: 'kia_k200', code: 29, group: 'Khác', brand: 'Kia K200', name: 'Xe tải Kia K200 Thùng Lửng', plateY: -0.1, plateScale: 1.45, badge: 'HÀN QUỐC • XE TẢI NHẸ 1.9 TẤN', procedural: 'truck', lengthMeters: 5.12, groundOffsetY: -0.68, mass: 1480, maxSpeed: 130, nitroSpeed: 155, torque: 9800, nitroTorque: 14000, defaultColor: 0xf8fafc, plate: '43C - 292.99', paintMatchers: [], desc: 'Xe tải nhẹ chở hàng phổ biến nhất trong phố, ca-bin lật.' },

  vinfast({ id: 'vf3', plateY: -0.21, plateScale: 1.55, plateFrontScale: 1, tailLamps: { y: 0.9, z: 0.5, w: 0.09, h: 0.09 }, name: 'VinFast VF 3', badge: 'VIỆT NAM • MINI SUV ĐIỆN', fallbackId: 'kia', lengthMeters: 3.19, mass: 1050, maxSpeed: 100, torque: 7600, defaultColor: 0xfacc15, plate: '43A - 003.33', desc: 'Mini SUV điện 4 chỗ dáng vuông cá tính, chạy phố siêu gọn.' }),
  vinfast({ id: 'vf5', bodyFrom: 'vf9', name: 'VinFast VF 5 Plus', badge: 'VIỆT NAM • SUV ĐIỆN HẠNG A', fallbackId: 'kia', lengthMeters: 3.967, mass: 1250, maxSpeed: 130, torque: 8200, plate: '43A - 005.55', desc: 'SUV điện đô thị hạng A, dải LED chữ V cánh chim đặc trưng. (Thân xe tạm: dùng dáng VF 9 thu theo đúng chiều dài.)' }),
  vinfast({ id: 'vf6', bodyFrom: 'vf9', name: 'VinFast VF 6 Plus', badge: 'VIỆT NAM • SUV ĐIỆN HẠNG B', fallbackId: 'mercedes', lengthMeters: 4.238, mass: 1550, maxSpeed: 160, torque: 9600, defaultColor: 0x2563eb, plate: '43A - 006.66', desc: 'SUV điện hạng B thiết kế bởi Torino Design, 201 mã lực. (Thân xe tạm: dùng dáng VF 9 thu theo đúng chiều dài.)' }),
  vinfast({ id: 'vf7', bodyFrom: 'vf9', name: 'VinFast VF 7 Plus AWD', badge: 'VIỆT NAM • SUV ĐIỆN HẠNG C', fallbackId: 'mercedes', lengthMeters: 4.545, mass: 1900, maxSpeed: 200, torque: 12600, defaultColor: 0xdc2626, plate: '43A - 007.77', desc: 'SUV điện dáng coupe, 2 mô-tơ 349 mã lực tăng tốc rất mạnh. (Thân xe tạm: dùng dáng VF 9 thu theo đúng chiều dài.)' }),
  vinfast({ id: 'vf8', bodyFrom: 'vf9', name: 'VinFast VF 8 Plus', badge: 'VIỆT NAM • SUV ĐIỆN HẠNG D', fallbackId: 'mercedes', lengthMeters: 4.75, mass: 2400, maxSpeed: 200, torque: 13000, defaultColor: 0x14532d, plate: '43A - 008.88', desc: 'SUV điện hạng D 2 mô-tơ 402 mã lực, mang thương hiệu Việt ra thế giới. (Thân xe tạm: dùng dáng VF 9 thu theo đúng chiều dài.)' }),
  vinfast({ id: 'vf9', name: 'VinFast VF 9 Plus', badge: 'VIỆT NAM • SUV ĐIỆN 7 CHỖ', fallbackId: 'mercedes', lengthMeters: 5.12, mass: 2800, maxSpeed: 200, torque: 14200, defaultColor: 0xf8fafc, plate: '43A - 009.99', desc: 'SUV điện full-size 7 chỗ, trần kính toàn cảnh, 402 mã lực.' }),
];

// Codes for the entries that already existed in the base catalog
// A model without a GLB of its own says so in its name wherever that name is shown
const LOOKALIKE = { bmw_g05: 'BMW X5', mazda_cx5: 'Mazda CX-5', kia_k3: 'Kia K3', vf9: 'VF 9' };
for (const spec of VN_LINEUP) {
  if (spec.bodyFrom) spec.name += ` (dáng ${LOOKALIKE[spec.bodyFrom] ?? spec.bodyFrom})`;
}

export const BASE_CATALOG_CODES = { kia: 11, vespa: 26, vinfast: 28 };

# danang-mega-drive-3d
Danang - Quangnam Mega Drive 3D: open-world driving game (Vite + Three.js + cannon-es)

## Danh sách xe (Vietnam lineup)

Danh mục xe nằm trong `src/vehicle/vietnamLineup.js`, gồm các mã 1–29 theo bảng thống kê và ô tô điện VinFast VF 3 / 5 / 6 / 7 / 8 / 9.
Dòng nào chưa có file 3D riêng thì game tạm dùng thân xe thật gần nhất (`fallbackId`), co giãn theo chiều dài thật.

Thêm model GLB thật cho một dòng xe:

```bash
npm run add-model -- vf8 ~/Downloads/vinfast_vf8.glb "VinFast VF8 — <tác giả> (<link Sketchfab>) — CC-BY 4.0"
```

Lệnh này nén model (meshopt + WebP), lưu vào `public/models/lineup/<id>.glb`, ghi id vào `manifest.json` và thêm dòng ghi công tác giả vào `public/ASSETS_CREDITS.md`.

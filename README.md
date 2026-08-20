# JSON Home Builder (Three.js)

Prototype web cho luồng `JSON → mô hình 3D → bố trí nội thất`.

## Chạy local

```powershell
cd E:\rhino\rhinocode\threejs-app
npm run dev
```

Mở địa chỉ Vite hiện trong terminal, chọn file `..\building.json`.

## Thao tác

- Chọn tầng và loại đồ ở sidebar.
- Bấm **Bật chế độ đặt đồ**, sau đó click vào sàn để đặt.
- Click một đồ đã đặt để chọn; dùng nút xoay hoặc xóa.
- Bấm **Tải JSON bố trí** để tải một JSON mới, có thêm `placed_furniture`.

Các tường, sàn, cửa/cửa sổ, giường và toilet có trong JSON gốc được dựng để xem. Nội thất mới hỗ trợ: giường, sofa, bàn, ghế, tủ và toilet.

# SAFFRON — Zamonaviy Restoran QR-Menyu va Ofitsiant Paneli

Restoranlar uchun mobil qurilmalarga moslashtirilgan, sodda va tushunarli **QR-Menyu**, **Ichki QR-kod Studiyasi** hamda real vaqtda ishlaydigan **Ofitsiant va Oshxona Paneli**.

## Imkoniyatlar
- **Mobil QR-Menyu (`index.html`)**: 3 tilda (`UZ`, `RU`, `EN`), tungi/kunduzgi rejim, qidiruv, kategoriyalar, savat va `10%` xizmat haqi hisoblash.
- **Taom va Ichimliklar (`js/data.js`)**: Milliy taomlar, Mangal & Steyk, Salatlar, Sho'rvalar, 8 xil Ichimliklar va Shirinliklar.
- **Izoh va yoqtirmaydigan narsalar**: Mijoz savat ichida `Piyozsiz`, `Achchiqsiz`, `Muzsiz`, `Ko'katsiz`, `Sarimsoqsiz`, `Kam tuzli` belgilarini tanlashi yoki erkin izoh yozishi mumkin.
- **Jonli Buyurtma Trekeri**: Buyurtma yuborilgach, mijoz ekranida holati (`Yuborildi → Tayyorlanmoqda → Tayyor → Yetkazildi`) avtomatik yangilanadi.
- **Ofitsiant va Oshxona Paneli (`panel.html`)**: Kelgan buyurtmalar, stol raqami, izoh/yoqtirmaydigan narsalar ogohlantirish bloki, ovozli signal va ofitsiant chaqiruvlari (`Ofitsiant`, `Hisob`, `Choy/Suv`, `Anjomlar`).
- **QR-kod Studiyasi**: Istalgan stol raqami (`1–99`) uchun QR-kod yaratish, PNG yuklab olish va chop etish.

## Ishga tushirish

```bash
python server.py
```

Server `http://localhost:8095` manzilida ishga tushadi:
- Mijozlar menyusi: `http://localhost:8095/?stol=07`
- Ofitsiant paneli: `http://localhost:8095/panel.html`

Ixtiyoriy: `data/public_url.txt` fayliga ochiq HTTPS manzil yozilsa, QR-kod generatori avtomatik shu manzildan foydalanadi.

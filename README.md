# Internet vositachi (relay)

Telefon kassa kompyuteriga **internet orqali** ulanadi. Kompyuter va telefon turgan Wi-Fi tarmoqlari bir xil bo'lishi shart emas.

Qanday ishlaydi:
- Kassa dasturi shu serverga o'zi ulanadi (kompyuterda kiruvchi ulanish kerak emas, brandmauer to'smaydi).
- Telefon sahifasi shu serverdan ochiladi. Telefon birinchi marta ulanganda kompyuterda **"Ruxsat berish"** oynasi chiqadi.
- Server ma'lumotni saqlamaydi: so'rov va javob faqat xotirada, bir necha soniyagacha.

## 1. Sinov (kompyuterda)

```
cd relay
npm install
npm test
```

`9/9 o'tdi` chiqishi kerak.

## 2. Serverga joylash (bepul, Render.com)

Render GitHub repozitoriyasidan ishlaydi, shuning uchun avval GitHub hisobi kerak.

1. Asosiy loyihada: `npm run build` va keyin `npm run relay:prepare` (telefon sahifasi `relay/public` ga tushadi).
2. `relay` papkasini (ichidagi `public` bilan birga) GitHub'ga yuklang.
3. Render.com da: **New → Web Service** → GitHub repozitoriyangizni tanlang.
4. Sozlamalar:
   - **Root Directory:** `relay`
   - **Build Command:** `npm install`
   - **Start Command:** `node server.mjs`
   - **Instance type:** Free
5. Deploy tugagach, Render sizga manzil beradi, masalan `https://kassa-relay.onrender.com`.

Eslatma: bepul rejada server bir necha daqiqa ishlatilmasa "uxlab" qoladi, birinchi ulanish 30–60 soniya olishi mumkin.

## 3. Kassa dasturiga ulash

Savdo → **Telefon skaner** → "Internet orqali ulanish" maydoniga manzilni yozing va **Saqlash** ni bosing. QR kod endi internet manzilini ko'rsatadi.

Telefonda QR ni skanerlang. Kompyuterda ruxsat oynasi chiqadi, **Ruxsat berish** ni bosing.

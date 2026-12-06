# ⏰ Deadline nazorati

Jamoa (4 xodim) uchun vazifalar va deadline'lar shabloni.
**React (Vite)** frontend + **Node.js** backend (Netlify Functions). Ma'lumotlar **Netlify Blobs**'da saqlanadi, alohida baza kerak emas.

## Imkoniyatlar

- **Kirish:**
  - **Boshliq** — login + parol (`boshliq`). Vazifa qo'shadi, tahrirlaydi, o'chiradi, xodimlarni boshqaradi
  - **Boshqalar** — **Google akkaunti** orqali. Birinchi marta kirganda boshliqqa **zayavka** boradi,
    boshliq qabul qilgandan keyingina sayt ochiladi. Ular faqat ko'radi (bu serverda ham tekshiriladi)
- **🔐 Foydalanuvchilar** paneli (faqat boshliq uchun):
  - **Zayavkalar** — qabul qilish / rad etish
  - **Foydalanuvchilar** — kimga ruxsat bor, oxirgi faollik, ruxsatni to'xtatish
  - **Kirishlar tarixi** — kim, qachon kirdi, saytni ochdi, zayavka yubordi; noto'g'ri parol bilan urinishlar ham yoziladi
- **📨 Telegram bot:**
  - xodimga yangi vazifa belgilansa, deadline o'zgarsa, vazifa o'tkazilsa yoki bekor qilinsa — xabar
  - xabardagi tugmalar: **▶️ Boshladim**, **✅ Bajarildi** — saytdagi holat ham o'zgaradi, admin'ga xabar boradi
  - xodim **✅ Bajarildi** bossa vazifa darhol yopilmaydi: admin'ga «Rostdan bajarildimi?» savoli
    **✅ Tasdiqlash / ↩️ Qaytarish** tugmalari bilan boradi (saytda ham shu tugmalar chiqadi).
    Tasdiqlansa — vazifa yopiladi, qaytarilsa — xodimga «qayta ishlang» xabari boradi
  - vazifa **kechikib** bajarilgan bo'lsa, admin tasdiqlaganda (saytda ham, botda ham) so'raladi:
    **⏰ kechikkan deb qolsin** (izoh ixtiyoriy) yoki **✅ o'z vaqtida deb hisoblansin** (uzrli sabab — izoh majburiy).
    Botda izoh keyingi oddiy xabar bilan yoziladi (`/bekor` — bekor qilish)
  - har kuni soat **9:00** da — kechikkan, bugungi va ertangi vazifalar haqida eslatma (admin'ga — umumiy holat)
  - saytga yangi zayavka kelsa — admin'ga **Qabul qilish / Rad etish** tugmalari bilan xabar
  - har oyning **1-kuni** — o'tgan oy yakuni: admin'ga butun jamoa (kim necha foiz), xodimga o'z natijasi
  - buyruqlar: `/vazifalar`, `/bugun`, `/hisobot` (shu oy; `/hisobot otgan` — o'tgan oy), `/hammasi` (admin)
- **📊 Hisobot bo'limi (svod)** — alohida sahifa (`#hisobot`): oy va xodim tanlanadi; jamoa natijasi, xodimlar reytingi,
  so'nggi 6 oy dinamikasi, svod jadvali va vazifalar ro'yxati; necha vazifa, necha foiz bajarildi,
  o'z vaqtida / kechikib / bajarilmagan; reyting, vazifalar ro'yxati, **Excel (CSV)** yuklab olish,
  **Chop etish**, admin uchun **Telegramga yuborish**. Hisobotga deadline'i shu oyga tushgan vazifalar kiradi
  - admin bajarilgan vazifaning natijasini **izoh bilan** qo'lda belgilashi mumkin (Hisobot → Vazifalar → **✏️ Natija**):
    masalan, uzrli sabab bilan kechikkan vazifani **«o'z vaqtida»** deb hisoblash yoki aksincha.
    Izoh hisobotda va CSV'da ko'rinadi, xodimga Telegram orqali xabar boradi
- **↩️ Qayta ishlashga qaytarish** — bajarilgan vazifada keyin xato topilsa (kartochkadagi ✓ ni bosish,
  vazifa oynasi yoki Hisobot → Vazifalar → **↩️ Qaytarish**): sabab yoziladi, **eski deadline saqlanadi**
  yoki **yangisi belgilanadi**. Eski yopilgan sana va deadline «Qaytarishlar tarixi»da qoladi,
  xodimga Telegram orqali sabab bilan xabar boradi
- Har bir xodim uchun alohida ustun, bajarilish foizi
- **Bir nechta xodimga bir xil vazifa**: «+ Yangi vazifa» oynasida bir nechta xodimni (yoki «Hammasini tanlash») belgilang —
  har biriga **alohida** nusxa yaratiladi (umumiy emas): har kim o'zi bajaradi, hisobotda alohida hisoblanadi, botga har biriga xabar boradi.
- Deadline'ga **soat** ham qo'yish mumkin (masalan **18:00 gacha**; tez tanlash: 10:00 / 13:00 / 18:00). Soat qo'yilmasa — kun oxirigacha.
  Soat o'tishi bilan vazifa «kechikkan» bo'ladi; hisobotda ham yopilgan payt shu soat bilan solishtiriladi
  (masalan, «Deadline'dan 2 soat 15 daqiqa keyin bajarildi»). Bot xabarlarida ham soat ko'rinadi.
- Deadline'gacha qolgan kun: **qizil** (kechikkan), **to'q sariq** (bugun), **sariq** (1–3 kun), **ko'k** (bir hafta ichida), **yashil**
- Statistika: faol, muddati o'tgan, 3 kun ichida, bajarilgan
- Filtrlar (Faol / Kechikkan / Bajarilgan / Hammasi), qidiruv, "Ro'yxat" ko'rinishi
- Muhimlik (Past / O'rta / Yuqori) va holat (Boshlanmagan / Jarayonda / Bajarildi)
- Xodimlar ismi va lavozimini o'zgartirish, xodim qo'shish
- Har 30 soniyada avtomatik yangilanadi, shuning uchun boshqalarning o'zgarishlari ham ko'rinadi

## Kompyuterda ishga tushirish (Netlifyga qo'yishdan oldin)

**Eng oson yo'li:** papkadagi **`start.bat`** faylini ikki marta bosing.
Birinchi marta kutubxonalar o'zi o'rnatiladi, keyin sayt brauzerda ochiladi (http://localhost:5173).

Yoki terminal orqali:

```bash
npm install
npm start
```

- Backend ham ishlaydi, ma'lumotlar `data/` papkasida saqlanadi (`board.json` — vazifalar, `users.json` — foydalanuvchilar, `log.json` — kirishlar tarixi).
- Boshliq paroli va `GOOGLE_CLIENT_ID` **`.env`** faylida (Bloknot bilan oching). O'zgartirsangiz, `start.bat`ni qayta ishga tushiring.
- Jamoadoshlar bir xil tarmoqda (Wi-Fi) bo'lsa, oynada chiqadigan **Network** manzilini (masalan `http://192.168.1.5:5173`) ochib ko'rishlari mumkin. Windows "Brandmauer" ruxsat so'rasa, **Частные сети / Private networks** uchun ruxsat bering.
- Kodni o'zgartirsangiz, sahifa o'zi yangilanadi.
- Hammasini boshidan boshlash uchun `data` papkasini o'chiring.
- Netlifyga qo'yganda bu lokal ma'lumot ko'chmaydi, sayt Netlify'da yangidan boshlanadi.

Netlify muhitini aynan o'zini sinash uchun (ixtiyoriy, Netlify CLI kerak):

```bash
npm install -g netlify-cli
npm run netlify      # http://localhost:8888
```

## Google orqali kirishni sozlash (bir marta)

Google'dan bepul **Client ID** olish kerak (5 daqiqalik ish):

1. [console.cloud.google.com](https://console.cloud.google.com) ga kiring → tepada **Select a project → New project** → nom bering (masalan `deadline-nazorati`) → **Create**.
2. **APIs & Services → OAuth consent screen** (yoki **Google Auth Platform → Branding**):
   - App name: `Deadline nazorati`, support email: o'z pochtangiz → saqlang.
   - **Audience** bo'limida **External** ni tanlang va **Publish app** tugmasini bosing (aks holda faqat "test users" ro'yxatidagilar kira oladi).
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - **Authorized JavaScript origins** ga quyidagilarni qo'shing:
     - `https://SIZNING-SAYTINGIZ.netlify.app` (Netlify bergan manzil)
     - `http://localhost:5173` va `http://localhost` (kompyuterda sinash uchun)
   - **Redirect URI kerak emas.** → **Create**
4. Chiqqan **Client ID** ni (`....apps.googleusercontent.com`) nusxa oling:
   - Netlify'da: `GOOGLE_CLIENT_ID` o'zgaruvchisiga (pastdagi jadval)
   - Kompyuterda: `.env` faylidagi `GOOGLE_CLIENT_ID=` qatoriga

> Client **Secret** kerak emas — faqat Client ID.

## Telegram bot

1. Telegram'da **@BotFather** ga yozing → `/newbot` → bot nomi (masalan `Topfin Deadline`) va username (oxiri `bot` bilan tugashi kerak, masalan `topfin_deadline_bot`).
2. BotFather bergan **token**ni (`123456789:AAH...`) Netlify'da **`TELEGRAM_BOT_TOKEN`** o'zgaruvchisiga yozing → **Trigger deploy**.
3. Saytga admin bo'lib kiring → **📨 Telegram** tugmasi:
   - **Botni saytga ulash** — bir marta bosiladi (bot xabarlarini saytga ulaydi)
   - **Telegram'da ulash** (Admin bo'limi) — o'zingizni ulang: zayavkalar va hisobotlar sizga keladi
   - har bir xodim yonidagi **🔗 Havolani nusxalash** — havolani o'sha xodimga Telegram'da yuboring. U bosib **Start** ni bossa — ulanadi
4. Tekshirish: xodimga vazifa qo'shing — unga botdan xabar kelishi kerak. **☀️ Eslatmani hozir yuborish** bilan ertalabki xabarni ham sinab ko'rishingiz mumkin.

> Bot faqat Netlify'dagi saytda to'liq ishlaydi (Telegram kompyuteringizdagi `localhost`ga ulana olmaydi).
> Ertalabki eslatma Netlify Scheduled Functions orqali yuboriladi (`netlify/functions/daily-reminder.mjs`, 04:00 UTC = 09:00 Toshkent).
> Token maxfiy: uni hech kimga bermang. Tasodifan oshkor bo'lsa — @BotFather → `/revoke` bilan yangilang.

## Netlifyga joylash

### 1-qadam: sozlamalar (majburiy!)

`.env` fayli Netlifyga yuklanmaydi, shuning uchun parollarni Netlify'ning o'zida yozish kerak:
**Site configuration → Environment variables → Add a variable**

| Nomi | Qiymati |
|---|---|
| `ADMIN_LOGIN` | boshliq logini (yozmasangiz: `boshliq`) |
| `ADMIN_PASSWORD` | boshliq paroli |
| `GOOGLE_CLIENT_ID` | Google'dan olingan Client ID (yuqoriga qarang) |
| `TELEGRAM_BOT_TOKEN` | @BotFather bergan token (ixtiyoriy, bot uchun) |
| `SESSION_SECRET` | uzun tasodifiy matn (30+ belgi) |

Qo'shgandan yoki o'zgartirgandan keyin **Deploys → Trigger deploy** bosing. Boshliq paroli o'zgarsa, hamma (Google orqali kirganlar ham) qaytadan kirishi kerak bo'ladi.
Avvalgi `VIEWER_LOGIN` / `VIEWER_PASSWORD` endi ishlatilmaydi — ularni o'chirib tashlashingiz mumkin.

### 2-qadam: joylash

**1-usul: GitHub orqali (tavsiya etiladi)**
1. Papkani GitHub'ga yuklang (GitHub Desktop orqali ham bo'ladi).
2. [app.netlify.com](https://app.netlify.com) → **Add new site → Import an existing project** → repozitoriyani tanlang.
3. Sozlamalar `netlify.toml`dan avtomatik olinadi (build: `npm run build`, publish: `dist`). **Deploy** tugmasini bosing.

**2-usul: CLI orqali**
```bash
netlify login
netlify init         # yangi sayt yaratadi
netlify deploy --prod
```

> ⚠️ `dist` papkasini qo'lda sudrab tashlash (drag & drop) **ishlamaydi**, chunki backend funksiyasi yuklanmaydi.

## Fayllar tuzilishi

```
start.bat                   — kompyuterda ishga tushirish (ikki marta bosing)
.env                        — kompyuterdagi login/parollar (.env.example — namuna)
netlify/functions/api.mjs   — Netlify'dagi backend (Netlify Blobs'da saqlaydi)
vite.config.js              — kompyuterdagi backend (data/*.json'da saqlaydi)
shared/handler.js           — API: vazifalar, zayavkalar, kirishlar tarixi (ikkalasi uchun umumiy)
shared/auth.js              — admin paroli, kirish kaliti, Google tokenini tekshirish
shared/telegram.js          — Telegram bot: xabarlar, tugmalar, buyruqlar, ertalabki eslatma
shared/store.js             — saqlangan ma'lumotlar bilan ishlash yordamchilari
netlify/functions/daily-reminder.mjs — har kuni 9:00 dagi eslatma (cron)
shared/board.js             — vazifalar qoidalari va tekshiruvi
src/App.jsx                 — asosiy sahifa
src/components/             — kartochka, oynalar, ro'yxat, kirish sahifasi, foydalanuvchilar paneli
src/utils.js                — sana formatlash, deadline ranglari
src/styles.css              — dizayn
```

## Muhim eslatma

- Ruxsati to'xtatilgan odam keyingi yangilanishda (30 soniya ichida) saytdan chiqarib yuboriladi.
- "Saytni ochdi" yozuvi har 30 soniyalik yangilanishda emas, 30 daqiqadan ko'p tanaffusdan keyin qayta ochilganda yoziladi. "Oxirgi faollik" esa ~5 daqiqa aniqlikda ko'rinadi.
- Tarixda oxirgi 1000 ta yozuv saqlanadi.
- Kirgandan keyin brauzer 30 kun eslab qoladi. Boshqa kompyuterda bo'lsangiz, ishingiz tugagach **Chiqish** tugmasini bosing.
- Kuchli parol tanlang: kamida 8–10 belgi, harf va raqam aralash.
- `.env` faylini hech kimga yubormang va GitHub'ga yuklamang (`.gitignore`da allaqachon bor).

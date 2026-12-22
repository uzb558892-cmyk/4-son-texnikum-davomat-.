4-SON TEXNIKUM DAVOMAT — APP LOCK PATCH

Qo‘shiladi/yangilanadi:
- src/context/AppLockContext.tsx
- src/components/AppLockScreen.tsx
- src/components/AppLockSettings.tsx
- src/components/PatternInput.tsx
- src/main.tsx
- src/pages/Settings.tsx

Supabase, migration, ai-assistant Edge Function, .bak va .zaxira fayllariga tegilmagan.
PIN va grafik kalit PBKDF2-SHA-256 orqali Web Crypto bilan xeshlanadi. Sozlama origin + user ID bo‘yicha localStorage'da saqlanadi.
WebAuthn assertion lokal ochiq kalit bilan tekshiriladi; faqat HTTPS/localhost va mos qurilma/brauzerda ishlaydi.

TEKSHIRUV CHEKLOVI:
Ushbu ish muhiti npm paketlarini o‘rnatolmadi (npm install vaqt tugashi bilan to‘xtadi). Shu sababli TypeScript/Vite build muvaffaqiyatli deb tasdiqlanmagan. Loyihada npm install va npm run build bajarilishi shart.

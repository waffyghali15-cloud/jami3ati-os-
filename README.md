# جامعتي OS — النظام الأكاديمي الذكي

مشروع مقسّم معمارياً (Modular ES Modules) مع فصل كامل بين الواجهة (`src/`) والخادم وقاعدة البيانات (`supabase/`).
مفتاح Groq محمي بالكامل داخل Supabase Edge Function (`ai-gateway`) بحيث يعمل التطبيق في سوريا **بدون VPN**.

## 1. إعداد قاعدة البيانات (Supabase)
1. افتح لوحة مشروعك في Supabase وانتقل إلى **SQL Editor**.
2. انسخ محتوى الملف `supabase/migrations/001_initial_schema.sql` ونفّذه (**Run**).

## 2. نشر بوابة الذكاء الاصطناعي (`ai-gateway`) بدون VPN
1. أضف المتغير السري `GROQ_API_KEY` في Supabase:
   - من اللوحة: **Edge Functions** ← **Secrets** ← أضف `GROQ_API_KEY` بقيمة مفتاح Groq الخاص بك.
   - أو عبر الطرفية:
     ```bash
     supabase login
     supabase link --project-ref pkgolwkbfryxrhkpczye
     supabase secrets set GROQ_API_KEY=gsk_YOUR_KEY_HERE
     ```
2. انشر الدالة `supabase/functions/ai-gateway/index.ts`:
   ```bash
   supabase functions deploy ai-gateway
   ```
   (أو عبر المحرر المباشر في لوحة Supabase باسم `ai-gateway`).

## 3. التشغيل المحلي
بما أن المشروع يستخدم ES Modules، شغّله عبر خادم محلي (وليس بفتح `index.html` مباشرة كملف):
```bash
npm install
npm run dev
```
أو عبر Python مباشرة دون npm:
```bash
python3 -m http.server 8080
```
ثم افتح `http://localhost:8080`.

## 4. البناء لتطبيق أندرويد (Capacitor)
```bash
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "جامعتي" "com.jami3ati.os" --web-dir=dist
npx cap add android
npx cap sync
```

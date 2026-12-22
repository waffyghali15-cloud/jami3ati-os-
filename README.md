# جامعتي OS — الإصدار المفكّك v65 (قارئ PDF الاحترافي + Sepia + قص الهوامش + تظليل 4 ألوان + قص ذكي)

تم تفكيك التطبيق بالكامل إلى وحدات مستقلة بحيث يمكن إصلاح أو تطوير أي قسم أو تبويب أو أداة دون لمس باقي الملفات.

## خريطة الملفات

### الهيكل والـ PWA
- `index.html`: الهيكل النظيف فقط (Topbar + View + Bottom Nav + Overlays + Modal Root).
- `manifest.json`: تعريف تطبيق PWA مع الأيقونات الحقيقية (`icon-192.png`, `icon-512.png`).
- `sw.js`: Service Worker (`jami3ati-v65`) يخزّن جميع الملفات المفككة والأيقونات + إشعارات الجوال التفاعلية للمنبّه (`notificationclick`, `snooze`, `dismiss`).

### الأنماط (CSS)
- `css/tokens.css`: الألوان الفاتحة والداكنة وألوان الخلفيات المتناسقة مع الأعلى والأسفل.
- `css/layout.css`: التناسب التام مع الشاشة (`100dvh`/`100vw`) بدون تمرير أفقي أو تمدد عمودي + `safe-area-inset`.
- `css/components.css`: البطاقات، الأزرار، الحقول، التنبيهات، ونافذة تأكيد الخروج.
- `css/views.css`: أنماط المواد، قارئ PDF، المحادثة، الاختبار، الأدوات، ووضع الصوت.

### النواة والخدمات (Core & Services)
- `js/core/config.js`: إعدادات التطبيق (خالٍ من أي مفاتيح سرية).
- `js/core/utils.js`: أدوات التنسيق، Markdown، Toast، نافذة التأكيد، ومزامنة ألوان شريط النظام (`theme-color`).
- `js/core/storage.js`: IndexedDB (`kv`, `pdfs`, `files`) + عزل الحسابات + مزامنة Supabase.
- `js/core/router.js`: التنقل بين التبويبات الخمسة + زر الرجوع في أندرويد + نافذة تأكيد الخروج.
- `js/services/auth.js`: المصادقة السحابية والدخول المحلي.
- `js/services/llm.js`: محرك الذكاء المرن (Groq, Cerebras, Gemini, OpenRouter).
- `js/services/pdf-engine.js`: استخراج PDF عربي RTL مصحّح + كاشف تشويه + OCR + قارئ PDF مدمج + تصدير PDF.
- `js/services/pdf-pro.js`: ميزات قارئ PDF الاحترافي (`Sepia`/ليلي، قص الهوامش التلقائي، شريط المصغّرات، التظليل الدلالي بأربعة ألوان، الملاحظات اللاصقة، والقص الذكي Smart Snip).
- `js/services/gemini-tts.js`: محرك أصوات Gemini 3.8 TTS الحديثة (صوت واحد وحوار بودكاست ثنائي، كاش أوفلاين IndexedDB، تغليف PCM/WAV، وبوابة `ai-gateway`).
- `js/services/voice.js`: النطق والتعرف الصوتي ووضع الصوت الحي (مع ارتداد تلقائي لصوت المتصفح).
- `js/services/fsrs.js`: المراجعة المتباعدة FSRS والـ XP والشارات.

### التبويبات الرئيسية (Views)
- `js/views/home.js` — الرئيسية
- `js/views/subjects.js` — المواد وحقيبة المادة الموحّدة (المحاضرات | الحضور والجدول | الملخص والأداء)
- `js/views/lectures.js` — المحاضرات وقارئ ومصدّر PDF
- `js/views/chats.js` — المحادثات العامة
- `js/views/tools-hub.js` — شبكة الأدوات
- `js/views/settings.js` — الإعدادات والحساب والنسخ الاحتياطي الكامل

### الأدوات المستقلة (Tools)
- `js/tools/subject-podcast.js` — استوديو البودكاست والصوت الحرفي الكامل داخل بوابة المواد (متابعة من حيث توقفت + استخراج فوري PDF للنص + تحميل WAV/PDF/TXT/حزم)
- `js/tools/error-log.js` — دفتر أخطائي التلقائي (يلتقط أخطاء الاختبارات والأخطاء الواثقة + تحويل لبطاقات FSRS + إعادة اختبار)
- `js/tools/global-search.js` — البحث الشامل الفوري عبر المحاضرات، البطاقات، الأسئلة، الأخطاء، المحادثات، المقارنات، الواجبات، والمراجع
- `js/tools/compare-table.js` — مولّد جداول المقارنة التلقائي (ذكاء اصطناعي + محرر يدوي أوفلاين + Markdown/PDF/بطاقات)
- `js/tools/backup.js` — النسخ الاحتياطي والاستعادة الكاملة (محرك ZIP STORE نقي لبياناتك وملفات PDF + JSON + معاينة ودمج آمن)
- `js/tools/attendance.js` — جدول الدوام الأسبوعي الملوّن (نظري/عملي) + عدّاد الغياب والحرمان + تقرير ساعات المذاكرة الأسبوعي
- `js/tools/tests.js` — الاختبارات
- `js/tools/life.js` — حياتي والجدول والتذكيرات
- `js/tools/cards.js` — بطاقات FSRS
- `js/tools/progress.js` — إنجازاتي والشارات
- `js/tools/homework.js` — الواجبات
- `js/tools/gpa.js` — المعدل التراكمي
- `js/tools/calculator.js` — الحاسبة العلمية
- `js/tools/wikipedia.js` — ويكيبيديا
- `js/tools/timer.js` — مؤقت البومودورو المرتبط بالمواد وساعات المذاكرة
- `js/tools/alarm.js` — المنبّه الحديث بإشعارات الجوال
- `js/tools/refs.js` — الكتب والمراجع
- `js/tools/ai-providers.js` — مزوّدو الذكاء

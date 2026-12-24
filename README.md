# جامعتي OS — الإصدار المفكّك v71 (المكتبة الأكاديمية — 5 محركات متكاملة)

تم تفكيك التطبيق بالكامل إلى وحدات مستقلة بحيث يمكن إصلاح أو تطوير أي قسم أو تبويب أو أداة دون لمس باقي الملفات.

## خريطة الملفات

### الهيكل والـ PWA
- `index.html`: الهيكل النظيف فقط (Topbar + View + Floating Pill Dock + Overlays + Modal Root).
- `manifest.json`: تعريف تطبيق PWA مع الأيقونات الحقيقية (`icon-192.png`, `icon-512.png`).
- `assets/art/`: 12 لوحة تحريرية حصرية محسّنة للأوفلاين لكل بوابة وقسم (`hero-sanctuary`, `auth-library`, `portal-subjects`, `portal-assistant`, `portal-profile`, `portal-podcast`, `tools-atelier`, `empty-desk`, `cat-study`, `cat-plan`, `cat-studio`, `cat-focus`).
- `sw.js`: Service Worker (`jami3ati-v71`) يخزّن جميع الملفات المفككة والأيقونات والرسوم + إشعارات الجوال التفاعلية للمنبّه (`notificationclick`, `snooze`, `dismiss`).

### الأنماط (CSS)
- `css/tokens.css`: الهوية الملكية (Silk Ivory & Royal Aegean Sapphire + Champagne Brass / Midnight Observatory) + 4 أجواء اختيارية متناسقة.
- `css/layout.css`: التناسب التام مع الشاشة (`100dvh`/`100vw`)، الملمس الورقي الدقيق، ورصيف التنقل الزجاجي العائم + `safe-area-inset`.
- `css/components.css`: البطاقات، الأزرار، الرموز ثنائية الطبقة (`.ui-ico`)، الحقول، التنبيهات، ونافذة تأكيد الخروج.
- `css/views.css`: أنماط المصادقة المعمارية، البوابات المصوّرة، بطاقات الفئات، المواد، البودكاست، قارئ PDF، المحادثة، الاختبار، والأدوات.

### النواة والخدمات (Core & Services)
- `js/core/config.js`: إعدادات التطبيق (خالٍ من أي مفاتيح سرية).
- `js/core/utils.js`: أدوات التنسيق، Markdown، Toast، نافذة التأكيد، ومزامنة ألوان شريط النظام (`theme-color`).
- `js/core/ui-icons.js`: مكتبة رموز sculptural duotone SVG عالية الجودة خالية من الإيموجي العادية.
- `js/core/ui-art.js`: رسوم SVG ناعمة (مخطط مساحي انسيابي، حلقة التقدّم، ميدالية الحرف، الحالة الفارغة الفنية، والأسهم التحريرية).
- `js/core/storage.js`: IndexedDB (`kv`, `pdfs`, `files`) + عزل الحسابات + مزامنة Supabase.
- `js/core/router.js`: التنقل بين التبويبات الخمسة (`اليوم` | `موادي` | `المساعد` | `الأدوات` | `حسابي`) + زر الرجوع في أندرويد + نافذة تأكيد الخروج.
- `js/services/auth.js`: المصادقة السحابية والدخول المحلي.
- `js/services/llm.js`: محرك الذكاء المرن (Groq, Cerebras, Gemini, OpenRouter).
- `js/services/pdf-engine.js`: استخراج PDF عربي RTL مصحّح + كاشف تشويه + OCR + قارئ PDF مدمج + تصدير PDF.
- `js/services/pdf-pro.js`: قارئ PDF الاحترافي (`Sepia`/ليلي، قص الهوامش، المصغّرات، التظليل الذكي بـ 4 ألوان، ممحاة وتراجع ومسح الكل، الملاحظات اللاصقة، القص الذكي، وإعطاء الأولوية للمعلّم عليه في الذكاء الاصطناعي).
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
- `js/tools/tests.js` — محرك الاختبارات الجامعية الصارم (مستويات صعوبة، تدقيق اقتباس حرفي صفر-توكن، تصحيح أرقام الصفحات، وقفزة للصفحة)
- `js/tools/life.js` — حياتي والجدول والتذكيرات
- `js/tools/cards.js` — بطاقات FSRS
- `js/tools/progress.js` — إنجازاتي والشارات
- `js/tools/homework.js` — الواجبات
- `js/tools/gpa.js` — المعدل التراكمي
- `js/tools/calculator.js` — الحاسبة العلمية
- `js/tools/wikipedia.js` — ويكيبيديا
- `js/tools/timer.js` — مؤقت البومودورو المرتبط بالمواد وساعات المذاكرة
- `js/tools/alarm.js` — المنبّه الحديث بإشعارات الجوال
- `js/tools/refs.js` — المكتبة الأكاديمية (بحث مفصول لا يغلق لوحة المفاتيح، تعديل المراجع، عارض صور مدمج، منع تكرار OpenLibrary، وتفويض أحداث بـ `data-id`)
- `js/tools/book-studio.js` — محركات المكتبة الأكاديمية الخمسة (استيراد وتدقيق صفحة بصفحة + حفظ `book_pg_<id>_<n>` وإنقاذ `VisionOcr`، فهرسة 4 طبقات تشمل فهرس آخر الكتاب وفرض البدء من ص 1، وعي شامل `bookIndex` + Local RAG، معادلات KaTeX متعددة الأسطر وأبيات شعرية بلا تداخل روابط وتنظيف LaTeX للصوت، وبوابة تحقق مزدوجة ضد قلب النفي والهلوسة)
- `js/tools/ai-providers.js` — مزوّدو الذكاء

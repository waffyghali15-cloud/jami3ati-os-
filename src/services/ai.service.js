import { getSupabase } from '../config/supabase.js';
import { STATE, getData } from '../core/store.js';
import { isUpcoming, examTs } from '../core/utils.js';

export function buildStudentMemoryPrompt() {
  const u = STATE.user || {};
  const d = getData();
  const upcoming = d.exams.filter(isUpcoming).sort((a, b) => examTs(a) - examTs(b)).slice(0, 3);
  const weak = d.results.filter((r) => r.pct < 65).map((r) => `${r.subject} (${r.pct}%)`);
  const lines = [
    `بيانات الطالب: ${u.name || 'طالب'} | السنة: ${u.year || ''} | الكلية: ${u.fac || ''} | التخصص: ${u.maj || ''} | المعدل المستهدف: ${u.goal || 85}%.`,
    `عدد المحاضرات المخزنة: ${d.lectures.length} | عدد الأسئلة المحفوظة: ${d.myQuestions.length}.`,
  ];
  if (upcoming.length) {
    lines.push(`الامتحانات القادمة: ${upcoming.map((e) => `${e.subject} بتاريخ ${e.date}`).join('، ')}.`);
  }
  if (weak.length) {
    lines.push(`مواد تحتاج تقوية: ${weak.slice(-4).join('، ')}.`);
  }
  return lines.join('\n');
}

/**
 * استدعاء بوابة الذكاء الاصطناعي عبر Supabase Edge Function (ai-gateway)
 * لا يوجد مفتاح Groq في الواجهة — يعمل بدون VPN عبر خادم Supabase الأوروبي.
 */
export async function callAI({ task = 'chat', messages, temperature = 0.3, max_tokens = 2048 }) {
  const sb = getSupabase();
  if (!sb) throw new Error('الربط السحابي غير مهيأ');

  const { data, error } = await sb.functions.invoke('ai-gateway', {
    body: { task, messages, temperature, max_tokens },
  });

  if (error) {
    throw new Error(error.message || 'تعذّر الاتصال ببوابة الذكاء الاصطناعي (تأكد من نشر ai-gateway)');
  }
  if (data && data.error) {
    throw new Error(data.error);
  }
  if (!data || !data.content) {
    throw new Error('استجابة فارغة من خادم الذكاء الاصطناعي');
  }
  return data.content;
}

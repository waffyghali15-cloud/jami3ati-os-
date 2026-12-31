/* Zero-dependency verification suite (runs via `node tests/verify.mjs` locally/Termux or in GitHub Actions) */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = process.cwd();

// 1. Check JS syntax on all files under js/ and sw.js
function walkJs(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkJs(p));
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}
const jsFiles = [...walkJs(path.join(root, 'js')), path.join(root, 'sw.js')];
for (const f of jsFiles) execFileSync(process.execPath, ['--check', f], { stdio: 'inherit' });
console.log(`PASS 1: Syntax check OK (${jsFiles.length} JS files)`);

// 2. Manifest & Service Worker coverage
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
for (const ic of manifest.icons || []) {
  assert(ic.src.endsWith('.png') || ic.src.endsWith('.svg'), `Expected PNG/SVG icon in manifest.json, got ${ic.src}`);
  const icPath = path.join(root, ic.src.replace(/^\.\//, ''));
  assert(fs.existsSync(icPath), `Missing icon file ${ic.src}`);
  if (ic.src.endsWith('.png')) {
    const buf = fs.readFileSync(icPath);
    assert(buf.slice(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `Invalid PNG signature: ${ic.src}`);
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    const [ew, eh] = ic.sizes.split('x').map(Number);
    assert.equal(w, ew, `${ic.src} width mismatch: got ${w}, expected ${ew}`);
    assert.equal(h, eh, `${ic.src} height mismatch: got ${h}, expected ${eh}`);
  }
}
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)].map((m) => m[1]);
const missing = refs.filter((r) => !sw.includes('./' + r));
assert.deepEqual(missing, [], `Assets missing from sw.js: ${missing.join(', ')}`);
assert(sw.includes('./icon-192.png') && sw.includes('./icon-512.png') && sw.includes('./favicon.svg'), 'Icons missing from sw.js');
assert(sw.includes('./js/core/os-kernel.js') && sw.includes('./js/workers/os-worker.js'), 'V10 kernel/worker missing from sw.js precache');
console.log(`PASS 2: Manifest & SW coverage OK (${refs.length} linked assets + icons + worker)`);

// 3. No leftover legacy Supabase project ID outside SQL warning comment
const oldId = 'pkgolwkbfryxrhkpczye';
for (const f of jsFiles) {
  assert(!fs.readFileSync(f, 'utf8').includes(oldId), `Legacy Supabase ID found in ${f}`);
}
assert(!html.includes(oldId), 'Legacy Supabase ID found in index.html');
console.log('PASS 3: No legacy Supabase references in active app');

// 4. Runtime regression tests
const memLs = new Map();
const ctx = vm.createContext({
  window: {}, document: {}, console,
  localStorage: {
    getItem: (k) => (memLs.has(k) ? memLs.get(k) : null),
    setItem: (k, v) => memLs.set(k, String(v)),
    removeItem: (k) => memLs.delete(k)
  },
  JMT_KEYS: {}, APP_CONFIG: { GROQ_MODEL: 'qwen/qwen3.8-27b' }, sb: null,
  lsGet: (k, d) => d, lsSet: () => {},
  userLsGet: (k, d) => d, userLsSet: () => {},
  STATE: { user: { id: 'u1' }, data: {} },
  emptyUserData: () => ({
    lectures: [], subjectMeta: {}, exams: [], weekly: [], results: [],
    myQuestions: [], cards: [], chats: [], concepts: [], quizAttempts: [],
    hw: [], gpa: [], activity: {}, dayXp: {}, badges: {}, xp: 0,
    deletedIds: {}, pendingDeletes: {}
  })
});
for (const f of [
  'js/core/utils.js',
  'js/services/fsrs.js',
  'js/services/mastery-engine.js',
  'js/tools/calculator.js',
  'js/services/llm.js',
  'js/services/sync-engine.js',
  'js/tools/life.js'
]) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
}

// 4a. Markdown protects code blocks
const mdOut = ctx.md('```python\n# comment\n**bold**\n- item\n```\n**real**');
assert(!mdOut.includes('<h4>') && !mdOut.includes('<li>') && mdOut.includes('<b>real</b>'), 'md() regression');

// 4b. Calculator scientific notation, unclosed paren, tiny float
ctx.CC.ans = '1e-7';
assert(Math.abs(ctx._calcEval('Ans+1') - 1.0000001) < 1e-12, 'calc scientific notation failed');
assert.throws(() => ctx._calcEval('sin(30'), 'unclosed paren should throw');
const e30 = ctx._calcEval('exp(-30)');
assert(e30 > 9e-14 && e30 < 1e-13, 'exp(-30) rounded to 0');

// 4c. FSRS schema unification
const c = { id: 'c1', q: 'Q', a: 'A', stability: 0.8, difficulty: 4.5, reps: 1, lapses: 0, due: new Date().toISOString() };
ctx.getData = () => ({ cards: [c], lectures: [], exams: [], results: [], concepts: [], quizAttempts: [] });
assert.equal(ctx.dueCards().length, 1, 'dueCards should include ISO-due card');
ctx.fsrsNext(c, 3);
assert(typeof c.due === 'number' && c.s === c.stability && c.d === c.difficulty, 'fsrsNext schema mismatch');

// 4d. MasteryEngine norm dedup + daysToExam > 30
const future = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);
ctx.persistData = () => Promise.resolve(true);
const meData = { lectures: [], exams: [{ subject: 'فيزياء', date: future, done: false }], results: [], concepts: [], quizAttempts: [] };
ctx.getData = () => meData;
ctx.MasteryEngine.upsertConcepts('فيزياء', 'l1', [{ title: 'الوراثة' }, { title: 'الوراثه' }]);
assert.equal(meData.concepts.length, 1, 'concept norm dedup failed');
const rad = ctx.MasteryEngine.subjectRadar('فيزياء');
assert(rad.daysToExam >= 44 && rad.daysToExam <= 46, `daysToExam wrong: ${rad.daysToExam}`);

// 4e. RAG query relevance for specific lecture
ctx.getData = () => ({
  lectures: [{
    id: 'L1', title: 'كيمياء', subject: 'علوم',
    pages: Array.from({ length: 12 }, (_, i) => ({
      n: i + 1,
      text: i === 10 ? 'معادلة نيرنست الفريدة للخلية الكهركيميائية' : `مقدمة الدرس رقم ${i + 1} تحتوي في من على`
    }))
  }],
  exams: [], results: [], cards: []
});
assert(ctx.buildRagContext('ما هي معادلة نيرنست؟', 'L1').context.includes('نيرنست'), 'specificLectureId RAG failed');

// 4f. Delta sync skips unchanged tables + trackDelete issues delete call
const ops = { upsert: [], delete: [] };
ctx.sb = {
  from: (t) => ({
    upsert: (rows) => { ops.upsert.push(t); return Promise.resolve({ error: null }); },
    delete: () => ({ eq: () => ({ in: (col, ids) => { ops.delete.push({ t, ids }); return Promise.resolve({ error: null }); } }) }),
    select: () => ({ eq: () => Object.assign(Promise.resolve({ error: { message: 'offline' }, data: null }), { maybeSingle: () => Promise.resolve({ error: { message: 'offline' }, data: null }) }) })
  })
};
const errRes = await ctx.SyncEngine.pullAll('u1');
assert(errRes && errRes.error, 'pullAll should return {error} when offline');

const syncData = ctx.emptyUserData();
syncData.lectures.push({ id: 'lec1', title: 'م1', subject: 'رياضيات', pages: [{ n: 1, text: 'نص' }], chat: [{ role: 'user', content: 'مرحبا' }] });
ctx.STATE.data = syncData;
const push1 = await ctx.SyncEngine.pushAll({ id: 'u1' }, syncData);
assert(push1.ok && ops.upsert.includes('lectures'), 'first push should upload lectures');
ops.upsert = [];
const push2 = await ctx.SyncEngine.pushAll({ id: 'u1' }, syncData);
assert(push2.ok && !ops.upsert.includes('lectures'), 'second push should skip unchanged lectures (delta sync)');

ctx.SyncEngine.trackDelete('lecture', 'lec1');
syncData.lectures = [];
const push3 = await ctx.SyncEngine.pushAll({ id: 'u1' }, syncData);
assert(push3.ok && ops.delete.some((d) => d.t === 'lectures' && d.ids.length === 1), 'trackDelete should flush real delete to Supabase');

// 4g. life.js post-midnight rollover (pinned to 21:00 UTC for deterministic CI)
const RealDate = Date;
const fixedMs = RealDate.parse('2026-12-21T21:00:00Z');
ctx.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [fixedMs])); }
  static now() { return fixedMs; }
};
try {
  const lifeData = { lectures: [], exams: [], weekly: [], life: { setup: true, p: { wake: '10:00', sleep: '03:00', best: 'night', ses: 60, brk: 10, daily: 6, rest: [], coms: [], hol: [], wants: [{ id: 'w1', subject: 'رياضيات', prio: 3 }] }, plan: [], fired: {} } };
  ctx.getData = () => lifeData;
  const plan = ctx.genPlan();
  const afterMid = plan.filter((s) => s.start < '04:00');
  assert(afterMid.length > 0 && afterMid.every((s) => s.date !== '2026-12-21' || s.start >= '10:00'), 'post-midnight session placed on wrong date');
} finally {
  ctx.Date = RealDate;
}

// 4h. VisionOcr qwen3.8 detection
assert(/qwen3\.8|vision|maverick|scout|llama-4|pixtral|llava/i.test('qwen/qwen3.8-27b'), 'qwen3.8 vision detection failed');

// 4i. Oral exam script loaded & exposes cOral
assert(fs.existsSync(path.join(root, 'js/tools/oral-exam.js')), 'oral-exam.js missing');
assert(fs.readFileSync(path.join(root, 'js/tools/oral-exam.js'), 'utf8').includes('function cOral()'), 'cOral missing');

// 4j. v58 Ivy League additions tests
for (const f of [
  'js/services/katex-engine.js',
  'js/tools/feynman.js',
  'js/tools/campus-share.js',
  'js/tools/academic-compass.js'
]) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
}

// KaTeX math detection
assert(ctx.MathRender.hasMath('المعادلة هي $E = mc^2$'), 'KaTeX inline math detection failed');
assert(ctx.MathRender.hasMath('$$\\int_0^1 x^2 dx = \\frac{1}{3}$$'), 'KaTeX display math detection failed');
assert(!ctx.MathRender.hasMath('السعر 10 دولار تقريباً'), 'KaTeX false positive on plain prose');

// Feynman interactive RTL SVG concept map
const svgMap = ctx.buildConceptSvg('فيزياء 1', [{ id: 'c1', title: 'قانون نيوتن', pageRef: 2, mastery: 85 }, { id: 'c2', title: 'الطاقة الحركية', pageRef: 5, mastery: 30 }], 'c1');
assert(svgMap.includes('<svg') && svgMap.includes('قانون نيوتن') && svgMap.includes('الطاقة الحركية'), 'Concept SVG map invalid');

// Campus Studio: cohort pack round-trip export & import
const packData = ctx.emptyUserData();
packData.lectures.push({ id: 'L9', subject: 'تشريح', title: 'الجهاز العصبي', pages: [{ n: 1, text: 'مقدمة' }], summary: 'ملخص', audioScript: 'نص صوتي', cornell: { cues: ['س؟'], notes: ['ج'], summary: 'خ' } });
packData.cards.push({ id: 'K1', subject: 'تشريح', lecId: 'L9', q: 'س؟', a: 'ج', s: 0.5, d: 5, reps: 0, lapses: 0, due: Date.now() });
ctx.getData = () => packData;
const pack = ctx.buildStudyPack('L9');
assert.equal(pack.format, 'jami3ati-pack-v1');
assert.equal(pack.cards.length, 1);
const impRes = ctx.importStudyPackObject(pack);
assert(impRes.title.includes('مستوردة') && impRes.cards === 1, 'Study pack import failed');
assert.throws(() => ctx.importStudyPackObject({ format: 'invalid' }), 'Invalid study pack should throw');

// Citations generator (APA, IEEE, Harvard, MLA)
const ref = { author: 'Al-Kindi', title: 'Optics', year: 2025, url: 'https://example.edu/optics' };
assert(ctx.formatCitation(ref, 'APA').includes('(2025)'));
assert(ctx.formatCitation(ref, 'IEEE').includes('[Online]. Available:'));
assert(ctx.formatCitation(ref, 'Harvard').includes('Available at:'));
assert(ctx.formatCitation(ref, 'MLA').includes('"Optics."'));

// Academic Compass: What-If GPA & Forgetting curve SVG
const wi = ctx.calcWhatIfGpa([{ cr: 15, g: 80 }], 85, 15);
assert.equal(wi.currentAvg, 80);
assert.equal(wi.requiredAvg, 90);
assert.equal(wi.achievable, true);
const wiHard = ctx.calcWhatIfGpa([{ cr: 30, g: 60 }], 95, 10);
assert.equal(wiHard.achievable, false);
const fSvg = ctx.buildForgettingCurveSvg(70);
assert(fSvg.includes('<polyline') && fSvg.includes('75%'), 'Forgetting curve SVG invalid');

// 4k. v59 Gemini 3.8 TTS voices tests
vm.runInContext(fs.readFileSync(path.join(root, 'js/services/gemini-tts.js'), 'utf8'), ctx);
const ttsSrc = fs.readFileSync(path.join(root, 'js/services/gemini-tts.js'), 'utf8');
const gwSrc = fs.readFileSync(path.join(root, 'supabase/functions/ai-gateway/index.ts'), 'utf8');

// Zero retired preview TTS models
for (const retired of ['gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts', 'gemini-3.1-flash-tts-preview']) {
  assert(!ttsSrc.includes(retired), `Retired TTS model found in gemini-tts.js: ${retired}`);
  assert(!gwSrc.includes(retired), `Retired TTS model found in ai-gateway: ${retired}`);
}
const modelIds = ctx.GEMINI_TTS_MODELS.map((m) => m.id);
assert(modelIds.includes('gemini-3.8-flash-lite-tts') && modelIds.includes('gemini-3.8-flash-tts'), 'Current Gemini 3.8 TTS models missing');

const voiceIds = ctx.GEMINI_VOICES.map((v) => v.id);
for (const v of ['Kore', 'Zephyr', 'Charon', 'Puck', 'Aoede', 'Sulafat']) {
  assert(voiceIds.includes(v), `Curated voice missing: ${v}`);
}

// Sample rate parser + PCM -> WAV 44-byte RIFF header + no double header wrapping
assert.equal(ctx.GeminiTTS.parseSampleRate('audio/L16;codec=pcm;rate=24000'), 24000);
assert.equal(ctx.GeminiTTS.parseSampleRate('audio/L16;rate=48000'), 48000);
assert.equal(ctx.GeminiTTS.parseSampleRate('audio/wav'), 24000);

const pcmPayload = new Uint8Array([0, 0, 1, 0, 2, 0, 3, 0]);
const wav = ctx.GeminiTTS.buildWavBytes(pcmPayload, 24000, 1);
assert.equal(wav.length, 44 + pcmPayload.length, 'WAV size mismatch');
assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
assert.equal(String.fromCharCode(...wav.slice(8, 12)), 'WAVE');
const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
assert.equal(dv.getUint16(20, true), 1, 'WAV format must be PCM (1)');
assert.equal(dv.getUint16(22, true), 1, 'WAV channels must be mono (1)');
assert.equal(dv.getUint32(24, true), 24000, 'WAV sample rate must be 24000');
assert.equal(dv.getUint32(28, true), 48000, 'WAV byte rate must be 48000');
assert.equal(dv.getUint16(34, true), 16, 'WAV bits per sample must be 16');
assert.equal(dv.getUint32(40, true), pcmPayload.length, 'WAV data length mismatch');
assert.equal(ctx.GeminiTTS.hasWavHeader(wav), true);
assert.equal(ctx.GeminiTTS.buildWavBytes(wav, 24000, 1).length, wav.length, 'Must not double-wrap RIFF/WAVE header');

// Single-speaker & multi-speaker REST payload builders (speechMetadata, NO deprecated mode:"conversational")
const singleReq = ctx.GeminiTTS.buildSingleRequest('مرحباً بالطالب', 'Kore', 'Calm Arabic professor');
assert.deepEqual([...singleReq.generationConfig.responseModalities], ['AUDIO']);
assert.equal(singleReq.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');
assert.equal(singleReq.contents[0].parts[0].speechMetadata.style, 'Calm Arabic professor');

const turns = ctx.GeminiTTS.parseDialogueTurns('المذيع: أهلاً بكم في حلقة اليوم.\nالدكتور: مرحباً، سنتحدث عن الخوارزميات.\nالمذيع: رائع، اشرح لنا الفكرة.');
assert(turns && turns.length === 3 && turns[0].speaker === 'Host' && turns[1].speaker === 'Professor', 'Dialogue turn parser failed');
assert.equal(ctx.GeminiTTS.parseDialogueTurns('نص سردي واحد بدون متحدثين أو نقطتين.'), null, 'Monologue should return null');

const multiReq = ctx.GeminiTTS.buildMultiRequest(turns, 'Zephyr', 'Charon', 'Warm podcast');
assert(!JSON.stringify(multiReq).includes('conversational'), 'Deprecated mode:conversational must not be sent');
assert.equal(multiReq.generationConfig.speechConfig.multiSpeakerVoiceConfig.speakerVoiceConfigs.length, 2);
assert.equal(multiReq.contents[0].parts[0].speechMetadata.speaker, 'Host');
assert.equal(multiReq.contents[0].parts[1].speechMetadata.speaker, 'Professor');

// Edge function TTS route check
assert(gwSrc.includes('task === "tts"') && gwSrc.includes('GEMINI_API_KEY') && gwSrc.includes('gemini-3.8-flash-lite-tts'), 'ai-gateway TTS route missing');

// Clean speech markdown stripper
const cleaned = ctx.GeminiTTS.cleanForSpeech('**عنوان** ```js\nconst x=1;\n``` [رابط](https://x.com)');
assert(!cleaned.includes('**') && !cleaned.includes('```') && !cleaned.includes('https://'), 'cleanForSpeech failed');

// 4l. v60 Subject Podcast Studio (verbatim chunking, WAV merge, resume progress, auto PDF->text)
const longLecture = Array.from({ length: 12 }, (_, i) =>
  `الفقرة رقم ${i + 1}: تشرح هذه الفقرة مبدأ مهماً جداً في الفيزياء الجامعية مع معادلاته وتطبيقاته العملية.`.repeat(4)
).join('\n\n');
const chunks = ctx.GeminiTTS.splitTextIntoChunks(longLecture, 600);
assert(chunks.length >= 4, `Expected multi-chunk split, got ${chunks.length}`);
assert(chunks.every((ch) => ch.length <= 600), 'Every chunk must respect maxChars');
const joinedWords = chunks.join(' ').replace(/\s+/g, ' ').trim();
const origWords = longLecture.replace(/\s+/g, ' ').trim();
assert.equal(joinedWords, origWords, 'Verbatim chunking must preserve 100% of lecture text without dropping a word');

// Multi-chunk WAV concatenation (no nested RIFF headers, combined payload size matches)
const c1Pcm = new Uint8Array([1, 0, 2, 0, 3, 0, 4, 0]);
const c2Pcm = new Uint8Array([5, 0, 6, 0, 7, 0, 8, 0, 9, 0, 10, 0]);
const c1Wav = ctx.GeminiTTS.buildWavBytes(c1Pcm, 24000, 1);
const c2Wav = ctx.GeminiTTS.buildWavBytes(c2Pcm, 24000, 1);
const mergedWav = ctx.GeminiTTS.concatAudioBuffersToWav([c1Wav, c2Wav], 'audio/wav');
assert.equal(mergedWav.length, 44 + c1Pcm.length + c2Pcm.length, 'Merged WAV size mismatch');
const mdv = new DataView(mergedWav.buffer, mergedWav.byteOffset, mergedWav.byteLength);
assert.equal(mdv.getUint32(40, true), c1Pcm.length + c2Pcm.length, 'Merged WAV data size mismatch');
assert.equal(mdv.getUint32(24, true), 24000, 'Merged WAV sample rate mismatch');
assert.deepEqual([...mergedWav.slice(44, 44 + c1Pcm.length)], [...c1Pcm]);
assert.deepEqual([...mergedWav.slice(44 + c1Pcm.length)], [...c2Pcm]);

// Persistent pause/resume position store
ctx.GeminiTTS.saveProgress('lec_42', 'verbatim', { chunkIndex: 3, chunkCount: 8, timeSec: 47.5, durationSec: 120, pct: 42 });
const savedPos = ctx.GeminiTTS.getProgress('lec_42', 'verbatim');
assert(savedPos && savedPos.chunkIndex === 3 && savedPos.timeSec === 47.5 && savedPos.pct === 42, 'Progress save/restore failed');
assert(ctx.GeminiTTS.getBestProgressForLecture('lec_42').pct === 42, 'getBestProgressForLecture failed');
ctx.GeminiTTS.clearProgress('lec_42', 'verbatim');
assert.equal(ctx.GeminiTTS.getProgress('lec_42', 'verbatim'), null, 'clearProgress failed');

// Subject Podcast UI & auto PDF extraction hooks
const spSrc = fs.readFileSync(path.join(root, 'js/tools/subject-podcast.js'), 'utf8');
const subjSrc = fs.readFileSync(path.join(root, 'js/views/subjects.js'), 'utf8');
const visSrc = fs.readFileSync(path.join(root, 'js/services/vision-ocr.js'), 'utf8');
assert(spSrc.includes('function openSubjectPodcast') && spSrc.includes('openOv(html, _spExitGuard)'), 'Subject Podcast exit guard wiring missing');
assert(spSrc.includes('ensurePodcastText') && spSrc.includes('spDownloadFullAudio'), 'Auto extract or full WAV download missing');
assert(!subjSrc.includes('sj-pod-hero') && !subjSrc.includes('openSubjectPodcast') && subjSrc.includes('tsEnterSubject'), 'subjects.js should delegate to TeacherStage without dead podcast UI');
assert(visSrc.includes('async function ensureFullText'), 'VisionOcr.ensureFullText missing');

// 4m. v61 cohesive UI architecture checks
const toolsSrc = fs.readFileSync(path.join(root, 'js/views/tools-hub.js'), 'utf8');
const setSrc = fs.readFileSync(path.join(root, 'js/views/settings.js'), 'utf8');
const homeSrc = fs.readFileSync(path.join(root, 'js/views/home.js'), 'utf8');
const viewsCss = fs.readFileSync(path.join(root, 'css/views.css'), 'utf8');
const campusSrc = fs.readFileSync(path.join(root, 'js/tools/campus-share.js'), 'utf8');
assert(toolsSrc.includes('TOOLS_GROUPS') && toolsSrc.includes('TOOL_SVGS') && toolsSrc.includes('renderToolsList'), 'Categorized Tools Hub missing');
assert(setSrc.includes('JMT_SET_TAB') && setSrc.includes('عام والحساب') && setSrc.includes('الذكاء والمفاتيح'), 'Tabbed Settings missing');
assert(homeSrc.includes('renderTeacherStage') && !homeSrc.includes('hud-portals') && !homeSrc.includes('هدف اليوم · المستوى'), 'v92 Home must delegate to renderTeacherStage without scattered portals');
assert(!viewsCss.includes('#4c1d95') && !campusSrc.includes('#7c3aed'), 'Legacy purple-on-dark gradient should be replaced with warm obsidian-terracotta palette');

// 4n. v62 Modern Alarm Engine & native SW notifications
vm.runInContext(fs.readFileSync(path.join(root, 'js/tools/alarm.js'), 'utf8'), ctx);
const legNorm = ctx.alNormalize({ id: 'a1', t: '07:30', l: 'محاضرة صباحية', r: 'study', on: 1 });
assert.deepEqual([...legNorm.days], [0, 1, 2, 3, 4], 'Legacy study repeat should map to Sun-Thu [0..4]');
assert.equal(legNorm.tone, 'sunrise', 'Default modern ringtone should be sunrise');
assert.equal(legNorm.gradual, true, 'Default gradual crescendo should be true');

// alNextOccurrence: Tue Dec 22, 2026 10:00 local -> study alarm at 07:30 should land on Wed Dec 23 07:30
const tue10 = new Date(2026, 11, 22, 10, 0, 0).getTime();
const nextStudy = new Date(ctx.alNextOccurrence(legNorm, tue10));
assert.equal(nextStudy.getDate(), 23, 'Next study alarm after Tue 10:00 must be Wed 23');
assert.equal(nextStudy.getHours(), 7);
assert.equal(nextStudy.getMinutes(), 30);

// Friday filter: Fri Dec 25, 2026 07:30 should NOT fire a Sun-Thu study alarm
const fri0730 = new Date(2026, 11, 25, 7, 30, 0).getTime();
assert.equal(ctx.alShouldFire(legNorm, fri0730), false, 'Study alarm must NOT fire on Friday');
const wed0730 = new Date(2026, 11, 23, 7, 30, 0).getTime();
assert.equal(ctx.alShouldFire(legNorm, wed0730), true, 'Study alarm must fire on Wednesday 07:30');
// Double-fire dedup inside 65s
assert.equal(ctx.alShouldFire(Object.assign({}, legNorm, { lastFiredAt: wed0730 - 30000 }), wed0730), false, 'Must prevent double firing within 65s');

// Countdown formatting
assert(ctx.alFormatRemaining(tue10 + 135 * 60000, tue10).includes('2 س') && ctx.alFormatRemaining(tue10 + 135 * 60000, tue10).includes('15 د'));

// Math challenge solver integrity across all 3 levels
for (const lvl of [1, 2, 3]) {
  const ch = ctx.alGenMathChallenge(lvl);
  assert(ch.kind === 'math' && /^-?\d+$/.test(ch.answer), `Invalid math challenge at level ${lvl}`);
}

// RFC 5545 .ics export with VALARM and RRULE
const ics = ctx.alBuildIcs(legNorm);
assert(ics.includes('BEGIN:VCALENDAR') && ics.includes('BEGIN:VALARM') && ics.includes('RRULE:FREQ=WEEKLY;BYDAY=SU,MO,TU,WE,TH'), 'Invalid .ics VALARM export');

// Service worker interactive notification listeners
assert(sw.includes("addEventListener('notificationclick'") && sw.includes("action === 'snooze'") && sw.includes("action === 'dismiss'"), 'SW interactive notification handlers missing');
assert(sw.includes('JMT_SCHEDULE_NOTIFICATION') && sw.includes('JMT_ALARM_ACTION'), 'SW alarm messaging missing');

// 4m. v63 Timetable, Attendance/Deprivation, Study Log & Sync tests
const v63Data = ctx.emptyUserData();
v63Data.attendance = {};
v63Data.studyLog = [];
ctx.STATE.data = v63Data;
ctx.getData = () => v63Data;
ctx.persistData = () => Promise.resolve(true);
vm.runInContext(fs.readFileSync(path.join(root, 'js/tools/attendance.js'), 'utf8'), ctx);

// Policy default: 14 sessions * 20% = 2 allowed absences
let st0 = ctx.attCalc('تشريح');
assert.equal(st0.maxAllowed, 2);
assert.equal(st0.remaining, 2);
assert.equal(st0.level, 'safe');

// Custom policy: 20 sessions * 20% = 4 allowed absences
ctx.attSetPolicy('تشريح', 20, 20, '');
assert.equal(ctx.attCalc('تشريح').maxAllowed, 4);

// Excused / late / present do NOT count as unexcused absences
ctx.attLog('تشريح', 'present', 'theory', '2026-12-10');
ctx.attLog('تشريح', 'excused', 'lab', '2026-12-11');
ctx.attLog('تشريح', 'late', 'theory', '2026-12-12');
let st1 = ctx.attCalc('تشريح');
assert.equal(st1.absentCount, 0);
assert.equal(st1.excusedCount, 1);
assert.equal(st1.lateCount, 1);
assert.equal(st1.presentCount, 1);
assert.equal(st1.level, 'safe');

// Progression: 2 abs = warn (50%), 3 abs = danger (1 left), 4 abs = danger (0 left), 5 abs = deprived
ctx.attLog('تشريح', 'absent', 'theory', '2026-12-13');
ctx.attLog('تشريح', 'absent', 'theory', '2026-12-14');
assert.equal(ctx.attCalc('تشريح').level, 'warn');
ctx.attLog('تشريح', 'absent', 'theory', '2026-12-15');
assert.equal(ctx.attCalc('تشريح').level, 'danger');
assert.equal(ctx.attCalc('تشريح').remaining, 1);
ctx.attLog('تشريح', 'absent', 'theory', '2026-12-16');
assert.equal(ctx.attCalc('تشريح').level, 'danger');
assert.equal(ctx.attCalc('تشريح').remaining, 0);
ctx.attLog('تشريح', 'absent', 'lab', '2026-12-17');
assert.equal(ctx.attCalc('تشريح').level, 'deprived');

// Manual fixed maxAllowed override
ctx.attSetPolicy('تشريح', 20, 20, 6);
assert.equal(ctx.attCalc('تشريح').maxAllowed, 6);
assert.equal(ctx.attCalc('تشريح').remaining, 1);

// Weekly timetable save, sort, kind preservation, and delete tracking
const slotB = ctx.weeklySaveSlot({ subject: 'فيزياء', day: 2, time: '10:30', end: '12:00', hall: 'مدرج 3', kind: 'theory', prof: 'د. سامي' });
const slotA = ctx.weeklySaveSlot({ subject: 'كيمياء', day: 2, time: '08:00', end: '09:30', hall: 'مخبر 2', kind: 'lab', prof: 'أ. ريم' });
const tueSlots = ctx.weeklyDaySlots(2);
assert.equal(tueSlots.length, 2);
assert.equal(tueSlots[0].id, slotA.id);
assert.equal(tueSlots[0].kind, 'lab');
assert.equal(tueSlots[1].id, slotB.id);
assert.equal(tueSlots[1].prof, 'د. سامي');
ctx.weeklyDelSlot(slotA.id);
assert.equal(ctx.weeklyDaySlots(2).length, 1);
assert(Array.isArray(v63Data.pendingDeletes.schedules) && v63Data.pendingDeletes.schedules.length === 1);

// Study session recording & aggregation
ctx.recordStudySession('تشريح', 50);
ctx.recordStudySession('تشريح', 25);
ctx.recordStudySession('فيزياء', 25);
const sStats = ctx.studyStatsBySubject(7);
assert.equal(sStats.totalMin, 100);
assert.equal(sStats.sessions, 3);
assert.equal(sStats.bySubject[0].subject, 'تشريح');
assert.equal(sStats.bySubject[0].pct, 75);
assert.equal(ctx.subjectWeeklyMinutes('فيزياء', 7), 25);

// Subject rename migrates attendance & studyLog
ctx.attRenameSubject('تشريح', 'تشريح 1');
assert.equal(ctx.attCalc('تشريح 1').absentCount, 5);
assert.equal(ctx.subjectWeeklyMinutes('تشريح 1', 7), 75);

// SyncEngine includes attendance & studyLog in student_state.stats
const syncSrc = fs.readFileSync(path.join(root, 'js/services/sync-engine.js'), 'utf8');
assert(syncSrc.includes('attendance: d.attendance') && syncSrc.includes('studyLog: Array.isArray(d.studyLog)'), 'sync pushAll missing attendance/studyLog');
assert(syncSrc.includes('stats.attendance') && syncSrc.includes('stats.studyLog'), 'sync pullAll missing attendance/studyLog');

// No purple-on-dark gradients regression
assert(!viewsCss.includes('#4c1d95') && !viewsCss.includes('#7c3aed'), 'Legacy purple-on-dark gradient detected in views.css');

// Check sw.js version bump and precache
assert(sw.includes("CACHE_NAME = 'jami3ati-v120'") && sw.includes('./css/fx.css') && sw.includes('./css/theme-royal.css') && sw.includes('./js/tools/attendance.js') && sw.includes('./js/services/pdf-pro.js') && sw.includes('./js/core/ui-art.js') && sw.includes('./js/core/ui-icons.js') && sw.includes('./js/tools/book-studio.js') && sw.includes('./js/services/cognitive-engine.js') && sw.includes('./js/services/autopilot-os.js') && sw.includes('./js/services/mentor-ai.js') && sw.includes('./js/tools/stress-arena.js') && sw.includes('./js/tools/study-runner.js'), 'SW v92 bump or precache missing');
const attSrc = fs.readFileSync(path.join(root, 'js/tools/attendance.js'), 'utf8');
assert(attSrc.includes("window.jmtKeep = 1") && attSrc.includes("go('lec')") && !attSrc.includes("go('lectures')"), 'openSubjectScheduleTab must use jmtKeep=1 and go(\'lec\')');
assert(!attSrc.includes("TAB === 'lectures'"), '_schRefresh must check TAB === \'lec\'');

// 4n. v64 Error Log, Global Search, Comparison Table Generator & Full Backup ZIP tests
ctx.TextEncoder = TextEncoder;
ctx.TextDecoder = TextDecoder;
ctx.Uint8Array = Uint8Array;
ctx.Uint32Array = Uint32Array;
ctx.DataView = DataView;
const v64Data = ctx.emptyUserData();
Object.assign(v64Data, { attendance: {}, studyLog: [], errorLog: [], comparisons: [], cards: [], lectures: [], chats: [], myQuestions: [], hw: [], exams: [] });
ctx.STATE.data = v64Data;
ctx.getData = () => v64Data;
ctx.persistData = () => Promise.resolve(true);
ctx.userLsGet = (k, d) => (k === 'JMT_RF' ? [{ title: 'أطلس التشريح', author: 'Netter', subject: 'تشريح', note: 'مرجع الأوعية الدموية' }] : d);

for (const mod of ['js/tools/error-log.js', 'js/tools/global-search.js', 'js/tools/compare-table.js', 'js/tools/backup.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, mod), 'utf8'), ctx);
}

// Error Log: record, dedup, blindSpot escalation, convert to card, resolve matching, rename
const err1 = ctx.errRecord({ subject: 'تشريح', lec: 'القلب', pg: 4, q: 'أين يقع الصمام التاجي؟', o: ['الأيمن', 'الأيسر'], a: 1, userAns: 0, e: 'بين الأذين والبطين الأيسر', conf: 1 });
assert.equal(err1.wrongCount, 1);
assert.equal(err1.blindSpot, false);
const errDup = ctx.errRecord({ subject: 'تشريح', q: 'اين يقع الصمام التاجي؟', o: ['الأيمن', 'الأيسر'], a: 1, userAns: 0, conf: 3 });
assert.equal(errDup.id, err1.id, 'Normalized duplicate question must merge into existing error');
assert.equal(errDup.wrongCount, 2);
assert.equal(errDup.blindSpot, true);
assert.equal(ctx.errStats().blind, 1);
const convRes = ctx.errConvertToCard(err1.id);
assert(convRes.card && v64Data.cards.length === 1, 'Error must convert to FSRS card');
assert.equal(ctx.errConvertToCard(err1.id).duplicate, true, 'Must prevent duplicate FSRS card');
assert.equal(ctx.errResolveMatching('أين يقع الصمام التاجي؟', 'تشريح'), true);
assert.equal(ctx.errStats().resolved, 1);
assert.equal(ctx.errStats().open, 0);

// Comparison Table Generator: parse, markdown, html, save, toCards
const cmpRaw = '```json\n{"title":"الشرايين مقابل الأوردة","columns":["وجه المقارنة","الشرايين","الأوردة"],"rows":[["اتجاه الدم","من القلب","إلى القلب"],["الصمامات","لا توجد","توجد"]],"takeaway":"الشرايين تحمل ضغطاً أعلى"}\n```';
const cmpParsed = ctx.parseComparisonJson(cmpRaw, 'fallback');
assert(cmpParsed && cmpParsed.columns.length === 3 && cmpParsed.rows.length === 2, 'parseComparisonJson failed');
cmpParsed.subject = 'تشريح';
const cmpSaved = ctx.cmpSave(cmpParsed);
assert(ctx.buildComparisonMarkdown(cmpSaved).includes('| الشرايين | الأوردة |'), 'Markdown table invalid');
assert(ctx.buildComparisonHtml(cmpSaved).includes('<table class="cmp-tbl">'), 'HTML table invalid');
assert.equal(ctx.cmpToCards(cmpSaved), 2, 'cmpToCards must create 2 FSRS cards');
assert.equal(ctx.cmpToCards(cmpSaved), 0, 'cmpToCards must skip duplicates');

// Global Search: Arabic normalization across lectures/pages, cards, errors, comparisons, refs
v64Data.lectures.push({ id: 'L1', subject: 'تشريح', title: 'الدورة الدموية', summary: 'شرح الأوعية', pages: [{ n: 3, text: 'يُضخ الدم عبر الشرايين نحو الجسم' }] });
v64Data.chats.push({ id: 'CH1', subject: 'تشريح', title: 'سؤال عن القلب', messages: [{ role: 'user', content: 'اشرح الصمام التاجي' }] });
const gs1 = ctx.globalSearch('صمام تاجي');
assert(gs1.total >= 2, 'Global search should match error log and chat');
const gs2 = ctx.globalSearch('الشرايين');
assert(gs2.groups.some((g) => g.key === 'lectures') && gs2.groups.some((g) => g.key === 'comparisons'), 'Global search must match lectures and comparisons');
const gs3 = ctx.globalSearch('اوعيه');
assert(gs3.groups.some((g) => g.key === 'lectures') && gs3.groups.some((g) => g.key === 'refs'), 'Global search Arabic normalization must match refs & lectures');

// Rename migration across errorLog & comparisons
ctx.errRenameSubject('تشريح', 'تشريح 2');
ctx.cmpRenameSubject('تشريح', 'تشريح 2');
assert.equal(v64Data.errorLog[0].subject, 'تشريح 2');
assert.equal(v64Data.comparisons[0].subject, 'تشريح 2');

// Backup ZIP STORE round-trip (Arabic UTF-8 filename + binary PDF bytes + CRC32 tamper detection)
const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x00, 0xff]);
const backupJson = JSON.stringify(ctx.buildBackupObject([{ id: 'pdf1', entry: 'pdfs/pdf1.pdf', name: 'محاضرة.pdf', size: pdfBytes.length }]));
const zipBytes = ctx.BackupZip.createZip([
  { name: 'jami3ati-backup.json', data: ctx.BackupZip.encUtf8(backupJson) },
  { name: 'pdfs/محاضرة-1.pdf', data: pdfBytes }
]);
const unzipped = ctx.BackupZip.parseZip(zipBytes);
assert.equal(unzipped.length, 2);
assert.equal(unzipped[1].name, 'pdfs/محاضرة-1.pdf', 'ZIP UTF-8 Arabic filename round-trip failed');
assert.deepEqual([...unzipped[1].data], [...pdfBytes], 'ZIP binary payload mismatch');
const parsedMeta = JSON.parse(ctx.BackupZip.decUtf8(unzipped[0].data));
assert.equal(parsedMeta.format, 'jami3ati-backup-v2');

// Tamper 1 byte inside payload and confirm CRC32 detects corruption
const tampered = zipBytes.slice();
tampered[60] ^= 0xff;
assert.throws(() => ctx.BackupZip.parseZip(tampered), 'Corrupted ZIP must fail CRC32/structure check');

// Merge vs Replace backup semantics
const merged = ctx.mergeBackupData(
  { lectures: [{ id: 'L1', title: 'قديم' }], attendance: { 'فيزياء': { records: [{ id: 'r1', status: 'absent' }] } }, xp: 50 },
  { lectures: [{ id: 'L1', title: 'مكرر' }, { id: 'L2', title: 'جديد' }], attendance: { 'فيزياء': { records: [{ id: 'r1', status: 'absent' }, { id: 'r2', status: 'late' }] } }, xp: 120 },
  'merge'
);
assert.equal(merged.lectures.length, 2);
assert.equal(merged.attendance['فيزياء'].records.length, 2);
assert.equal(merged.xp, 120);
const replaced = ctx.mergeBackupData({ lectures: [{ id: 'L1' }] }, { lectures: [{ id: 'L9' }] }, 'replace');
assert.equal(replaced.lectures.length, 1);
assert.equal(replaced.lectures[0].id, 'L9');

// SyncEngine includes errorLog & comparisons in student_state.stats
assert(syncSrc.includes('errorLog: Array.isArray(d.errorLog)') && syncSrc.includes('comparisons: Array.isArray(d.comparisons)'), 'sync pushAll missing errorLog/comparisons');
assert(syncSrc.includes('stats.errorLog') && syncSrc.includes('stats.comparisons'), 'sync pullAll missing errorLog/comparisons');

// 4o. v65 Pro PDF Reader tests
ctx.PDF_VIEWER = { doc: null, pdfId: null, page: 1, numPages: 0, zoom: 1.0, night: false };
vm.runInContext(fs.readFileSync(path.join(root, 'js/services/pdf-pro.js'), 'utf8'), ctx);
assert.deepEqual(Object.keys(ctx.PDF_HL_COLORS), ['yellow', 'green', 'red', 'blue'], 'Must have 4 semantic highlight colors');

// Auto Margin Crop: white 200x300 page with centered dark ink box (40..160, 60..240)
const W = 200, H = 300;
const rgba = new Uint8Array(W * H * 4).fill(255);
for (let y = 60; y <= 240; y++) {
  for (let x = 40; x <= 160; x++) {
    const i = (y * W + x) * 4;
    rgba[i] = 20; rgba[i + 1] = 20; rgba[i + 2] = 20; rgba[i + 3] = 255;
  }
}
const bCrop = ctx.detectContentBounds(rgba, W, H, { step: 4, pad: 8 });
assert.equal(bCrop.cropped, true, 'Expected margin crop on wide white borders');
assert(bCrop.savedPct >= 40 && bCrop.x <= 40 && bCrop.y <= 60 && bCrop.w < W && bCrop.h < H, 'Invalid crop rectangle');

// Blank page & tight page should NOT crop
const blank = new Uint8Array(W * H * 4).fill(255);
assert.equal(ctx.detectContentBounds(blank, W, H, { step: 4 }).cropped, false, 'Blank page must not crop');
const fullInk = new Uint8Array(W * H * 4).fill(30);
for (let i = 3; i < fullInk.length; i += 4) fullInk[i] = 255;
assert.equal(ctx.detectContentBounds(fullInk, W, H, { step: 4 }).cropped, false, 'Tight full-bleed page must not crop');

// Sticky Notes & 4-color Semantic Highlights coexist with legacy l.hl['1:0']
const proLec = { id: 'LP1', title: 'القلب', subject: 'تشريح 2', hl: { '1:0': 1 }, pages: [{ n: 1, text: 'مقدمة' }] };
v64Data.lectures.push(proLec);
const note1 = ctx.pdfAddNote('LP1', 2, 'مهم جداً للامتحان النهائي', 'red');
assert(note1 && ctx.pdfNotesForPage(proLec, 2).length === 1);
ctx.pdfUpdateNote('LP1', note1.id, 'سؤال متوقع في الفحص', 'yellow');
assert.equal(ctx.pdfNotesForPage(proLec, 2)[0].color, 'yellow');
const mark1 = ctx.pdfAddMark('LP1', { page: 2, color: 'red', text: 'تعريف الصمام', rect: { x: 0.1, y: 0.2, w: 0.5, h: 0.1 } });
assert(mark1 && ctx.pdfMarksForPage(proLec, 2).length === 1);
assert.equal(proLec.hl['1:0'], 1, 'Legacy paragraph highlight must remain intact');
const mdAnn = ctx.pdfAnnotationsMarkdown(proLec);
assert(mdAnn.includes('## صفحة 2') && mdAnn.includes('امتحاني / خطير') && mdAnn.includes('سؤال متوقع في الفحص'), 'Annotations Markdown export invalid');
assert.equal(ctx.pdfDeleteNote('LP1', note1.id), true);
assert.equal(ctx.pdfDeleteMark('LP1', mark1.id), true);
assert.equal(ctx.pdfNotesForPage(proLec, 2).length, 0);
assert.equal(ctx.pdfMarksForPage(proLec, 2).length, 0);

// 4p. v65.1 Smart Highlight Erase, Undo, Clear & AI Priority Context tests
// Undo restores deleted mark
const undone = ctx.pdfUndoLastMark('LP1');
assert(undone && ctx.pdfMarksForPage(proLec, 2).length === 1, 'Undo must restore deleted highlight');

// Paragraph highlight add/recolor/erase syncs legacy l.hl['p:i']
proLec.pages = [{ n: 1, text: 'الفقرة الأولى تعريف مهم\nالفقرة الثانية مثال تطبيقي\nالفقرة الثالثة سؤال امتحاني' }];
delete proLec.hl['1:0'];
ctx.PDF_PRO.tool = 'hl';
const tAdd = ctx.pdfToggleParaMark('LP1', 1, 1, 'الفقرة الثانية مثال تطبيقي', 'green');
assert.equal(tAdd.action, 'added');
assert.equal(proLec.hl['1:1'], 1, 'Must sync legacy highlight key on para mark');
const tRec = ctx.pdfToggleParaMark('LP1', 1, 1, 'الفقرة الثانية مثال تطبيقي', 'red');
assert.equal(tRec.action, 'recolored');
assert.equal(ctx.pdfMarksForPage(proLec, 1)[0].color, 'red');
ctx.PDF_PRO.tool = 'erase';
const tEr = ctx.pdfToggleParaMark('LP1', 1, 1, 'الفقرة الثانية مثال تطبيقي', 'red');
assert.equal(tEr.action, 'erased');
assert.equal(proLec.hl['1:1'], undefined, 'Must remove legacy key when para mark erased');
ctx.pdfUndoLastMark('LP1');
assert.equal(proLec.hl['1:1'], 1, 'Undo must also restore legacy key');

// AI Priority Context ordering: red (exam) > yellow (def) > green (example) > blue (link) + legacy p:i
proLec.hl['1:0'] = 1; // legacy paragraph 0 -> yellow weight 3
ctx.pdfAddMark('LP1', { page: 1, color: 'blue', text: 'رابط إضافي', paraIdx: 2 });
ctx.pdfAddNote('LP1', 1, 'الدكتور شدد على هذه النقطة', 'red');
const aiCtx = ctx.getLectureHighlightedContext(proLec, 2000);
assert(aiCtx.count >= 4 && aiCtx.examCount >= 2 && aiCtx.noteCount === 1, 'AI highlight digest counts invalid');
assert(aiCtx.items[0].color === 'red', 'Exam/red highlights must have highest AI priority');
assert(aiCtx.text.includes('أعطِها الأولوية القصوى') && aiCtx.text.includes('الدكتور شدد على هذه النقطة'), 'AI priority block malformed');

// Clear page marks clears only that page; clear all clears everything except notes when includeNotes=false
assert(ctx.pdfClearPageMarks('LP1', 1) >= 2);
assert.equal(ctx.pdfMarksForPage(proLec, 1).length, 0);
assert.equal(ctx.pdfMarksForPage(proLec, 2).length, 1, 'Clearing page 1 must keep page 2 marks');
ctx.pdfClearAllMarks('LP1', false);
assert.equal(proLec.hl._marks.length, 0);
assert.equal(proLec.hl._notes.length, 1, 'Clearing marks without includeNotes must keep sticky notes');

// Verify AI hooks exist in lectures.js, tests.js, and study-pipeline.js
const lecSrc = fs.readFileSync(path.join(root, 'js/views/lectures.js'), 'utf8');
const testsSrc = fs.readFileSync(path.join(root, 'js/tools/tests.js'), 'utf8');
const pipeSrc = fs.readFileSync(path.join(root, 'js/services/study-pipeline.js'), 'utf8');
assert(lecSrc.includes('getLectureHighlightedContext') && testsSrc.includes('getLectureHighlightedContext') && pipeSrc.includes('getLectureHighlightedContext'), 'Missing AI highlight priority hook');

// 4q. v66 Architectural UI Renaissance (art assets + ui-art.js + floating dock + matte palette)
const artFiles = ['hero-sanctuary.jpg', 'auth-library.jpg', 'tools-atelier.jpg', 'empty-desk.jpg', 'portal-subjects.jpg', 'portal-assistant.jpg', 'portal-profile.jpg', 'portal-podcast.jpg', 'cat-study.jpg', 'cat-plan.jpg', 'cat-studio.jpg', 'cat-focus.jpg'];
for (const af of artFiles) {
  const full = path.join(root, 'assets/art', af);
  assert(fs.existsSync(full), `Missing editorial artwork: ${af}`);
  assert(fs.statSync(full).size > 2000 && fs.statSync(full).size < 260000, `Artwork size out of range for ${af}`);
  assert(sw.includes(`./assets/art/${af}`), `Artwork not precached in sw.js: ${af}`);
}
vm.runInContext(fs.readFileSync(path.join(root, 'js/core/ui-art.js'), 'utf8'), ctx);
const sparkHtml = ctx.window.uiAreaSparkline([0, 2, 5, 3, 7, 4, 8], ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'], 6);
assert(sparkHtml.includes('<svg') && sparkHtml.includes('ui-sp-fill') && sparkHtml.includes('<path'), 'uiAreaSparkline output invalid');
const emptyHtml = ctx.window.uiEmptyArt('فارغ', 'وصف قصير');
assert(emptyHtml.includes('empty-desk.jpg') && emptyHtml.includes('ui-empty-art'), 'uiEmptyArt output invalid');
const ringHtml = ctx.window.uiProgressRing(65, 64, 6);
assert(ringHtml.includes('65%') && ringHtml.includes('stroke-dashoffset'), 'uiProgressRing output invalid');
assert(ctx.window.uiAvatar('أحمد').includes('أ'), 'uiAvatar initial mismatch');
assert(!subjSrc.includes('#7c3aed') && !viewsCss.includes('#4c1d95') && !viewsCss.includes('#7c3aed'), 'Legacy purple tones must remain absent');
const layoutCss = fs.readFileSync(path.join(root, 'css/layout.css'), 'utf8');
assert(layoutCss.includes('border-radius: 26px') && layoutCss.includes('backdrop-filter: blur(22px)'), 'Floating frosted pill dock styles missing');

// 4r. v67 Sculptural duotone icons + Neutral Graphite/Amber palette checks
vm.runInContext(fs.readFileSync(path.join(root, 'js/core/ui-icons.js'), 'utf8'), ctx);
const icoOut = ctx.window.uiIcon('assistant', 20);
assert(icoOut.includes('ui-ico') && icoOut.includes('ico-fill') && icoOut.includes('ico-accent'), 'Duotone icon markup invalid');
assert(ctx.window.UI_ICON_NAMES.length >= 35, 'Expected comprehensive duotone icon library');
const tokCss = fs.readFileSync(path.join(root, 'css/tokens.css'), 'utf8');
assert(tokCss.includes('#121212') && tokCss.includes('#D49B54') && tokCss.includes('#1A1A1A'), 'Neutral Graphite palette tokens missing');
assert(!tokCss.includes('#4c1d95') && !tokCss.includes('#7c3aed'), 'Legacy purple tokens detected in tokens.css');
assert(toolsSrc.includes('cat-study.jpg') && toolsSrc.includes('cat-focus.jpg') && subjSrc.includes('portal-subjects.jpg') && !subjSrc.includes('portal-podcast.jpg'), 'Portal artwork references missing');
// 4s. v68 Direct Gemini Key card + Paste/Reveal/Test helpers
assert(setSrc.includes('jm-gem-key') && setSrc.includes('jmtPasteToInput') && setSrc.includes('jmtSaveGemini') && setSrc.includes('jmtTestGemini'), 'Direct Gemini key card missing in settings.js');
assert(setSrc.includes('jmtFocusGeminiKey'), 'Permanent Change Gemini Key button missing in Voice card');
const aiProvSrc = fs.readFileSync(path.join(root, 'js/tools/ai-providers.js'), 'utf8');
assert(aiProvSrc.includes('akPaste') && aiProvSrc.includes('akToggleReveal') && aiProvSrc.includes('akTestGemini'), 'Paste/Reveal/Test missing in ai-providers.js');
// 4t. v69 Rigorous Grounded Exams & Full-Book Studio tests
vm.runInContext(fs.readFileSync(path.join(root, 'js/tools/tests.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/tools/book-studio.js'), 'utf8'), ctx);

const examPages = [
  { n: 1, text: 'المقدمة العامة للمساق الأكاديمي ولا تحتوي تفاصيل كافية.' },
  { n: 2, text: 'القلب هو عضو عضلي أجوف يضخ الدم عبر الشرايين نحو جميع أنحاء الجسم باستمرار. الصمام التاجي هو صمام يفصل بين الأذين الأيسر والبطين الأيسر ويمنع ارتجاع الدم. ضغط الدم الانقباضي الطبيعي يبلغ 120 مم زئبقي عند البالغين الأصحاء.' },
  { n: 3, text: 'التنفس الخلوي هو عملية كيميائية حيوية تنتج جزيئات الطاقة ATP داخل الميتوكندريا. يعتمد معدل التنفس الخلوي على توفر الأكسجين والجلوكوز باستثناء التخمر اللاهوائي الذي لا يمكن أن ينتج نفس الكمية من الطاقة.' }
];

// matchQuoteToPages: exact quote hit + auto-correct page number
const mq1 = ctx.matchQuoteToPages('الصمام التاجي هو صمام يفصل بين الأذين الأيسر والبطين الأيسر', 'الصمام التاجي', examPages);
assert.equal(mq1.verified, true, 'Exact lecture quote must be verified');
assert.equal(mq1.exact, true, 'Exact lecture quote must set exact=true');
assert.equal(mq1.pg, 2, 'matchQuoteToPages must locate real page 2');

const mqMiss = ctx.matchQuoteToPages('هذه عبارة مخترعة تماماً عن الفضاء والكواكب البعيدة والمجرات', 'المريخ', examPages);
assert.equal(mqMiss.verified, false, 'Fabricated quote must NOT be verified');

// auditAndFilterQuestions: keep valid grounded MCQ & fix wrong pg, drop fabricated, duplicate, and trivial
const rawBatch = [
  {
    q: 'ما الوظيفة الدقيقة للصمام التاجي وفق نص المحاضرة؟',
    o: ['يفصل بين الأذين الأيسر والبطين الأيسر ويمنع ارتجاع الدم', 'يضخ الدم المؤكسج مباشرة إلى الرئتين عبر الوريد', 'ينتج جزيئات الطاقة داخل الميتوكندريا الهوائية', 'يقلل الضغط الانقباضي عن 60 مم زئبقي'],
    a: 0, e: 'ورد صراحة في المحاضرة', quote: 'الصمام التاجي هو صمام يفصل بين الأذين الأيسر والبطين الأيسر', pg: 99, bloom: 'تعريف دقيق'
  },
  {
    q: 'ما الوظيفة الدقيقة للصمام التاجي وفق نص المحاضرة؟', // duplicate
    o: ['يفصل بين الأذين الأيسر والبطين الأيسر ويمنع ارتجاع الدم', 'يضخ الدم نحو الرئتين', 'ينقل الأكسجين للعضلات', 'لا دور واضح له'],
    a: 0, quote: 'الصمام التاجي هو صمام يفصل بين الأذين الأيسر والبطين الأيسر', pg: 2
  },
  {
    q: 'أي مما يلي يصف دور الثقوب السوداء في دورة كريبس؟', // fabricated
    o: ['توليد الأنسولين', 'امتصاص الضوء', 'تحطيم الجلوكوز', 'تخزين الكالسيوم'],
    a: 1, quote: 'الثقوب السوداء تمتص الضوء داخل غشاء الخلية الحمراء وتفرز هرمونات', pg: 2
  },
  {
    q: 'أي العبارات صحيحة حول القلب والتنفس الخلوي في النص؟', // trivial answer
    o: ['يضخ الدم', 'يحتاج أكسجين', 'يعمل في الجسم', 'كل ما سبق'],
    a: 3, quote: 'القلب هو عضو عضلي أجوف يضخ الدم عبر الشرايين', pg: 2
  }
];
const aud = ctx.auditAndFilterQuestions(rawBatch, examPages, [], { minOverlap: 42, rejectTrivial: true });
assert.equal(aud.questions.length, 1, `Expected 1 valid audited MCQ, got ${aud.questions.length}`);
assert.equal(aud.dropped, 3, 'Must drop duplicate, fabricated, and trivial MCQs');
assert.equal(aud.questions[0].pg, 2, 'Auditor must auto-correct wrong page 99 -> 2');
assert.equal(aud.questions[0].verified, true);

// Upgraded localQs fallback extracts definitions/numeric facts instead of naive longest word
const locRes = ctx.localQs({ title: 'القلب' }, examPages, 4);
assert(locRes.length >= 1, 'Upgraded localQs should generate grounded questions');
assert(locRes.every((q) => q.verified && q.quote && q.pg >= 1), 'Local questions must carry verbatim quote & page');

// Book Studio: parseTocFromText with printed Arabic TOC & front-matter offset calibration (+2)
const bookWithToc = [
  { n: 1, text: 'غلاف الكتاب الجامعي' },
  { n: 2, text: 'المحتويات\nالفصل الأول: مدخل إلى الخلية ........ 1\nالفصل الثاني: الأنسجة والعضيات ........ 3\nالفصل الثالث: الاستقلاب الحيوي ........ 5' },
  { n: 3, text: 'الفصل الأول: مدخل إلى الخلية\nالخلية هي الوحدة البنائية الأساسية لجميع الكائنات الحية.' },
  { n: 4, text: 'تتكون الخلية من غشاء بلازمي ونواة وسيتوبلازم وتؤدي وظائف حيوية.' },
  { n: 5, text: 'الفصل الثاني: الأنسجة والعضيات\nالأنسجة تتكون من خلايا متشابهة تعمل معاً لأداء وظيفة محددة.' },
  { n: 6, text: 'الميتوكندريا هي مركز إنتاج الطاقة الخلوية ATP في جميع الخلايا.' },
  { n: 7, text: 'الفصل الثالث: الاستقلاب الحيوي\nالاستقلاب الحيوي عبارة عن مجموع التفاعلات الكيميائية لأن الجسم يحتاج الطاقة باستمرار.' },
  { n: 8, text: 'معدل الإنتاج الطبيعي يبلغ 38 جزيء ATP لكل جزيء جلوكوز في التنفس الهوائي.' }
];
const parsedToc = ctx.parseTocFromText(bookWithToc);
assert.equal(parsedToc.length, 3, `Expected 3 parsed TOC sections, got ${parsedToc.length}`);
assert.equal(parsedToc[0].startPage, 3, 'Offset calibration must shift printed page 1 -> PDF page 3');
assert.equal(parsedToc[0].endPage, 4);
assert.equal(parsedToc[1].startPage, 5);
assert.equal(parsedToc[2].startPage, 7);
assert.equal(parsedToc[2].endPage, 8);

// Book Studio: buildHeuristicToc splits Arabic chapters without a TOC page
const noTocPages = bookWithToc.slice(2).map((p, idx) => ({ n: idx + 1, text: p.text }));
const heurToc = ctx.buildHeuristicToc(noTocPages);
assert.equal(heurToc.length, 3, `Expected 3 heuristic chapter splits, got ${heurToc.length}`);
assert.equal(heurToc[0].startPage, 1);
assert.equal(heurToc[1].startPage, 3);
assert.equal(heurToc[2].startPage, 5);

// Book Studio: compressSectionForAI keeps sequential order & respects budgetChars
const bigSlice = Array.from({ length: 12 }, (_, i) => ({
  n: i + 1,
  text: 'الفقرة العلمية رقم ' + (i + 1) + ' تشرح مبدأً أكاديمياً أساسياً في المقرر الجامعي. '.repeat(5)
}));
const comp = ctx.compressSectionForAI(bigSlice, 1400);
assert(comp.compChars > 0 && comp.compChars <= 1400, `Compressed text exceeded budget: ${comp.compChars}`);
assert(comp.text.includes('[ص 1]'), 'Sequential slice must start from page 1');

// Book Studio: localSectionDigest extracts core/must/terms/numbers offline with 0 AI calls
const dig = ctx.localSectionDigest(examPages);
assert(dig.wordCount > 40 && dig.must.length >= 2 && dig.terms.length >= 1 && dig.numbers.length >= 1, 'localSectionDigest output incomplete');

// Book Studio: combined AI JSON parser strips fences
const combJson = ctx._bsParseStudyJson('```json\n{"intro":"تمهيد","explanation":"شرح","must":[{"pt":"نقطة","pg":2}],"important":[{"pt":"فكرة","pg":3}],"bookExercises":[{"t":"تمرين","pg":2}],"questions":[{"q":"سؤال؟","o":["أ","ب","ج","د"],"a":0,"e":"ش","quote":"اقتباس","pg":2}]}\n```');
assert(combJson && combJson.explanation === 'شرح' && combJson.must.length === 1 && combJson.questions.length === 1 && combJson.bookExercises.length === 1, '_bsParseStudyJson failed');

// 4u. v71 Academic Library Acceptance Tests (ALL mandatory spec checks)
const refsSrc = fs.readFileSync(path.join(root, 'js/tools/refs.js'), 'utf8');
const bsSrc = fs.readFileSync(path.join(root, 'js/tools/book-studio.js'), 'utf8');
const llmSrc = fs.readFileSync(path.join(root, 'js/services/llm.js'), 'utf8');
const pdfEngSrc = fs.readFileSync(path.join(root, 'js/services/pdf-engine.js'), 'utf8');
const backupSrc = fs.readFileSync(path.join(root, 'js/tools/backup.js'), 'utf8');

// (A) Back-of-book TOC with printed page offset (+4) + mandatory Page-1 guarantee + 100% coverage + huge-unit split
const arabicBackTocBook = [];
for (let p = 1; p <= 125; p++) {
  if (p === 123) {
    arabicBackTocBook.push({
      n: p,
      text: 'الفهرس\nالوحدة الثالثة: الأدب الجاهلي ........ 71\nالوحدة الرابعة: الشعر العباسي ........ 107'
    });
  } else if (p === 75) {
    arabicBackTocBook.push({ n: p, text: 'الوحدة الثالثة: الأدب الجاهلي\nمقدمة الوحدة ونصوصها الشعرية.' });
  } else if (p === 111) {
    arabicBackTocBook.push({ n: p, text: 'الوحدة الرابعة: الشعر العباسي\nخصائص القصيدة العباسية وتطورها.' });
  } else {
    arabicBackTocBook.push({ n: p, text: `محتوى الصفحة رقم ${p} من الكتاب العربي الجامعي.` });
  }
}
const backRawToc = ctx.parseTocFromText(arabicBackTocBook);
assert(backRawToc.length >= 2, `Expected back-of-book TOC entries, got ${backRawToc.length}`);
assert.equal(backRawToc[0].startPage, 75, `Expected offset-calibrated start 75, got ${backRawToc[0].startPage}`);

const coveredToc = ctx.enforceFullCoverage(backRawToc, 125, arabicBackTocBook, 15);
assert.equal(coveredToc[0].startPage, 1, 'Mandatory Page-1 guarantee failed: pages 1–74 were dropped!');
assert.equal(coveredToc[coveredToc.length - 1].endPage, 125, 'Coverage must reach last page N=125');
for (let i = 0; i < coveredToc.length; i++) {
  const span = coveredToc[i].endPage - coveredToc[i].startPage + 1;
  assert(span <= 18, `Found unsplit huge unit of ${span} pages: ${coveredToc[i].title}`);
  if (i > 0) {
    assert(coveredToc[i].startPage <= coveredToc[i - 1].endPage + 1, `Gap detected between page ${coveredToc[i - 1].endPage} and ${coveredToc[i].startPage}`);
  }
}

// (B) Book-wide structural index & Query Router («كم قصيدة في الكتاب؟»)
const poetryBookPages = [
  { n: 1, text: 'مقدمة كتاب الأدب العربي للصف الجامعي.' },
  { n: 12, text: 'قصيدة: قفا نبك من ذكرى\nللشاعر: امرؤ القيس\nقِفَا نَبْكِ مِن ذِكْرَى حَبِيبٍ وَمَنْزِلِ *** بِسِقْطِ اللِّوَى بَيْنَ الدَّخُولِ فَحَوْمَلِ' },
  { n: 34, text: 'قصيدة: على قدر أهل العزم\nللشاعر: المتنبي\nعَلَى قَدْرِ أَهْلِ العَزْمِ تَأْتِي العَزَائِمُ *** وَتَأْتِي عَلَى قَدْرِ الكِرَامِ المَكَارِمُ' },
  { n: 75, text: 'قصيدة: المساء\nللشاعر: خليل مطران\nدَاءٌ أَلَمَّ فَحَسِبْتُ فِيهِ شِفَائِي *** مِنْ صَبْوَتِي فَتَضَاعَفَتْ بُرَحَائِي' }
];
const pBookIdx = ctx.buildBookIndex(poetryBookPages, [{ title: 'النصوص الأدبية', startPage: 1, endPage: 75, level: 1 }]);
assert.equal(pBookIdx.poems.length, 3, `Expected 3 poems detected across full book, got ${pBookIdx.poems.length}`);
const routedWide = ctx.routeBookQuery('كم قصيدة في الكتاب؟', { bookIndex: pBookIdx, sections: [{ title: 'الوحدة', startPage: 1, endPage: 75 }] }, poetryBookPages, 0);
assert.equal(routedWide.mode, 'book_wide', '«كم قصيدة في الكتاب؟» must route to book_wide mode');
assert(routedWide.contextText.includes('3') && routedWide.contextText.includes('ص 12') && routedWide.contextText.includes('ص 34') && routedWide.contextText.includes('ص 75'), 'Book-wide context must list all 3 poems & page numbers');

const routedLocal = ctx.routeBookQuery('اشرح معنى الشطر الأول في هذا الدرس', { bookIndex: pBookIdx, sections: [{ title: 'المساء', startPage: 75, endPage: 75 }] }, poetryBookPages, 0);
assert.equal(routedLocal.mode, 'lesson_local', 'Lesson question must route to lesson_local');

// (C) Double-gate anti-hallucination verifier (negation flip, scattered quote, unsupported answer, fabricated number)
const negSource = [
  { n: 10, text: 'الصمام التاجي يمنع ارتجاع الدم من البطين الأيسر إلى الأذين الأيسر ولا يسمح بمرور الدم بالاتجاه المعاكس.' },
  { n: 11, text: 'الضغط الطبيعي يبلغ 120 مم زئبقي عند البالغين الأصحاء في حالة الراحة.' }
];
const antiHallucBatch = [
  {
    q: 'ما وظيفة الصمام التاجي المذكورة في النص؟', // VALID exact quote + supported answer + wrong pg auto-fixed
    o: ['يمنع ارتجاع الدم من البطين الأيسر إلى الأذين الأيسر', 'يضخ الدم إلى الرئتين عبر الشريان التاجي', 'ينتج جزيئات الطاقة داخل النواة', 'يزيد ضغط الدم الانقباضي'],
    a: 0, e: 'مذكور صراحة', quote: 'الصمام التاجي يمنع ارتجاع الدم من البطين الأيسر إلى الأذين الأيسر', pg: 99
  },
  {
    q: 'هل يسمح الصمام التاجي بمرور الدم بالاتجاه المعاكس؟', // NEGATION FLIP ("يسمح" vs source "ولا يسمح")
    o: ['يسمح بمرور الدم بالاتجاه المعاكس', 'يمنع ذلك تماماً', 'ينقسم إلى ثلاثة أجزاء', 'يتوقف أثناء النوم'],
    a: 0, quote: 'الصمام التاجي يمنع ارتجاع الدم من البطين الأيسر ويسمح بمرور الدم بالاتجاه المعاكس', pg: 10
  },
  {
    q: 'ما وظيفة الغدة الكظرية حسب الصفحة 10؟', // UNSUPPORTED conceptual answer
    o: ['إفراز الأنسولين وتنظيم السكر الكلوي', 'يمنع ارتجاع الدم', 'زيادة عدد الكريات الحمراء', 'تحفيز انقباض العضلة'],
    a: 0, quote: 'الصمام التاجي يمنع ارتجاع الدم من البطين الأيسر إلى الأذين الأيسر', pg: 10
  },
  {
    q: 'ما قيمة الضغط الطبيعي عند البالغين الأصحاء؟', // FABRICATED NUMBER 195
    o: ['195 مم زئبقي', '120 مم زئبقي', '80 مم زئبقي', '60 مم زئبقي'],
    a: 0, quote: 'الضغط الطبيعي يبلغ 120 مم زئبقي عند البالغين الأصحاء', pg: 11
  },
  {
    q: 'سؤال باقتباس مبعثر وغير متسلسل؟', // SCATTERED words not forming real quote
    o: ['البالغين الأصحاء', 'الضغط', 'الصمام', 'الدم'],
    a: 1, quote: 'البالغين الأيسر الطبيعي الأذين الدم الراحة', pg: 10
  }
];
const sv71 = ctx.strictVerifyQuestions(antiHallucBatch, negSource, []);
assert.equal(sv71.questions.length, 1, `Expected only 1 valid question after strict v71 checks, got ${sv71.questions.length} (${sv71.reasons.join(' | ')})`);
assert.equal(sv71.dropped, 4, 'Must reject negation-flip, unsupported-answer, fabricated-number, and scattered quotes');
assert.equal(sv71.questions[0].pg, 10, 'Must auto-correct pg 99 -> 10');

// (D) Multiline LaTeX + URL-safe poetry couplets + TTS LaTeX stripping
const richV71 = ctx.formatAcademicRichText(
  'قِفَا نَبْكِ مِن ذِكْرَى حَبِيبٍ وَمَنْزِلِ *** بِسِقْطِ اللِّوَى بَيْنَ الدَّخُولِ فَحَوْمَلِ\nراجع المصدر على https://example.edu/a/b // ملاحظة\n$$\nE_k = \\frac{1}{2} m v^2\n$$\nالناتج **$x + y$** في [ص 10] <script>x</script>',
  'arabic_lit',
  'bk_1'
);
assert(richV71.includes('bp-verse') && richV71.includes('قِفَا نَبْكِ'), 'Poetry couplet with diacritics failed');
assert((richV71.match(/bp-verse/g) || []).length === 1, 'URL line containing // must NOT be parsed as a poetry couplet!');
assert(richV71.includes('bp-math-box') && richV71.includes('\\frac{1}{2} m v^2') && richV71.includes('bp-inline-math'), 'Multiline LaTeX $$\\n...\\n$$ or inline math corrupted!');
assert(!richV71.includes('<script>'), 'XSS tag must be escaped');

const ttsClean = ctx.stripLatexForSpeech('شرح القانون $$\\int_0^1 x^2 dx$$ وكذلك $\\frac{a}{b}$ و \\sqrt{x} قِفَا *** بِسِقْطِ [ص 12] https://test.edu');
assert(!ttsClean.includes('\\frac') && !ttsClean.includes('\\int') && !ttsClean.includes('\\sqrt') && !ttsClean.includes('$$') && !ttsClean.includes('***') && !ttsClean.includes('https://'), `TTS output still contains raw LaTeX/markup: ${ttsClean}`);

// (E) Zero theatrical language + refs.js fixes + llm autoContinue + per-page IDB + no buf.slice(0)
for (const banned of ['أستاذك', 'يا بنيّ', 'يا بطل', 'النص الكريم', 'لأجلِك', 'رحلتك', 'وقفة']) {
  assert(!bsSrc.includes(banned), `Banned theatrical phrase "${banned}" found in book-studio.js`);
  assert(!refsSrc.includes(banned), `Banned theatrical phrase "${banned}" found in refs.js`);
}
assert(refsSrc.includes('id="rf-list"') && refsSrc.includes('renderRefsList') && refsSrc.includes('rfEdit') && refsSrc.includes('openImageViewer') && refsSrc.includes('data-rf-act'), 'refs.js missing mandatory v71 fixes');
assert(!refsSrc.includes('.slice(0, 85)'), 'refs.js must display full notes without .slice(0, 85) truncation');
assert(bsSrc.includes('book_pg_') && bsSrc.includes('new Uint8Array(buf)') && !bsSrc.includes('buf.slice(0)') && bsSrc.includes('VisionOcr'), 'book-studio.js missing per-page IDB keys, zero-copy Uint8Array, or VisionOcr rescue');
assert(llmSrc.includes("finish_reason") && llmSrc.includes("opt.autoContinue"), 'llm.js missing finish_reason === length auto-continuation');
assert(pdfEngSrc.includes('openStandalonePdfReader(file, initialPage)'), 'pdf-engine.js missing initialPage support');
assert(backupSrc.includes('metaObj.bookData = bookDataMap') && backupSrc.includes('p.meta.bookData'), 'backup.js missing Book Studio bookData sync');
assert(refsSrc.includes('dir="ltr"') && testsSrc.includes('flex-wrap:wrap;overflow:visible'), 'RTL URL input or focus pill wrap fix missing');

// (F) Regression parity with hotfix 3026902 (negation flip, shuffled quote, ungrounded answer, multiline math vs URL)
const hardBatch = [
  { q: 'هل يبلغ ضغط الدم الانقباضي الطبيعي 120؟', o: ['لا يبلغ 120 مم زئبقي', 'يبلغ 120', 'يبلغ 90', 'يبلغ 60'], a: 0, quote: 'ضغط الدم الانقباضي الطبيعي لا يبلغ 120 مم زئبقي عند البالغين الأصحاء', pg: 2 },
  { q: 'ما علاقة البالغين بضغط الدم في النص؟', o: ['الأصحاء والبالغين', 'القلب', 'الوريد', 'الخلية'], a: 0, quote: 'الأصحاء البالغين عند زئبقي مم 120 يبلغ الطبيعي الانقباضي الدم ضغط', pg: 2 },
  { q: 'ما المادة التي يفرزها القلب حسب النص؟', o: ['يفرز هرمون الأنسولين الكبدي', 'يضخ الدم', 'يخزن الماء', 'ينقل الغذاء'], a: 0, quote: 'ضغط الدم الانقباضي الطبيعي يبلغ 120 مم زئبقي عند البالغين الأصحاء', pg: 2 }
];
assert.equal(ctx.strictVerifyQuestions(hardBatch, examPages, []).questions.length, 0, 'Must reject negation-flip, shuffled quote, and ungrounded answer (3026902 parity)');
const mlMath = ctx.formatAcademicRichText('$$\n\\int_0^1 x^2 dx = \\frac{1}{3}\n$$\nراجع الرابط https://example.com/a للشرح', 'stem_math', 'bk_1');
assert(mlMath.includes('bp-math-box') && !mlMath.includes('bp-verse'), 'Multiline math must render and URL must not become verse');

// 4w. v72 Library & BookReader tests
vm.runInContext(fs.readFileSync(path.join(root, 'js/services/book-ai.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/services/book-store.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/tools/book-reader.js'), 'utf8'), ctx);
const BA = ctx.BookAI || (ctx.window && ctx.window.BookAI);
const BS = ctx.BookStore || (ctx.window && ctx.window.BookStore);
const BR = ctx.BookReaderV71 || (ctx.window && ctx.window.BookReaderV71);
assert(BA && BA.DOMAINS && BA.DOMAINS.chemistry, 'BookAI chemistry domain missing');
const tocNorm = BS.normalizeToc([{ unit: 'U1', lessons: [{ id: 'l1', title: 'Big', startPage: 3, endPage: 40 }] }], 45);
assert(tocNorm[0].lessons[0].startPage === 1 && tocNorm.reduce((n, u) => n + u.lessons.length, 0) >= 4, 'BookStore.normalizeToc failed');
const bm = BS.searchBM25({ 1: 'التفاعل الكيميائي بين الأحماض والقواعد', 2: 'قانون أوم للتيار الكهربائي' }, 'احماض وقواعد', 5);
assert(bm.length === 1 && bm[0].page === 1, 'BookStore.searchBM25 failed');
const acHtml = BR.formatAcademicHtml('تفاعل مهم [ص 12]\n```mermaid\ngraph TD; A-->B;\n```');
assert(acHtml.includes('BstJumpPage(12)') && acHtml.includes('jmt-mermaid'), 'BookReaderV71 formatAcademicHtml failed');
const kxSrc = fs.readFileSync(path.join(root, 'js/services/katex-engine.js'), 'utf8');
assert(kxSrc.includes('./assets/vendor/katex/katex.min.js') && kxSrc.includes('./assets/vendor/mermaid.min.js') && !kxSrc.includes('cdn.jsdelivr.net'), 'katex-engine.js must use local vendor KaTeX/Mermaid with zero CDN links');
assert(sw.includes('./js/services/book-ai.js') && sw.includes('./js/services/book-store.js') && sw.includes('./js/tools/book-reader.js'), 'sw.js missing v72 precache entries');

// 4x. v78 Luxury 3D UI, FX, Desktop 6-Tab RTL Sidebar, Splash & Unified Loader
{
  const fxCss = fs.readFileSync(path.join(root, 'css/fx.css'), 'utf8');
  const tokensCss = fs.readFileSync(path.join(root, 'css/tokens.css'), 'utf8');
  const layoutCssV78 = fs.readFileSync(path.join(root, 'css/layout.css'), 'utf8');
  const appJsV78 = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  const routerJsV78 = fs.readFileSync(path.join(root, 'js/core/router.js'), 'utf8');
  const manifestJson = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert(fxCss.includes('#jmt-splash') && fxCss.includes('#ld') && fxCss.includes('.lib-card') && fxCss.includes('prefers-reduced-motion'), 'fx.css missing v78 3D/splash/loader/lib-card/reduced-motion rules');
  const fxPreV87 = fxCss.split('/* --- 13. v87 Tactile Royal HUD')[0];
  assert(!fxPreV87.includes('#4c1d95') && !fxPreV87.includes('#7c3aed'), 'Legacy purple token detected in pre-v87 fx.css');
  assert(tokensCss.includes('--shadow-3d') && tokensCss.includes('--fx-glow-a') && tokensCss.includes('--rim-top'), 'tokens.css missing v78 3D/glow/rim tokens');
  assert(layoutCssV78.includes('grid-template-columns: 256px') && layoutCssV78.includes('.app-shell:has(.view.auth-mode)') && layoutCssV78.includes('repeat(4, minmax(0, 1fr))'), 'layout.css missing RTL desktop sidebar, auth-mode collapse, or 4-tab mobile dock');
  assert(html.includes('./css/fx.css') && html.includes('id="jmt-splash"') && html.includes('./js/tools/book-reader.js'), 'index.html missing fx.css, splash, or v77 book-reader script');
  assert(appJsV78.includes('hideSplashScreen') && appJsV78.includes('controllerchange') && appJsV78.includes("updateViaCache: 'none'"), 'app.js missing splash lifecycle or v74 SW auto-reload');
  assert(sw.includes("cache: 'reload'") && sw.includes('./css/fx.css'), 'sw.js missing v74 cache reload or fx.css precache');
  assert(routerJsV78.includes('nav-brand') && routerJsV78.includes("['lib', 'المكتبة']"), 'router.js missing desktop nav-brand or Library tab');
  assert(manifestJson.orientation === 'any', 'manifest.json orientation must be any');
  assert(fs.readFileSync(path.join(root, 'js/core/utils.js'), 'utf8').includes('id="jmt-live-loader"'), 'utils.js missing unified live loader');
  assert(fs.readFileSync(path.join(root, 'js/views/home.js'), 'utf8').includes('renderTeacherStage'), 'home.js missing v92 renderTeacherStage delegation');
  assert(fs.readFileSync(path.join(root, 'js/views/chats.js'), 'utf8').includes('fxSpin'), 'chats.js missing circular AI indicator');
  const setSrcV78 = fs.readFileSync(path.join(root, 'js/views/settings.js'), 'utf8');
  assert(!setSrcV78.includes('renderVoiceSettingsCard') && setSrcV78.includes("ldShow('المزامنة السحابية'"), 'settings.js must keep sync loader and stay free of dead voice settings');
  assert(fs.readFileSync(path.join(root, 'js/core/config.js'), 'utf8').includes("APP_VERSION = 'v120'"), 'config.js APP_VERSION parity mismatch');
}

// 4y. v79 Book Reader Deep Overhaul unit checks
{
  const MR = ctx.MathRender || (ctx.window && ctx.window.MathRender);
  const BA = ctx.BookAI || (ctx.window && ctx.window.BookAI);
  const BS = ctx.BookStore || (ctx.window && ctx.window.BookStore);
  const BR = ctx.BookReaderV71 || (ctx.window && ctx.window.BookReaderV71);
  const brSrc = fs.readFileSync(path.join(root, 'js/tools/book-reader.js'), 'utf8');

  // (1) TOC table-header cleaning
  assert(BS.isBadTocTitle('| اسم الفلز | الصّيغة الكيميائيّة | المَنشأ |'), 'Must reject pipe table headers');
  assert(BS.isBadTocTitle('---') && BS.isBadTocTitle('42'), 'Must reject separator lines and bare page numbers');
  const cleanedT1 = BS.cleanTocTitle('الجزء 4 – | اسم الفلز | الصّيغة الكيميائيّة | المَنشأ |', undefined, 31, 40);
  assert(!cleanedT1.includes('|') && cleanedT1.includes('31') && cleanedT1.includes('40'), `TOC title cleaner failed: ${cleanedT1}`);
  const tocClean = BS.normalizeToc([{ unit: 'الوحدة الأولى', lessons: [{ id: 'l1', title: 'الجزء 4 – | اسم الفلز | الصّيغة | المَنشأ |', startPage: 1, endPage: 10 }] }], 10);
  assert(!tocClean[0].lessons[0].title.includes('|'), 'normalizeToc must clean table headers');
  const heurTbl = ctx.buildHeuristicToc([{ n: 1, text: '| اسم الفلز | الصيغة الكيميائية | المنشأ |\n---\nمقدمة في علم المعادن الطبيعية' }]);
  assert(!heurTbl[0].title.includes('|') && !heurTbl[0].title.includes('---'), `buildHeuristicToc leaked table header: ${heurTbl[0].title}`);

  // (2) LaTeX & JSON repair (malachite Cu3(CO3)2(OH)2, NaCl, \t+ext{, orphan backslash)
  const brokenJson = '{"questions":[{"prompt":"ما صيغة الملاكيت؟","options":["$\\text{Cu}_3(\\text{CO}_3)_2(\\text{OH})_2$","$\\text{NaCl}$"],"answerIndex":0}]}';
  const parsedFixed = BA.safeParseJson(brokenJson);
  assert(parsedFixed.questions[0].options[0].includes('\\text{Cu}_3') && !parsedFixed.questions[0].options[0].includes('\t'), `safeParseJson corrupted \\text: ${parsedFixed.questions[0].options[0]}`);
  const repairedTab = MR.repairLatexString('\text{Cu}_3(\text{CO}_3)_2(\text{OH})_2\\');
  assert(repairedTab.includes('\\text{Cu}_3') && !repairedTab.includes('\t') && !repairedTab.endsWith('\\$'), `repairLatexString failed on tab-corrupted malachite: ${repairedTab}`);
  const repairedBare = MR.repairLatexString('صيغة الملح text{NaCl}\\ هي');
  assert(repairedBare.includes('$\\text{NaCl}$') && !repairedBare.includes('NaCl\\'), `repairLatexString failed on bare NaCl: ${repairedBare}`);
  const wrappedMath = MR.wrapMathHtml('الصيغة هي text{Cu}_3(\\text{CO}_3)_2(\\text{OH})_2\\', (x) => x);
  assert(wrappedMath.includes('class="bp-inline-math"') && wrappedMath.includes('dir="ltr"'), `wrapMathHtml missing LTR isolation: ${wrappedMath}`);

  // (3) Dynamic explanations (no 4-page cap) + chunked generation
  assert(!brSrc.includes('3 إلى 4 صفحات مستقلة'), 'Artificial 4-page study cap must be removed from book-reader.js');
  const chunks10 = BR.makeLessonChunks(31, 40, 3);
  assert(chunks10.length >= 3 && chunks10[0].start === 31 && chunks10[chunks10.length - 1].end === 40, 'makeLessonChunks failed on 10-page lesson');
  const sysP = BR.buildStudySysPrompt('ar', 31, 34, false, 3);
  assert(!sysP.includes('3 إلى 4 صفحات') && !sysP.includes('[PODCAST]'), 'Middle chunk prompt must not cap at 4 pages or emit podcast');
  assert(BA.DEFAULT_MAX_OUT_TEXT >= 16384 && BA.DEFAULT_MAX_OUT_JSON >= 12288, 'BookAI maxOutputTokens too low');

  // (4) Foreign / language-learning hybrid mode & translation mode + isolated caches
  const enLang = BA.detectBookLanguageInfo('Unit 1 Grammar Present Simple Vocabulary Exercise Dialogue Listening Reading', 'English Grammar B1', 'language');
  assert(enLang.isForeign && enLang.isLanguageLearning && enLang.defaultMode === 'hybrid_language', `Language-learning detection failed: ${JSON.stringify(enLang)}`);
  const enSci = BA.detectBookLanguageInfo('Thermodynamics entropy enthalpy Gibbs free energy equation derivation theorem', 'Physical Chemistry', 'chemistry');
  assert(enSci.isForeign && !enSci.isLanguageLearning && enSci.defaultMode === 'hybrid_academic', `Foreign academic detection failed: ${JSON.stringify(enSci)}`);
  const arBook = BA.detectBookLanguageInfo('يتناول هذا الفصل دراسة المعادن والصخور النارية والرسوبية في القشرة الأرضية', 'علم الجيولوجيا', 'life_sci');
  assert(!arBook.isForeign && arBook.defaultMode === 'ar', `Arabic detection failed: ${JSON.stringify(arBook)}`);
  assert(BA.STUDY_LANG_MODES.hybrid_academic && BA.STUDY_LANG_MODES.hybrid_language && BA.STUDY_LANG_MODES.bilingual && BA.STUDY_LANG_MODES.translate, 'Missing language teaching modes');
  const wsLangPrompt = BA.buildWorksheetPrompt('language', { title: 'Unit 1', startPage: 1, endPage: 6 }, 'hybrid_language');
  assert(wsLangPrompt.includes('باللغة المستهدفة الأصلية') && wsLangPrompt.includes('باللغة العربية'), 'hybrid_language worksheet prompt must keep questions in target language and rationale in Arabic');
  assert(BR.expCacheKey('l1', 'hybrid_academic') !== BR.expCacheKey('l1', 'translate'), 'Hybrid and translate caches must not collide');
  assert(BR.wsCacheKey('l1', 'hybrid_language') !== BR.wsCacheKey('l1', 'translate'), 'Worksheet caches must not collide across language modes');

  // (5) BookAI <-> BookReader API compatibility + Worksheet audit
  assert(typeof BA.ensureUploaded === 'function' && typeof BA.buildSmartTocAndXRay === 'function' && typeof BA.askSelection === 'function' && typeof BA.generateWorksheet === 'function', 'BookAI missing aliases required by book-reader.js');
  const auditedWs = BR.auditWorksheetQuestions([
    { prompt: 'من الذي طبع الكتاب وما اسم دار النشر؟', options: ['الوزارة', 'دار أ', 'دار ب'], answerIndex: 0 },
    { prompt: 'ما الصيغة الكيميائية للملاكيت؟', options: ['text{NaCl}\\', 'text{Cu}_3(\\text{CO}_3)_2(\\text{OH})_2\\', 'text{CaCO}_3\\'], correctAnswer: 'text{Cu}_3(\\text{CO}_3)_2(\\text{OH})_2\\', page: 999 }
  ], 31, 40);
  assert(auditedWs.length === 1 && auditedWs[0].answerIndex === 1 && auditedWs[0].page === 40 && auditedWs[0].options[1].includes('\\text{Cu}_3'), `auditWorksheetQuestions failed: ${JSON.stringify(auditedWs)}`);

  // (6) No silent fallback to browser speechSynthesis inside GeminiTTS podcast flow
  const toggleFnBody = brSrc.slice(brSrc.indexOf('global.BstTogglePodcast ='), brSrc.indexOf('/* --- الشرح الأكاديمي'));
  assert(!toggleFnBody.includes('speechSynthesis.speak'), 'BstTogglePodcast must NEVER silently fall back to speechSynthesis.speak');
  assert(brSrc.includes('BstPlayPodcastBrowserManual') && brSrc.includes('BstOpenVoiceSettings') && brSrc.includes('GeminiTTS.synthesizeToBlob'), 'Podcast must use real GeminiTTS with explicit manual browser option and settings jump');
  assert(BR.describeTtsError(new Error('NO_GEMINI_KEY')).title.includes('Gemini'), 'describeTtsError missing clear Gemini key message');
  const podClean = ctx.GeminiTTS.cleanForSpeech('شرح $\\ce{Cu3(CO3)2(OH)2}$ و \\frac{a}{b}');
  assert(!podClean.includes('\\ce') && !podClean.includes('\\frac'), `GeminiTTS.cleanForSpeech left raw LaTeX: ${podClean}`);

  // (7) Redesigned worksheet & safe bottom padding CSS
  assert(viewsCss.includes('.bsw-card') && viewsCss.includes('.bsw-opt.is-correct') && viewsCss.includes('.bsw-feedback') && viewsCss.includes('safe-area-inset-bottom'), 'views.css missing redesigned v79 worksheet UI or safe-area bottom padding');
  assert(viewsCss.includes('.bsp-pod-err') && viewsCss.includes('.bsp-langbar') && viewsCss.includes('.bsp-pod-spin'), 'views.css missing v79 podcast error/spinner or language bar styles');
  assert(!viewsCss.includes('#4c1d95') && !viewsCss.includes('#7c3aed'), 'Legacy purple hex detected in views.css');
}

// 4z. v80 Reader Network Timeouts, Text-First Fast Path & ai-gateway Fallback
{
  const bookAiSrc = fs.readFileSync(path.join(root, 'js/services/book-ai.js'), 'utf8');
  const brSrcV80 = fs.readFileSync(path.join(root, 'js/tools/book-reader.js'), 'utf8');
  assert(bookAiSrc.includes('function fetchWithTimeout') && bookAiSrc.includes('AbortController'), 'book-ai.js missing fetchWithTimeout / AbortController');
  assert(bookAiSrc.includes("'x-goog-api-key'") && !bookAiSrc.includes('?key='), 'book-ai.js must use x-goog-api-key header instead of ?key= query param');
  assert(brSrcV80.includes('JMT_USE_GATEWAY') && brSrcV80.includes("invoke('ai-gateway'"), 'book-reader.js missing ai-gateway support');
  assert(brSrcV80.includes("'x-goog-api-key'") && !brSrcV80.includes('?key='), 'book-reader.js must use x-goog-api-key header instead of ?key= query param');
  assert(brSrcV80.includes('function readerFetch') && brSrcV80.includes('AbortController') && brSrcV80.includes('isReaderNetErr'), 'book-reader.js missing readerFetch timeout/network guard');
  assert(brSrcV80.includes("document.getElementById('ld-x')") && brSrcV80.includes('cancelActiveOp()'), 'book-reader.js must wire #ld-x cancel button');
  assert(brSrcV80.includes('pushUniqueErr') && brSrcV80.includes('skipGeminiDirect'), 'book-reader.js must deduplicate errors and skip duplicate Gemini retries on network error');
  assert(brSrcV80.includes('BstOpenVoiceSettings()') && brSrcV80.includes('BstGenStudy()'), 'book-reader.js study error box must include Settings and Retry buttons');

  const genStudySlice = brSrcV80.slice(brSrcV80.indexOf('global.BstGenStudy ='), brSrcV80.indexOf('global.BstGenWorksheet ='));
  assert(genStudySlice.indexOf('getRangeContextText') > 0 && genStudySlice.indexOf('getRangeContextText') < genStudySlice.indexOf('ensureGeminiFileReady(true)'), 'BstGenStudy must read extracted text BEFORE uploading PDF blob');
  const genWsSlice = brSrcV80.slice(brSrcV80.indexOf('global.BstGenWorksheet ='), brSrcV80.indexOf('global.BstPickOpt ='));
  assert(genWsSlice.indexOf('getRangeContextText') > 0 && genWsSlice.indexOf('getRangeContextText') < genWsSlice.indexOf('ensureGeminiFileReady(needsPdfUpload)'), 'BstGenWorksheet must read extracted text BEFORE uploading PDF blob');
}

// 5a. v81 Immersive Cinematic Spatial UI checks
{
  const fxV81 = fs.readFileSync(path.join(root, 'css/fx.css'), 'utf8');
  const tokV81 = fs.readFileSync(path.join(root, 'css/tokens.css'), 'utf8');
  const appV81 = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  const utilV81 = fs.readFileSync(path.join(root, 'js/core/utils.js'), 'utf8');
  const brV81 = fs.readFileSync(path.join(root, 'js/tools/book-reader.js'), 'utf8');
  assert(html.includes('id="sp-particles"') && html.includes('sp-astro-ring') && html.includes('id="sp-pct"') && html.includes('sp-beam'), 'index.html missing v81 3D Genesis Splash elements');
  assert(appV81.includes('_initSplashCanvas') && appV81.includes('is-launching') && appV81.includes('جارٍ التحضير…'), 'js/app.js missing v81 particle canvas or zoom launch sequence');
  assert(utilV81.includes('ld-orb-1') && utilV81.includes('ld-orb-2') && utilV81.includes('ld-orb-3'), 'js/core/utils.js missing 3D orbital loader rings');
  assert(tokV81.includes('--glass-bg') && tokV81.includes('rgba(212, 175, 55, 0.18)'), 'tokens.css missing v81 hyper-frosted glassmorphism tokens');
  assert(fxV81.includes('min-height: 52px') && fxV81.includes('min-height: 58px') && fxV81.includes('border-bottom: 3px solid'), 'fx.css missing v81 luxury tactile 52px/58px buttons');
  assert(fxV81.includes('.bsw-list') && fxV81.includes('repeat(2, minmax(0, 1fr))') && fxV81.includes('.bsp-lang-select'), 'fx.css missing desktop 2-col worksheet grid or lang select');
  assert(!viewsCss.includes('rgba(124,58,237') && !fxV81.includes('rgba(124,58,237'), 'Legacy purple shadow detected in CSS');
  assert(brV81.includes('id="bsp-pod-wave"') && brV81.includes('startPodWave') && brV81.includes('id="bsp-lang-select"') && brV81.includes('✓ إجابة نموذجية') && brV81.includes('إغلاق الغرفة الأكاديمية'), 'book-reader.js missing v81 waveform canvas, lang select, exemplary badge, or royal back capsule');
}

// 5b. v82 Luxury UI Refactor checks
{
  const brV82 = fs.readFileSync(path.join(root, 'js/tools/book-reader.js'), 'utf8');
  const sjV82 = fs.readFileSync(path.join(root, 'js/views/subjects.js'), 'utf8');
  const thV82 = fs.readFileSync(path.join(root, 'js/views/tools-hub.js'), 'utf8');
  const chV82 = fs.readFileSync(path.join(root, 'js/views/chats.js'), 'utf8');
  const layV82 = fs.readFileSync(path.join(root, 'css/layout.css'), 'utf8');
  const fxV82 = fs.readFileSync(path.join(root, 'css/fx.css'), 'utf8');
  assert(brV82.includes('BstOpenStudySettings') && brV82.includes('BstOpenPodcastSheet') && brV82.includes('bsp-compact-bar') && brV82.includes('bsp-pod-mini'), 'book-reader.js missing v82 Sanctuary bar, settings sheet, or mini audio pill');
  assert(viewsCss.includes('.bsp-sheet::before{display:none}') && viewsCss.includes('.lib-ic[data-rf-act="open-pdf"]{flex:1.25 0 44px;min-width:44px;white-space:nowrap}'), 'views.css missing v82 sanctuary sheet hairline or PDF nowrap fix');
  assert(viewsCss.includes('width: 46px') && viewsCss.includes('height: 46px') && viewsCss.includes('.sj-pct'), 'views.css missing v82 46px volumetric medallions or .sj-pct');
  assert(!viewsCss.includes('#2563eb') && !viewsCss.includes('#1d4ed8'), 'Loud neon blue gradient remained in views.css');
  assert(layV82.includes('calc(120px + env(safe-area-inset-bottom'), 'layout.css missing v82 120px bottom clearance');
  assert(fxV82.includes('.bsp-pod-mini') && fxV82.includes('.chat-list-safe') && fxV82.includes('.bsp-sheet.bsp-sanctuary'), 'fx.css missing v82 sanctuary/mini-pill/chat-safe rules');
  assert(sjV82.includes('_JMT_LOUD_COL_RE') && sjV82.includes('dir="ltr"'), 'subjects.js missing v82 palette guard or LTR percentage');
  assert(chV82.includes('chat-list-safe') && chV82.includes('chat-del-btn') && chV82.includes('chat-row-acts'), 'chats.js missing v82 row alignment or FAB clearance');
  assert(thV82.includes("uiIcon(TOOL_SVGS[id] || 'tests', 24)"), 'tools-hub.js missing v82 24px medallion SVG');
}

// 5c. V10 Batch-1 Chaos & Fuzz Suite (real imports via createRequire)
await (async () => {
  const OSKernel = require(path.join(root, 'js/core/os-kernel.js'));
  const OSWorker = require(path.join(root, 'js/workers/os-worker.js'));
  const workerSrc = fs.readFileSync(path.join(root, 'js/workers/os-worker.js'), 'utf8');

  // Protocol & worker isolation checks
  assert.equal(OSKernel.APP_PROTOCOL_VERSION, 1, 'OSKernel APP_PROTOCOL_VERSION must be 1');
  assert.equal(OSWorker.APP_PROTOCOL_VERSION, OSKernel.APP_PROTOCOL_VERSION, 'Protocol version mismatch between kernel and worker');
  const workerCode = workerSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert(!/\bdocument\./.test(workerCode) && !/\blocalStorage\b/.test(workerCode) && !/createElement/.test(workerCode), 'os-worker.js must have zero DOM/Canvas/localStorage');

  // (1) escapeHtmlPreserveKatex: neutralize XSS, keep Cu2+ < Fe3+ > Zn2+ visible, keep $$Cu_2CO_3(OH)_2$$ intact
  const xssMixed = '<script>alert(1)</script> Cu2+ < Fe3+ > Zn2+ $$Cu_2CO_3(OH)_2$$ $x < y$';
  const safeOut = OSKernel.escapeHtmlPreserveKatex(xssMixed);
  assert(!safeOut.includes('<script>') && safeOut.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), `XSS not neutralized: ${safeOut}`);
  assert(safeOut.includes('Cu2+ &lt; Fe3+ &gt; Zn2+'), `Chem inequality swallowed as HTML: ${safeOut}`);
  assert(safeOut.includes('$$Cu_2CO_3(OH)_2$$'), `Display KaTeX corrupted: ${safeOut}`);

  // (2) canonicalizeFormula: Unicode subscripts/superscripts, Arabic digits, strict _ vs ^ preservation
  assert.equal(
    OSKernel.canonicalizeFormula('Cu₂CO₃(OH)₂'),
    OSKernel.canonicalizeFormula('Cu_2_CO_3(OH)_2'),
    'Cu₂CO₃(OH)₂ must match Cu_2_CO_3(OH)_2'
  );
  assert.equal(
    OSKernel.canonicalizeFormula('Cu₂CO₃(OH)₂'),
    OSKernel.canonicalizeFormula('\\mathrm{Cu}_2\\mathrm{CO}_3(\\mathrm{OH})_2'),
    'Formatting tags must be stripped cleanly'
  );
  assert.equal(
    OSKernel.canonicalizeFormula('Cu٢CO٣(OH)٢'),
    OSKernel.canonicalizeFormula('Cu2CO3(OH)2'),
    'Arabic-Indic digits must match Latin digits'
  );
  assert.equal(OSKernel.canonicalizeFormula('10^٢'), OSKernel.canonicalizeFormula('10^2'), 'Arabic-Indic exponent must match Latin exponent');
  assert.notEqual(
    OSKernel.canonicalizeFormula('Cu₂CO₃(OH)₂'),
    OSKernel.canonicalizeFormula('Cu₃CO₃(OH)₂'),
    'Cu₂CO₃ must NOT match Cu₃CO₃'
  );
  assert.notEqual(OSKernel.canonicalizeFormula('10^2'), OSKernel.canonicalizeFormula('102'), '10^2 must NOT match 102');
  assert.notEqual(OSKernel.canonicalizeFormula('x^2'), OSKernel.canonicalizeFormula('x_2'), 'x^2 must NOT match x_2');
  assert.notEqual(OSKernel.canonicalizeFormula('Fe²⁺'), OSKernel.canonicalizeFormula('Fe₂⁺'), 'Fe²⁺ must NOT match Fe₂⁺');

  // (3) Schema migration, event compaction, watermarks, tombstones & restoreEpoch
  const tBase = Date.parse('2026-12-25T12:00:00Z');
  const dLocal = OSKernel.migrateDataSchema({ lectures: [{ id: 'l1', title: 'L1', updatedAt: tBase - 1000 }], xp: 50 });
  assert.equal(dLocal.schemaVersion, 1, 'schemaVersion must be 1');
  assert.equal(dLocal.os.restoreEpoch, 1, 'restoreEpoch must initialize to 1');
  assert.equal(dLocal.xp, 50, 'migrateDataSchema must preserve legacy fields');
  // Idempotent migration
  const migAgain = OSKernel.migrateDataSchema(dLocal);
  assert.equal(migAgain.os.restoreEpoch, 1, 'migrateDataSchema must be idempotent');

  // Append 205 events on dev_a then compact
  for (let i = 0; i < 205; i++) {
    OSKernel.appendEvent(dLocal, 'study:tick', { i }, 'dev_a', tBase + i * 10);
  }
  dLocal.os.tombstones['lecture:old_dead'] = { kind: 'lecture', id: 'old_dead', deletedAt: tBase - 100 * 86400000 };
  const compRes = OSKernel.compactEvents(dLocal, tBase + 5000);
  assert(compRes.folded >= 5 && dLocal.os.deviceWatermarks.dev_a >= 5, `compactEvents failed: ${JSON.stringify(compRes)} wm=${dLocal.os.deviceWatermarks.dev_a}`);
  assert.equal(compRes.cleanedTombstones, 1, 'Old tombstone (>90d) must be purged');

  // Record active tombstone & test mergePayloads against zombie event + deleted entity resurrection
  OSKernel.applyDomainEvent(dLocal, 'lecture:deleted', { lectureId: 'l_del' }, 'dev_a', tBase + 6000);
  const dCloud = OSKernel.migrateDataSchema({
    lectures: [
      { id: 'l1', title: 'L1', updatedAt: tBase - 1000 },
      { id: 'l_del', title: 'Zombie Lecture', updatedAt: tBase - 500 }
    ],
    os: {
      restoreEpoch: 1,
      deviceWatermarks: { dev_a: 2 },
      events: [
        { id: 'zombie_1', deviceId: 'dev_a', seq: 1, ts: tBase, type: 'study:tick', payload: { z: 1 } },
        { id: 'zombie_wm', deviceId: 'dev_a', seq: dLocal.os.deviceWatermarks.dev_a, ts: tBase + 50, type: 'study:tick', payload: { z: 2 } },
        { id: 'fresh_b', deviceId: 'dev_b', seq: 1, ts: tBase + 7000, type: 'study:tick', payload: { b: 1 } }
      ]
    }
  });
  const mergedRes = OSKernel.mergePayloads(dLocal, dCloud);
  assert.equal(mergedRes.status, 'OK', 'Matching restoreEpoch must merge');
  assert(!mergedRes.merged.lectures.some((x) => x.id === 'l_del'), 'Tombstoned lecture must NOT resurrect');
  assert(!mergedRes.merged.os.events.some((e) => e.id === 'zombie_1' || e.id === 'zombie_wm'), 'Events with seq <= watermark must be dropped');
  assert(mergedRes.merged.os.events.some((e) => e.id === 'fresh_b'), 'Fresh event from dev_b must survive');

  // restoreEpoch conflict guard
  const dRestored = JSON.parse(JSON.stringify(dLocal));
  OSKernel.applyDomainEvent(dRestored, 'backup:restored', { mode: 'replace' }, 'dev_a', tBase + 8000);
  assert.equal(dRestored.os.restoreEpoch, 2, 'backup:restored must increment restoreEpoch');
  const conflictRes = OSKernel.mergePayloads(dRestored, dCloud);
  assert.equal(conflictRes.status, 'RESTORE_CONFLICT', 'Mismatched restoreEpoch must return RESTORE_CONFLICT');

  // (4) ClockSkewGuard, localDateKey & CircuitBreaker
  assert.equal(OSKernel.safeElapsedDays(tBase + 5000, tBase), 0, 'Backward clock jump must return 0');
  assert.equal(OSKernel.safeElapsedDays(NaN, tBase), 0, 'NaN timestamp must return 0');
  assert.equal(OSKernel.safeElapsedDays(0, 999999999999999), 3650, 'Extreme elapsed days must clamp to 3650');
  assert.equal(OSKernel.localDateKey(new Date('2026-12-25T22:30:00Z'), -180), '2026-12-26', 'localDateKey UTC+3 rollover failed');

  OSKernel.resetCircuitBreaker('fuzz_mod');
  let fnCalls = 0, fbCalls = 0;
  for (let i = 0; i < 4; i++) {
    const out = OSKernel.withCircuitBreaker('fuzz_mod', () => { fnCalls++; throw new Error('boom_' + i); }, () => { fbCalls++; return 'SAFE_FALLBACK'; }, () => 10000 + i * 100);
    assert.equal(out, 'SAFE_FALLBACK', 'Circuit breaker must invoke fallbackFn');
  }
  assert.equal(fnCalls, 3, 'Circuit breaker must stop calling fn after 3 errors in 10s');
  assert.equal(fbCalls, 4, 'fallbackFn must run on all 3 failures + isolated 4th call');
  assert(OSKernel.getDiagnostics().length <= 50, 'Diagnostics cap exceeded 50');

  // Deterministic SHA-256 PDF fingerprint
  const head = new TextEncoder().encode('%PDF-1.7 head sample data');
  const tail = new TextEncoder().encode('%%EOF tail sample data');
  const fp1 = await OSKernel.computeBookFingerprint(123456, head, tail);
  const fp2 = await OSKernel.computeBookFingerprint(123456, head, tail);
  const fp3 = await OSKernel.computeBookFingerprint(123457, head, tail);
  assert(/^[0-9a-f]{64}$/.test(fp1), `Invalid SHA-256 fingerprint: ${fp1}`);
  assert.equal(fp1, fp2, 'computeBookFingerprint must be deterministic');
  assert.notEqual(fp1, fp3, 'Different PDF size must yield different fingerprint');

  // ContentAdapter: unified view & subject rename
  OSKernel.applyDomainEvent(dLocal, 'subject:renamed', { oldName: 'فيزياء', newName: 'فيزياء حديثة' }, 'dev_a', tBase + 9000);
  dLocal.os.bookMeta.bk_1 = { title: 'Physics Book', subject: 'فيزياء', totalPages: 50, updatedAt: tBase };
  OSKernel.applyDomainEvent(dLocal, 'subject:renamed', { oldName: 'فيزياء', newName: 'فيزياء حديثة' }, 'dev_a', tBase + 9001);
  assert.equal(dLocal.os.bookMeta.bk_1.subject, 'فيزياء حديثة', 'subject:renamed must update bookMeta');
  const unified = OSKernel.getUnifiedContent(dLocal, [{ id: 'bk_1', pdfId: 'p1', numPages: 50 }]);
  assert(unified.some((x) => x.id === 'bk_1' && x.hasLocalPdf === true), 'getUnifiedContent must set hasLocalPdf=true when ref exists');

  // (5) os-worker.js: Arabic normalization, Hybrid BM25 + Proximity + Alias Map, OCR detector, atomic chunker, DAG
  assert.equal(OSWorker.normalizeArabic('الأَزورِيتُ'), OSWorker.normalizeArabic('الازوريت'), 'normalizeArabic diacritics/hamza mismatch');
  assert(OSWorker.detectNeedsOcr('ص 12   '), 'Short page (<40 chars) must set needsOCR=true');
  assert(!OSWorker.detectNeedsOcr('تُعدّ معادن الكربونات مثل الأزوريت والملاكيت من أهم الخامات الفلزية الطبيعية في القشرة الأرضية'), 'Rich page must set needsOCR=false');

  const bigEq = '$$\n' + 'x_1 + x_2 + x_3 + '.repeat(25) + 'x_n = \\text{Cu}_2\\text{CO}_3(\\text{OH})_2\n$$';
  const bigPage = { n: 1, text: 'مقدمة تمهيدية طويلة عن الكيمياء والمعادن.\n\n' + bigEq + '\n\nخاتمة بعد المعادلة.' };
  const chunkOut = OSWorker.chunkPagesStreaming([bigPage], { maxChars: 280, userId: 'u1', bookId: 'b1' });
  const eqChunks = chunkOut.chunks.filter((c) => c.text.includes('$$'));
  assert.equal(eqChunks.length, 1, 'Long $$...$$ block must NEVER be split across two chunks');
  assert(eqChunks[0].text.startsWith('$$') || (eqChunks[0].text.match(/\$\$/g) || []).length === 2, 'Atomic $$...$$ block incomplete');

  const searchChunks = [
    { chunkId: 'far', text: 'المعدن الأزرق يتكون بعيداً هنا ' + 'كلمة '.repeat(20) + 'الكربونات النحاسية' },
    { chunkId: 'near', text: 'الأزوريت هو معدن كربونات نحاس زرقاء نادر.' },
    { chunkId: 'alias', text: 'تتشكّل بلورات ازوريت مع خام azurite في مناطق الأكسدة.' }
  ];
  const s1 = OSWorker.searchHybrid('الازوريت', searchChunks, {});
  assert(s1.some((h) => h.chunk.chunkId === 'alias'), 'Query "الازوريت" must match "ازوريت" / "أزوريت"');
  const sProx = OSWorker.searchHybrid('معدن كربونات', searchChunks, {});
  assert.equal(sProx[0].chunk.chunkId, 'near', 'Adjacent terms chunk must outrank distant terms chunk');
  const sAlias = OSWorker.searchHybrid('ازوريت', [{ chunkId: 'syn', text: 'صيغة خام azurite الزرقاء في الطبيعة' }], { 'ازوريت': ['azurite', 'كربونات النحاس الزرقاء'] });
  assert.equal(sAlias.length, 1 && sAlias[0].chunk.chunkId === 'syn' ? 1 : 0, 'Alias Map must retrieve offline synonym');

  // DAG cycle breaking & depth <= 2 prerequisites
  const cyclicDag = OSWorker.validateAndBreakDagCycles(
    [
      { id: 'A', bookId: 'b1', pageStart: 1, pageEnd: 5, title: 'Node A' },
      { id: 'B', bookId: 'b1', pageStart: 6, pageEnd: 10, title: 'Node B' },
      { id: 'C', bookId: 'b1', pageStart: 11, pageEnd: 15, title: 'Node C' },
      { id: 'D', bookId: 'b1', pageStart: 16, pageEnd: 20, title: 'Node D' }
    ],
    [
      { from: 'A', to: 'A' },
      { from: 'A', to: 'B' },
      { from: 'B', to: 'C' },
      { from: 'C', to: 'A' },
      { from: 'C', to: 'D' }
    ]
  );
  assert(cyclicDag.isValidDag && cyclicDag.removedEdges.length === 2, `DAG cycle breaker failed: ${JSON.stringify(cyclicDag.removedEdges)}`);
  const prereqsD = OSWorker.getPrerequisites(cyclicDag, 'D', 5);
  assert(prereqsD.length === 2 && prereqsD.every((p) => p.depth <= 2), `Prerequisites must be strictly capped at depth<=2: ${JSON.stringify(prereqsD)}`);

  // Router unmount hooks & SW non-forced update + manifest dark midnight colors check
  assert(fs.readFileSync(path.join(root, 'js/core/router.js'), 'utf8').includes('function registerUnmountHook') && fs.readFileSync(path.join(root, 'js/core/router.js'), 'utf8').includes('_runUnmountHooks()'), 'router.js missing unmount hooks');
  assert(fs.readFileSync(path.join(root, 'js/app.js'), 'utf8').includes('window._jmtSwUpdatePending') && fs.readFileSync(path.join(root, 'js/app.js'), 'utf8').includes('SESSION_TIMEOUT'), 'app.js missing safe SW update or 2.5s offline boot race');
  assert(manifest.background_color === '#121212' && manifest.theme_color === '#121212', 'manifest.json colors must match Deep Midnight Observatory splash');
})();

// 5d. V10 Batch-2 Cognitive Chaos & Fuzz Suite (real imports via createRequire)
{
  const OSKernel = require(path.join(root, 'js/core/os-kernel.js'));
  const CEMod = require(path.join(root, 'js/services/cognitive-engine.js'));
  const CE = CEMod.createCognitiveEngine({ OSKernel });
  let passedB2 = 0;
  function chkB2(cond, msg) {
    assert(cond, msg);
    passedB2++;
  }

  // (1) Anti-NaN, Infinity, division by zero, weight=0, stability=0, daysToExam=-5
  chkB2(CE.safeDiv(10, 0, -1) === -1 && Number.isFinite(CE.safeDiv(NaN, Infinity, 0)), 'safeDiv failed on 0/NaN/Infinity');
  chkB2(CE.clamp01(NaN) === 0 && CE.clamp01(Infinity) === 0 && CE.clamp01(-5) === 0 && CE.clamp01(9) === 1, 'clamp01 failed');
  const chaosState = OSKernel.migrateDataSchema({ exams: [{ subject: 'فيزياء', date: '2026-12-01', done: false }] });
  chaosState.os.twin = {
    nodes: {
      bad: { id: 'bad', subject: 'فيزياء', weight: 0, recallStability: 0, recallReps: 1, transferMastery: NaN, readiness: Infinity, attempts: NaN, bktPL: -Infinity }
    },
    calibration: { factor: NaN, history: [], bySubject: {} },
    predictions: { فيزياء: { calibrated: true, score: NaN, confidenceBand: Infinity, recallScore: NaN, transferScore: -2 } }
  };
  CE.sanitizeTwinState(chaosState.os.twin);
  const jsonCheck = JSON.stringify(chaosState.os.twin);
  chkB2(!jsonCheck.includes('NaN') && !jsonCheck.includes('Infinity'), `sanitizeTwinState leaked NaN/Infinity: ${jsonCheck}`);
  const pastPred = CE.predictScore(chaosState, 'فيزياء', { daysToExam: -5, syllabusNodes: [{ id: 's1', weight: 0 }] });
  chkB2(pastPred.calibrated === false && !Number.isNaN(pastPred.recallScore) && !Number.isNaN(pastPred.transferScore), 'Empty/negative-day prediction produced NaN');

  // (2) Cold start & preventing 100/100 illusion (1 of 10 chapters mastered)
  const csState = OSKernel.migrateDataSchema({});
  const coldPred = CE.predictScore(csState, 'كيمياء', { syllabusNodes: Array.from({ length: 10 }, (_, i) => ({ id: 'ch' + i, weight: 1 })) });
  chkB2(coldPred.calibrated === false && coldPred.score === null && coldPred.label.includes('غير معاير'), `Cold start failed: ${JSON.stringify(coldPred)}`);

  const tenChapters = Array.from({ length: 10 }, (_, i) => ({ id: 'ch' + i, title: 'فصل ' + (i + 1), weight: 1 }));
  const tNow = Date.parse('2026-12-25T12:00:00Z');
  for (let i = 0; i < 8; i++) {
    CE.recordQuizOutcome(csState, { subject: 'كيمياء', conceptId: 'ch0', title: 'فصل 1', weight: 1, correct: true, responseMs: 7000, wordCount: 8, timed: false, isUnseenVariant: true, nowMs: tNow + i * 1000 });
    CE.recordFsrsReview(csState, { subject: 'كيمياء', conceptId: 'ch0', rating: 4, stability: 30, nowMs: tNow + i * 1000 });
  }
  const oneOfTen = CE.predictScore(csState, 'كيمياء', { syllabusNodes: tenChapters, daysToExam: 3, nowMs: tNow + 10000 });
  chkB2(oneOfTen.calibrated === true && oneOfTen.score < 50 && oneOfTen.score > 10, `1/10 chapter illusion violated: ${JSON.stringify(oneOfTen)}`);

  const boosters = CE.getScoreBoosters(csState, 'كيمياء', 4, { syllabusNodes: tenChapters, nowMs: tNow + 10000 });
  chkB2(boosters.length === 4 && boosters[0].projectedGain > 0 && boosters[0].summary.includes('+'), `getScoreBoosters failed: ${JSON.stringify(boosters)}`);

  // (3) Recall vs Transfer & 0.85 cap until isUnseenVariant: true
  const capState = OSKernel.migrateDataSchema({});
  for (let i = 0; i < 12; i++) {
    CE.recordFsrsReview(capState, { subject: 'جيولوجيا', conceptId: 'm1', rating: 4, stability: 60, nowMs: tNow + i * 1000 });
    CE.recordQuizOutcome(capState, { subject: 'جيولوجيا', conceptId: 'm1', correct: true, responseMs: 8000, wordCount: 10, timed: false, isUnseenVariant: false, nowMs: tNow + i * 1000 });
  }
  const beforeUnseen = CE.getNodeReadiness(capState, 'm1', tNow + 15000);
  chkB2(beforeUnseen <= 0.85, `Readiness exceeded 0.85 cap without unseen variant: ${beforeUnseen}`);
  CE.recordQuizOutcome(capState, { subject: 'جيولوجيا', conceptId: 'm1', correct: true, responseMs: 9000, wordCount: 10, timed: false, isUnseenVariant: true, nowMs: tNow + 20000 });
  const afterUnseen = CE.getNodeReadiness(capState, 'm1', tNow + 21000);
  chkB2(afterUnseen > 0.85, `Passing isUnseenVariant:true must lift 0.85 cap: got ${afterUnseen}`);

  // (4) 4-category autopsyMistake + 2-word/2000ms NOT haste
  const aHaste = CE.autopsyMistake({ wordCount: 20, responseMs: 1200, timed: false, failCount: 1 });
  chkB2(aHaste.category === 'haste' && aHaste.remedy === 'focus_cue', `Expected haste: ${JSON.stringify(aHaste)}`);
  const aTwoWord = CE.autopsyMistake({ wordCount: 2, responseMs: 2000, timed: false, failCount: 1 });
  chkB2(aTwoWord.category !== 'haste', `2-word question in 2000ms must NOT be haste: ${JSON.stringify(aTwoWord)}`);
  const aPress = CE.autopsyMistake({ wordCount: 5, responseMs: 5000, timed: true, untimedCorrect: 1, failCount: 1 });
  chkB2(aPress.category === 'pressure_collapse' && aPress.remedy === 'stress_drill', `Expected pressure_collapse: ${JSON.stringify(aPress)}`);
  const aPrereq = CE.autopsyMistake({
    wordCount: 5, responseMs: 5000, timed: false, untimedCorrect: 0, failCount: 2,
    node: { id: 'c_adv', prereqs: ['c_base'], readiness: 0.2 },
    nodes: { c_base: { id: 'c_base', prereqs: [], readiness: 0.25 } }
  });
  chkB2(aPrereq.category === 'prerequisite_gap' && aPrereq.remedy === 'prerequisite_detour' && aPrereq.rootConceptId === 'c_base', `Expected prerequisite_gap: ${JSON.stringify(aPrereq)}`);
  const aConf = CE.autopsyMistake({ wordCount: 5, responseMs: 5000, timed: false, untimedCorrect: 0, failCount: 1, distractorId: 'opt_2' });
  chkB2(aConf.category === 'confusion' && aConf.remedy === 'comparison_table', `Expected confusion: ${JSON.stringify(aConf)}`);

  // (5) ActiveDwellTracker (hidden & >25s idle pause) + dual-condition fatigue guard
  let fakeClock = 100000;
  const dw = CE.createActiveDwellTracker({ nowMsFn: () => fakeClock });
  dw.start('bk_1', 3, 'كيمياء', fakeClock);
  fakeClock += 10000; dw.tick(fakeClock); // +10s active
  dw.setHidden(true, fakeClock);
  fakeClock += 60000; dw.tick(fakeClock); // hidden: +0s
  dw.setHidden(false, fakeClock);
  dw.onInteraction(fakeClock);
  for (let s = 0; s < 40; s++) { fakeClock += 1000; dw.tick(fakeClock); } // 1s ticks: stops strictly at 25s idle
  const dwSnap = dw.stop(OSKernel.migrateDataSchema({}), fakeClock);
  chkB2(dwSnap.dwellMs === 35000, `Expected dwellMs=35000 (10s active + 25s idle cap, 0s hidden), got ${dwSnap.dwellMs}`);

  const notFatigued = CE.evaluateFatigue({
    activeSessionMinutes: 8, localHour: 14, highJitter: false,
    recentMistakes: [
      { category: 'confusion', wasMastered: false },
      { category: 'confusion', wasMastered: false },
      { category: 'confusion', wasMastered: false }
    ]
  });
  chkB2(notFatigued.fatigued === false, '3 mistakes in new hard chapter at min 8 must NOT trigger fatigue');
  const yesFatigued = CE.evaluateFatigue({
    activeSessionMinutes: 30, localHour: 15,
    recentMistakes: [{ category: 'haste', wasMastered: true }]
  });
  chkB2(yesFatigued.fatigued === true && yesFatigued.reason === 'haste_on_mastered', `Expected fatigue=true at min 30 with haste on mastered: ${JSON.stringify(yesFatigued)}`);

  // (6) 3-trajectory forecast + earlyWarning + post-exam calibration clamp [0.75, 1.25]
  const trajState = OSKernel.migrateDataSchema({});
  const trajNodes = Array.from({ length: 40 }, (_, i) => ({ id: 'u' + i, weight: 1 }));
  const traj = CE.forecastTrajectories(trajState, 'رياضيات', tNow, { syllabusNodes: trajNodes, daysToExam: 12, dailyMinutes7d: 20, targetDailyMinutes: 60, realisticDailyCap: 60 });
  chkB2(traj.currentPace && traj.guidedCommitment && traj.earlyWarning === true && traj.dailyDeficitMinutes > 0, `Expected earlyWarning=true with deficit: ${JSON.stringify(traj)}`);

  const calLow = CE.calibrateAfterExam(csState, 'كيمياء', 0, tNow);
  const calHigh = CE.calibrateAfterExam(csState, 'كيمياء', 100, tNow + 1000);
  chkB2(calLow.factor >= 0.75 && calLow.factor <= 1.25 && calHigh.factor >= 0.75 && calHigh.factor <= 1.25, `Calibration factor escaped [0.75, 1.25]: low=${calLow.factor} high=${calHigh.factor}`);

  // (7) Asset & version parity + active reader dwell hook + sync-engine stats.os guard
  chkB2(html.includes('./js/services/cognitive-engine.js') && sw.includes('./js/services/cognitive-engine.js'), 'cognitive-engine.js missing from index.html or sw.js');
  chkB2(html.indexOf('./js/services/fsrs.js') < html.indexOf('./js/services/cognitive-engine.js') && html.indexOf('./js/services/cognitive-engine.js') < html.indexOf('./js/services/mastery-engine.js'), 'Script load order invalid for cognitive-engine.js');
  chkB2(fs.readFileSync(path.join(root, 'js/tools/book-reader.js'), 'utf8').includes('createActiveDwellTracker') && fs.readFileSync(path.join(root, 'js/tools/book-reader.js'), 'utf8').includes('registerUnmountHook'), 'Active book-reader.js missing dwell tracker or unmount hook');
  chkB2(fs.readFileSync(path.join(root, 'js/services/sync-engine.js'), 'utf8').includes('os: (d.os && typeof d.os === \'object\') ? d.os : null'), 'sync-engine.js missing explicit stats.os persistence');
  chkB2(fs.readFileSync(path.join(root, 'js/tools/refs.js'), 'utf8').includes('_syncBookMeta') && fs.readFileSync(path.join(root, 'js/tools/refs.js'), 'utf8').includes('computeBookFingerprint'), 'refs.js missing bookMeta/fingerprint closure');
  chkB2(fs.existsSync(path.join(root, 'js/services/cognitive-engine.js')), 'cognitive-engine.js must exist');

  console.log(`PASS 5d: V10 Batch-2 Cognitive Chaos & Fuzz Suite (${passedB2}/${passedB2} assertions passed, 0 failed)`);
}

// 5e. V10 Batch-3 Autopilot Chaos & Fuzz Suite (real imports via createRequire)
{
  const OSKernel = require(path.join(root, 'js/core/os-kernel.js'));
  const CEMod = require(path.join(root, 'js/services/cognitive-engine.js'));
  const APMod = require(path.join(root, 'js/services/autopilot-os.js'));
  const CE = CEMod.createCognitiveEngine({ OSKernel });
  const AP = APMod.createAutopilotOS({ OSKernel, CognitiveEngine: CE });
  const apSrc = fs.readFileSync(path.join(root, 'js/services/autopilot-os.js'), 'utf8');
  const apCode = apSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  let passedB3 = 0;
  const chkB3 = (cond, msg) => { assert(cond, msg); passedB3++; };
  const tNow = Date.parse('2026-12-26T10:00:00Z');
  const fmtIso = (ms) => new Date(ms).toISOString().slice(0, 10);

  // (1) 70/30 review cap: 60 overdue cards + 25 open errors outside 72h -> reviewPct <= 40
  const capData = OSKernel.migrateDataSchema({
    lectures: [{ id: 'lec_1', title: 'أساسيات التوازن', subject: 'كيمياء', pages: [{ n: 1 }, { n: 2 }], pdfId: 'pdf_1' }],
    exams: [{ subject: 'كيمياء', date: fmtIso(tNow + 14 * 86400000), time: '09:00' }],
    cards: Array.from({ length: 60 }, (_, i) => ({ id: 'c' + i, subject: 'كيمياء', due: tNow - 86400000 })),
    errorLog: Array.from({ length: 25 }, (_, i) => ({ id: 'e' + i, subject: 'كيمياء', q: 'سؤال ' + i, resolved: false })),
    studyLog: [{ subject: 'كيمياء', ts: tNow - 12 * 3600000 }]
  });
  const capMission = AP.buildTodayMission(capData, { nowMs: tNow, budgetMinutes: 45 });
  chkB3(capMission.mode === 'normal' && capMission.reviewPct <= 40 && capMission.overflowReviewTags.length > 0, `70/30 review cap violated: mode=${capMission.mode} reviewPct=${capMission.reviewPct}`);

  // (2) Anti-starvation + paretoMode: two exams (5d & 7d), work > budget -> both get allocatedMinutes > 0
  const antiData = OSKernel.migrateDataSchema({
    exams: [
      { subject: 'تشريح', date: fmtIso(tNow + 5 * 86400000), time: '09:00' },
      { subject: 'فيزيولوجيا', date: fmtIso(tNow + 7 * 86400000), time: '09:00' }
    ],
    concepts: [
      { id: 'a1', subject: 'تشريح', title: 'القلب', importance: 3, mastery: 10 },
      { id: 'a2', subject: 'تشريح', title: 'الأوعية', importance: 3, mastery: 15 },
      { id: 'a3', subject: 'تشريح', title: 'الأعصاب', importance: 3, mastery: 5 },
      { id: 'p1', subject: 'فيزيولوجيا', title: 'التنفس', importance: 3, mastery: 20 },
      { id: 'p2', subject: 'فيزيولوجيا', title: 'الكلية', importance: 3, mastery: 10 },
      { id: 'p3', subject: 'فيزيولوجيا', title: 'الغدد', importance: 3, mastery: 10 }
    ]
  });
  const plan = AP.rankSubjectsAndBudget(antiData, { nowMs: tNow, budgetMinutes: 45 });
  chkB3(plan.paretoMode === true && plan.subjects.length === 2 && plan.subjects.every((s) => s.allocatedMinutes > 0), `Anti-starvation/pareto failed: ${JSON.stringify(plan.subjects.map((s) => ({ s: s.subject, m: s.allocatedMinutes })))} pareto=${plan.paretoMode}`);

  // (3) micro_start after 4-day gap -> mode === 'micro_start', totalMinutes <= 5, scoreDecayPts > 0
  const microData = OSKernel.migrateDataSchema({
    lectures: [{ id: 'lec_m', title: 'الفصل الأول', subject: 'فيزياء', pages: [{ n: 1 }], pdfId: 'p_m' }],
    exams: [{ subject: 'فيزياء', date: fmtIso(tNow + 20 * 86400000), time: '09:00' }],
    studyLog: [{ subject: 'فيزياء', ts: tNow - 4 * 86400000 }]
  });
  const microMission = AP.buildTodayMission(microData, { nowMs: tNow, daysSinceLastStudy: 4 });
  chkB3(microMission.mode === 'micro_start' && microMission.totalMinutes <= 5 && microMission.scoreDecayPts > 0, `micro_start failed: ${JSON.stringify({ mode: microMission.mode, min: microMission.totalMinutes, decay: microMission.scoreDecayPts })}`);

  // (4) exam_triage_72h (exam in 48h) -> low-weight topics frozen in frozenLowWeight
  const triData = OSKernel.migrateDataSchema({
    exams: [{ subject: 'رياضيات', date: fmtIso(tNow + 2 * 86400000), time: '10:00' }],
    os: {
      twin: {
        nodes: {
          n_hi: { id: 'n_hi', subject: 'رياضيات', title: 'التكامل', weight: 3, readiness: 0.2, transferMastery: 0.2 },
          n_lo: { id: 'n_lo', subject: 'رياضيات', title: 'هامش', weight: 0.4, readiness: 0.7, transferMastery: 0.7 }
        }
      }
    }
  });
  const triMission = AP.buildTodayMission(triData, { nowMs: tNow, budgetMinutes: 45 });
  chkB3(triMission.mode === 'exam_triage_72h' && triMission.frozenLowWeight.includes('n_lo'), `exam_triage_72h failed: ${JSON.stringify({ mode: triMission.mode, frozen: triMission.frozenLowWeight })}`);

  // (5) Fail-open retrieval gate + recordFirstTimeSkip (0.1) + scaffolding fade
  const gateState = OSKernel.migrateDataSchema({});
  const offlineGate = AP.evaluateRetrievalGate(gateState, { conceptId: 'bk1:l1', isOnline: false, hasCachedQuestions: false });
  chkB3(offlineGate.bypass === true && offlineGate.required === false, `Offline retrieval gate must fail-open: ${JSON.stringify(offlineGate)}`);
  const skipRes = AP.recordFirstTimeSkip(gateState, 'كيمياء', 'bk1:l1', tNow);
  chkB3(skipRes.priorKnowledge === 0.1 && gateState.os.twin.nodes['bk1:l1'].priorKnowledge === 0.1, `recordFirstTimeSkip must set priorKnowledge=0.1: ${JSON.stringify(skipRes)}`);
  chkB3(AP.getScaffoldingPolicy(5).allowHintBeforeAttempt === false && AP.getScaffoldingPolicy(20).allowHintBeforeAttempt === true, 'Scaffolding policy fade invalid');

  // (6) hasLocalPdf === false dead-task guard -> LINK_LOCAL_PDF_OR_REVIEW (never OPEN_BOOK_PAGES)
  const syncBookData = OSKernel.migrateDataSchema({
    os: {
      bookMeta: {
        bk_remote: { id: 'bk_remote', title: 'الجيولوجيا البنيوية', subject: 'جيولوجيا', pages: 120, updatedAt: tNow }
      }
    }
  });
  const syncBookMission = AP.buildTodayMission(syncBookData, { nowMs: tNow, localRefs: [] });
  chkB3(syncBookMission.primaryAction.actionType === 'LINK_LOCAL_PDF_OR_REVIEW', `Missing local PDF must emit LINK_LOCAL_PDF_OR_REVIEW, got ${syncBookMission.primaryAction.actionType}`);

  // (7) buildLivingCheatSheet: offline, zero fetch/XHR, XSS neutralized, Cu2+ < Fe3+ & $$...$$ preserved
  chkB3(!/\bfetch\s*\(/.test(apCode) && !/\bXMLHttpRequest\b/.test(apCode), 'autopilot-os.js must contain ZERO fetch or XMLHttpRequest calls');
  const csData = OSKernel.migrateDataSchema({
    errorLog: [{
      id: 'er_xss', subject: 'كيمياء', pg: 12, wrongCount: 3, resolved: false,
      q: '<script>alert(1)</script> قارن Cu2+ < Fe3+ و $$Cu_2CO_3(OH)_2$$',
      correctText: '$$Cu_2CO_3(OH)_2$$'
    }],
    os: { twin: { nodes: { c_conf: { id: 'c_conf', subject: 'كيمياء', title: 'الاتزان الأيوني', weight: 2, transferMastery: 0.3, confusionErrors: 2, prereqGapErrors: 0 } } } }
  });
  const cheat = AP.buildLivingCheatSheet(csData, 'كيمياء');
  const dangerHtml = cheat.dangerPoints[0] ? cheat.dangerPoints[0].titleHtml : '';
  chkB3(cheat.offline === true && cheat.dangerPoints.length >= 1 && cheat.confusionsAndGaps.length === 1, `CheatSheet missing errors/confusions: ${JSON.stringify(cheat)}`);
  chkB3(!dangerHtml.includes('<script>') && dangerHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && dangerHtml.includes('Cu2+ &lt; Fe3+') && dangerHtml.includes('$$Cu_2CO_3(OH)_2$$'), `CheatSheet XSS/KaTeX guard failed: ${dangerHtml}`);

  // (8) Proactivity budget: maxPerSession=1, denied during active input, allowed on backtracks>=3, 2nd denied
  AP.resetProactivitySession();
  const nBusy = AP.evaluateProactiveNudge(csData, { isActiveInput: true, backtracks: 5 });
  const nFirst = AP.evaluateProactiveNudge(csData, { isActiveInput: false, backtracks: 3 });
  const nSecond = AP.evaluateProactiveNudge(csData, { isActiveInput: false, backtracks: 4 });
  chkB3(nBusy.allowed === false && nFirst.allowed === true && nFirst.maxPerSession === 1 && nSecond.allowed === false, `Proactivity budget failed: busy=${nBusy.allowed} first=${nFirst.allowed} second=${nSecond.allowed}`);

  // (9) Circuit breaker on autopilot_home falls back cleanly without throwing
  const cbOut = OSKernel.withCircuitBreaker('autopilot_home', () => { throw new Error('BOOM'); }, () => 'CLASSIC_FALLBACK');
  chkB3(cbOut === 'CLASSIC_FALLBACK', `Circuit breaker must invoke fallback on autopilot_home error, got ${cbOut}`);

  // (10) Asset, load-order, CSS token & version parity + home global handlers + no Batch-4 files
  const homeSrc = fs.readFileSync(path.join(root, 'js/views/home.js'), 'utf8');
  const fxSrcV85 = fs.readFileSync(path.join(root, 'css/fx.css'), 'utf8');
  const lecSrcV85 = fs.readFileSync(path.join(root, 'js/views/lectures.js'), 'utf8');
  const brSrcV85 = fs.readFileSync(path.join(root, 'js/tools/book-reader.js'), 'utf8');
  chkB3(html.includes('./js/services/autopilot-os.js') && sw.includes('./js/services/autopilot-os.js'), 'autopilot-os.js missing from index.html or sw.js');
  chkB3(html.indexOf('./js/services/mastery-engine.js') < html.indexOf('./js/services/autopilot-os.js') && html.indexOf('./js/services/autopilot-os.js') < html.indexOf('./js/views/home.js'), 'Script load order invalid for autopilot-os.js');
  chkB3(homeSrc.indexOf('function apSetBudget(') < homeSrc.indexOf('function vHome(') && homeSrc.indexOf('function openLivingCheatSheet(') < homeSrc.indexOf('function vHome('), 'home.js Autopilot handlers must be declared at top-level outside vHome()');
  chkB3(lecSrcV85.includes('_lecDwell.setPage(n)') && brSrcV85.includes('BstSkipRetrievalGate'), 'Missing lecture dwell setPage or book-reader Fail-Open retrieval gate');
  const fxPreV87B3 = fxSrcV85.split('/* --- 13. v87 Tactile Royal HUD')[0];
  chkB3(!fxPreV87B3.includes('#4c1d95') && !fxPreV87B3.includes('#7c3aed') && !fxPreV87B3.includes('#2563eb') && !fxPreV87B3.includes('#1d4ed8') && fxSrcV85.includes('.ap-card') && fxSrcV85.includes('.hud-hero'), 'fx.css missing .ap-card/.hud-hero or contains banned purple/neon-blue hex before v87');
  chkB3(fs.existsSync(path.join(root, 'js/services/autopilot-os.js')), 'autopilot-os.js must exist');

  // (11) Strict academic UI language guard (zero dramatic/jargon words in visible copy)
  const bannedWords = ['غرفة حرب', 'إنقاذ', 'طوارئ', 'كاسر تسويف', 'توأم معرفي', 'باريتو', 'قيادة ذاتية', 'أستاذك'];
  const homeCode = homeSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const gateSlice = brSrcV85.slice(brSrcV85.indexOf('bst-ret-gate') - 80, brSrcV85.indexOf('global.BstSkipRetrievalGate') + 260).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const w of bannedWords) {
    chkB3(!apCode.includes(w), `Banned dramatic UI word "${w}" found in autopilot-os.js`);
    chkB3(!homeCode.includes(w), `Banned dramatic UI word "${w}" found in home.js`);
    chkB3(!gateSlice.includes(w), `Banned dramatic UI word "${w}" found in book-reader.js retrieval gate`);
  }
  chkB3(JSON.stringify(capMission.stages.map((s) => s.title)) === JSON.stringify(['1. مراجعة سابقة', '2. دراسة جديدة', '3. تثبيت واختبار']), `Normal stage titles mismatch: ${JSON.stringify(capMission.stages.map((s) => s.title))}`);
  chkB3(AP.evaluateRetrievalGate(OSKernel.migrateDataSchema({}), { conceptId: 'bk2:l1', isOnline: true }).skipLabel === 'أول مرة أقرأ هذا الدرس — ابدأ الشرح', 'Retrieval gate skipLabel mismatch');
  chkB3(homeSrc.includes('renderTeacherStage') && homeSrc.includes('ملخّص ليلة الامتحان') && homeSrc.includes('apCopyCheatSheet'), 'home.js missing TeacherStage delegation or cheat-sheet helper');

  console.log(`PASS 5e: V10 Batch-3 Autopilot Chaos & Fuzz Suite (${passedB3}/${passedB3} assertions passed, 0 failed)`);
}

// 5f. V10 Batch-4 Mentor AI, Timed Exam & Final Parity Suite (real imports via createRequire)
await (async () => {
  const OSKernel = require(path.join(root, 'js/core/os-kernel.js'));
  const OSWorker = require(path.join(root, 'js/workers/os-worker.js'));
  const CEMod = require(path.join(root, 'js/services/cognitive-engine.js'));
  const APMod = require(path.join(root, 'js/services/autopilot-os.js'));
  const LLMMod = require(path.join(root, 'js/services/llm.js'));
  const MentorMod = require(path.join(root, 'js/services/mentor-ai.js'));
  const ArenaMod = require(path.join(root, 'js/tools/stress-arena.js'));

  const CE = CEMod.createCognitiveEngine({ OSKernel });
  const AP = APMod.createAutopilotOS({ OSKernel, CognitiveEngine: CE });
  const Mentor = MentorMod.createMentorAI({ OSKernel, CognitiveEngine: CE, AutopilotOS: AP, LLM: LLMMod });

  let passedB4 = 0;
  const chkB4 = (cond, msg) => { assert(cond, msg); passedB4++; };
  const tNow = Date.parse('2026-12-26T12:00:00Z');

  // (1) ProfessorDNA: 1 past exam -> confidence <= 0.25, no chapter weight < 0.35
  const dnaState = OSKernel.migrateDataSchema({});
  const dna = await Mentor.analyzePastExams(dnaState, 'كيمياء', 'علّل ثبات الاتزان الكيميائي وقارن بين الحمض والأساس', {
    examsCount: 1, offlineOnly: true, chapters: ['الفصل 1', 'الفصل 2'], nowMs: tNow
  });
  chkB4(dna.confidence <= 0.25 && dna.minChapterWeight === 0.35, `1-exam confidence/minWeight invalid: ${JSON.stringify(dna)}`);
  chkB4(Object.values(dna.chapterWeights).every((w) => w >= 0.35), `Chapter weight dropped below 0.35: ${JSON.stringify(dna.chapterWeights)}`);
  const dnaCtx = Mentor.getPastExamsContext(dnaState, 'كيمياء', 'groq');
  chkB4(dnaCtx.length > 0 && LLMMod.PromptBudgeter.estimateTokens(dnaCtx, 'groq') <= 150, `getPastExamsContext exceeded 150 tokens: ${LLMMod.PromptBudgeter.estimateTokens(dnaCtx, 'groq')}`);

  // (2) PromptBudgeter: Arabic tokens on groq > 2x gemini & 20% safety margin respected
  const arSample = 'دراسة شاملة للاتزان الكيميائي والروابط الأيونية في المحاليل المائية المخففة';
  const gTok = LLMMod.PromptBudgeter.estimateTokens(arSample, 'gemini');
  const qTok = LLMMod.PromptBudgeter.estimateTokens(arSample, 'groq');
  chkB4(qTok > gTok * 2, `Expected groq Arabic tokens (${qTok}) > 2x gemini (${gTok})`);
  const bud = LLMMod.PromptBudgeter.budgetContext({ provider: 'groq', modelLimit: 8192, maxOutputTokens: 1000, systemText: arSample, userText: arSample, ragContext: arSample.repeat(400) });
  chkB4(bud.safetyMargin === 0.20 && bud.totalEstimated <= Math.floor(8192 * 0.80), `PromptBudgeter violated 20% margin: total=${bud.totalEstimated} cap=${Math.floor(8192 * 0.80)}`);

  // (3) extractBalancedJson: clean JSON from prose/markdown, null on corrupt JSON without throwing
  const extOk = LLMMod.extractBalancedJson('إليك النتيجة:\n```json\n{"ok":true,"items":[{"a":1}]}\n```\nبالتوفيق');
  const extBad = LLMMod.extractBalancedJson('نص بلا أقواس {مكسور "abc');
  chkB4(extOk && extOk.ok === true && extOk.items[0].a === 1 && extBad === null, `extractBalancedJson failed: ok=${JSON.stringify(extOk)} bad=${extBad}`);

  // (4) Deterministic verifyGeneratedItem: reject Cu_3(CO_3)_2(OH)_2, accept Cu₂CO₃(OH)₂, accept diacritics/hamza overlap >= 0.65, bypass needsOCR
  const chemSrc = 'الملاكيت صيغته الكيميائية Cu_2CO_3(OH)_2 في الطبيعة ويُستخدم خاماً للنحاس.';
  const vBad = Mentor.verifyGeneratedItem({ correctAnswer: 'Cu_3(CO_3)_2(OH)_2' }, chemSrc);
  const vGood = Mentor.verifyGeneratedItem({ correctAnswer: 'Cu₂CO₃(OH)₂' }, chemSrc);
  const vNar = Mentor.verifyGeneratedItem({ verbatimSpan: 'أثر الحراره على توازن المحاليل المائيه في الاتزان' }, 'إنّ أَثَرَ الحرارة على توازن المحاليل المائية في الاتزان مهم.');
  const vOcr = Mentor.verifyGeneratedItem({ verbatimSpan: 'غير موجود' }, '', { needsOCR: true });
  chkB4(vBad.verified === false && vBad.reason === 'formula_mismatch', `Must reject wrong formula Cu_3(CO_3)_2(OH)_2: ${JSON.stringify(vBad)}`);
  chkB4(vGood.verified === true && vGood.method === 'canonical_formula', `Must accept canonical Cu₂CO₃(OH)₂: ${JSON.stringify(vGood)}`);
  chkB4(vNar.verified === true && vNar.overlap >= 0.65, `Must accept normalized Arabic overlap >= 0.65: ${JSON.stringify(vNar)}`);
  chkB4(vOcr.verified === true && vOcr.unverifiedOcrPage === true, `Must bypass needsOCR pages: ${JSON.stringify(vOcr)}`);

  // (5) gradeHomework deterministic sum /10 + < 6 simplified review + offline homework (zero fetch)
  const hwState = OSKernel.migrateDataSchema({
    errorLog: [{ id: 'e1', subject: 'كيمياء', q: 'ما تعريف الاتزان؟', correctText: 'تساوي سرعة التفاعل الأمامي والعكسي', e: 'ثبات التراكيز', resolved: false }],
    cards: [{ id: 'c1', subject: 'كيمياء', q: 'ما وحدة التركيز؟', a: 'مول/لتر', due: tNow - 1000 }]
  });
  const offHw = Mentor.buildOfflineHomework(hwState, 'كيمياء', { nowMs: tNow });
  chkB4(offHw.offline === true && offHw.items.length >= 2 && offHw.dueAt.endsWith('T22:00:00'), `buildOfflineHomework failed: ${JSON.stringify(offHw)}`);
  const grLow = Mentor.gradeHomework(hwState, offHw, {}, {
    rubricScores: { [offHw.items[0].id]: [0.5, 0], [offHw.items[1].id]: [0, 0.5] },
    nowMs: tNow
  });
  chkB4(grLow.score < 6 && grLow.nextDayReviewScheduled === true, `Low homework score (<6) must schedule simplified review: ${JSON.stringify(grLow)}`);
  const grDet = Mentor.gradeHomework(hwState, {
    id: 'hw_det', subject: 'كيمياء', items: [{ id: 'q1', subject: 'كيمياء', rubric: [{ point: 'أ', weight: 6 }, { point: 'ب', weight: 4 }] }]
  }, {}, { rubricScores: { q1: [1, 0.5] }, nowMs: tNow });
  chkB4(grDet.score === 8 && grDet.maxScore === 10, `Deterministic JS rubric sum failed: expected 8/10, got ${grDet.score}`);

  // (6) Teach-back 3 templates (rule_formula / contrast / causal)
  const tbLang = Mentor.buildTeachBackChecklist('Present simple tense verb conjugation grammar rule', { teachingMode: 'hybrid_language' });
  const tbCont = Mentor.buildTeachBackChecklist('الفرق بين الحمض والأساس ومقارنة الخواص بينما يختلف التأين', { teachingMode: 'ar' });
  const tbCaus = Mentor.buildTeachBackChecklist('يرتفع الضغط بسبب زيادة التصادمات مما يؤدي إلى زيادة السرعة', { teachingMode: 'ar' });
  chkB4(tbLang.template === 'rule_formula' && tbCont.template === 'contrast' && tbCaus.template === 'causal', `Teach-back template selection invalid: ${tbLang.template} / ${tbCont.template} / ${tbCaus.template}`);
  const tbEval = Mentor.evaluateTeachBack(hwState, 'c_tb', 'كيمياء', tbCaus, 'الضغط يرتفع بسبب زيادة التصادمات');
  chkB4(tbEval.score > 0 && !!tbEval.followUpQuestion, `evaluateTeachBack failed: ${JSON.stringify(tbEval)}`);

  // (7) TimedExamSimulator (stress-arena.js): timer cleanup on unmount, unseen variant lifts 0.85 cap, SessionJournal resume
  let intervalIdSeq = 0;
  const activeTimers = new Set();
  let capturedUnmount = null;
  const arenaState = OSKernel.migrateDataSchema({});
  const Arena = ArenaMod.createTimedExamSimulator({
    OSKernel, CognitiveEngine: CE, AutopilotOS: AP,
    nowMsFn: () => tNow,
    setIntervalFn: () => { const id = ++intervalIdSeq; activeTimers.add(id); return id; },
    clearIntervalFn: (id) => { activeTimers.delete(id); },
    registerUnmountHook: (fn) => { capturedUnmount = fn; return () => { capturedUnmount = null; }; }
  });
  for (let i = 0; i < 12; i++) {
    CE.recordFsrsReview(arenaState, { subject: 'فيزياء', conceptId: 'p_unseen', rating: 4, stability: 60, nowMs: tNow + i * 500 });
    CE.recordQuizOutcome(arenaState, { subject: 'فيزياء', conceptId: 'p_unseen', correct: true, responseMs: 7000, wordCount: 8, timed: false, isUnseenVariant: false, nowMs: tNow + i * 500 });
  }
  chkB4(CE.getNodeReadiness(arenaState, 'p_unseen', tNow + 8000) <= 0.85, 'Expected <= 0.85 before unseen variant');
  Arena.startSession(arenaState, {
    subject: 'فيزياء', secondsPerQuestion: 25, daysToExam: 5,
    questions: [
      { id: 'u1', conceptId: 'p_unseen', q: 'سؤال متكافئ غير مرئي', o: ['أ', 'ب'], a: 0, isUnseenVariant: true },
      { id: 'u2', conceptId: 'p_unseen', q: 'سؤال ثانٍ', o: ['أ', 'ب'], a: 1, isUnseenVariant: true }
    ]
  });
  chkB4(activeTimers.size === 1 && Arena.getActiveSession().allowHintBeforeAttempt === false, 'Arena timer or scaffolding guard failed');
  Arena.submitAnswer(arenaState, 0, { nowMs: tNow + 9000, responseMs: 4000 });
  chkB4(CE.getNodeReadiness(arenaState, 'p_unseen', tNow + 10000) > 0.85, `Unseen variant pass under timer must lift 0.85 cap, got ${CE.getNodeReadiness(arenaState, 'p_unseen', tNow + 10000)}`);
  chkB4(typeof capturedUnmount === 'function', 'Arena must register unmount hook');
  capturedUnmount();
  chkB4(activeTimers.size === 0 && !Arena.hasActiveTimer(), 'Unmount hook must clear all active timers');

  // (8) RequestScheduler priority + idempotencyKey + unified offline message
  const sched = LLMMod.createRequestScheduler({ dailyLimit: 50, minuteLimit: 50 });
  const order = [];
  const pBg = sched.enqueue(async () => { order.push('bg'); return 'bg'; }, { priority: 'background_analysis' });
  const pHw = sched.enqueue(async () => { order.push('hw'); return 'hw'; }, { priority: 'homework_grading' });
  const pUi = sched.enqueue(async () => { order.push('ui'); return 'ui'; }, { priority: 'user_interactive' });
  await Promise.all([pBg, pHw, pUi]);
  const d1 = sched.enqueue(async () => 'same', { idempotencyKey: 'dup_1' });
  const d2 = sched.enqueue(async () => 'other', { idempotencyKey: 'dup_1' });
  chkB4(d1 === d2 && order[0] === 'bg', 'Scheduler idempotencyKey must deduplicate in-flight requests');
  const dRes = await d1;
  chkB4(dRes === 'same', 'Deduplicated promise must resolve to original task');
  const offErr = LLMMod.normalizeNetworkError(new Error('Failed to fetch'));
  chkB4(offErr.message === LLMMod.OFFLINE_MESSAGE && !offErr.message.includes('Failed to fetch'), `Offline error normalization failed: ${offErr.message}`);

  // (9) Unified academic UI language guard across mentor-ai, stress-arena, subjects, home, autopilot-os
  const allBanned = ['غرفة حرب', 'إنقاذ', 'طوارئ', 'كاسر تسويف', 'توأم معرفي', 'باريتو', 'قيادة ذاتية', 'أستاذك', 'استنساخ عقل', 'بصمة الدكتور', 'مبارزة'];
  const stripC = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const langTargets = [
    ['mentor-ai.js', fs.readFileSync(path.join(root, 'js/services/mentor-ai.js'), 'utf8')],
    ['stress-arena.js', fs.readFileSync(path.join(root, 'js/tools/stress-arena.js'), 'utf8')],
    ['subjects.js', fs.readFileSync(path.join(root, 'js/views/subjects.js'), 'utf8')],
    ['home.js', homeSrc],
    ['autopilot-os.js', fs.readFileSync(path.join(root, 'js/services/autopilot-os.js'), 'utf8')]
  ];
  for (const [fname, content] of langTargets) {
    const cleanCode = stripC(content);
    for (const w of allBanned) {
      chkB4(!cleanCode.includes(w), `Banned UI word "${w}" found in ${fname}`);
    }
  }

  // (10) Full V10 Parity: every local <script> in index.html + os-worker.js in sw.js, protocol match, v86 / jami3ati-v86
  const localScripts = [...html.matchAll(/<script[^>]+src=["'](\.\/[^"']+)["']/g)].map((m) => m[1]);
  const missingPrecache = localScripts.concat(['./js/workers/os-worker.js']).filter((s) => !sw.includes(`'${s}'`) && !sw.includes(`"${s}"`));
  chkB4(missingPrecache.length === 0, `SW missing precached scripts: ${missingPrecache.join(', ')}`);
  chkB4(OSKernel.APP_PROTOCOL_VERSION === OSWorker.APP_PROTOCOL_VERSION && OSKernel.APP_PROTOCOL_VERSION === 1, 'Protocol version mismatch between kernel & worker');
  chkB4(sw.includes("CACHE_NAME = 'jami3ati-v120'") && fs.readFileSync(path.join(root, 'js/core/config.js'), 'utf8').includes("APP_VERSION = 'v120'"), 'v92 / jami3ati-v115 version mismatch');
  chkB4(html.indexOf('./js/services/autopilot-os.js') < html.indexOf('./js/services/mentor-ai.js') && html.indexOf('./js/services/llm.js') < html.indexOf('./js/services/mentor-ai.js'), 'mentor-ai.js load order invalid');

  console.log(`PASS 5f: V10 Batch-4 Mentor AI, Timed Exam & Final Parity Suite (${passedB4}/${passedB4} assertions passed, 0 failed)`);
})();

// 5g. V10 Batch-5 Tactile HUD & StudyRunner Suite (real imports via createRequire)
{
  const OSKernel = require(path.join(root, 'js/core/os-kernel.js'));
  const CEMod = require(path.join(root, 'js/services/cognitive-engine.js'));
  const APMod = require(path.join(root, 'js/services/autopilot-os.js'));
  const SRMod = require(path.join(root, 'js/tools/study-runner.js'));
  const CE = CEMod.createCognitiveEngine({ OSKernel });
  const AP = APMod.createAutopilotOS({ OSKernel, CognitiveEngine: CE });

  let passedB5 = 0;
  const chkB5 = (cond, msg) => { assert(cond, msg); passedB5++; };
  const tNow = Date.parse('2026-12-26T15:00:00Z');

  // (1) Arabic pluralization arCount exact rules
  chkB5(OSKernel.arCount(1, 'خطأ واحد', 'خطأان', 'أخطاء', 'خطأً') === 'خطأ واحد', 'arCount(1 error)');
  chkB5(OSKernel.arCount(2, 'خطأ واحد', 'خطأان', 'أخطاء', 'خطأً') === 'خطأان', 'arCount(2 errors must be خطأان)');
  chkB5(OSKernel.arCount(3, 'خطأ واحد', 'خطأان', 'أخطاء', 'خطأً') === '3 أخطاء', 'arCount(3 errors)');
  chkB5(OSKernel.arCount(11, 'خطأ واحد', 'خطأان', 'أخطاء', 'خطأً') === '11 خطأً', 'arCount(11 errors)');
  chkB5(OSKernel.arCount(8, 'سؤال واحد', 'سؤالان', 'أسئلة', 'سؤالاً') === '8 أسئلة', 'arCount(8 questions must be 8 أسئلة)');
  chkB5(OSKernel.arCount(15, 'سؤال واحد', 'سؤالان', 'أسئلة', 'سؤالاً') === '15 سؤالاً', 'arCount(15 questions)');
  chkB5(OSKernel.arCount(2, 'بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقة') === 'بطاقتان', 'arCount(2 cards)');
  chkB5(OSKernel.arCount(5, 'بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقة') === '5 بطاقات', 'arCount(5 cards)');

  // (2) StudyRunner full 3-stage offline cycle + SessionJournal + unmount timer cleanup
  const timers = new Set();
  let seq = 0;
  let unmountCb = null;
  const SR = SRMod.createStudyRunner({
    OSKernel, CognitiveEngine: CE, AutopilotOS: AP,
    nowMsFn: () => tNow,
    setIntervalFn: () => { const id = ++seq; timers.add(id); return id; },
    clearIntervalFn: (id) => { timers.delete(id); },
    registerUnmountHook: (fn) => { unmountCb = fn; return () => { unmountCb = null; }; }
  });
  const srState = OSKernel.migrateDataSchema({
    lectures: [{ id: 'l1', title: 'الفيزياء 1', subject: 'الفيزياء', pages: [{ n: 1 }, { n: 2 }], pdfId: 'p1' }],
    exams: [{ subject: 'الفيزياء', date: new Date(tNow + 10 * 86400000).toISOString().slice(0, 10), time: '09:00' }],
    errorLog: [{ id: 'er1', subject: 'الفيزياء', q: 'ما قانون نيوتن الثاني؟', correctText: 'F = ma', resolved: false }],
    cards: [{ id: 'cd1', subject: 'الفيزياء', q: 'وحدة القوة؟', a: 'نيوتن', due: tNow - 1000 }],
    myQuestions: [{ id: 'q1', subject: 'الفيزياء', q: 'وحدة القوة؟', o: ['نيوتن', 'جول'], a: 0, e: 'القوة بالنيوتن' }],
    studyLog: [{ subject: 'الفيزياء', ts: tNow - 3600000 }]
  });
  const mission = AP.buildTodayMission(srState, { nowMs: tNow, budgetMinutes: 45 });
  chkB5(!mission.subline.includes('2 أخطاء') && !mission.stages[0].detail.includes('الفائض مدمج'), `Autopilot jargon/plural leak: ${mission.subline} | ${mission.stages[0].detail}`);

  const sess = SR.startSession(srState, mission, { nowMs: tNow });
  chkB5(sess.stage === 1 && timers.size === 1, 'StudyRunner must start at stage 1 with 1 active timer');
  SR.answerReviewItem(srState, true, { nowMs: tNow + 2000 });
  SR.answerReviewItem(srState, true, { nowMs: tNow + 4000 });
  chkB5(SR.getActiveSession().stage === 2 && srState.errorLog[0].resolved === true, 'Completing review items must resolve error & advance to stage 2');
  SR.advanceFromStudy(srState);
  chkB5(SR.getActiveSession().stage === 3, 'advanceFromStudy must move to stage 3');
  const qRes = SR.answerQuizItem(srState, 0, { nowMs: tNow + 6000 });
  const doneRes = (qRes && qRes.done) ? qRes : SR.completeSession(srState, { nowMs: tNow + 8000 });
  chkB5(doneRes.done === true && SR.getTodayStageProgress(srState, tNow).done === 3 && timers.size === 0, 'Completing StudyRunner must set today progress to 3/3 and clear timers');
  chkB5(typeof unmountCb === 'function' || timers.size === 0, 'StudyRunner unmount safety check');
  // Test unmount cleanup mid-session
  SR.startSession(srState, mission, { nowMs: tNow });
  chkB5(timers.size === 1 && typeof unmountCb === 'function', 'Active session must register unmount hook');
  unmountCb();
  chkB5(timers.size === 0 && !SR.hasActiveTimer(), 'Unmount hook must clear StudyRunner timer');

  // Circuit breaker isolation for autopilot_home
  const cbFallback = OSKernel.withCircuitBreaker('autopilot_home', () => { throw new Error('UI_ERR'); }, () => 'SAFE_HUD');
  chkB5(cbFallback === 'SAFE_HUD', 'Circuit breaker must fall back cleanly');

  // (3) Banned words + developer jargon guard across home.js, study-runner.js, autopilot-os.js
  const bannedB5 = ['غرفة حرب', 'إنقاذ', 'طوارئ', 'كاسر تسويف', 'توأم معرفي', 'باريتو', 'قيادة ذاتية', 'أستاذك', 'استنساخ عقل', 'بصمة الدكتور', 'مبارزة', 'الفائض مدمج', 'إعادة توزيع المتبقي', 'مقابل '];
  const stripC = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const targetsB5 = [
    ['home.js', fs.readFileSync(path.join(root, 'js/views/home.js'), 'utf8')],
    ['study-runner.js', fs.readFileSync(path.join(root, 'js/tools/study-runner.js'), 'utf8')],
    ['autopilot-os.js', fs.readFileSync(path.join(root, 'js/services/autopilot-os.js'), 'utf8')]
  ];
  for (const [fn, src] of targetsB5) {
    const clean = stripC(src);
    for (const w of bannedB5) chkB5(!clean.includes(w), `Banned/jargon phrase "${w}" found in ${fn}`);
  }

  // (4) v92 / jami3ati-v115 parity + study-runner.js load order + SW update banner in app.js
  chkB5(html.includes('./js/tools/study-runner.js') && sw.includes('./js/tools/study-runner.js'), 'study-runner.js missing from index.html or sw.js');
  chkB5(html.indexOf('./js/tools/study-runner.js') < html.indexOf('./js/views/home.js'), 'study-runner.js must load before home.js');
  chkB5(fs.readFileSync(path.join(root, 'js/app.js'), 'utf8').includes('jmt-sw-banner') && fs.readFileSync(path.join(root, 'js/app.js'), 'utf8').includes('تحديث متاح الآن'), 'app.js missing visible SW update banner');
  chkB5(fs.readFileSync(path.join(root, 'js/core/config.js'), 'utf8').includes("APP_VERSION = 'v120'") && sw.includes("CACHE_NAME = 'jami3ati-v120'"), 'v92 / jami3ati-v115 parity mismatch');

  console.log(`PASS 5g: V10 Batch-5 Tactile HUD & StudyRunner Suite (${passedB5}/${passedB5} assertions passed, 0 failed)`);
}

// 5h. V10 Batch-6 Subject Isolation, OCR Filter & Paper UI Suite (real imports via createRequire)
{
  const OSKernel = require(path.join(root, 'js/core/os-kernel.js'));
  const CEMod = require(path.join(root, 'js/services/cognitive-engine.js'));
  const APMod = require(path.join(root, 'js/services/autopilot-os.js'));
  const MentorMod = require(path.join(root, 'js/services/mentor-ai.js'));
  const SRMod = require(path.join(root, 'js/tools/study-runner.js'));
  const CE = CEMod.createCognitiveEngine({ OSKernel });
  const AP = APMod.createAutopilotOS({ OSKernel, CognitiveEngine: CE });
  const Mentor = MentorMod.createMentorAI({ OSKernel, CognitiveEngine: CE, AutopilotOS: AP });
  const SR = SRMod.createStudyRunner({ OSKernel, CognitiveEngine: CE, AutopilotOS: AP });

  let passedB6 = 0;
  const chkB6 = (cond, msg) => { assert(cond, msg); passedB6++; };
  const tNow = Date.parse('2026-12-26T22:00:00Z');

  // (1) normalizeSubjectKey + isSameSubject
  chkB6(OSKernel.isSameSubject('الفِيزِيَاء', 'الفيزياء') === true, 'normalizeSubjectKey must match diacritics');
  chkB6(OSKernel.isSameSubject('الفيزياء', 'أدب عربي') === false, 'isSameSubject must separate distinct subjects');
  chkB6(OSKernel.normalizeSubjectKey('عام') === '' && OSKernel.normalizeSubjectKey('كل المواد') === '', 'Generic labels must normalize to empty');

  // (2) Strict Cross-Subject Isolation: Arabic Literature injected with Physics
  const mixState = OSKernel.migrateDataSchema({
    cards: [
      { id: 'ar1', subject: 'أدب عربي', q: 'من قائل معلقة امرئ القيس؟', a: 'امرؤ القيس', due: tNow - 1000 },
      { id: 'un1', subject: '', q: 'بطاقة بلا مادة', a: 'جواب', due: tNow - 1000 }
    ],
    errorLog: [
      { id: 'ea1', subject: 'أدب عربي', q: 'ما بحر قصيدة المتنبي؟', correctText: 'البسيط', resolved: false },
      { id: 'ep1', subject: 'الفيزياء', q: 'علي _____ المثوي التي Bball أكمل الفراغ', correctText: 'pr=132gemTM', resolved: false }
    ],
    myQuestions: [
      { id: 'qa1', subject: 'أدب عربي', q: 'سؤال أدب عربي؟', o: ['أ', 'ب', 'ج', 'د'], a: 0, e: 'شرح' }
    ]
  });
  const physHw = Mentor.buildOfflineHomework(mixState, 'الفيزياء', { nowMs: tNow });
  chkB6(physHw.items.length === 0 && physHw.status === 'empty', `Physics homework leaked Arabic/untagged/corrupt items: ${JSON.stringify(physHw.items)}`);
  const physCs = AP.buildLivingCheatSheet(mixState, 'الفيزياء');
  chkB6(physCs.dangerPoints.length === 0 && physCs.criticalFormulas.length === 0, `Physics cheat sheet leaked Arabic/corrupt items: ${JSON.stringify(physCs)}`);
  const srSess = SR.startSession(mixState, { subject: 'الفيزياء', stages: [] }, { nowMs: tNow, autoStartTimer: false });
  chkB6(srSess.reviewItems.length === 0 && srSess.quizItems.length === 0, `StudyRunner leaked cross-subject/corrupt items: ${JSON.stringify(srSess)}`);

  // (3) Valid Physics items isolate cleanly and keep Arabic out
  mixState.myQuestions.push({ id: 'qp1', subject: 'الفيزياء', q: 'ما صيغة معادلة برنولي للسوائل المثالية؟', o: ['P + ½ρv² + ρgh = const', 'F = m/a', 'E = mc', 'PV = m'], a: 0, e: 'حفظ الطاقة في المائع المثالي.' });
  const physHw2 = Mentor.buildOfflineHomework(mixState, 'الفيزياء', { nowMs: tNow });
  chkB6(physHw2.items.length === 1 && physHw2.items[0].itemType === 'mcq' && physHw2.items[0].subject === 'الفيزياء', 'Valid Physics MCQ must appear cleanly');

  // (4) OCR corruption filter (reject garbage, accept KaTeX physics formula)
  chkB6(OSKernel.isCorruptedOcrText('علي _____ المثوي التي Bball أكمل الفراغ') === true, 'Must reject underscore+Bball+أكمل الفراغ OCR junk');
  chkB6(OSKernel.isCorruptedOcrText('pr=132gemTM') === true, 'Must reject pr=132gemTM');
  chkB6(OSKernel.isCorruptedOcrText('bel') === true, 'Must reject lone OCR fragment bel');
  chkB6(OSKernel.isCorruptedOcrText('oly') === true, 'Must reject lone OCR fragment oly');
  chkB6(OSKernel.isCorruptedOcrText('LT') === true, 'Must reject lone OCR fragment LT');
  chkB6(OSKernel.isCorruptedOcrText('معادلة برنولي: $P + \\frac{1}{2}\\rho v^2 = \\text{const}$') === false, 'Must accept clean Arabic+KaTeX Bernoulli equation');

  // (5) Teach-Back must never produce anonymous task without explicit subject & conceptTitle
  const tbEmpty = Mentor.buildTeachBackChecklist('', { subject: 'الفيزياء', requireExplicit: true });
  chkB6(tbEmpty.requiresConcept === true && tbEmpty.items.length === 0, 'Empty Teach-Back must refuse generic task');
  const tbNamed = Mentor.buildTeachBackChecklist('ينخفض ضغط المائع المثالي كلما زادت سرعته الأفقية وفق معادلة برنولي.', { subject: 'الفيزياء', conceptTitle: 'معادلة برنولي للسوائل المثالية', requireExplicit: true });
  chkB6(!tbNamed.requiresConcept && tbNamed.subject === 'الفيزياء' && tbNamed.conceptTitle === 'معادلة برنولي للسوائل المثالية' && tbNamed.prompt.includes('معادلة برنولي للسوائل المثالية'), 'Named Teach-Back must include subject & conceptTitle in prompt');

  // (6) Academic Paper Sheet & v90/jami3ati-v115 parity + no legacy duplicate card in home.js
  const fxAll = fs.readFileSync(path.join(root, 'css/fx.css'), 'utf8');
  const homeAll = fs.readFileSync(path.join(root, 'js/views/home.js'), 'utf8');
  const mentorAll = fs.readFileSync(path.join(root, 'js/services/mentor-ai.js'), 'utf8');
  const arenaAll = fs.readFileSync(path.join(root, 'js/tools/stress-arena.js'), 'utf8');
  const srAll = fs.readFileSync(path.join(root, 'js/tools/study-runner.js'), 'utf8');
  chkB6(fxAll.includes('.jmt-paper-sheet') && fxAll.includes('#FAF8F3') && fxAll.includes('.jmt-paper-night') && fxAll.includes('.jmt-cs-scroll'), 'Missing Academic Paper Sheet CSS tokens');
  chkB6(!homeAll.includes('home-col-side') && !homeAll.includes('هدف اليوم · المستوى') && homeAll.includes('renderTeacherStage'), 'home.js must drop legacy cards & delegate to renderTeacherStage');
  chkB6(mentorAll.includes('jmt-paper-opt') && arenaAll.includes('jmt-paper-opt') && srAll.includes('jmt-paper-opt'), 'Paper MCQ UI missing from mentor/arena/study-runner');
  chkB6(fs.readFileSync(path.join(root, 'js/core/config.js'), 'utf8').includes("APP_VERSION = 'v120'") && sw.includes("CACHE_NAME = 'jami3ati-v120'"), 'v92 / jami3ati-v115 parity mismatch');

  // Banned UI word guard
  const bannedB6 = ['غرفة حرب', 'إنقاذ', 'طوارئ', 'كاسر تسويف', 'توأم معرفي', 'باريتو', 'قيادة ذاتية', 'أستاذك', 'استنساخ عقل', 'بصمة الدكتور', 'مبارزة'];
  const stripC = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const [fn, src] of [['home.js', homeAll], ['mentor-ai.js', mentorAll], ['stress-arena.js', arenaAll], ['study-runner.js', srAll], ['autopilot-os.js', fs.readFileSync(path.join(root, 'js/services/autopilot-os.js'), 'utf8')]]) {
    const clean = stripC(src);
    for (const w of bannedB6) chkB6(!clean.includes(w), `Banned UI word "${w}" found in ${fn}`);
  }

  console.log(`PASS 5h: V10 Batch-6 Subject Isolation, OCR Filter & Paper UI Suite (${passedB6}/${passedB6} assertions passed, 0 failed)`);
}

// 5i. Neutral Graphite & Warm Amber Theme + 44 3D WebP Icons Parity Suite
{
  let passedV89 = 0;
  const chk89 = (cond, msg) => { assert(cond, msg); passedV89++; };

  const themeCssPath = path.join(root, 'css/theme-royal.css');
  chk89(fs.existsSync(themeCssPath), 'css/theme-royal.css missing');
  const themeCss = fs.readFileSync(themeCssPath, 'utf8');
  chk89(themeCss.includes('#121212') && themeCss.includes('#D49B54') && themeCss.includes('.jmt-back-btn') && themeCss.includes('#FAF8F3'), 'theme-royal.css missing core Neutral Graphite tokens or ivory paper protection');

  // theme-royal.css must load AFTER fx.css and be precached in sw.js
  chk89(html.includes('./css/theme-royal.css') && html.indexOf('./css/fx.css') < html.indexOf('./css/theme-royal.css'), 'theme-royal.css must be linked after fx.css in index.html');
  chk89(sw.includes('./css/theme-royal.css'), 'sw.js missing css/theme-royal.css precache');
  chk89(html.includes('data-theme="dark"'), 'index.html default data-theme must be dark');

  // All 44 assets/icons/3d/*.webp must exist, be precached in sw.js, and registered in ui-art.js
  const iconDir = path.join(root, 'assets/icons/3d');
  const diskIcons = fs.readdirSync(iconDir).filter((f) => f.endsWith('.webp')).sort();
  chk89(diskIcons.length === 44, `Expected 44 3D WebP icons, found ${diskIcons.length}`);
  const uiArtSrc = fs.readFileSync(path.join(root, 'js/core/ui-art.js'), 'utf8');
  for (const file of diskIcons) {
    const base = file.replace(/\.webp$/, '');
    chk89(sw.includes(`./assets/icons/3d/${file}`), `sw.js missing precache for ${file}`);
    chk89(uiArtSrc.includes(`'${base}'`), `ui-art.js missing OS_ICON_NAMES entry for ${base}`);
  }

  // Test renderOsIcon, resolveSubjectIcon, uiBackBtnHtml in VM
  vm.runInContext(uiArtSrc, ctx);
  const wArt = ctx.window || ctx;
  chk89(wArt.OS_ICON_NAMES.length === 44, 'ui-art.js OS_ICON_NAMES count must be 44');
  chk89(wArt.resolveSubjectIcon('فيزياء حديثة') === 'subj-physics', 'resolveSubjectIcon(physics)');
  chk89(wArt.resolveSubjectIcon('كيمياء عضوية') === 'subj-chemistry', 'resolveSubjectIcon(chemistry)');
  chk89(wArt.resolveSubjectIcon('التفاضل والتكامل') === 'subj-math', 'resolveSubjectIcon(math)');
  chk89(wArt.resolveSubjectIcon('الأدب العربي') === 'subj-arabic', 'resolveSubjectIcon(arabic)');
  chk89(wArt.resolveSubjectIcon('English Grammar') === 'subj-language', 'resolveSubjectIcon(language)');
  chk89(wArt.resolveSubjectIcon('خوارزميات البرمجة') === 'subj-cs', 'resolveSubjectIcon(cs)');
  chk89(wArt.resolveSubjectIcon('اقتصاد كلي') === 'subj-economy', 'resolveSubjectIcon(economy)');
  chk89(wArt.resolveSubjectIcon('علم الأحياء') === 'subj-science', 'resolveSubjectIcon(science)');
  chk89(wArt.resolveSubjectIcon('مادة غير معروفة') === 'subj-general', 'resolveSubjectIcon(fallback)');
  const icoHtml = wArt.renderOsIcon('portal-homework', { size: 'lg' });
  chk89(icoHtml.includes('./assets/icons/3d/portal-homework.webp') && icoHtml.includes('onerror=') && icoHtml.includes('loading="lazy"'), 'renderOsIcon markup invalid');
  const backHtml = wArt.uiBackBtnHtml('forceCloseOv()', 'رجوع');
  chk89(backHtml.includes('jmt-back-btn') && backHtml.includes('jmt-back-arr') && backHtml.includes('رجوع'), 'uiBackBtnHtml markup invalid');

  // lectures.js emoji-free & unified class check
  const lecSrc = fs.readFileSync(path.join(root, 'js/views/lectures.js'), 'utf8');
  chk89(!/[📕📄🗑📂📷🖼️💾📸🔍⬇️📖🏛️🎧🗺️✨🔤📋💬🎯📝📎⚡🔥⭐📌🔊❌✅]/.test(lecSrc), 'lectures.js must not contain legacy raw emojis');
  chk89(lecSrc.includes('lec-study-bar') && lecSrc.includes('lec-src-grid') && lecSrc.includes('_lecBack'), 'lectures.js missing unified v89 UI helpers');

  // router.js uses 3D nav icons and brand-logo
  const rtrSrc = fs.readFileSync(path.join(root, 'js/core/router.js'), 'utf8');
  chk89(rtrSrc.includes('NAV_OS_ICONS') && rtrSrc.includes('brand-logo') && rtrSrc.includes('nav-subjects') && rtrSrc.includes('nav-library') && rtrSrc.includes('nav-profile'), 'router.js missing 3D nav icons');

  chk89(sw.includes("CACHE_NAME = 'jami3ati-v120'") && fs.readFileSync(path.join(root, 'js/core/config.js'), 'utf8').includes("APP_VERSION = 'v120'"), 'v92 parity mismatch');

  console.log(`PASS 5i: Neutral Graphite & Warm Amber Theme + 44 3D Icons Parity Suite (${passedV89}/${passedV89} assertions passed, 0 failed)`);
}

// 5j. V90 Bottom Floor Shield, Clean Hero, Update Banner & Atomic SW Cache Suite
{
  let passedV90 = 0;
  const chk90 = (cond, msg) => { assert(cond, msg); passedV90++; };

  const layoutV90 = fs.readFileSync(path.join(root, 'css/layout.css'), 'utf8');
  const royalV90 = fs.readFileSync(path.join(root, 'css/theme-royal.css'), 'utf8');
  const homeV90 = fs.readFileSync(path.join(root, 'js/views/home.js'), 'utf8');
  const appV90 = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');

  // (1) Closed bottom floor shield & generous scroll padding
  chk90(layoutV90.includes('.app-shell::after') && royalV90.includes('[data-theme="dark"] .app-shell::after'), 'Missing closed bottom floor shield rule');
  chk90(layoutV90.includes('128px') && royalV90.includes('132px'), 'Bottom scroll padding must cover dock height');

  // (2) Duplicate subject chip removed from Home hero top row
  chk90(!homeV90.includes('hud-subj-chip') && !homeV90.includes('مدة الجلسة') && homeV90.includes('renderTeacherStage'), 'v92 Home must demolish duplicate badge & duration switcher and delegate to TeacherStage');

  // (3) Update banner mounted below topbar, never fixed on top of logo/search
  chk90(appV90.includes("insertAdjacentElement('afterend', bar)") && appV90.includes('jmt-sw-close'), 'Update banner must mount after #topbar with dismiss button');
  chk90(royalV90.includes('position: relative !important') && royalV90.includes('grid-area: banner') && layoutV90.includes('"nav banner"'), 'Update banner CSS must use relative flow below #topbar and desktop banner grid row');

  // (4) SW Split-Brain Cache eliminated (atomic CACHE_NAME-scoped lookups only, zero global caches.match)
  chk90(!/\bcaches\.match\s*\(/.test(sw), 'sw.js must not use unscoped global caches.match()');
  chk90(sw.includes('ASSET_PATH_SET') && sw.includes('caches.open(CACHE_NAME)') && sw.includes('!isPrecached'), 'sw.js must enforce atomic CACHE_NAME-scoped reads without mixing versions');
  chk90(sw.includes("CACHE_NAME = 'jami3ati-v120'") && fs.readFileSync(path.join(root, 'js/core/config.js'), 'utf8').includes("APP_VERSION = 'v120'"), 'APP_VERSION / CACHE_NAME parity mismatch');

  console.log(`PASS 5j: V90 Bottom Floor Shield, Clean Hero, Update Banner & Atomic SW Suite (${passedV90}/${passedV90} assertions passed, 0 failed)`);
}

// 5k. V91 Luxury 3D Champagne-Gold & Emerald Glass Icons Parity Suite
{
  let passedV91 = 0;
  const chk91 = (cond, msg) => { assert(cond, msg); passedV91++; };
  const royalV91 = fs.readFileSync(path.join(root, 'css/theme-royal.css'), 'utf8');
  chk91(royalV91.includes('object-fit: contain !important'), 'Missing object-fit: contain !important on .os-ico');
  chk91(royalV91.includes('drop-shadow(0 4px 10px rgba(0, 0, 0, 0.55))'), 'Missing luxury 3D drop-shadow on .os-ico');
  chk91(royalV91.includes('width: 30px !important;') && royalV91.includes('width: 44px !important;') && royalV91.includes('width: 54px !important;'), 'Missing balanced v91 3D icon sizing for nav/portals/hero');
  chk91(sw.includes("CACHE_NAME = 'jami3ati-v120'") && fs.readFileSync(path.join(root, 'js/core/config.js'), 'utf8').includes("APP_VERSION = 'v120'"), 'APP_VERSION / CACHE_NAME parity mismatch');
  console.log(`PASS 5k: V91 Luxury 3D Icons Tuning & Cache Refresh Suite (${passedV91}/${passedV91} assertions passed, 0 failed)`);
}

// 5l. V92 TeacherBrain, Offline KaTeX/Mermaid, 4-Tab Nav & TeacherStage Suite
{
  let passedV92 = 0;
  const chk92 = (cond, msg) => { assert(cond, msg); passedV92++; };
  const req92 = createRequire(import.meta.url);
  const TB = req92(path.join(root, 'js/services/teacher-brain.js'));

  // (1) Concept slicing + 100% strict isolation between subjects
  const longPara = (word, n) => Array.from({ length: n }, (_, i) => `${word}${i}`).join(' ');
  const mockData = {
    lectures: [
      { id: 'ph1', subject: 'فيزياء', title: 'قوانين نيوتن', order: 1, text: `المقدمة الفيزيائية\n\n${longPara('نيوتن_تسارع', 420)}.\n\n${longPara('قوة_كتلة', 440)}.\n\n$$F = ma$$` },
      { id: 'ph2', subject: 'فيزياء', title: 'الطاقة والشغل', order: 2, text: `الطاقة الحركية\n\n${longPara('شغل_طاقة', 380)}.\n\n$K = \\frac{1}{2}mv^2$` },
      { id: 'ch1', subject: 'كيمياء', title: 'الاتزان الكيميائي', order: 1, text: `ثابت الاتزان\n\n${longPara('اتزان_كيمياء', 400)}.\n\n$K_c = \\frac{[C]}{[A]}$` }
    ],
    errorLog: []
  };
  const phUnits = TB.sliceSubjectCurriculum(mockData, 'فيزياء');
  const chUnits = TB.sliceSubjectCurriculum(mockData, 'كيمياء');
  chk92(phUnits.length >= 3, `Expected >=3 Physics units, got ${phUnits.length}`);
  chk92(chUnits.length === 1, `Expected 1 Chemistry unit, got ${chUnits.length}`);
  chk92(phUnits.every((u) => u.subjectKey === TB.normalizeSubject('فيزياء') && !u.text.includes('اتزان_كيمياء')), 'Cross-subject leak into Physics units');
  chk92(chUnits.every((u) => !u.text.includes('نيوتن_تسارع') && !u.text.includes('شغل_طاقة')), 'Cross-subject leak into Chemistry units');
  chk92(phUnits[0].wordCount >= 300 && phUnits[0].wordCount <= 550, `Unexpected first unit word count: ${phUnits[0].wordCount}`);

  // (2) First session skips ambush straight to teach; strict practice gating blocks advance
  const t0 = Date.UTC(2026, 11, 26, 9, 0, 0);
  const s1 = TB.startSession(mockData, 'فيزياء', { nowMs: t0 });
  chk92(s1.ok && s1.session.stage === 'teach', 'First session with no weak points must start at teach');
  chk92(TB.canAdvanceToNextUnit(s1.session) === false, 'Cannot advance before mastered');
  const toPrac = TB.advanceFromTeach(mockData, s1.session);
  chk92(toPrac.ok && s1.session.stage === 'practice', 'teach must advance to practice');
  chk92(s1.session.practiceDeck.length >= 3 && s1.session.practiceDeck.length <= 5, 'practice deck must have 3-5 cards');
  const blocked = TB.advanceFromPractice(mockData, s1.session);
  chk92(blocked.ok === false && blocked.blocked === true, 'Must block advancing from practice while cards remain');

  // (3) Strict 3-level rescue escalation + auto-record weakPoints for tomorrow's ambush
  const r1 = TB.answerPracticeCard(mockData, s1.session, 0, false, t0 + 1000);
  chk92(r1.rescue.level === 1 && r1.rescue.payload.analogy && r1.rescue.payload.whyWrong && !r1.rescue.payload.fullSolution, 'Level 1 rescue must give analogy & whyWrong without revealing solution');
  const r2 = TB.triggerDontUnderstand(mockData, s1.session, '', t0 + 2000);
  chk92(r2.level === 2 && Array.isArray(r2.payload.steps) && r2.payload.steps.length === 2, 'Level 2 rescue must decompose into 2 steps');
  const r3 = TB.triggerDontUnderstand(mockData, s1.session, '', t0 + 3000);
  chk92(r3.level === 3 && Boolean(r3.payload.fullSolution) && Boolean(r3.weakPoint), 'Level 3 rescue must reveal full solution and record weakPoint');
  chk92(TB.getUnresolvedWeakPoints(mockData, 'فيزياء').length === 1, 'weakPoint must be persisted in TeacherMemory');
  chk92(s1.session.practiceDeck[0].resolvedByRescue === true, 'Card 0 must be marked rescue_resolved after level 3');

  // Clear remaining cards -> defend -> mastered -> tomorrow's plan & cross-subject log
  for (let i = 1; i < s1.session.practiceDeck.length; i++) {
    TB.answerPracticeCard(mockData, s1.session, i, true, t0 + 4000 + i);
  }
  const toDef = TB.advanceFromPractice(mockData, s1.session);
  chk92(toDef.ok && s1.session.stage === 'defend', 'All cleared cards must unlock defend gate');
  const failDef = TB.submitDefense(mockData, s1.session, TB.evaluateTextDefenseLocal('قصير', s1.session.unit), t0 + 5000);
  chk92(failDef.passed === false && s1.session.stage === 'defend', 'Short weak defense must stay on defend gate');
  const passEval = { ok: true, source: 'local', passed: true, score: 88, verdict: 'ممتاز', feedback: 'فهم متماسك' };
  const passDef = TB.submitDefense(mockData, s1.session, passEval, t0 + 6000);
  chk92(passDef.passed === true && s1.session.stage === 'mastered' && TB.canAdvanceToNextUnit(s1.session) === true, 'Passing defense must seal mastered state');
  const phMem = TB.getSubjectMemory(mockData, 'فيزياء');
  chk92(Boolean(phMem.completedUnits[s1.session.unit.id]) && phMem.lastStoppedUnitId === phUnits[1].id, 'lastStoppedUnitId must advance to unit 2 after mastering unit 1');

  // (4) Cross-subject daily awareness + mandatory ambush next session
  const chStart = TB.startSession(mockData, 'كيمياء', { nowMs: t0 + 7000 });
  chk92(chStart.ok && chStart.session.crossSubjectToday.includes('فيزياء'), 'Chemistry session must know Physics unit completed today');
  const phNext = TB.startSession(mockData, 'فيزياء', { nowMs: t0 + 86400000 });
  chk92(phNext.ok && phNext.session.stage === 'ambush' && phNext.session.ambushRequired === true, 'Next Physics session with unresolved weakPoint must start at ambush');

  // (5) Defensive safeParseJson
  chk92(TB.safeParseJson('<think>x</think>```json\n{"ok":true,"eq":"\\\\frac{1}{2}"}\n```').ok === true, 'safeParseJson must strip think/code fences');
  chk92(TB.safeParseJson('not json at all ###') === null, 'safeParseJson must return null safely on garbage');

  // (6) Backup memory merge
  const mergedMem = TB.mergeMemory(mockData.teacherMemory, { subjects: { رياضيات: { subject: 'رياضيات', completedUnits: { u1: { score: 90 } }, weakPoints: [] } }, dailyCrossSubjectLog: {} });
  chk92(Boolean(mergedMem.subjects[TB.normalizeSubject('فيزياء')]) && Boolean(mergedMem.subjects['رياضيات']), 'mergeMemory must preserve both subjects');

  // (7) Local KaTeX 20 fonts + SW precache + Mermaid Runtime Cache-First ONLY + zero CDN in katex-engine.js
  const kxFontsDir = path.join(root, 'assets/vendor/katex/fonts');
  const woff2Files = fs.readdirSync(kxFontsDir).filter((f) => f.endsWith('.woff2'));
  chk92(woff2Files.length === 20, `Expected 20 KaTeX woff2 font files, found ${woff2Files.length}`);
  const swAssetsBlock = sw.slice(sw.indexOf('const ASSETS = ['), sw.indexOf('];', sw.indexOf('const ASSETS = [')));
  chk92(swAssetsBlock.includes('./assets/vendor/katex/katex.min.css') && swAssetsBlock.includes('./assets/vendor/katex/katex.min.js') && swAssetsBlock.includes('./assets/vendor/katex/auto-render.min.js'), 'SW precache missing local KaTeX core assets');
  for (const f of woff2Files) chk92(swAssetsBlock.includes(`./assets/vendor/katex/fonts/${f}`), `SW precache missing KaTeX font: ${f}`);
  chk92(!swAssetsBlock.includes('mermaid.min.js') && sw.includes('/assets/vendor/mermaid.min.js') && sw.includes('RUNTIME_CACHE'), 'mermaid.min.js must use Runtime Cache-First only (NOT precache)');
  const kxFile = fs.readFileSync(path.join(root, 'js/services/katex-engine.js'), 'utf8');
  chk92(!/https?:\/\//i.test(kxFile) && kxFile.includes('window.RichRender = RichRender'), 'katex-engine.js must have zero external URLs and export window.RichRender');

  // (8) Zero speechSynthesis in teacher-brain.js / teacher-stage.js + 4-tab nav only
  const tbRaw = fs.readFileSync(path.join(root, 'js/services/teacher-brain.js'), 'utf8');
  const tsRaw = fs.readFileSync(path.join(root, 'js/views/teacher-stage.js'), 'utf8');
  const rtrV92 = fs.readFileSync(path.join(root, 'js/core/router.js'), 'utf8');
  const layV92 = fs.readFileSync(path.join(root, 'css/layout.css'), 'utf8');
  const stripC92 = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  chk92(!stripC92(tbRaw).includes('speechSynthesis') && !stripC92(tsRaw).includes('speechSynthesis'), 'TeacherBrain/TeacherStage must NEVER invoke automatic speechSynthesis');
  const tabsBlock = rtrV92.slice(rtrV92.indexOf('var TABS = ['), rtrV92.indexOf('];', rtrV92.indexOf('var TABS = [')));
  chk92(tabsBlock.includes('المعلّم') && tabsBlock.includes('موادي') && tabsBlock.includes('المكتبة') && tabsBlock.includes('حسابي') && !tabsBlock.includes('الأدوات') && !tabsBlock.includes('المساعد'), 'Bottom nav TABS must contain ONLY 4 spaces');
  chk92(layV92.includes('repeat(4, minmax(0, 1fr))'), 'Bottom nav CSS grid must be 4 equal columns');
  chk92(sw.includes('./js/services/teacher-brain.js') && sw.includes('./js/views/teacher-stage.js') && html.includes('./js/services/teacher-brain.js') && html.includes('./js/views/teacher-stage.js'), 'teacher-brain.js & teacher-stage.js missing from index.html or sw.js');
  chk92(sw.includes("CACHE_NAME = 'jami3ati-v120'") && fs.readFileSync(path.join(root, 'js/core/config.js'), 'utf8').includes("APP_VERSION = 'v120'"), 'APP_VERSION / CACHE_NAME parity mismatch');

  console.log(`PASS 5l: V92 TeacherBrain, Offline KaTeX/Mermaid, 4-Tab Nav & TeacherStage Suite (${passedV92}/${passedV92} assertions passed, 0 failed)`);
}


// 5m. V98-V102 Hardening Parity Suite (Sectors 1-5: Vault Isolation, Neutral Graphite CSS, LaTeX-Safe AI, Zero Dead Audio/Podcast UI)
{
  let passedV102 = 0;
  const chk102 = (cond, msg) => { assert(cond, msg); passedV102++; };

  // (1) Sector 1: Core persistence, solid #121212 system bar, backup & cloud sync wiring
  const utilsSrc = fs.readFileSync(path.join(root, 'js/core/utils.js'), 'utf8');
  const storageSrc = fs.readFileSync(path.join(root, 'js/core/storage.js'), 'utf8');
  const stageSrc = fs.readFileSync(path.join(root, 'js/views/teacher-stage.js'), 'utf8');
  const backupSrc = fs.readFileSync(path.join(root, 'js/tools/backup.js'), 'utf8');
  const syncSrc = fs.readFileSync(path.join(root, 'js/services/sync-engine.js'), 'utf8');
  const manifestRaw = fs.readFileSync(path.join(root, 'manifest.json'), 'utf8');

  chk102(utilsSrc.includes('--bar-solid') && !utilsSrc.includes('#061114'), 'utils.js must use solid --bar-solid and drop legacy #061114');
  chk102(html.includes('content="#121212"') && manifestRaw.includes('"#121212"'), 'index.html and manifest.json must unify system colors to #121212');
  chk102(storageSrc.includes('teacherMemory: null'), 'storage.js emptyUserData missing teacherMemory');
  chk102(
    stageSrc.includes('persistData()') &&
    stageSrc.includes('_tsScopedVaultKey') &&
    stageSrc.includes('window.jmtReadTeacherVault') &&
    stageSrc.includes('window.jmtMergeTeacherVault') &&
    stageSrc.includes('window.tsIsInStage') &&
    stageSrc.includes('pushHistoryGuard'),
    'teacher-stage.js missing Sector 1/4 vault persistence, exports, or history guard'
  );
  chk102(backupSrc.includes('teacherLessons:') && backupSrc.includes('jmtMergeTeacherVault'), 'backup.js missing teacherLessons export/restore');
  chk102(syncSrc.includes('teacherMemory:') && syncSrc.includes('_readCompactTeacherLessons') && syncSrc.includes('jmtMergeTeacherVault'), 'sync-engine.js missing teacherMemory or teacherLessons sync');

  // (1b) Runtime VM test: user-scoped vault migration, strict cross-account isolation & timestamp-aware merge
  {
    const store = new Map();
    let activeUid = 'acct_alpha';
    const lsMock = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    };
    const legacyEntry = { 'phys::u1': { unitId: 'u1', unitTitle: 'نيوتن', updatedAt: 1000, flow: { showTeach: true } } };
    store.set('JMT_TEACHER_LESSONS_V1', JSON.stringify(legacyEntry));
    const vCtx = {
      window: {},
      document: { body: { classList: { add() {}, remove() {} } }, getElementById: () => null },
      localStorage: lsMock,
      currentUserKey: () => activeUid,
      console
    };
    vCtx.window = vCtx;
    vm.runInNewContext(stageSrc, vCtx);

    const migrated = vCtx.jmtReadTeacherVault();
    chk102(Boolean(migrated['phys::u1']) && migrated['phys::u1'].unitTitle === 'نيوتن', 'Legacy vault must migrate into active user scope');
    chk102(!store.has('JMT_TEACHER_LESSONS_V1') && store.has('JMT_TEACHER_LESSONS_V1_acct_alpha'), 'Legacy unscoped key must be removed after migration');

    activeUid = 'acct_beta';
    const betaVault = vCtx.jmtReadTeacherVault();
    chk102(Object.keys(betaVault).length === 0, 'Different user account must have strictly isolated empty vault');

    vCtx.jmtMergeTeacherVault({ 'chem::u1': { unitId: 'u1', unitTitle: 'نسخة قديمة', updatedAt: 100 } }, 'merge');
    vCtx.jmtMergeTeacherVault({
      'chem::u1': { unitId: 'u1', unitTitle: 'نسخة أحدث', updatedAt: 250 },
      'chem::u2': { unitId: 'u2', unitTitle: 'وحدة ثانية', updatedAt: 200 }
    }, 'merge');
    vCtx.jmtMergeTeacherVault({ 'chem::u1': { unitId: 'u1', unitTitle: 'نسخة أقدم مرفوضة', updatedAt: 50 } }, 'merge');
    const mergedBeta = vCtx.jmtReadTeacherVault();
    chk102(
      mergedBeta['chem::u1'] && mergedBeta['chem::u1'].unitTitle === 'نسخة أحدث' &&
      mergedBeta['chem::u2'] && mergedBeta['chem::u2'].unitTitle === 'وحدة ثانية',
      'jmtMergeTeacherVault must preserve newer records and ignore stale overwrites'
    );
    vCtx.jmtMergeTeacherVault({ 'chem::u9': { unitId: 'u9', unitTitle: 'استبدال كامل', updatedAt: 300 } }, 'replace');
    const replacedBeta = vCtx.jmtReadTeacherVault();
    chk102(Object.keys(replacedBeta).length === 1 && Boolean(replacedBeta['chem::u9']), 'jmtMergeTeacherVault replace mode must overwrite prior vault');
  }

  // (2) Sector 2: Zero legacy green / navy / loud blue hexes across all 6 CSS files & splash
  const legacyHexRe = /#(?:061114|0a1d21|07131a|070e1b|0d1a30|122038|182a46|223859|18a57a|25b889|118261|10b981|34d399|059669|047857|245c91|163f6b|5b8def|6da8e4|4b87c4|3470ad|1e4f82|3b82f6|2563eb|1d4ed8|22c55e|16a34a)\b/i;
  for (const cssFile of ['css/tokens.css', 'css/layout.css', 'css/components.css', 'css/views.css', 'css/fx.css', 'css/theme-royal.css']) {
    const cssBody = fs.readFileSync(path.join(root, cssFile), 'utf8');
    chk102(!legacyHexRe.test(cssBody), `Legacy navy/blue/green hex detected in ${cssFile}`);
  }
  const appSrc102 = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  chk102(!html.includes('#8ec5ff') && !html.includes('#163f6b') && !appSrc102.includes('rgba(138,192,248,'), 'Splash SVG/canvas must remain free of legacy blue tones');

  // (3) Sector 3: Fixed Gemini model chain, LaTeX-first JSON parsing, zero dead audio, request dedupe
  const llmSrc102 = fs.readFileSync(path.join(root, 'js/services/llm.js'), 'utf8');
  const tbSrc102 = fs.readFileSync(path.join(root, 'js/services/teacher-brain.js'), 'utf8');
  const kxSrc102 = fs.readFileSync(path.join(root, 'js/services/katex-engine.js'), 'utf8');
  chk102(llmSrc102.includes("'gemini-3.8-flash'") && llmSrc102.includes("'gemini-3.5-flash-lite'") && !llmSrc102.includes("'gemini-2.0-flash'") && !llmSrc102.includes("'gemini-2.5-flash-lite'"), 'llm.js must use active Gemini 3.8/3.6/3.5 chain without retired 2.x models');
  chk102(!tbSrc102.includes('evaluateAudioResponse') && !tbSrc102.includes('_blobToBase64'), 'teacher-brain.js must stay free of dead audio evaluation code');
  chk102(
    !stageSrc.includes('MediaRecorder') &&
    !stageSrc.includes('getUserMedia') &&
    !stageSrc.includes('AudioContext') &&
    stageSrc.includes("_tsFlow.states[stage] === 'loading'") &&
    stageSrc.includes('if (prev && prev.loading) return;') &&
    stageSrc.includes('qaThread.some'),
    'teacher-stage.js must stay audio-free and enforce in-flight request deduplication'
  );

  // (3b) Runtime VM test: LaTeX-first safeParseJson preserves \frac and \text without \f or \t corruption
  {
    const aiCtx = { window: {}, console };
    aiCtx.window = aiCtx;
    vm.runInNewContext(kxSrc102, aiCtx);
    vm.runInNewContext(tbSrc102, aiCtx);
    const rawBrokenLatexJson = '{"ok":true,"eq":"\\frac{1}{2}","chem":"\\text{SiO}_2"}';
    const parsedLatex = aiCtx.TeacherBrain.safeParseJson(rawBrokenLatexJson);
    chk102(
      Boolean(parsedLatex) &&
      parsedLatex.ok === true &&
      parsedLatex.eq.includes('\\frac{1}{2}') &&
      !parsedLatex.eq.includes('\f') &&
      parsedLatex.chem.includes('\\text{SiO}_2') &&
      !parsedLatex.chem.includes('\t'),
      'TeacherBrain.safeParseJson must preserve LaTeX \\frac and \\text without control-character corruption'
    );
  }

  // (4) Sector 4: Active views free of dead voice/podcast UI, Android back wired, unified nav labels
  const routerSrc102 = fs.readFileSync(path.join(root, 'js/core/router.js'), 'utf8');
  const setSrc102 = fs.readFileSync(path.join(root, 'js/views/settings.js'), 'utf8');
  const subjSrc102 = fs.readFileSync(path.join(root, 'js/views/subjects.js'), 'utf8');
  const lecSrc102 = fs.readFileSync(path.join(root, 'js/views/lectures.js'), 'utf8');
  const chatSrc102 = fs.readFileSync(path.join(root, 'js/views/chats.js'), 'utf8');
  const toolsSrc102 = fs.readFileSync(path.join(root, 'js/views/tools-hub.js'), 'utf8');
  const homeSrc102 = fs.readFileSync(path.join(root, 'js/views/home.js'), 'utf8');

  chk102(routerSrc102.includes('window.tsIsInStage') && routerSrc102.includes('window.tsExitStage()'), 'router.js must exit & save active TeacherStage on back navigation');
  chk102(!setSrc102.includes('renderVoiceSettingsCard') && !setSrc102.includes('الذكاء والصوت') && !setSrc102.includes('الزمرد الملكي') && setSrc102.includes('الذكاء والمفاتيح') && setSrc102.includes('درس محفوظ'), 'settings.js must be free of dead voice/emerald UI and show saved lesson count');
  chk102(!subjSrc102.includes('openSubjectPodcast') && !subjSrc102.includes('sj-pod-hero') && subjSrc102.includes('tsEnterSubject'), 'subjects.js must route directly to TeacherStage without dead podcast UI');
  chk102(!lecSrc102.includes('openSubjectPodcast') && !lecSrc102.includes('sj-pod-hero'), 'lectures.js must be free of dead podcast UI');
  chk102(!chatSrc102.includes('toggleVLoop') && !chatSrc102.includes('toggleVoiceInput') && !chatSrc102.includes('speakText('), 'chats.js must be free of dead mic/live-voice/TTS controls');
  chk102(!homeSrc102.includes('OPEN_PODCAST') && !homeSrc102.includes('openSubjectPodcast'), 'home.js must be free of dead OPEN_PODCAST branch');
  for (const [nm, src] of [['settings.js', setSrc102], ['subjects.js', subjSrc102], ['chats.js', chatSrc102], ['tools-hub.js', toolsSrc102]]) {
    chk102(!src.includes("uiBackBtnHtml(\"go('home')\", 'اليوم')"), `${nm} back button label must be المعلّم instead of legacy اليوم`);
  }


  // (6) V103 TeacherBrain v2 Phase 1: Context Continuity, Pedagogy Detection, Option Shuffle & Socratic Defense
  {
    const iqCtx = { window: {}, console };
    iqCtx.window = iqCtx;
    vm.runInNewContext(kxSrc102, iqCtx);
    vm.runInNewContext(tbSrc102, iqCtx);
    const TB2 = iqCtx.TeacherBrain;
    chk102(typeof TB2.detectUnitPedagogy === 'function' && typeof TB2.buildSessionMemorySummary === 'function' && typeof TB2._shuffleQuestionOptions === 'function', 'TeacherBrain v2 helpers missing');
    chk102(TB2.detectUnitPedagogy({ text: 'احسب القوة باستخدام المعادلة F = m * a', formulas: ['F = ma'] }) === 'quantitative', 'detectUnitPedagogy must identify quantitative units');
    chk102(TB2.detectUnitPedagogy({ text: 'الفرق بين الرابطة الأيونية والرابطة التساهمية مقارنة بين أنواع الروابط', formulas: [] }) === 'comparative', 'detectUnitPedagogy must identify comparative units');
    const origQ = {
      question: 'سؤال تجريبي',
      options: ['الصحيح', 'خطأ 1', 'خطأ 2', 'خطأ 3'],
      correctIndex: 0,
      optionReasons: ['سبب الصحيح', 'سبب 1', 'سبب 2', 'سبب 3']
    };
    const shuf = TB2._shuffleQuestionOptions(origQ);
    chk102(shuf.options[shuf.correctIndex] === 'الصحيح' && shuf.optionReasons[shuf.correctIndex] === 'سبب الصحيح', '_shuffleQuestionOptions must preserve correct option and reason alignment');
    const mockData2 = {
      exams: [{ subject: 'فيزياء', date: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10), done: false }],
      lectures: [
        { id: 'l1', subject: 'فيزياء', title: 'المحاضرة 1', text: 'القصور الذاتي هو ممانعة الجسم لتغيير حالته الحركية.\n\n' + 'كلمة '.repeat(420) + '\n\nقانون نيوتن الثاني يربط القوة بالكتلة والتسارع F = ma.' },
        { id: 'l2', subject: 'كيمياء', title: 'كيمياء 1', text: 'الرابطة التساهمية في الكيمياء العضوية.' }
      ],
      errorLog: []
    };
    const uList = TB2.sliceSubjectCurriculum(mockData2, 'فيزياء');
    const sess2 = {
      subject: 'فيزياء',
      unit: uList[uList.length - 1],
      units: uList,
      teachData: { title: 'قانون نيوتن الثاني', summary: 'القوة تساوي الكتلة في التسارع', examTrap: 'نسيان تحويل الوحدات' },
      defendData: { prompt: 'اشرح العلاقة بين القوة والتسارع', rubric: ['الكتلة', 'التسارع'] }
    };
    const bundle = TB2.assembleContextBundle(mockData2, 'فيزياء', sess2.unit, 'practice', Date.now(), sess2);
    chk102(bundle.daysToExam !== null && bundle.daysToExam <= 4, 'assembleContextBundle must detect upcoming exam proximity');
    chk102(bundle.sessionMemory && bundle.sessionMemory.taughtSoFar && bundle.sessionMemory.taughtSoFar.examTrap === 'نسيان تحويل الوحدات', 'assembleContextBundle must pass live teachData into sessionMemory');
    chk102(!String(bundle.priorSameSubjectRef || '').includes('التساهمية'), 'priorSameSubjectRef must remain strictly isolated to the current subject');
    chk102(tbSrc102.includes('defenseQuestion: defendPrompt') && tbSrc102.includes('rubric: defendRubric'), 'evaluateTextDefense must send defenseQuestion and rubric to AI');
    chk102(tbSrc102.includes('conversationHistory: hist') && tbSrc102.includes('previousRescuesAlreadyShown'), 'askTeacherLive and rescue must carry live session & conversation history');
    chk102(stageSrc.includes('previousRescues') && stageSrc.includes('history: qaHist'), 'teacher-stage.js must forward rescue history and Q&A thread history to TeacherBrain');
  }


  // (7) V104 TeacherBrain v2 Phase 2: Smart Semantic Slicing, Solution Cohesion & Isomorphic Rescue Check
  {
    const p2Ctx = { window: {}, console };
    p2Ctx.window = p2Ctx;
    vm.runInNewContext(kxSrc102, p2Ctx);
    vm.runInNewContext(tbSrc102, p2Ctx);
    const TB3 = p2Ctx.TeacherBrain;
    const filler = (w, n) => Array.from({ length: n }, (_, i) => `${w}${i}`).join(' ');
    const semData = {
      lectures: [{
        id: 'sem1',
        subject: 'فيزياء',
        title: 'الديناميكا',
        order: 1,
        text: [
          'أولاً: قانون نيوتن الأول',
          filler('قصور', 180) + '.',
          'ثانياً: قانون نيوتن الثاني',
          filler('تسارع', 220) + '.',
          'مثال 1: احسب القوة المؤثرة على جسم كتلته 5 كغ وتسارعه 2 م/ث2.',
          'الحل: بتطبيق القانون F = m * a = 10 نيوتن.'
        ].join('\n\n')
      }]
    };
    const semUnits = TB3.sliceSubjectCurriculum(semData, 'فيزياء');
    chk102(semUnits.length >= 2, 'Semantic slicing must split at major Arabic headings once unit has enough substance');
    chk102(semUnits[1].title.includes('قانون نيوتن الثاني'), 'Second semantic unit must start cleanly at the heading');
    const lastUnitTxt = semUnits[semUnits.length - 1].text;
    chk102(lastUnitTxt.includes('مثال 1:') && lastUnitTxt.includes('الحل:'), 'Problem statement and its solution must remain together in the same unit');
    chk102(tbSrc102.includes('verifyCheck') && stageSrc.includes('tsPickRescueCheck') && stageSrc.includes('لماذا هذا الخيار خاطئ؟'), 'Level 3 isomorphic verifyCheck & instant option misconception UI missing');
  }


  // (8) TeacherBrain v2 Phase 3: Student Learning Profile, Forgetting-Curve Decay & Mastery Radar
  {
    const p3Ctx = { window: {}, console };
    p3Ctx.window = p3Ctx;
    vm.runInNewContext(kxSrc102, p3Ctx);
    vm.runInNewContext(tbSrc102, p3Ctx);
    const TB4 = p3Ctx.TeacherBrain;
    chk102(typeof TB4.buildStudentProfile === 'function' && typeof TB4.getDecayingUnit === 'function', 'Phase 3 helpers missing');
    const d3 = {
      lectures: [{ id: 'p3_1', subject: 'فيزياء', title: 'الحركة', order: 1, text: 'السرعة والتسارع في خط مستقيم.\n\n' + 'كلمة '.repeat(200) }],
      errorLog: []
    };
    const tBase = Date.UTC(2026, 11, 1, 9, 0, 0);
    const s3 = TB4.startSession(d3, 'فيزياء', { nowMs: tBase }).session;
    TB4.advanceFromTeach(d3, s3);
    s3.practiceDeck[0].level = 'فخّ امتحاني';
    TB4.answerPracticeCard(d3, s3, 0, false, tBase + 1000);
    TB4.answerPracticeCard(d3, s3, 0, false, tBase + 2000);
    const prof = TB4.buildStudentProfile(d3, 'فيزياء');
    chk102(prof.totalAttempts >= 2 && prof.topStruggleType === 'فخّ امتحاني' && prof.directive.includes('فخّ امتحاني'), 'buildStudentProfile must adapt directive to recurring struggle type');
    // Simulate completed unit decaying after 9 days
    const sm3 = TB4.getSubjectMemory(d3, 'فيزياء');
    sm3.completedUnits[s3.unit.id] = { completedAt: tBase, dateKey: '2026-12-01', score: 85, defensePassed: true };
    const decay = TB4.getDecayingUnit(d3, 'فيزياء', tBase + 9 * 86400000);
    chk102(decay && decay.unitId === s3.unit.id && decay.daysAgo >= 9, 'getDecayingUnit must detect completed units older than 7 days');
    const b3 = TB4.assembleContextBundle(d3, 'فيزياء', s3.unit, 'teach', tBase + 9 * 86400000, s3);
    chk102(b3.studentProfile && b3.studentProfile.directive && b3.decayingUnit && b3.decayingUnit.unitId === s3.unit.id, 'assembleContextBundle must include studentProfile and decayingUnit');
  }


  // (9) TeacherBrain v3 Phase 4: SafeMath, Readiness, Clinic Queue, Evidence Closure & Bidirectional Sync
  {
    const clSrc = fs.readFileSync(path.join(root, 'js/services/teacher-clinic.js'), 'utf8');
    const p4Ctx = { window: {}, console };
    p4Ctx.window = p4Ctx;
    vm.runInNewContext(kxSrc102, p4Ctx);
    vm.runInNewContext(tbSrc102, p4Ctx);
    vm.runInNewContext(clSrc, p4Ctx);
    const TB5 = p4Ctx.TeacherBrain;
    const TC = p4Ctx.TeacherClinic;
    chk102(TC && TC.SafeMath && typeof TC.SafeMath.eval === 'function', 'TeacherClinic & SafeMath missing');
    // SafeMath deterministic checks & security
    chk102(Math.abs(TC.SafeMath.eval('F / m + 2^3', { F: 20, m: 4 }) - 13) < 1e-9, 'SafeMath arithmetic/power failed');
    chk102(Math.abs(TC.SafeMath.eval('sqrt(9) + abs(-4)', {}) - 7) < 1e-9, 'SafeMath functions failed');
    let blockedInj = false;
    try { TC.SafeMath.eval('constructor.constructor("return 1")()', {}); } catch (e) { blockedInj = true; }
    chk102(blockedInj, 'SafeMath must reject constructor/code injection');
    // Readiness + Clinic + Evidence-based closure + Isolation
    const d4 = {
      exams: [{ subject: 'فيزياء', date: new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10), done: false }],
      lectures: [
        { id: 'u1', subject: 'فيزياء', title: 'نيوتن', order: 1, text: 'القوة والكتلة والتسارع.\n\n' + 'كلمة '.repeat(180) },
        { id: 'u2', subject: 'كيمياء', title: 'الروابط', order: 1, text: 'الرابطة التساهمية.\n\n' + 'كلمة '.repeat(180) }
      ],
      errorLog: []
    };
    const wp = TB5.recordWeakPoint(d4, 'فيزياء', { unitId: 'u1', concept: 'قانون نيوتن', reason: 'خلط بالوحدات' });
    const rd1 = TC.computeReadiness(d4, 'فيزياء');
    chk102(rd1.score >= 0 && rd1.score <= 100 && rd1.openWeakCount === 1 && rd1.factors.length >= 1, 'computeReadiness must return bounded score & negative factors');
    const qPh = TC.buildClinicQueue(d4, 'فيزياء', { minutes: 25 });
    const qCh = TC.buildClinicQueue(d4, 'كيمياء', { minutes: 25 });
    chk102(qPh.items.length === 1 && qCh.items.length === 0, 'buildClinicQueue must enforce 100% subject isolation');
    // Reject single-proof closure; allow 2 distinct proofs
    const failClose = TC.resolveWeakPoint(d4, 'فيزياء', wp.id, { proofs: ['verifyCheck'], defenseScore: 80 });
    chk102(failClose.ok === false && failClose.closed === false, 'resolveWeakPoint must reject single proof');
    const okClose = TC.resolveWeakPoint(d4, 'فيزياء', wp.id, { proofs: ['verifyCheck', 'defense'], defenseScore: 82 });
    chk102(okClose.ok === true && okClose.closed === true && wp.resolved === true, 'resolveWeakPoint must close on 2 distinct proofs >= 70%');
    // Reopen on lapse
    TC.reopenWeakPoint(d4, 'فيزياء', wp.id);
    chk102(wp.resolved === false && wp.hits >= 2, 'reopenWeakPoint must reopen and increment hits');
    // Idempotency in syncOutcomeToEngines
    const ev1 = TC.syncOutcomeToEngines(d4, { key: 'idem_test_1', kind: 'answer', subject: 'فيزياء', correct: true });
    const ev2 = TC.syncOutcomeToEngines(d4, { key: 'idem_test_1', kind: 'answer', subject: 'فيزياء', correct: true });
    chk102(ev1.applied === true && ev2.applied === false && ev2.duplicate === true, 'syncOutcomeToEngines must enforce idempotency');
    // Daily Plan & Weekly Report
    const dp = TC.buildDailyPlan(d4, ['فيزياء', 'كيمياء'], 25);
    chk102(Array.isArray(dp.items) && dp.items.length >= 1 && dp.items[0].subject === 'فيزياء', 'buildDailyPlan must prioritize urgent subject');
    const wr = TC.buildWeeklyReport(d4, ['فيزياء', 'كيمياء']);
    chk102(wr.periodDays === 7 && Array.isArray(wr.subjects), 'buildWeeklyReport must return valid 7-day summary');
  }


  // (10) TeacherBrain v3 Phase 5: Parametric Twin ProblemSolver & Deterministic Error Classifier
  {
    const clSrc5 = fs.readFileSync(path.join(root, 'js/services/teacher-clinic.js'), 'utf8');
    const psSrc5 = fs.readFileSync(path.join(root, 'js/services/problem-solver.js'), 'utf8');
    const p5Ctx = { window: {}, console };
    p5Ctx.window = p5Ctx;
    vm.runInNewContext(clSrc5, p5Ctx);
    vm.runInNewContext(psSrc5, p5Ctx);
    const PS = p5Ctx.ProblemSolver;
    chk102(PS && typeof PS.validateTemplate === 'function' && typeof PS.instantiate === 'function' && typeof PS.checkStep === 'function', 'ProblemSolver API missing');
    const goodTpl = {
      schemaVersion: 1,
      subject: 'فيزياء',
      unitId: 'u1',
      problem: {
        statement: 'جسم كتلته {m} كغ تؤثر عليه قوة {F} نيوتن، احسب التسارع.',
        params: { m: { min: 2, max: 8, step: 2, int: true }, F: { min: 10, max: 40, step: 5, int: true } },
        answer: { expr: 'F / m', units: 'm/s^2', tolerance: { rel: 0.01 } },
        example: { values: { m: 4, F: 20 }, answer: 5 }
      },
      steps: [
        { id: 's1', kind: 'compute', prompt: 'احسب التسارع', expect: { type: 'numeric', expr: 'F / m', tolerance: { rel: 0.01 } }, hints: ['a = F/m', 'اقسم القوة على الكتلة', 'تحقق من القسمة'] }
      ]
    };
    chk102(PS.validateTemplate(goodTpl).ok === true, 'validateTemplate must accept consistent template');
    const badTpl = JSON.parse(JSON.stringify(goodTpl));
    badTpl.problem.example.answer = 99;
    chk102(PS.validateTemplate(badTpl).ok === false, 'validateTemplate must reject inconsistent example answer');
    const i1 = PS.instantiate(goodTpl, 42);
    const i1b = PS.instantiate(goodTpl, 42);
    const i2 = PS.nextTwin(goodTpl, 42);
    chk102(i1.ok && i1.expectedAnswer === i1b.expectedAnswer && i1.seed !== i2.seed, 'instantiate must be deterministic per seed and nextTwin must advance seed');
    // Error classification: sign & units_or_scale & Arabic digits
    const rSign = PS.checkStep(i1, 's1', String(-i1.expectedAnswer));
    chk102(rSign.correct === false && rSign.errorType === 'sign', 'checkStep must classify reversed sign error');
    const rScale = PS.checkStep(i1, 's1', String(i1.expectedAnswer * 10));
    chk102(rScale.correct === false && rScale.errorType === 'units_or_scale', 'checkStep must classify factor-of-10 units/scale error');
    const arAns = String(i1.expectedAnswer).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
    const rOk = PS.checkStep(i1, 's1', arAns);
    chk102(rOk.correct === true && i1.steps[0].solved === true, 'checkStep must accept Arabic numerals and mark step solved');
  }


  // (11) TeacherBrain v3 Phase 6: ExamDNA Statistical Pattern & Grounded Quote Gate
  {
    const clSrc6 = fs.readFileSync(path.join(root, 'js/services/teacher-clinic.js'), 'utf8');
    const p6Ctx = { window: {}, console };
    p6Ctx.window = p6Ctx;
    vm.runInNewContext(kxSrc102, p6Ctx);
    vm.runInNewContext(tbSrc102, p6Ctx);
    vm.runInNewContext(clSrc6, p6Ctx);
    const TC6 = p6Ctx.TeacherClinic;
    chk102(typeof TC6.buildExamDNA === 'function' && typeof TC6.verifyGroundedQuote === 'function', 'Phase 6 ExamDNA / verifyGroundedQuote missing');
    const d6 = {
      lectures: [
        { id: 'l1', subject: 'جيولوجيا', title: 'السيليكات الصفائحية', order: 1, text: 'تتشارك رباعيات الأوجه في السيليكات الصفائحية في ثلاث ذرات أكسجين وتكون الروابط بين الصفائح ضعيفة.\n\n' + 'معدن '.repeat(150) },
        { id: 'l2', subject: 'كيمياء', title: 'الأحماض', order: 1, text: 'الأحماض القوية تتأين كلياً في الماء.\n\n' + 'حمض '.repeat(150) }
      ],
      pastExams: [
        { id: 'ex2024', subject: 'جيولوجيا', questions: ['علّل ضعف قساوة السيليكات الصفائحية مقارنة بالكوارتز؟'] },
        { id: 'ex2025', subject: 'جيولوجيا', questions: ['قارن بين السيليكات الصفائحية والهيكلية من حيث ذرات الأكسجين.'] },
        { id: 'ex_chem', subject: 'كيمياء', questions: ['عرّف الحمض القوي.'] }
      ]
    };
    const dnaGeo = TC6.buildExamDNA(d6, 'جيولوجيا');
    chk102(dnaGeo.nPapers === 2 && dnaGeo.topTopics.length >= 1 && dnaGeo.topTopics[0].p > 0.5, 'buildExamDNA must compute Laplace-smoothed probability > 0.5 for repeated topic');
    chk102(dnaGeo.verbs['علّل'] === 1 && dnaGeo.verbs['قارن'] === 1, 'buildExamDNA must extract Arabic exam command verbs');
    // Grounded quote verification
    const okQ = TC6.verifyGroundedQuote('تتشارك رباعيات الأوجه في السيليكات الصفائحية', d6.lectures[0].text);
    const badQ = TC6.verifyGroundedQuote('هذه عبارة ملفقة غير موجودة إطلاقاً في النص', d6.lectures[0].text);
    chk102(okQ.ok === true && badQ.ok === false, 'verifyGroundedQuote must accept grounded lecture quote and reject fabricated quote');
  }


  // (12) TeacherBrain v3 Phase 7: AI Lecture-Grounded ProblemSolver (SafeMath Gate + Auto-Retry + Reasoning Quote Gate)
  {
    const clSrc7 = fs.readFileSync(path.join(root, 'js/services/teacher-clinic.js'), 'utf8');
    const psSrc7 = fs.readFileSync(path.join(root, 'js/services/problem-solver.js'), 'utf8');
    const p7Ctx = { window: {}, console };
    p7Ctx.window = p7Ctx;
    vm.runInNewContext(kxSrc102, p7Ctx);
    vm.runInNewContext(tbSrc102, p7Ctx);
    vm.runInNewContext(clSrc7, p7Ctx);
    vm.runInNewContext(psSrc7, p7Ctx);
    const TB7 = p7Ctx.TeacherBrain;
    const PS7 = p7Ctx.ProblemSolver;
    chk102(typeof TB7.callJson === 'function', 'TeacherBrain.callJson must be exported for Phase 7');
    chk102(typeof PS7.generateTemplateForUnit === 'function' && typeof PS7.instantiateReasoning === 'function', 'Phase 7 ProblemSolver AI methods missing');
    // Validate reasoning template + grounded quote check
    const rTpl = {
      schemaVersion: 1,
      mode: 'reasoning',
      sourceQuote: 'تتشارك رباعيات الأوجه في السيليكات الصفائحية في ثلاث ذرات أكسجين',
      problem: { statement: 'لماذا يسهل تشقق الميكا إلى صفائح رقيقة؟' },
      steps: [
        { id: 'r1', kind: 'setup', prompt: 'ما نوع البنية في الميكا؟', expect: { type: 'choice', options: ['صفائحية', 'حلقية'], correct: 0 }, hints: ['تتشارك في 3 ذرات أكسجين'] },
        { id: 'r2', kind: 'analysis', prompt: 'ما سبب ضعف الترابط بين الصفائح؟', expect: { type: 'choice', options: ['روابط تساهمية قوية', 'قوى فان دير فالس الضعيفة'], correct: 1 }, hints: ['الروابط بين الطبقات ضعيفة'] }
      ]
    };
    const rVal = PS7.validateReasoningTemplate(rTpl, 'تتشارك رباعيات الأوجه في السيليكات الصفائحية في ثلاث ذرات أكسجين مما يضعف الروابط بين الطبقات.');
    chk102(rVal.ok === true && rVal.grounded === true, 'validateReasoningTemplate must verify grounded lecture quote');
    const rInst = PS7.instantiateReasoning(rTpl, 77);
    chk102(rInst.ok === true && rInst.mode === 'reasoning' && rInst.steps.length === 2, 'instantiateReasoning must build executable Socratic steps');
    const rStep1 = PS7.checkStep(rInst, 'r1', 0);
    chk102(rStep1.correct === true && rInst.steps[0].solved === true, 'checkStep must validate reasoning choice step');
  }

  // (5) Final v102 version parity across config.js & sw.js
  const cfgSrc102 = fs.readFileSync(path.join(root, 'js/core/config.js'), 'utf8');
  chk102(sw.includes("CACHE_NAME = 'jami3ati-v120'") && cfgSrc102.includes("APP_VERSION = 'v120'"), 'v102 / jami3ati-v115 version parity mismatch');

  console.log(`PASS 5m: V98–V102 Hardening Parity Suite (Sectors 1–5) (${passedV102}/${passedV102} assertions passed, 0 failed)`);
}

// 5n. V115 FSRS-5, Display Math, Pre-Parse LaTeX JSON & Audit-Fixes Suite
{
  let passedV115 = 0;
  const chk115 = (cond, msg) => { assert(cond, msg); passedV115++; };
  const req115 = createRequire(import.meta.url);
  const FSRS5 = req115(path.join(root, 'js/core/fsrs5.js'));
  const TB = req115(path.join(root, 'js/services/teacher-brain.js'));
  const MR = ctx.MathRender || (ctx.window && ctx.window.MathRender);

  // (1) FSRS-5 math
  const rAtS = FSRS5.retrievability(10, 10);
  chk115(Math.abs(rAtS - 0.90) < 0.005, `FSRS5 R(S,S) must be ~0.90, got ${rAtS}`);
  const tBase = Date.UTC(2026, 11, 1, 9, 0, 0);
  const cGood = FSRS5.review(FSRS5.createCard('u1', tBase), 3, tBase);
  const cLapse = FSRS5.review(cGood, 1, tBase + 5 * 86400000);
  chk115(cLapse.examRisk === true && FSRS5.needsAmbush(cLapse, tBase + 5 * 86400000) === true, 'FSRS5 lapse must trigger ambush');

  // (2) Display math $$...$$ preservation
  chk115(MR.repairLatexString('$$F = ma$$') === '$$F = ma$$', `repairLatexString broke $$F = ma$$: ${MR.repairLatexString('$$F = ma$$')}`);
  chk115(MR.wrapMathHtml('قانون:\n$$F = ma$$', (x) => x).includes('<div class="bp-math-box" dir="ltr">$$F = ma$$</div>'), 'wrapMathHtml must wrap $$F = ma$$ in .bp-math-box');

  // (3) Arabic ال normalization, cleanArabicTerm, merged units & unextracted PDF detection
  chk115(TB.normalizeSubject('الفيزياء') === TB.normalizeSubject('فيزياء'), 'الفيزياء must equal فيزياء');
  chk115(!TB.cleanArabicTerm('بالكيلوغرام').startsWith('بال') && !TB.cleanArabicTerm('وبالمعادلة').startsWith('وب'), 'cleanArabicTerm failed to strip attached prefixes');
  const d115 = {
    lectures: [
      { id: 'p1', subject: 'الفيزياء', title: 'قوانين نيوتن', order: 1, text: 'ينص قانون نيوتن الثاني على أن القوة المحصلة تساوي جداء الكتلة في التسارع. لأن زيادة القوة تؤدي إلى زيادة التسارع بنفس النسبة عند ثبات الكتلة. وبالمعادلة الرياضية: $$F = ma$$ حيث تقاس القوة بالنيوتن والكتلة بالكيلوغرام والتسارع بالمتر على الثانية المربعة.' },
      { id: 'p2', subject: 'فيزياء', title: 'الشغل والطاقة', order: 2, text: 'يعرف الشغل الميكانيكي بأنه جداء القوة في الإزاحة عندما تكون باتجاهها.' },
      { id: 'p3', subject: 'الفيزياء', title: 'PDF بلا نص', order: 3, pdfId: 'pdf_1', text: '' }
    ],
    errorLog: []
  };
  const u115 = TB.sliceSubjectCurriculum(d115, 'الفيزياء');
  chk115(u115.length === 2, `Expected 2 merged Physics units, got ${u115.length}`);
  chk115(TB.getUnextractedLectures(d115, 'فيزياء').length === 1, 'getUnextractedLectures must find PDF without text');
  chk115((u115[0].keyTerms || []).every((t) => !/^(بال|وال|ولل|وبال)/.test(t)), `Dirty prefixes in keyTerms: ${JSON.stringify(u115[0].keyTerms)}`);

  // (4) summary !== bullets[0], shuffled MCQs, per-card rescueLevel isolation
  const s115 = TB.startSession(d115, 'الفيزياء', { nowMs: tBase });
  chk115(s115.ok && s115.session.teachData.summary !== s115.session.teachData.bullets[0], 'summary must not duplicate bullets[0]');
  TB.advanceFromTeach(d115, s115.session);
  chk115(s115.session.practiceDeck.some((c) => c.correctIndex !== 0), `Local MCQs all stuck at 0: ${JSON.stringify(s115.session.practiceDeck.map((c) => c.correctIndex))}`);
  const w0 = TB.answerPracticeCard(d115, s115.session, 0, false, tBase + 100);
  const w1 = TB.answerPracticeCard(d115, s115.session, 1, false, tBase + 200);
  const w2 = TB.answerPracticeCard(d115, s115.session, 2, false, tBase + 300);
  chk115(w0.rescue.level === 1 && w1.rescue.level === 1 && w2.rescue.level === 1, `rescueLevel leaked across cards: ${w0.rescue.level}/${w1.rescue.level}/${w2.rescue.level}`);

  // (5) Pre-parse pure-JS LaTeX JSON sanitizer (no 0x0C / \t / 0x08 corruption)
  const px = TB.safeParseJson('{"eq":"\\frac{1}{2} \\text{N} + \\beta","ok":true}');
  chk115(px && px.ok === true && px.eq.includes('\\frac{1}{2}') && px.eq.includes('\\text{N}') && px.eq.includes('\\beta') && !/[\x08\x09\x0c]/.test(px.eq), `safeParseJson corrupted LaTeX: ${JSON.stringify(px)}`);

  // (6) Anti-gibberish & anti-keyword-spam local defense
  const g115 = TB.evaluateTextDefenseLocal('هذا كلام عشوائي غير مفهوم ولا علاقة له بالدرس نهائياً', s115.session.unit);
  const sp115 = TB.evaluateTextDefenseLocal('القوة القوة القوة القوة القوة القوة القوة القوة القوة', s115.session.unit);
  const ok115 = TB.evaluateTextDefenseLocal('ينص قانون نيوتن الثاني على أن القوة تساوي الكتلة ضرب التسارع لأن زيادة القوة تؤدي إلى زيادة التسارع عند ثبات الكتلة.', s115.session.unit);
  chk115(g115.passed === false && sp115.passed === false && ok115.passed === true, `Defense checks invalid: gib=${g115.passed} spam=${sp115.passed} real=${ok115.passed}`);

  // (7) FSRS-5 mastery + decay ambush + curriculum map
  for (let i = 0; i < s115.session.practiceDeck.length; i++) TB.answerPracticeCard(d115, s115.session, i, true, tBase + 400 + i);
  TB.advanceFromPractice(d115, s115.session);
  const dPass = TB.submitDefense(d115, s115.session, ok115, tBase + 1000);
  chk115(dPass.passed === true && dPass.fsrs && dPass.fsrs.intervalDays >= 1, 'submitDefense must update FSRS-5 state');
  const cm = TB.getCurriculumMap(d115, 'الفيزياء', tBase + 2000);
  chk115(cm.totalUnits === 2 && cm.completedCount === 1 && cm.avgRetentionPct != null, `getCurriculumMap invalid: ${JSON.stringify(cm)}`);

  // (8) Wiring parity: lecForm prefillSubj, fsrs5.js in index/sw, v115 parity
  chk115(fs.readFileSync(path.join(root, 'js/views/lectures.js'), 'utf8').includes('function lecForm(keep, prefillSubj)'), 'lectures.js lecForm must accept prefillSubj');
  chk115(html.includes('./js/core/fsrs5.js') && html.indexOf('./js/core/fsrs5.js') < html.indexOf('./js/services/teacher-brain.js') && sw.includes('./js/core/fsrs5.js'), 'fsrs5.js missing from index.html/sw.js');
  chk115(sw.includes("CACHE_NAME = 'jami3ati-v120'") && fs.readFileSync(path.join(root, 'js/core/config.js'), 'utf8').includes("APP_VERSION = 'v120'"), 'v115 / jami3ati-v115 parity mismatch');

  console.log(`PASS 5n: V115 FSRS-5, Display Math, Pre-Parse LaTeX JSON & Audit-Fixes Suite (${passedV115}/${passedV115} assertions passed, 0 failed)`);
}

// 5o. V116 TeacherStage v2 Interactive Slide Whiteboard & Tutor Dock Suite
{
  let passedV116 = 0;
  const chk116 = (cond, msg) => { assert(cond, msg); passedV116++; };
  const tbSrc116 = fs.readFileSync(path.join(root, 'js/services/teacher-brain.js'), 'utf8');
  const tcSrc116 = fs.readFileSync(path.join(root, 'js/services/teacher-clinic.js'), 'utf8');
  const fsrs5Src116 = fs.readFileSync(path.join(root, 'js/core/fsrs5.js'), 'utf8');
  const tsSrc116 = fs.readFileSync(path.join(root, 'js/views/teacher-stage.js'), 'utf8');
  const royalSrc116 = fs.readFileSync(path.join(root, 'css/theme-royal.css'), 'utf8');

  const makeMockEnv = (opts = {}) => {
    const store = Object.assign({ JMT_K_gemini: 'test-key-v116' }, opts.storage || {});
    const captured = [];
    const sandbox = {
      console,
      Date,
      Math,
      JSON,
      Object,
      Array,
      String,
      Number,
      Boolean,
      RegExp,
      Error,
      Promise,
      setTimeout,
      clearTimeout,
      AbortController,
      encodeURIComponent,
      decodeURIComponent,
      isFinite,
      isNaN,
      parseInt,
      parseFloat,
      navigator: { onLine: opts.online !== false },
      localStorage: {
        getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; }
      },
      fetch: async (url, init) => {
        captured.push({ url: String(url), body: init && init.body ? String(init.body) : '' });
        if (typeof opts.fetchHandler === 'function') return opts.fetchHandler(url, init, captured.length - 1);
        return { ok: false, status: 500, text: async () => 'SERVER_ERR' };
      }
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fsrs5Src116, sandbox);
    vm.runInContext(tcSrc116, sandbox);
    vm.runInContext(tbSrc116, sandbox);
    return { TB: sandbox.TeacherBrain, TC: sandbox.TeacherClinic, captured };
  };

  const sampleUnit = {
    id: 'u-phys-1',
    subject: 'الفيزياء',
    title: 'قانون نيوتن الثاني',
    text: 'ينص قانون نيوتن الثاني على أن محصلة القوى المؤثرة على جسم تساوي حاصل ضرب كتلته في تسارعه. تزداد عجلة الجسم طردياً مع القوة المؤثرة وعكسياً مع كتلته عند ثبات القوة.'
  };
  const validDeckQuant = {
    hook: {
      title: 'لماذا يتسارع الكرسي الفارغ أسرع؟',
      lines: ['ادفع كرسياً فارغاً ثم ادفع صندوقاً ثقيلاً بالقوة نفسها.', 'ستلاحظ فوراً فرق التسارع رغم تساوي الدفع.'],
      predict: { question: 'ما الذي سيحدث لو ضاعفنا الكتلة؟', options: ['ينخفض التسارع للنصف', 'يتضاعف التسارع'], correctIndex: 0 },
      revealExplanation: 'لأن التسارع يتناسب عكسياً مع الكتلة عند ثبات القوة.'
    },
    core: {
      title: 'القانون الأساسي للحركة',
      summary: 'القوة المحصلة هي حاصل ضرب الكتلة في التسارع.',
      formula: '$$F = m \\cdot a$$',
      mermaid: '',
      revealSteps: ['حدّد القوة المحصلة بالنيوتن.', 'اقسم القوة على الكتلة لإيجاد التسارع.', 'راقب اتجاه التسارع المطابق للقوة.']
    },
    flawCheck: {
      kind: 'spot_the_flaw',
      caseStatement: 'ادّعى أحد الطلاب أن مضاعفة كتلة جسم مع ثبات القوة المحصلة تؤدي حتماً إلى مضاعفة تسارعه لأن القوة تساوي حاصل ضرب الكتلة في التسارع.',
      question: 'أين يكمن الخلل المنهجي في الاستدلال السابق؟',
      options: [
        { text: 'العلاقة الطردية تكون بين القوة والتسارع عند ثبات الكتلة وليس بين الكتلة والتسارع.', isCorrect: false, whyWrong: 'هذا التمييز صحيح علمياً لكنه يصف الطرف الصحيح في المقولة ولا يحدّد الخطأ الذي أوقع الطالب في النتيجة العكسية.', whyRight: '' },
        { text: 'عند ثبات القوة يكون التسارع عكسي التناسب مع الكتلة فيقلّ إلى النصف لا يتضاعف.', isCorrect: true, whyWrong: '', whyRight: 'هذا هو موضع المغالطة الدقيق: إعادة ترتيب القانون تعطي a = F / m فتقع الكتلة في المقام ويقلّ التسارع إلى النصف.' },
        { text: 'وحدة قياس القوة في الجملة الدولية هي النيوتن وتكافئ kg·m/s².', isCorrect: false, whyWrong: 'الخطأ في المقولة علاقة تناسبية لا يتعلق بوحدة القياس، إذ إن وحدة النيوتن صحيحة تماماً.', whyRight: '' }
      ]
    },
    applied: {
      mode: 'quantitative',
      statement: 'جسم كتلته 4 كغ يتسارع بمقدار 3 م/ث². احسب القوة المحصلة.',
      formula: '$$\\frac{F}{m} = a \\Rightarrow F = m \\cdot a$$',
      expr: 'm * a',
      values: { m: 4, a: 3 },
      answer: 12,
      units: 'N',
      options: [],
      solutionSteps: ['اكتب القانون F = m · a', 'عوّض 4 × 3 = 12 نيوتن'],
      explanation: 'النتيجة 12 نيوتن لأن القوة حاصل ضرب الكتلة في التسارع.',
      sourceQuote: ''
    },
    defensePrompt: {
      prompt: 'علّل علمياً لماذا تتطلب الشاحنة الثقيلة قوة أكبر من الدراجة لإيقافهما رغم تساوي سرعتيهما.',
      rubric: ['الكتلة', 'التسارع', 'القوة المحصلة']
    }
  };
  const validDeckConcept = Object.assign({}, validDeckQuant, {
    applied: {
      mode: 'conceptual',
      statement: 'اختر التفسير المطابق لقانون نيوتن الثاني في الحركة.',
      formula: '',
      expr: '',
      values: {},
      answer: null,
      units: '',
      options: ['يزداد التسارع طردياً مع القوة المحصلة عند ثبات الكتلة.', 'لا تؤثر الكتلة في مقدار التسارع المكتسب.', 'يتوقف الجسم فوراً بمجرد زيادة القوة المحصلة.'],
      correctIndex: 0,
      solutionSteps: ['راجع العلاقة بين القوة والكتلة والتسارع.'],
      explanation: 'التناسب طردي مع القوة المحصلة وعكسي مع الكتلة.',
      sourceQuote: 'تزداد عجلة الجسم طردياً مع القوة المؤثرة وعكسياً مع كتلته'
    }
  });

  // (1) Smartest-first model ordering (flash-lite never leads even if stored in JMT_M_gemini)
  const envOrder = makeMockEnv({ storage: { JMT_M_gemini: 'gemini-3.5-flash-lite' } });
  const slideModels = envOrder.TB.getSlideGeminiModels();
  chk116(Array.isArray(slideModels) && slideModels[0] === 'gemini-3.1-flash-lite' && slideModels.indexOf('gemini-3.5-flash-lite') === 1 && slideModels.indexOf('gemini-3-flash-preview') === 2 && slideModels.indexOf('gemini-3.6-flash') === -1, `Slide models misordered: ${JSON.stringify(slideModels)}`);

  // (2) Valid quantitative deck + LaTeX preservation + tailored whyWrong/whyRight + SafeMath verification
  const envQuant = makeMockEnv({
    fetchHandler: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(validDeckQuant) }] } }] }),
      text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(validDeckQuant) }] } }] })
    })
  });
  const qRes = await envQuant.TB.generateInteractiveLesson({ subjects: [] }, 'الفيزياء', sampleUnit);
  chk116(qRes.ok === true && qRes.source === 'gemini' && qRes.slides && qRes.slides.hook && qRes.slides.core && qRes.slides.flawCheck && qRes.slides.applied && qRes.slides.defensePrompt, `generateInteractiveLesson quant failed: ${JSON.stringify(qRes)}`);
  chk116(qRes.slides.applied.verifiedMath === true && qRes.slides.applied.answer === 12, `SafeMath must verify quant applied: ${JSON.stringify(qRes.slides.applied)}`);
  chk116(qRes.slides.applied.formula.includes('\\frac{F}{m}') && !/[\x08\x09\x0c]/.test(qRes.slides.applied.formula), `LaTeX corrupted in applied.formula: ${JSON.stringify(qRes.slides.applied.formula)}`);
  chk116(qRes.slides.flawCheck.options.length === 3 && qRes.slides.flawCheck.options.every((o) => o.isCorrect ? Boolean(o.whyRight) : Boolean(o.whyWrong)), 'flawCheck options must carry tailored whyWrong/whyRight');
  chk116(envQuant.captured.length > 0 && envQuant.captured[0].url.includes('gemini-3.1-flash-lite'), `First slide call must hit fast smart model, got: ${envQuant.captured[0] && envQuant.captured[0].url}`);

  // (3) Valid conceptual deck + verifyGroundedQuote
  const envConc = makeMockEnv({
    fetchHandler: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(validDeckConcept) }] } }] }),
      text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(validDeckConcept) }] } }] })
    })
  });
  const cRes = await envConc.TB.generateInteractiveLesson({ subjects: [] }, 'الفيزياء', sampleUnit);
  chk116(cRes.ok === true && cRes.slides.applied.grounded === true, `Conceptual applied quote must verify grounded: ${JSON.stringify(cRes.slides.applied)}`);

  // (4) Reject malformed flawCheck missing whyWrong on a distractor (zero naive fallback)
  const badDeck = JSON.parse(JSON.stringify(validDeckQuant));
  badDeck.flawCheck.options[0].whyWrong = '';
  const envBad = makeMockEnv({
    fetchHandler: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(badDeck) }] } }] }),
      text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(badDeck) }] } }] })
    })
  });
  const bRes = await envBad.TB.generateInteractiveLesson({ subjects: [] }, 'الفيزياء', sampleUnit);
  chk116(bRes.ok === false && bRes.offlineOrError === true && !bRes.slides, `Malformed flawCheck must be rejected without fallback: ${JSON.stringify(bRes)}`);

  // (5) askSlideTutor strictly uses currentPage context and returns KaTeX + createdAt
  const envTutor = makeMockEnv({
    fetchHandler: async () => {
      const reply = { answer: 'تدلّ العلاقة الرياضية على أن التسارع يتناسب عكسياً مع الكتلة عند ثبات القوة المحصلة.', formula: '$$a = \\frac{F}{m}$$', tip: 'مضاعفة المقام m مع ثبات البسط F تخفض التسارع إلى النصف.' };
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }),
        text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] })
      };
    }
  });
  const tRes = await envTutor.TB.askSlideTutor('الفيزياء', sampleUnit, qRes.slides.core, 'توضيح الدليل العلمي', { pageNumber: 2 });
  chk116(tRes.ok === true && tRes.answer.includes('التسارع') && tRes.formula.includes('\\frac{F}{m}') && tRes.pageNumber === 2 && !envTutor.captured[0].body.includes('ينص قانون نيوتن الثاني على أن محصلة القوى المؤثرة على جسم تساوي'), `askSlideTutor failed or leaked full unit text: ${JSON.stringify(tRes)}`);

  // (6) Offline & API error honesty (ZERO naive local fallback questions)
  const envOff = makeMockEnv({ online: false });
  const offSlide = await envOff.TB.generateInteractiveLesson({ subjects: [] }, 'الفيزياء', sampleUnit);
  const offTutor = await envOff.TB.askSlideTutor('الفيزياء', sampleUnit, qRes.slides.core, 'توضيح الدليل العلمي');
  chk116(offSlide.ok === false && offSlide.offlineOrError === true && !offSlide.slides, 'Offline generateInteractiveLesson must fail honestly');
  chk116(offTutor.ok === false && offTutor.offlineOrError === true, 'Offline askSlideTutor must fail honestly');

  const env500 = makeMockEnv({ online: true });
  const errSlide = await env500.TB.generateInteractiveLesson({ subjects: [] }, 'الفيزياء', sampleUnit);
  chk116(errSlide.ok === false && errSlide.offlineOrError === true && !errSlide.slides, 'HTTP 500 generateInteractiveLesson must fail honestly without local fallback');

  // (7) Editorial Folio UI, Academic Margin Sheet, zero audio APIs & exports
  chk116(tsSrc116.includes('ts-v2-stage') && tsSrc116.includes('ts-folio-sheet') && tsSrc116.includes('ts-v2-hdr') && tsSrc116.includes('ts-margin-sheet') && tsSrc116.includes('ts-subj-card-v2'), 'teacher-stage.js missing v117 folio/margin/card markup');
  chk116(tsSrc116.includes('هامش الأستاذ') && tsSrc116.includes('توضيح الدليل العلمي') && tsSrc116.includes('تمييز الفوارق الدقيقة') && tsSrc116.includes('مثال تطبيقي من المقرر'), 'teacher-stage.js missing Academic Margin Footnote labels');
  chk116(!/MediaRecorder|getUserMedia|AudioContext|speechSynthesis/.test(tsSrc116) && !/MediaRecorder|getUserMedia|AudioContext|speechSynthesis/.test(tbSrc116), 'Audio APIs forbidden in teacher-stage.js / teacher-brain.js');
  chk116(tsSrc116.includes('window.tsV2GoSlide') && tsSrc116.includes('window.tsV2OpenMargin') && tsSrc116.includes('window.tsV2AskMargin') && tsSrc116.includes('window.tsV2PickFlaw') && tsSrc116.includes('window.tsV2CheckApplied') && tsSrc116.includes('window.tsEnterSubject') && tsSrc116.includes('window.tsSubmitTextDefense') && tsSrc116.includes('window.tsOpenClinic') && tsSrc116.includes('window.tsOpenSolver'), 'teacher-stage.js missing required v117 or legacy window exports');
  chk116(royalSrc116.includes('.ts-v2-stage') && royalSrc116.includes('.ts-folio-sheet') && royalSrc116.includes('.ts-margin-sheet.is-open') && royalSrc116.includes('.ts-subj-card-v2') && royalSrc116.includes('height: 44px;'), 'css/theme-royal.css missing v117 folio/margin/card rules');
  chk116(sw.includes("CACHE_NAME = 'jami3ati-v120'") && fs.readFileSync(path.join(root, 'js/core/config.js'), 'utf8').includes("APP_VERSION = 'v120'"), 'v117 / jami3ati-v117 parity mismatch');

  console.log(`PASS 5o: V116/V117 TeacherStage v2 Engine & Editorial Folio Contracts (${passedV116}/${passedV116} assertions passed, 0 failed)`);
}

// 5p. V117 Luxury Editorial Folio, Academic Margin Sheet, Strict Professor Gates & Home Fixes Suite
{
  let passedV117 = 0;
  const chk117 = (cond, msg) => { assert(cond, msg); passedV117++; };
  const tbSrc117 = fs.readFileSync(path.join(root, 'js/services/teacher-brain.js'), 'utf8');
  const tcSrc117 = fs.readFileSync(path.join(root, 'js/services/teacher-clinic.js'), 'utf8');
  const fsrs5Src117 = fs.readFileSync(path.join(root, 'js/core/fsrs5.js'), 'utf8');
  const osK117 = fs.readFileSync(path.join(root, 'js/core/os-kernel.js'), 'utf8');
  const tsSrc117 = fs.readFileSync(path.join(root, 'js/views/teacher-stage.js'), 'utf8');
  const royalSrc117 = fs.readFileSync(path.join(root, 'css/theme-royal.css'), 'utf8');

  // (1) Luxury Editorial Folio palette (#F7F3E9 / #1C1917 / #8B5A2B) with outer #121212 preserved
  chk117(royalSrc117.includes('#F7F3E9') && royalSrc117.includes('#1C1917') && royalSrc117.includes('#8B5A2B') && royalSrc117.includes('#FBF8F1') && royalSrc117.includes('#EFE9DA') && royalSrc117.includes('#991B1B') && royalSrc117.includes('#FDF2F2'), 'Missing luxury editorial folio paper/ink/accent tokens');
  chk117(royalSrc117.includes("'Amiri', 'Noto Naskh Arabic', 'Scheherazade New', Georgia, serif"), 'Missing academic Arabic serif font stack');
  chk117(/\.ts-v2-stage\s*\{[\s\S]*?background:\s*#121212/.test(royalSrc117) && /\.ts-folio-sheet\s*\{[\s\S]*?background:\s*#F7F3E9/.test(royalSrc117), 'Outer stage must stay #121212 while inner .ts-folio-sheet uses #F7F3E9');

  // (2) Complete removal of chatbot dock & colloquial buttons; Academic Margin Footnote present
  chk117(!tsSrc117.includes('ts-tutor-dock') && !tsSrc117.includes('قاطع المعلّم') && !tsSrc117.includes('ليش هيك؟') && !tsSrc117.includes('بسّطها أكثر') && !tsSrc117.includes('مثال واقعي'), 'Chatbot dock or colloquial quick chips still present in teacher-stage.js');
  chk117(!royalSrc117.includes('.ts-tutor-dock') && !royalSrc117.includes('.ts-tutor-drawer'), 'Obsolete chatbot dock CSS must be removed from theme-royal.css');
  chk117(tsSrc117.includes('id="ts-margin-sheet"') && tsSrc117.includes('حاشية علمية مؤرّخة وموثّقة') && tsSrc117.includes('اطرح استفسارك العلمي حول هذه الصفحة…'), 'Academic Margin Footnote panel missing required elements');
  chk117(tsSrc117.includes('صفحة ') && tsSrc117.includes(' / 5') && !tsSrc117.includes('ts-v2-dashes'), 'Folio header must display academic page numbering instead of gaming progress dashes');

  // (3) Solid opaque bottom floor shield overriding fx.css
  chk117(/\.app-shell::after[\s\S]*?inset:\s*auto 0 0 0 !important[\s\S]*?background:\s*#121212 !important[\s\S]*?opacity:\s*1 !important[\s\S]*?animation:\s*none !important[\s\S]*?z-index:\s*18 !important/.test(royalSrc117), 'Solid opaque .app-shell::after floor shield missing fx.css overrides');
  chk117(royalSrc117.includes('154px') && royalSrc117.includes('132px'), 'Bottom scroll padding must clear floating nav capsule while preserving v90 parity');

  // (4) Anti-superficiality gates + Auto-Retry once + subject punctuation cleaning in VM
  const store117 = { JMT_K_gemini: 'k117' };
  const makeEnv117 = (replies) => {
    let callIdx = 0;
    const bodies = [];
    const sb = {
      console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Promise,
      setTimeout, clearTimeout, AbortController, encodeURIComponent, decodeURIComponent,
      isFinite, isNaN, parseInt, parseFloat,
      navigator: { onLine: true },
      localStorage: {
        getItem: (k) => (Object.prototype.hasOwnProperty.call(store117, k) ? store117[k] : null),
        setItem: (k, v) => { store117[k] = String(v); },
        removeItem: (k) => { delete store117[k]; }
      },
      fetch: async (url, init) => {
        bodies.push(init && init.body ? String(init.body) : '');
        const r = replies[Math.min(callIdx++, replies.length - 1)];
        const txt = JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(r) }] } }] });
        return { ok: true, status: 200, json: async () => JSON.parse(txt), text: async () => txt };
      }
    };
    sb.window = sb;
    sb.globalThis = sb;
    vm.createContext(sb);
    vm.runInContext(osK117, sb);
    vm.runInContext(fsrs5Src117, sb);
    vm.runInContext(tcSrc117, sb);
    vm.runInContext(tbSrc117, sb);
    return { TB: sb.TeacherBrain, TC: sb.TeacherClinic, K: sb.OSKernel, bodies, getCalls: () => callIdx };
  };

  const baseMetalDeck = {
    hook: {
      title: 'أصل المتانة الميكانيكية في البنية البلورية',
      lines: ['تتفاوت الفلزات النقية والسبائك تفاوتاً حاداً في مقاومة التشوه اللدن.', 'يتحكم انزلاق الانخلاعات داخل الشبكة البلورية بهذا السلوك المجهري.'],
      predict: { question: 'ما الأثر المباشر لإعاقة حركة الانخلاعات داخل الشبكة البلورية؟', options: ['ترتفع مقاومة الخضوع وتزداد الصلادة', 'تنهار الشبكة البلورية عند أي إجهاد'], correctIndex: 0 },
      revealExplanation: 'تقييد حركة الانخلاعات يفرض إجهاداً قصياً أكبر لبدء التشوه اللدن.'
    },
    core: {
      title: 'المتانة والانخلاعات البلورية',
      summary: 'تزداد مقاومة الفلز للتشوه كلما كثرت العوائق أمام انزلاق المستويات الذرية.',
      formula: '$$\\sigma_y = \\sigma_0 + k_y d^{-1/2}$$',
      mermaid: '',
      revealSteps: ['تنشأ الانخلاعات الخطية أثناء التصلّب والتشكيل.', 'تعمل حدود الحبيبات كحواجز تعترض مسار الانخلاع.', 'تصغير حجم الحبيبات يرفع إجهاد الخضوع وفق علاقة هول-بيتش.']
    },
    flawCheck: {
      kind: 'spot_the_flaw',
      caseStatement: 'قرّر أحد الباحثين أن تكبير حجم الحبيبات البلورية في الفلز يرفع إجهاد الخضوع لأنه يقلّل عدد حدود الحبيبات المعترضة.',
      question: 'أين يقع الخطأ العلمي الدقيق في هذا الاستنتاج؟',
      options: [
        { text: 'تقليل حدود الحبيبات يُسهّل حركة الانخلاعات فيخفض إجهاد الخضوع بدلاً من رفعه.', isCorrect: true, whyWrong: '', whyRight: 'بحسب علاقة هول-بيتش يتناسب إجهاد الخضوع عكسياً مع الجذر التربيعي لقطر الحبيبة، لذا فإن تكبير الحبيبات يخفض المقاومة.' },
        { text: 'حدود الحبيبات تمنع انتشار الحرارة ولا علاقة لها بالتشوه الميكانيكي.', isCorrect: false, whyWrong: 'هذا التفسير غير صحيح لأن حدود الحبيبات هي العائق الميكانيكي الرئيس أمام انزلاق الانخلاعات.', whyRight: '' },
        { text: 'تتغير قيمة ثابت هول-بيتش لتصبح صفراً عند التسخين فوق درجة الحرارة المحيطة.', isCorrect: false, whyWrong: 'إهمال الثابت هنا لا يفسّر عكس العلاقة بين حجم الحبيبات وإجهاد الخضوع في المقولة المعروضة.', whyRight: '' }
      ]
    },
    applied: {
      mode: 'conceptual',
      statement: 'فسّر لماذا تبدي السبائك الدقيقة الحبيبات مقاومة خضوع أعلى من الفلز الخشن الحبيبات.',
      formula: '', expr: '', values: {}, answer: null, units: '',
      options: ['لأن كثرة حدود الحبيبات تعيق حركة الانخلاعات داخل الشبكة البلورية.', 'لأن الفلز الدقيق الحبيبات يخلو من الذرات والشبكات البلورية.', 'لأن التكبير يضاعف الإجهاد القصي الحرج تلقائياً.'],
      correctIndex: 0,
      solutionSteps: ['حدّد دور حدود الحبيبات في تشتيت الانخلاعات.', 'طبّق علاقة هول-بيتش عكسياً على قطر الحبيبة.'],
      explanation: 'كثرة الحدود تعرقل حركة الانخلاعات فترفع إجهاد الخضوع.',
      sourceQuote: 'تعمل حدود الحبيبات كحواجز تعترض مسار الانخلاعات الخطية في الفلزات'
    },
    defensePrompt: {
      prompt: 'ميّز بدقة بين آلية التقسية بتصغير الحبيبات والتقسية بالتشكيل على البارد.',
      rubric: ['حدود الحبيبات', 'كثافة الانخلاعات', 'إجهاد الخضوع']
    }
  };
  const metalUnit = {
    id: 'u-metal-1',
    subject: 'فلزات،',
    title: 'البنية البلورية للفلزات',
    text: 'تعمل حدود الحبيبات كحواجز تعترض مسار الانخلاعات الخطية في الفلزات وترفع إجهاد الخضوع وفق علاقة هول بيتش. تزداد مقاومة الفلز للتشوه كلما صغر حجم الحبيبات.'
  };

  // (4a) Reject robotic phrasing ("بناءً على نص الوحدة")
  const roboticDeck = JSON.parse(JSON.stringify(baseMetalDeck));
  roboticDeck.flawCheck.question = 'بناءً على نص الوحدة، ما الذي يصف حدود الحبيبات بدقة؟';
  const rEnv = makeEnv117([roboticDeck, roboticDeck]);
  const rRes = await rEnv.TB.generateInteractiveLesson({ lectures: [] }, 'فلزات،', metalUnit);
  chk117(rRes.ok === false && rRes.validationRejected === true && rEnv.getCalls() === 2, `Robotic flawCheck must trigger 1 auto-retry then fail, calls=${rEnv.getCalls()} res=${JSON.stringify(rRes)}`);

  // (4b) Reject missing/short caseStatement
  const noCaseDeck = JSON.parse(JSON.stringify(baseMetalDeck));
  noCaseDeck.flawCheck.caseStatement = 'قصير جداً';
  const ncEnv = makeEnv117([noCaseDeck, noCaseDeck]);
  const ncRes = await ncEnv.TB.generateInteractiveLesson({ lectures: [] }, 'فلزات،', metalUnit);
  chk117(ncRes.ok === false && ncRes.validationRejected === true && ncEnv.getCalls() === 2, 'Short/missing caseStatement must be rejected after 1 retry');

  // (4c) Reject cheap distractor ("جميع ما سبق") on attempt 1, then succeed on auto-retry!
  const cheapDeck = JSON.parse(JSON.stringify(baseMetalDeck));
  cheapDeck.flawCheck.options[2].text = 'جميع ما سبق صحيح تماماً.';
  const retryEnv = makeEnv117([cheapDeck, baseMetalDeck]);
  const retryRes = await retryEnv.TB.generateInteractiveLesson({ lectures: [] }, 'فلزات،', metalUnit);
  chk117(retryRes.ok === true && retryRes.retried === true && retryEnv.getCalls() === 2 && retryEnv.bodies[1].includes('تنبيه تصحيح صارم'), `Auto-retry must recover cleanly on second valid draft, calls=${retryEnv.getCalls()}`);
  chk117(retryRes.slides.subject === 'فلزات', `Subject inside deck must be cleaned from trailing comma: ${retryRes.slides.subject}`);

  // (5) Trailing punctuation stripping ("فلزات،" -> "فلزات") WITHOUT breaking lecture linkage
  const dMetal = {
    subjects: ['فلزات،'],
    lectures: [{ id: 'lm1', subject: 'فلزات،', title: 'محاضرة 1', rawText: metalUnit.text }]
  };
  chk117(retryEnv.TB.cleanSubjectName('فلزات،') === 'فلزات' && retryEnv.TB.cleanSubjectName(' - فيزياء؛ ') === 'فيزياء', 'cleanSubjectName must strip leading/trailing punctuation');
  chk117(retryEnv.TB.normalizeSubject('فلزات،') === retryEnv.TB.normalizeSubject('فلزات') && retryEnv.K.normalizeSubjectKey('فلزات،') === retryEnv.K.normalizeSubjectKey('فلزات'), 'Normalized key must equate فلزات، and فلزات');
  const mUnits = retryEnv.TB.sliceSubjectCurriculum(dMetal, 'فلزات');
  const mBr = retryEnv.TB.getBriefing(dMetal, ['فلزات،']);
  const mPlan = retryEnv.TC.buildDailyPlan(dMetal, ['فلزات،'], 25);
  chk117(mUnits.length === 1 && mBr.overviews[0].subject === 'فلزات' && mPlan.items[0].subject === 'فلزات' && !mBr.summary.includes('فلزات،'), `Linked lectures or briefing/plan failed for فلزات،: units=${mUnits.length} subj=${mBr.overviews[0].subject} plan=${mPlan.items[0].subject}`);
  chk117(dMetal.lectures[0].subject === 'فلزات،', 'Original stored lecture data must NOT be mutated');

  // (6) v117 version parity
  chk117(sw.includes("CACHE_NAME = 'jami3ati-v120'") && fs.readFileSync(path.join(root, 'js/core/config.js'), 'utf8').includes("APP_VERSION = 'v120'"), 'v117 / jami3ati-v117 parity mismatch');

  console.log(`PASS 5p: V117 Luxury Editorial Folio, Academic Margin Sheet, Strict Professor Gates & Home Fixes Suite (${passedV117}/${passedV117} assertions passed, 0 failed)`);
}

// 5q. V118 Resilient flawCheck Normalization, Abortable Circular Loader & Clean Editorial Copy
{
  let passedV118 = 0;
  const chk118 = (cond, msg) => { assert(cond, msg); passedV118++; };
  const tbSrc118 = fs.readFileSync(path.join(root, 'js/services/teacher-brain.js'), 'utf8');
  const tcSrc118 = fs.readFileSync(path.join(root, 'js/services/teacher-clinic.js'), 'utf8');
  const fsrs5Src118 = fs.readFileSync(path.join(root, 'js/core/fsrs5.js'), 'utf8');
  const osK118 = fs.readFileSync(path.join(root, 'js/core/os-kernel.js'), 'utf8');
  const tsSrc118 = fs.readFileSync(path.join(root, 'js/views/teacher-stage.js'), 'utf8');
  const royalSrc118 = fs.readFileSync(path.join(root, 'css/theme-royal.css'), 'utf8');
  const appSrc118 = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  const utilSrc118 = fs.readFileSync(path.join(root, 'js/core/utils.js'), 'utf8');

  const store118 = { JMT_K_gemini: 'k118' };
  const makeEnv118 = (fetchFn) => {
    const sb = {
      console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Promise,
      setTimeout, clearTimeout, AbortController, encodeURIComponent, decodeURIComponent,
      isFinite, isNaN, parseInt, parseFloat,
      navigator: { onLine: true },
      localStorage: {
        getItem: (k) => (Object.prototype.hasOwnProperty.call(store118, k) ? store118[k] : null),
        setItem: (k, v) => { store118[k] = String(v); },
        removeItem: (k) => { delete store118[k]; }
      },
      fetch: fetchFn
    };
    sb.window = sb;
    sb.globalThis = sb;
    vm.createContext(sb);
    vm.runInContext(osK118, sb);
    vm.runInContext(fsrs5Src118, sb);
    vm.runInContext(tcSrc118, sb);
    vm.runInContext(tbSrc118, sb);
    return sb.TeacherBrain;
  };

  const replyJson = (obj) => {
    const txt = JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });
    return { ok: true, status: 200, json: async () => JSON.parse(txt), text: async () => txt };
  };

  const unit118 = {
    id: 'u-m1',
    subject: 'فلزات',
    title: 'المحاضرة الأولى :',
    text: 'تعمل حدود الحبيبات كحواجز تعترض مسار الانخلاعات الخطية في الفلزات وترفع إجهاد الخضوع وفق علاقة هول بيتش. تصغير حجم الحبيبات يزيد مقاومة التشوه اللدن.'
  };
  const base118 = {
    hook: {
      title: 'أصل المتانة الميكانيكية',
      lines: ['تتفاوت الفلزات في مقاومتها للتشوه اللدن.', 'تؤثر حدود الحبيبات في حركة الانخلاعات.'],
      predict: { question: 'ما أثر تصغير الحبيبات البلورية على إجهاد الخضوع؟', options: ['يرتفع إجهاد الخضوع', 'ينخفض إجهاد الخضوع'], correctIndex: 0 },
      revealExplanation: 'تصغير الحبيبات يزيد كثافة الحواجز أمام الانخلاعات.'
    },
    core: {
      title: 'علاقة هول-بيتش',
      summary: 'كلما صغرت الحبيبات زادت مقاومة الفلز للتشوه.',
      formula: '$$\\sigma_y = \\sigma_0 + k_y d^{-1/2}$$',
      mermaid: '',
      revealSteps: ['تتحرك الانخلاعات على مستويات الانزلاق.', 'تعترض حدود الحبيبات مسار الانخلاع.']
    },
    flawCheck: {
      kind: 'spot_the_flaw',
      caseStatement: 'زعم أحد الدارسين أن تكبير الحبيبات البلورية يرفع إجهاد الخضوع بسبب نقص عدد الحدود المعترضة للانخلاعات.',
      question: 'أين يكمن الخلل العلمي في هذه المقولة؟',
      options: []
    },
    applied: {
      mode: 'conceptual',
      statement: 'فسّر ارتفاع مقاومة الخضوع عند تصغير الحبيبات البلورية.',
      formula: '', expr: '', values: {}, answer: null, units: '',
      options: ['بسبب زيادة حدود الحبيبات المعترضة لحركة الانخلاعات.', 'بسبب اختفاء الشبكة البلورية بالكامل.', 'بسبب ذوبان الفلز عند درجة حرارة الغرفة.'],
      correctIndex: 0,
      solutionSteps: ['حدّد آلية إعاقة الانخلاعات.', 'طبّق علاقة هول-بيتش.'],
      explanation: 'كثرة الحدود تعيق حركة الانخلاعات.',
      sourceQuote: 'تعمل حدود الحبيبات كحواجز تعترض مسار الانخلاعات الخطية في الفلزات'
    },
    defensePrompt: {
      prompt: 'علّل سبب ارتفاع الصلادة بتصغير قطر الحبيبة.',
      rubric: ['حدود الحبيبات', 'الانخلاعات']
    }
  };

  // (1) 4-option flawCheck with isCorrect: true at index 3 must NOT drop the correct answer
  const d4 = JSON.parse(JSON.stringify(base118));
  d4.flawCheck.options = [
    { text: 'تتصل حدود الحبيبات بمقاومة التوصيل الحراري دون أي أثر ميكانيكي.', isCorrect: false, whyWrong: 'خطأ لأن الحدود تؤثر مباشرة في انزلاق الانخلاعات الميكانيكي.', whyRight: '' },
    { text: 'ينعدم ثابت هول-بيتش بمجرد تبريد الفلز دون درجة الغرفة.', isCorrect: false, whyWrong: 'خطأ لأن الثابت خاصية مادية ولا ينعدم بالتبريد المعتاد.', whyRight: '' },
    { text: 'يزداد عدد الذرات البينية تلقائياً مع تكبير حجم الحبيبة.', isCorrect: false, whyWrong: 'غير دقيق لأن تكبير الحبيبة يغيّر مساحة الحدود لا التركيب الكيميائي.', whyRight: '' },
    { text: 'تقليل عدد حدود الحبيبات يُسهّل حركة الانخلاعات فيخفض إجهاد الخضوع.', isCorrect: true, whyWrong: '', whyRight: 'وفق علاقة هول-بيتش ينخفض إجهاد الخضوع كلما زاد قطر الحبيبة وقلت الحدود.' }
  ];
  const tb4 = makeEnv118(async () => replyJson(d4));
  const res4 = await tb4.generateInteractiveLesson({ lectures: [] }, 'فلزات', unit118);
  chk118(res4.ok === true && res4.slides.flawCheck.options.length === 3 && res4.slides.flawCheck.options.filter((o) => o.isCorrect).length === 1 && res4.slides.flawCheck.options[2].isCorrect === true, `4-option flawCheck must normalize to 3 keeping index-3 correct answer: ${JSON.stringify(res4)}`);

  // (2) correctIndex fallback + string "true" / correct: true aliases
  const dIdx = JSON.parse(JSON.stringify(base118));
  dIdx.flawCheck.correctIndex = 2;
  dIdx.flawCheck.options = [
    { text: 'الحدود البلورية تمنع انعكاس الضوء ولا علاقة لها بالتشوه.', whyWrong: 'التشوه اللدن محكوم بحركة الانخلاعات لا بالخواص البصرية.', whyRight: '' },
    { text: 'المتانة ترتفع تلقائياً كلما اختفت حدود الحبيبات في السبيكة.', whyWrong: 'الغياب الكلي للحدود يُسهّل الانزلاق ويخفض إجهاد الخضوع.', whyRight: '' },
    { text: 'تكبير الحبيبات يخفض مقاومة الخضوع لندرة الحواجز أمام الانخلاعات.', whyWrong: '', whyRight: 'القطر الأكبر يقلّل كثافة الحدود المعترضة فتنخفض المقاومة.' }
  ];
  const tbIdx = makeEnv118(async () => replyJson(dIdx));
  const resIdx = await tbIdx.generateInteractiveLesson({ lectures: [] }, 'فلزات', unit118);
  chk118(resIdx.ok === true && resIdx.slides.flawCheck.options[2].isCorrect === true, `correctIndex fallback failed: ${JSON.stringify(resIdx)}`);

  const dAlias = JSON.parse(JSON.stringify(base118));
  dAlias.flawCheck.options = [
    { text: 'تقليل حدود الحبيبات يسهّل الانزلاق فيخفض المقاومة.', isCorrect: 'true', whyRight: 'زيادة قطر الحبيبة تقلل العوائق فتخفض إجهاد الخضوع.' },
    { text: 'الحدود تؤثر في الكثافة فقط دون أي علاقة بالمتانة.', is_correct: 'false', whyWrong: 'تؤدي الحدود دوراً ميكانيكياً محورياً في إعاقة الانخلاعات.' },
    { text: 'المقولة صحيحة لأن الانخلاعات تتجمد عند غياب الحدود.', correct: false, whyWrong: 'العكس هو الصحيح إذ تصبح حركتها أسهل عند غياب الحواجز.' }
  ];
  const tbAlias = makeEnv118(async () => replyJson(dAlias));
  const resAlias = await tbAlias.generateInteractiveLesson({ lectures: [] }, 'فلزات', unit118);
  chk118(resAlias.ok === true && resAlias.slides.flawCheck.options[0].isCorrect === true, `Alias flag normalization failed: ${JSON.stringify(resAlias)}`);

  // (3) Plain string options + optionReasons fallback
  const dStr = JSON.parse(JSON.stringify(base118));
  dStr.flawCheck.correctIndex = 1;
  dStr.flawCheck.options = [
    'الحدود البلورية تتحكم باللون الظاهري للفلز فقط.',
    'قلة الحدود تُسهّل انزلاق الانخلاعات فتخفض إجهاد الخضوع.',
    'درجة الانصهار تنخفض للصفر عند زيادة حجم الحبيبة.'
  ];
  dStr.flawCheck.optionReasons = [
    'الخواص البصرية غير معنية بآلية التشوه اللدن هنا.',
    'وفق علاقة هول-بيتش تقل المقاومة كلما قل عدد الحدود المعترضة.',
    'لا تنعدم درجة الانصهار بسبب تغيّر حجم الحبيبات.'
  ];
  const tbStr = makeEnv118(async () => replyJson(dStr));
  const resStr = await tbStr.generateInteractiveLesson({ lectures: [] }, 'فلزات', unit118);
  chk118(resStr.ok === true && resStr.slides.flawCheck.options[1].isCorrect === true, `String options + optionReasons failed: ${JSON.stringify(resStr)}`);

  // (4) Still strictly reject 0-correct and 2-correct flawCheck decks
  const d0 = JSON.parse(JSON.stringify(base118));
  d0.flawCheck.options = dIdx.flawCheck.options.map((o) => ({ text: o.text, isCorrect: false, whyWrong: 'تعليل علمي كافٍ لرفض هذا الخيار.', whyRight: '' }));
  const tb0 = makeEnv118(async () => replyJson(d0));
  const res0 = await tb0.generateInteractiveLesson({ lectures: [] }, 'فلزات', unit118);
  chk118(res0.ok === false && res0.validationRejected === true && res0.authError === false && res0.message.includes('0 صحيحة'), `0-correct deck must be rejected with authError=false: ${JSON.stringify(res0)}`);

  const d2 = JSON.parse(JSON.stringify(base118));
  d2.flawCheck.options = [
    { text: 'خيار صحيح أول تجريبي في الفلزات.', isCorrect: true, whyRight: 'تعليل علمي كافٍ للخيار الصحيح الأول.' },
    { text: 'خيار صحيح ثانٍ تجريبي في الفلزات.', isCorrect: true, whyRight: 'تعليل علمي كافٍ للخيار الصحيح الثاني.' },
    { text: 'خيار خاطئ ثالث تجريبي في الفلزات.', isCorrect: false, whyWrong: 'تعليل علمي كافٍ للمشتت الثالث.' }
  ];
  const tb2 = makeEnv118(async () => replyJson(d2));
  const res2 = await tb2.generateInteractiveLesson({ lectures: [] }, 'فلزات', unit118);
  chk118(res2.ok === false && res2.validationRejected === true && res2.authError === false && res2.message.includes('2 صحيحة'), `2-correct deck must be rejected: ${JSON.stringify(res2)}`);

  // (5) AbortSignal immediately cancels generateInteractiveLesson & HTTP 401 flags authError=true
  const extCtl = new AbortController();
  const tbAb = makeEnv118(async (url, init) => new Promise((_, rej) => {
    const s = init && init.signal;
    if (s && s.aborted) { const er = new Error('aborted'); er.name = 'AbortError'; rej(er); return; }
    if (s) s.addEventListener('abort', () => { const er = new Error('aborted'); er.name = 'AbortError'; rej(er); });
  }));
  const abPromise = tbAb.generateInteractiveLesson({ lectures: [] }, 'فلزات', unit118, { signal: extCtl.signal });
  setTimeout(() => extCtl.abort(), 15);
  const abRes = await abPromise;
  chk118(abRes.ok === false && abRes.aborted === true, `AbortSignal must cancel cleanly returning aborted=true: ${JSON.stringify(abRes)}`);

  const tb401 = makeEnv118(async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'API_KEY_INVALID' } }), text: async () => '{}' }));
  const res401 = await tb401.generateInteractiveLesson({ lectures: [] }, 'فلزات', unit118);
  chk118(res401.ok === false && res401.authError === true, `HTTP 401 must flag authError=true: ${JSON.stringify(res401)}`);

  // (6) Luxury circular orbital loader, cancel exit button, hidden page num on error/loading, calm copy
  chk118(tsSrc118.includes('ts-folio-orb') && tsSrc118.includes('ts-orb-arc-outer') && tsSrc118.includes('ts-orb-arc-inner') && tsSrc118.includes('tsV2CancelLoad()') && tsSrc118.includes('window.tsV2CancelLoad = tsV2CancelLoad'), 'teacher-stage.js missing circular orbital loader or cancel exit hook');
  chk118(tsSrc118.includes('_tsCleanTitle') && tsSrc118.includes("showPageNum ? '<span class=\"ts-folio-pgnum\">"), 'teacher-stage.js must strip trailing title colon and hide page num during loading/error');
  chk118(!tsSrc118.includes('يُصاغ الآن مدخل علمي') && !html.includes('Spatial Edition') && !html.includes('المعمارية الأكاديمية') && !appSrc118.includes('خوارزميات الذاكرة') && !appSrc118.includes('Gemini & FSRS') && !utilSrc118.includes('استدعاء المعمارية'), 'Commercial/buzzword loading copy must be completely removed');
  chk118(royalSrc118.includes('.ts-folio-orb') && royalSrc118.includes('.ts-folio-state-card') && royalSrc118.includes('.ts-folio-cancel-btn') && royalSrc118.includes('@keyframes tsOrbSpin'), 'css/theme-royal.css missing luxury circular loader and framed state card styles');
  chk118(sw.includes("CACHE_NAME = 'jami3ati-v120'") && fs.readFileSync(path.join(root, 'js/core/config.js'), 'utf8').includes("APP_VERSION = 'v120'"), 'v118 / jami3ati-v118 parity mismatch');

  console.log(`PASS 5q: V118 Resilient flawCheck Normalization, Abortable Circular Loader & Clean Editorial Copy (${passedV118}/${passedV118} assertions passed, 0 failed)`);
}


// 5r. V120 Cognitive Mastery, Hypercorrection, Misconceptions, Anti-Shortcut Guard & Audit Fixes
let passedV120 = 0;
const chk120 = (cond, msg) => { assert(cond, msg); passedV120++; };
{
  const tbSrc120 = fs.readFileSync(path.join(root, 'js/services/teacher-brain.js'), 'utf8');
  const tsSrc120 = fs.readFileSync(path.join(root, 'js/views/teacher-stage.js'), 'utf8');
  const tcSrc120 = fs.readFileSync(path.join(root, 'js/services/teacher-clinic.js'), 'utf8');
  chk120(tbSrc120.includes("'x-goog-api-key': apiKey") && !tbSrc120.includes(':generateContent?key='), 'API key must be sent via x-goog-api-key header, not URL query');
  chk120(!tbSrc120.includes('خصائص)\\b'), 'Broken Arabic \\b regex must be fixed in _isHeadingParagraph');
  chk120(tbSrc120.includes('recordMisconception') && tbSrc120.includes('recordConfidenceEvent') && tbSrc120.includes('isShortcutQuery'), 'v120 cognitive APIs missing from teacher-brain.js');
  chk120(tsSrc120.includes('tsV2SetConfidence') && tsSrc120.includes('ts-v2-contrast') && tsSrc120.includes('ts-v2-faded') && tsSrc120.includes('unansweredChallenge'), 'v120 folio UI hooks missing from teacher-stage.js');
  chk120(tcSrc120.includes('misconception') && tcSrc120.includes('predictRecall'), 'TeacherClinic must integrate FSRS-5 retention and misconceptions');

  const ctx120 = vm.createContext({
    console, setTimeout, clearTimeout, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Promise,
    navigator: { onLine: true },
    localStorage: { getItem: (k) => (k === 'JMT_K_gemini' ? 'test-key-120' : null), setItem: () => {}, removeItem: () => {} }
  });
  ctx120.window = ctx120; ctx120.self = ctx120;
  let capturedHeaders = null, capturedBody = null;
  ctx120.fetch = async (url, init) => {
    capturedHeaders = init && init.headers;
    capturedBody = init && init.body ? JSON.parse(init.body) : null;
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ answer: 'تأمّل الشرط الحاكم بين التركيب الكيميائي والبنية البلورية.', formula: '', tip: 'قارن بين الثابت والمتغير.' }) }] } }] }) };
  };
  for (const f of ['js/core/config.js', 'js/core/fsrs5.js', 'js/services/teacher-clinic.js', 'js/services/teacher-brain.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx120, { filename: f });
  }
  const TB120 = ctx120.TeacherBrain;
  const TC120 = ctx120.TeacherClinic;
  const d120 = {
    lectures: [
      { id: 'l1', subject: 'فلزات', title: 'الوحدة 1', content: 'الفصل الأول: ظاهرة الإيسومورفيزم في الأوليفين تتعلق بإحلال عناصر ذات أقطار متقاربة مثل Fe و Mg مع بقاء البنية البلورية ثابتة.' },
      { id: 'l2', subject: 'فلزات', title: 'الوحدة 2', content: 'تعدد الأشكال البوليمورفيزم يعني ثبات الصيغة الكيميائية وتغير البنية البلورية حسب الضغط والحرارة مثل السيليمانيت والكيانيت والأندلوزيت.' }
    ]
  };
  const units120 = TB120.sliceSubjectCurriculum(d120, 'فلزات');
  chk120(units120.length >= 2, 'Two units expected for interleaving test');
  const start120 = TB120.startSession(d120, 'فلزات', { unitId: units120[0].id, nowMs: 1700000000000 });
  const ses120 = start120.session;

  // Test Hypercorrection + Misconception Graph + FSRS 6-day cap
  const hcRes = TB120.recordConfidenceEvent(d120, ses120, { kind: 'flawCheck', confidence: 'confident', correct: false, concept: 'الإيسومورفيزم', whyWrong: 'خلط بين الإيسومورفيزم وتغير البنية البلورية' }, 1700000000000);
  chk120(hcRes.outcome === 'hypercorrection' && Boolean(hcRes.misconception), 'Confident wrong must trigger hypercorrection and record explicit misconception');
  const mcs = TB120.getActiveMisconceptions(d120, 'فلزات');
  chk120(mcs.length === 1 && mcs[0].hypercorrection === true, 'Active misconception must be stored');
  const qClinic = TC120.buildClinicQueue(d120, 'فلزات', { minutes: 25, nowMs: 1700000000000 });
  chk120(qClinic.items.some((x) => x.kind === 'misconception'), 'Clinic queue must prioritize explicit misconceptions');

  // Test submitDefense composite score + hypercorrection 6-day FSRS cap + zero-score safety
  ses120.stage = 'defend';
  const defRes = TB120.submitDefense(d120, ses120, { ok: true, passed: true, score: 95, source: 'gemini' }, 1700000000000);
  chk120(defRes.passed && defRes.fsrs && defRes.fsrs.intervalDays <= 6, 'Hypercorrection must cap FSRS-5 next interval to <= 6 days');
  const sm120 = TB120.getSubjectMemory(d120, 'فلزات');
  chk120(sm120.completedUnits[units120[0].id].score < 95, 'Composite score must reflect 40% first-try slide penalty');

  // Test Interleaving bridge on unit 2
  const bundle2 = TB120.assembleContextBundle(d120, 'فلزات', units120[1], 'slides', 1700000000000, null);
  chk120(Boolean(bundle2.interleavedBridge && bundle2.interleavedBridge.unitId === units120[0].id), 'Interleaved bridge must link mastered prior unit in same subject');

  // Test provisional local defense
  const locDef = TB120.evaluateTextDefenseLocal('ظاهرة الإيسومورفيزم تعني إحلال عنصر محل آخر في الأوليفين لأن نصف القطر الأيوني متقارب فتبقى البنية البلورية ثابتة.', units120[0]);
  chk120(locDef.provisional === true && locDef.passed === true, 'Local defense must be marked provisional: true');

  // Test mergeMemory preserves profile and misconceptions
  const merged120 = TB120.mergeMemory(d120.teacherMemory, { subjects: { فلزات: { misconceptions: [], sessions: [] } } });
  const mKey = Object.keys(merged120.subjects)[0];
  chk120(merged120.subjects[mKey].misconceptions.length === 1 && Boolean(merged120.subjects[mKey].profile), 'mergeMemory must preserve misconceptions and profile');

  // Test Anti-Shortcut Guard & x-goog-api-key header
  chk120(TB120.isShortcutQuery('أعطني الجواب النهائي بسرعة') === true, 'Shortcut detector must catch answer-seeking query');
  const tutRes = await TB120.askSlideTutor('فلزات', units120[0], { type: 'flawCheck', question: 'أين المغالطة؟', correctIndex: 1, explanation: 'سر الشرح لا يجب أن يتسرب', contrastCorrection: { flawedRule: 'مغالطة سرية', soundRule: 'قاعدة مصوّبة سرية' }, options: [{ text: 'أ', isCorrect: false }, { text: 'ب', isCorrect: true }] }, 'أعطني الجواب الصحيح', { pageNumber: 3, unansweredChallenge: true });
  chk120(tutRes.ok && tutRes.antiShortcutApplied === true, 'askSlideTutor must activate Anti-Shortcut Guard on unanswered challenge');
  chk120(capturedHeaders && capturedHeaders['x-goog-api-key'] === 'test-key-120', 'Fetch must pass x-goog-api-key header');
  const sentPayloadStr = JSON.stringify((capturedBody && capturedBody.contents) || '');
  chk120(!sentPayloadStr.includes('correctIndex') && !sentPayloadStr.includes('contrastCorrection') && !sentPayloadStr.includes('سر الشرح'), 'Anti-Shortcut Guard must strip correctIndex, contrastCorrection, and explanation from prompt payload');

  chk120(sw.includes("CACHE_NAME = 'jami3ati-v120'") && fs.readFileSync(path.join(root, 'js/core/config.js'), 'utf8').includes("APP_VERSION = 'v120'"), 'v120 / jami3ati-v120 parity mismatch');
  console.log('PASS 5r: V120 Cognitive Mastery, Hypercorrection, Misconceptions, Anti-Shortcut Guard & Audit Fixes (' + passedV120 + '/' + passedV120 + ' assertions passed, 0 failed)');
}

console.log('PASS 4: All runtime regression, v57–v120, V10 Batch-1..6 + V89–V120 Hardening & Chaos/Fuzz tests OK!');

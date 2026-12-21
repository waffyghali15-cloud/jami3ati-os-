/* ============================================================================
   محرك الصوت: النطق العربي (TTS)، الإملاء الصوتي (STT)، ووضع الصوت الحي
============================================================================ */
var VOICE_AUTO_SPEAK = (function () {
  try { return localStorage.getItem(JMT_KEYS.voiceReply) === '1'; } catch (e) { return false; }
})();

var _audioCtx = null;
var _ttsToken = 0;
var recognition = null;
var isListening = false;

function getAudioCtx() {
  try {
    if (!_audioCtx) _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (_audioCtx.state === 'suspended') _audioCtx.resume();
  } catch (e) {}
  return _audioCtx;
}

function playBeep(f, d, t0, v) {
  var c = getAudioCtx();
  if (!c) return;
  var o = c.createOscillator(), g = c.createGain();
  o.type = 'sine';
  o.frequency.value = f;
  o.connect(g);
  g.connect(c.destination);
  var s = c.currentTime + (t0 || 0);
  g.gain.setValueAtTime(0, s);
  g.gain.linearRampToValueAtTime(v || 0.4, s + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, s + d);
  o.start(s);
  o.stop(s + d + 0.05);
}

function playChime() { playBeep(880, 0.25, 0); playBeep(1175, 0.25, 0.28); playBeep(1568, 0.5, 0.56); }
function playAlarmTone() { for (var i = 0; i < 3; i++) playBeep(1000, 0.16, i * 0.28, 0.55); }

document.addEventListener('click', function () { getAudioCtx(); }, { once: true });

var _cachedVoices = [];
function _refreshBrowserVoices() {
  try {
    if (window.speechSynthesis && window.speechSynthesis.getVoices) {
      _cachedVoices = window.speechSynthesis.getVoices() || [];
    }
  } catch (e) {}
}
if (typeof window !== 'undefined' && window.speechSynthesis) {
  _refreshBrowserVoices();
  if (typeof window.speechSynthesis.addEventListener === 'function') {
    window.speechSynthesis.addEventListener('voiceschanged', _refreshBrowserVoices);
  }
}

function _speakBrowserFallback(text, tk, cb, rate) {
  if (!window.speechSynthesis || tk !== _ttsToken) { if (cb && tk === _ttsToken) cb(); return; }
  window.speechSynthesis.cancel();
  var clean = String(text || '').replace(/```[\s\S]*?```/g, ' مثال برمجي. ').replace(/[#*_`>]/g, ' ').replace(/\s+/g, ' ').slice(0, 1500);
  var parts = clean.match(/[^.!?؟۔\n]+[.!?؟۔]?/g) || [clean];
  var vs = (_cachedVoices && _cachedVoices.length) ? _cachedVoices : (window.speechSynthesis.getVoices() || []);
  var v = vs.filter(function (x) { return /^ar/i.test(x.lang); })[0];
  var i = 0;

  function next() {
    if (tk !== _ttsToken) return;
    if (i >= parts.length) { if (cb) cb(); return; }
    var p = parts[i++].trim();
    if (!p) return next();
    var u = new SpeechSynthesisUtterance(p);
    u.lang = v ? v.lang : 'ar-SA';
    if (v) u.voice = v;
    u.rate = rate || 1.02;
    u.onend = next;
    u.onerror = next;
    window.speechSynthesis.speak(u);
  }
  next();
}

function speakText(text, cb, opt) {
  opt = opt || {};
  stopSpeaking();
  var tk = _ttsToken;
  var rate = opt.rate || 1.02;

  if (!opt.forceBrowser && typeof GeminiTTS !== 'undefined' && (GeminiTTS.isActive() || opt.forceGemini)) {
    var started = GeminiTTS.speak(
      text,
      opt,
      function () { if (tk === _ttsToken && cb) cb(); },
      function () {
        if (tk !== _ttsToken) return;
        _speakBrowserFallback(text, tk, cb, rate);
      }
    );
    if (started) return;
  }
  _speakBrowserFallback(text, tk, cb, rate);
}

function stopSpeaking() {
  _ttsToken++;
  if (typeof GeminiTTS !== 'undefined' && GeminiTTS.stop) GeminiTTS.stop();
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

function toggleVoiceInput(targetInputId, onDone) {
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('الإدخال الصوتي غير مدعوم على هذا الجهاز'); return; }
  if (isListening && recognition) { recognition.stop(); return; }
  recognition = new SR();
  recognition.lang = 'ar-SA';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  isListening = true;
  if ($('ai-fab')) $('ai-fab').classList.add('listening');
  toast('🎤 تكلّم الآن…');
  recognition.onresult = function (ev) {
    var transcript = ev.results[0][0].transcript;
    var inp = $(targetInputId);
    if (inp) inp.value = (inp.value ? inp.value + ' ' : '') + transcript;
    if (onDone) onDone(transcript);
  };
  recognition.onerror = function () { toast('تعذّر التقاط الصوت'); };
  recognition.onend = function () {
    isListening = false;
    if ($('ai-fab')) $('ai-fab').classList.remove('listening');
  };
  recognition.start();
}

/* --- وضع المحادثة الصوتية الحية (Live Voice Mode) --- */
var VM = { on: 0, rec: null, stream: null, ac: null, an: null, buf: null, raf: 0, txt: '', st: 'idle', silT: 0, lv: 0, mute: 0, sil: 1300, sp: 0, col: '#d97757' };
window.VM_ON = 0;

function vmSt(s) {
  VM.st = s;
  var e = $('vm-st');
  if (!e) return;
  e.textContent = {
    listen: '🎙️ أسمعك… تكلّم وسأرسل عند صمتك',
    think: '⚙️ أفكّر…',
    speak: '🔊 أتكلّم… (اضغط قاطع للمقاطعة)',
    mute: '⏸ الميكروفون مكتوم',
    idle: ''
  }[s] || '';
  var p = $('vm');
  if (p) p.className = 'vm-' + s;
}

function vmTx(t, fin) {
  var e = $('vm-tx');
  if (e) { e.textContent = t || ''; e.className = fin ? 'fin' : ''; }
}

function vmArm() { clearTimeout(VM.silT); VM.silT = setTimeout(vmSend, VM.sil); }

function vmMic() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.resolve();
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (s) {
    VM.stream = s;
    VM.ac = new (window.AudioContext || window.webkitAudioContext)();
    var src = VM.ac.createMediaStreamSource(s);
    VM.an = VM.ac.createAnalyser();
    VM.an.fftSize = 256;
    VM.an.smoothingTimeConstant = 0.75;
    src.connect(VM.an);
    VM.buf = new Uint8Array(VM.an.frequencyBinCount);
  }).catch(function () { VM.an = null; });
}

function vmKillMic() {
  try { VM.stream && VM.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
  try { VM.ac && VM.ac.close(); } catch (e) {}
  VM.stream = VM.ac = VM.an = null;
}

function vmListen() {
  if (!VM.on || VM.mute) return;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('جهازك لا يدعم التعرف على الصوت'); vmStop(); return; }
  try { VM.rec && VM.rec.abort(); } catch (e) {}
  var r = new SR();
  VM.rec = r;
  r.lang = 'ar-SA';
  r.continuous = true;
  r.interimResults = true;
  VM.txt = '';
  vmTx('');
  vmSt('listen');
  r.onresult = function (ev) {
    var parts = [];
    for (var i = 0; i < ev.results.length; i++) {
      var chunk = String(ev.results[i][0].transcript || '').trim();
      if (!chunk) continue;
      if (parts.length && chunk.indexOf(parts[parts.length - 1]) === 0) parts[parts.length - 1] = chunk;
      else if (parts[parts.length - 1] !== chunk) parts.push(chunk);
    }
    VM.txt = parts.join(' ').trim();
    vmTx(VM.txt);
    vmArm();
  };
  r.onspeechstart = function () { VM.sp = 1; };
  r.onspeechend = function () { VM.sp = 0; };
  r.onerror = function (e) {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { toast('اسمح للتطبيق باستخدام الميكروفون'); vmStop(); }
    else if (e.error === 'audio-capture' && VM.stream) vmKillMic();
  };
  r.onend = function () {
    if (!VM.on || VM.st !== 'listen') return;
    if (VM.txt) vmSend();
    else setTimeout(vmListen, 250);
  };
  try { r.start(); } catch (e) { setTimeout(vmListen, 400); }
}

function vmSend() {
  clearTimeout(VM.silT);
  var q = (VM.txt || '').trim();
  try { VM.rec && VM.rec.abort(); } catch (e) {}
  if (!q || !window.CH) { if (VM.on) vmListen(); return; }
  VM.txt = '';
  vmTx(q, 1);
  vmSt('think');
  var t0 = Date.now(), n0 = CH.messages.length;
  chSend(q).then(function () {
    var ms = Date.now() - t0, m = CH && CH.messages[CH.messages.length - 1], c = $('vm-lat');
    if (c) c.textContent = '⚡ ' + ms + 'ms · ' + ((window.JMT_LAST && window.JMT_LAST.m) || 'AI').split('/').pop();
    if (!VM.on) return;
    if (m && m.role === 'assistant' && CH.messages.length > n0) {
      vmTx(m.content.replace(/[#*_`]/g, '').slice(0, 220));
      vmSt('speak');
      speakText(m.content.indexOf('❌') === 0 ? 'حدث خطأ، حاول مرة أخرى' : m.content, function () {
        if (VM.on && VM.st === 'speak') vmListen();
      });
    } else vmListen();
  });
}

function vmDraw() {
  if (!VM.on) return;
  VM.raf = requestAnimationFrame(vmDraw);
  var cv = $('vm-cv');
  if (!cv) return;
  var x = cv.getContext('2d'), W = cv.width, H = cv.height, N = 40, bw = W / N, lv = 0, d = null, t = Date.now() / 1000;
  x.clearRect(0, 0, W, H);
  if (VM.an && VM.st === 'listen' && !VM.mute) {
    VM.an.getByteFrequencyData(VM.buf);
    d = VM.buf;
    var s = 0;
    for (var i = 0; i < d.length; i++) s += d[i];
    lv = s / d.length / 255;
  } else if (VM.st === 'listen' && !VM.mute && VM.sp) lv = 0.25 + 0.2 * Math.random();
  VM.lv = VM.lv * 0.8 + lv * 0.2;
  if (VM.st === 'listen' && VM.txt && VM.lv > 0.12) vmArm();
  x.fillStyle = VM.col;
  for (var j = 0; j < N; j++) {
    var a;
    if (d) a = d[Math.floor(j * d.length * 0.55 / N)] / 255;
    else if (VM.st === 'speak') a = 0.2 + 0.6 * Math.abs(Math.sin(t * 5 + j * 0.6) * Math.sin(t * 2.3 + j * 0.21));
    else if (VM.st === 'think') a = 0.14 + 0.12 * Math.sin(t * 4 - j * 0.4);
    else a = 0.05 + VM.lv * 0.8 * Math.abs(Math.sin(j + t));
    var h = Math.max(5, a * H * 0.92);
    x.globalAlpha = 0.3 + Math.min(1, a) * 0.7;
    x.fillRect(j * bw + bw * 0.2, (H - h) / 2, bw * 0.6, h);
  }
  x.globalAlpha = 1;
}

function vmOpen() {
  if (!window.CH) { toast('افتح محادثة أولاً'); return; }
  if (VM.on) return;
  VM.on = 1;
  window.VM_ON = 1;
  VM.mute = 0;
  VM._vs = VOICE_AUTO_SPEAK;
  VOICE_AUTO_SPEAK = false;
  VM.col = (getComputedStyle(document.body).getPropertyValue('--b') || '').trim() || '#c6613f';

  var p = document.createElement('div');
  p.id = 'vm';
  p.innerHTML =
    '<div class="vm-top">' +
      '<button type="button" class="x-btn danger" onclick="vmStop()">✕ إنهاء</button>' +
      '<b>وضع الصوت الحي' + ((typeof GeminiTTS !== 'undefined' && GeminiTTS.isActive()) ? ' · ✨ Gemini' : '') + '</b>' +
      '<span class="chip" id="vm-lat">⚡ —</span>' +
    '</div>' +
    '<div class="vm-mid"><div id="vm-st"></div><canvas id="vm-cv" width="640" height="240"></canvas><div id="vm-tx"></div></div>' +
    '<div class="row">' +
      '<button type="button" class="btn g" id="vm-mb" onclick="vmMute()">🎙️ كتم</button>' +
      '<button type="button" class="btn g" onclick="vmInt()">⏭ قاطع</button>' +
      '<button type="button" class="btn" onclick="vmSend()">إرسال الآن</button>' +
    '</div>';
  ($('app-shell') || document.body).appendChild(p);
  vmSt('idle');
  getAudioCtx();
  vmMic().then(function () { vmDraw(); vmListen(); });
}

function vmStop() {
  VM.on = 0;
  window.VM_ON = 0;
  clearTimeout(VM.silT);
  cancelAnimationFrame(VM.raf);
  try { VM.rec && VM.rec.abort(); } catch (e) {}
  vmKillMic();
  stopSpeaking();
  VOICE_AUTO_SPEAK = VM._vs || localStorage.getItem(JMT_KEYS.voiceReply) === '1';
  var p = $('vm');
  if (p) p.remove();
  VM.st = 'idle';
}

function vmMute() {
  VM.mute = VM.mute ? 0 : 1;
  var b = $('vm-mb');
  if (b) b.textContent = VM.mute ? '🔇 تشغيل' : '🎙️ كتم';
  if (VM.mute) { try { VM.rec && VM.rec.abort(); } catch (e) {} vmSt('mute'); }
  else vmListen();
}

function vmInt() {
  stopSpeaking();
  if (VM.on && !VM.mute) vmListen();
}

function toggleVLoop() {
  if (VM.on) vmStop();
  else vmOpen();
}

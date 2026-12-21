import { $ } from '../core/utils.js';
import { toast } from '../ui/components.js';

let recognition = null;
let isListening = false;

export function speakText(text) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const clean = String(text || '').replace(/[#*_`]/g, ' ').slice(0, 1200);
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = 'ar-SA';
  u.rate = 1.05;
  window.speechSynthesis.speak(u);
}

export function stopSpeaking() {
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

export function toggleVoiceInput(targetInputId, onDone) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('الإدخال الصوتي غير مدعوم على هذا الجهاز'); return; }
  if (isListening && recognition) { recognition.stop(); return; }
  recognition = new SR();
  recognition.lang = 'ar-SA';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  isListening = true;
  if ($('ai-fab')) $('ai-fab').classList.add('listening');
  toast('🎤 تكلّم الآن…');
  recognition.onresult = (ev) => {
    const transcript = ev.results[0][0].transcript;
    const inp = $(targetInputId);
    if (inp) inp.value = (inp.value ? `${inp.value} ` : '') + transcript;
    if (onDone) onDone(transcript);
  };
  recognition.onerror = () => toast('تعذّر التقاط الصوت');
  recognition.onend = () => {
    isListening = false;
    if ($('ai-fab')) $('ai-fab').classList.remove('listening');
  };
  recognition.start();
}

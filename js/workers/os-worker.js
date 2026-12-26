/* ============================================================================
   جامعتي OS — الـ Web Worker المعزول (V10 Batch 1 — Production-Locked)
   - صفر DOM، صفر Canvas، صفر localStorage
   - يملك قاعدة IndexedDB مستقلة: jami3ati_rag_db (معزولة بـ userId وbookId)
   - قابل للاستيراد مباشرة في Node.js عبر require() لاختبار المنطق النقي
   ============================================================================ */
(function (root, factory) {
  var pure = factory();
  root.JMT = root.JMT || {};
  root.JMT.OSWorkerPure = pure;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = pure;
  }
  /* تشغيل مستمع رسائل الـ Worker فقط داخل بيئة Web Worker الفعلية */
  var inWorker = typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && (self instanceof WorkerGlobalScope);
  if (inWorker) {
    pure.attachWorkerRuntime(self);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var APP_PROTOCOL_VERSION = 1;
  var RAG_DB_NAME = 'jami3ati_rag_db';
  var RAG_DB_VERSION = 1;
  var STORE_CHUNKS = 'chunks';
  var STORE_ALIASES = 'aliases';
  var STORE_DAG = 'dag';
  var MAX_BATCH_PAGES = 5;
  var OCR_MIN_MEANINGFUL_CHARS = 40;
  var DEFAULT_OVERLAP_RATIO = 0.15;
  var MAX_PREREQ_DEPTH = 2;

  /* ---------------- تطبيع العربية + كشف الأسطر المقلوبة + استخلاص الصيغ ---------------- */
  var _AR_DIAC_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u0640\uFEFF]/g;
  var _AR_WORD_RE = /[\u0600-\u06FF]+/g;
  var _AR_PRESENT_RE = /[\uFB50-\uFEFC]/g;
  var _SUB_MAP = { '₀':'0','₁':'1','₂':'2','₃':'3','₄':'4','₅':'5','₆':'6','₇':'7','₈':'8','₉':'9','₊':'+','₋':'-' };
  var _SUP_MAP = { '⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁺':'+','⁻':'-' };

  function detectReversedArabicLine(line) {
    var s = String(line || '').trim();
    if (!s || s.length < 10) return false;
    var words = s.split(/\s+/).filter(function (w) { return _AR_WORD_RE.test(w); });
    if (words.length < 3) return false;
    /* مؤشر بسيط: ظهور "ال" في نهاية الكلمة أو حروف منفصلة معكوسة مثل "ةيبرعلا" */
    var reversedHints = 0;
    for (var i = 0; i < words.length; i++) {
      var w = words[i].replace(_AR_DIAC_RE, '');
      if (w.length >= 4 && /لا$/.test(w) && !/^ا/.test(w)) reversedHints++;
      if (w.length >= 4 && /^ة/.test(w)) reversedHints++;
    }
    return reversedHints >= 2 || (words.length >= 3 && reversedHints / words.length >= 0.45);
  }

  function normalizeArabic(text) {
    var s = String(text == null ? '' : text);
    if (typeof s.normalize === 'function') s = s.normalize('NFKC');
    /* تفكيك أي أشكال عرض متبقية وإزالة التشكيل والتطويل */
    s = s.replace(_AR_PRESENT_RE, function (ch) {
      return typeof ch.normalize === 'function' ? ch.normalize('NFKC') : ch;
    });
    s = s.replace(_AR_DIAC_RE, '');
    s = s
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .toLowerCase();
    /* إصلاح الأسطر المقلوبة بصرياً فقط إن رُصدت بوضوح */
    if (s.indexOf('\n') >= 0) {
      s = s.split('\n').map(function (ln) {
        return detectReversedArabicLine(ln) ? ln.split('').reverse().join('') : ln;
      }).join('\n');
    } else if (detectReversedArabicLine(s)) {
      s = s.split('').reverse().join('');
    }
    return s.replace(/\s+/g, ' ').trim();
  }

  function extractFormulaTokens(text) {
    var src = String(text == null ? '' : text);
    var out = [];
    var seen = {};
    function pushTok(raw) {
      var t = String(raw || '')
        .replace(/[₀-₉₊₋]/g, function (c) { return '_' + (_SUB_MAP[c] || c); })
        .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/g, function (c) { return '^' + (_SUP_MAP[c] || c); })
        .replace(/\\(?:mathrm|text|mathbf|ce)\b/g, '')
        .replace(/[\{\}\$\s]/g, '');
      if (t.length >= 2 && !seen[t]) {
        seen[t] = 1;
        out.push(t);
      }
    }
    var m;
    var dispRe = /\$\$([\s\S]+?)\$\$/g;
    while ((m = dispRe.exec(src)) !== null) pushTok(m[1]);
    var chemRe = /\b(?:[A-Z][a-z]?(?:[₀-₉0-9_]+)?(?:\([A-Za-z0-9_₀-₉]+\)(?:[₀-₉0-9_]+)?)*)(?:[⁺⁻⁰-⁹\^+-]+)?\b/g;
    while ((m = chemRe.exec(src)) !== null) {
      if (/[0-9₀-₉⁰-⁹_\^]/.test(m[0])) pushTok(m[0]);
    }
    return out;
  }

  function tokenizeForSearch(text) {
    var normTxt = normalizeArabic(text);
    var baseTokens = normTxt.replace(/[^\u0600-\u06FFa-z0-9_\^+\-=]+/gi, ' ').split(/\s+/).filter(Boolean);
    /* إزالة "ال" التعريف لإضافة جذر مرن يطابق "الازوريت" و"ازوريت" معاً */
    var expanded = [];
    for (var i = 0; i < baseTokens.length; i++) {
      var tok = baseTokens[i];
      expanded.push(tok);
      if (tok.length > 4 && tok.indexOf('ال') === 0) {
        expanded.push(tok.slice(2));
      }
    }
    var fToks = extractFormulaTokens(text);
    for (var j = 0; j < fToks.length; j++) expanded.push(fToks[j].toLowerCase());
    return expanded;
  }

  function _stripArticle(tok) {
    return (tok && tok.length > 4 && tok.indexOf('ال') === 0) ? tok.slice(2) : tok;
  }

  /* ---------------- كاشف الصفحات التي تحتاج OCR ---------------- */
  function detectNeedsOcr(pageText) {
    var s = String(pageText == null ? '' : pageText)
      .replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '')
      .replace(_AR_DIAC_RE, '')
      .replace(/[^\u0600-\u06FFA-Za-z0-9]/g, '');
    return s.length < OCR_MIN_MEANINGFUL_CHARS;
  }

  /* ---------------- التقطيع الواعي بالبنية (حماية $$...$$ وجداول Markdown + تداخل ~15%) ---------------- */
  function _splitAtomicBlocks(text) {
    var src = String(text || '').replace(/\r\n/g, '\n');
    var blocks = [];
    var placeholders = [];
    function stash(b) {
      var id = '\uE010B' + placeholders.length + '\uE011';
      placeholders.push(b);
      return '\n\n' + id + '\n\n';
    }
    /* حماية كتل LaTeX متعددة الأسطر $$...$$ */
    src = src.replace(/\$\$[\s\S]*?\$\$/g, stash);
    /* حماية جداول Markdown المتكاملة (رأسا + فاصل + صفوف) */
    src = src.replace(/(?:^|\n)((?:\|[^\n]*\|\s*\n)+\|[\s:\-|]+\|\s*(?:\n\|[^\n]*\|)*)/g, function (_, tbl) {
      return stash(tbl.trim());
    });
    var rawParts = src.split(/\n{2,}/);
    for (var i = 0; i < rawParts.length; i++) {
      var p = rawParts[i].trim();
      if (!p) continue;
      var pm = /^\uE010B(\d+)\uE011$/.exec(p);
      if (pm) {
        blocks.push({ text: placeholders[+pm[1]], atomic: true });
      } else {
        /* استعادة أي رمز مخبّأ داخل فقرة */
        var restored = p.replace(/\uE010B(\d+)\uE011/g, function (_, idx) { return placeholders[+idx]; });
        var isHeading = /^(?:#{1,4}\s+|(?:الوحدة|الفصل|الدرس|المبحث|Unit|Chapter)\b)/i.test(restored);
        blocks.push({ text: restored, atomic: isHeading });
      }
    }
    return blocks;
  }

  function chunkPagesStreaming(pages, opts) {
    opts = opts || {};
    var arr = Array.isArray(pages) ? pages : [];
    var maxChars = Math.max(250, Number(opts.maxChars) || 1200);
    var overlapRatio = typeof opts.overlapRatio === 'number' ? opts.overlapRatio : DEFAULT_OVERLAP_RATIO;
    var overlapChars = Math.round(maxChars * Math.max(0, Math.min(0.35, overlapRatio)));
    var userId = String(opts.userId || '');
    var bookId = String(opts.bookId || '');
    var chunks = [];
    var ocrPages = [];

    for (var pi = 0; pi < arr.length; pi++) {
      var pg = arr[pi] || {};
      var pageNum = Number(pg.n != null ? pg.n : (pg.page != null ? pg.page : pi + 1));
      var rawText = String(pg.text || '');
      var needsOCR = detectNeedsOcr(rawText);
      if (needsOCR) ocrPages.push(pageNum);

      var blocks = _splitAtomicBlocks(rawText);
      if (!blocks.length) {
        chunks.push({
          chunkId: 'p' + pageNum + '_c0',
          userId: userId,
          bookId: bookId,
          pageStart: pageNum,
          pageEnd: pageNum,
          text: rawText.trim(),
          normText: normalizeArabic(rawText),
          formulaTokens: extractFormulaTokens(rawText),
          needsOCR: needsOCR
        });
        continue;
      }

      var curBlocks = [];
      var curLen = 0;
      var ci = 0;

      function flushChunk(carryOverlap) {
        if (!curBlocks.length) return;
        var text = curBlocks.map(function (b) { return b.text; }).join('\n\n').trim();
        if (!text) return;
        chunks.push({
          chunkId: 'p' + pageNum + '_c' + (ci++),
          userId: userId,
          bookId: bookId,
          pageStart: pageNum,
          pageEnd: pageNum,
          text: text,
          normText: normalizeArabic(text),
          formulaTokens: extractFormulaTokens(text),
          needsOCR: needsOCR
        });
        if (carryOverlap && overlapChars > 0) {
          var tail = curBlocks[curBlocks.length - 1];
          /* عدم نسخ الكتلة الذرية (جدول/معادلة) كاملة إذا كانت أكبر من حد التداخل */
          if (tail && !tail.atomic && tail.text.length <= overlapChars * 1.6) {
            curBlocks = [tail];
            curLen = tail.text.length;
          } else {
            var plain = tail ? tail.text : '';
            var ov = (!tail || !tail.atomic) ? plain.slice(Math.max(0, plain.length - overlapChars)).trim() : '';
            curBlocks = ov ? [{ text: ov, atomic: false }] : [];
            curLen = ov.length;
          }
        } else {
          curBlocks = [];
          curLen = 0;
        }
      }

      for (var bi = 0; bi < blocks.length; bi++) {
        var b = blocks[bi];
        var isHeading = /^#{1,4}\s+|^(?:الوحدة|الفصل|الدرس|المبحث|Unit|Chapter)\b/i.test(b.text);
        if (isHeading && curBlocks.length) {
          flushChunk(false);
        }
        /* كتلة $$...$$ أو جدول Markdown لا يُقسم أبداً حتى لو تجاوز maxChars */
        if (curBlocks.length && (curLen + b.text.length + 2) > maxChars) {
          flushChunk(true);
        }
        curBlocks.push(b);
        curLen += b.text.length + 2;
      }
      flushChunk(false);
    }

    return { chunks: chunks, ocrPages: ocrPages };
  }

  /* ---------------- الاسترجاع الهجين (BM25 + Syntactic Proximity + Alias Map) ---------------- */
  function _expandQueryTerms(rawQuery, aliasMap) {
    var baseTokens = normalizeArabic(rawQuery)
      .replace(/[^\u0600-\u06FFa-z0-9_\^+\-=]+/gi, ' ')
      .split(/\s+/)
      .filter(function (w) { return w.length >= 2; });
    var primary = [];
    var seen = {};
    function add(t, list) {
      var n = normalizeArabic(t);
      if (!n || n.length < 2) return;
      var stem = _stripArticle(n);
      if (!seen[stem]) { seen[stem] = 1; list.push(stem); }
    }
    for (var i = 0; i < baseTokens.length; i++) add(baseTokens[i], primary);
    var fToks = extractFormulaTokens(rawQuery);
    for (var fi = 0; fi < fToks.length; fi++) {
      var ft = fToks[fi].toLowerCase();
      if (!seen[ft]) { seen[ft] = 1; primary.push(ft); }
    }

    var aliases = [];
    if (aliasMap && typeof aliasMap === 'object') {
      var keys = Object.keys(aliasMap);
      for (var k = 0; k < keys.length; k++) {
        var nk = _stripArticle(normalizeArabic(keys[k]));
        if (seen[nk]) {
          var vals = aliasMap[keys[k]];
          if (Array.isArray(vals)) {
            for (var v = 0; v < vals.length; v++) {
              var parts = normalizeArabic(vals[v]).replace(/[^\u0600-\u06FFa-z0-9_\^+\-=]+/gi, ' ').split(/\s+/).filter(Boolean);
              for (var pi = 0; pi < parts.length; pi++) add(parts[pi], aliases);
              var aft = extractFormulaTokens(vals[v]);
              for (var afi = 0; afi < aft.length; afi++) {
                var aftLow = aft[afi].toLowerCase();
                if (!seen[aftLow]) { seen[aftLow] = 1; aliases.push(aftLow); }
              }
            }
          }
        }
      }
    }
    return { primary: primary, aliases: aliases };
  }

  function _computeProximityBoost(docTerms, queryTerms) {
    if (queryTerms.length < 2 || !docTerms.length) return 0;
    var positions = {};
    for (var qi = 0; qi < queryTerms.length; qi++) positions[queryTerms[qi]] = [];
    for (var i = 0; i < docTerms.length; i++) {
      var stem = _stripArticle(docTerms[i]);
      if (positions[stem]) positions[stem].push(i);
      else if (positions[docTerms[i]]) positions[docTerms[i]].push(i);
    }
    var present = queryTerms.filter(function (t) { return positions[t].length > 0; });
    if (present.length < 2) return 0;

    var minPairSum = 0;
    var pairs = 0;
    var adjacentHits = 0;
    for (var a = 0; a < present.length - 1; a++) {
      var pA = positions[present[a]];
      var pB = positions[present[a + 1]];
      var best = Infinity;
      for (var ia = 0; ia < pA.length; ia++) {
        for (var ib = 0; ib < pB.length; ib++) {
          var dist = Math.abs(pA[ia] - pB[ib]);
          if (dist > 0 && dist < best) best = dist;
        }
      }
      if (best < Infinity) {
        if (best <= 2) adjacentHits++;
        minPairSum += 1 / (1 + best);
        pairs++;
      }
    }
    return pairs ? (minPairSum / pairs) * 2.5 + adjacentHits * 1.2 : 0;
  }

  function searchHybrid(query, chunks, aliasMap, opts) {
    opts = opts || {};
    var limit = Math.max(1, Number(opts.limit) || 10);
    var docs = Array.isArray(chunks) ? chunks : [];
    if (!docs.length || !String(query || '').trim()) return [];

    var expanded = _expandQueryTerms(query, aliasMap);
    var allTerms = expanded.primary.concat(expanded.aliases);
    if (!allTerms.length) return [];

    var k1 = 1.5, b = 0.75;
    var docTokens = docs.map(function (c) {
      var base = tokenizeForSearch((c && c.text) || '');
      return base.map(_stripArticle);
    });
    var N = docs.length;
    var avgdl = docTokens.reduce(function (s, t) { return s + t.length; }, 0) / Math.max(1, N);
    var df = {};
    for (var qi = 0; qi < allTerms.length; qi++) {
      var term = allTerms[qi];
      var count = 0;
      for (var di = 0; di < N; di++) {
        if (docTokens[di].indexOf(term) >= 0) count++;
      }
      df[term] = count;
    }

    var results = [];
    for (var i = 0; i < N; i++) {
      var toks = docTokens[i];
      var dl = toks.length || 1;
      var tfMap = {};
      for (var ti = 0; ti < toks.length; ti++) tfMap[toks[ti]] = (tfMap[toks[ti]] || 0) + 1;

      var bm25 = 0;
      var matched = [];
      for (var j = 0; j < allTerms.length; j++) {
        var qt = allTerms[j];
        var tf = tfMap[qt] || 0;
        if (!tf) continue;
        var isAlias = j >= expanded.primary.length;
        var weight = isAlias ? 0.75 : 1.0;
        var idf = Math.log(1 + (N - (df[qt] || 0) + 0.5) / ((df[qt] || 0) + 0.5));
        bm25 += weight * idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (dl / Math.max(1, avgdl)))));
        matched.push(qt);
      }

      if (bm25 <= 0) continue;
      var prox = _computeProximityBoost(toks, expanded.primary);
      results.push({
        chunk: docs[i],
        score: Math.round((bm25 + prox) * 10000) / 10000,
        bm25: Math.round(bm25 * 10000) / 10000,
        proximityBoost: Math.round(prox * 10000) / 10000,
        matchedTerms: matched
      });
    }

    results.sort(function (a, b) { return b.score - a.score; });
    return results.slice(0, limit);
  }

  /* ---------------- محقق خريطة المفاهيم (DAG Cycle Breaker + Depth<=2 Prerequisites) ---------------- */
  function validateAndBreakDagCycles(nodes, edges) {
    var nodeList = Array.isArray(nodes) ? nodes : [];
    var nodeMap = {};
    for (var i = 0; i < nodeList.length; i++) {
      var n = nodeList[i];
      if (!n || !n.id) continue;
      nodeMap[n.id] = {
        id: String(n.id),
        bookId: n.bookId || '',
        pageStart: Number(n.pageStart) || 1,
        pageEnd: Number(n.pageEnd) || Number(n.pageStart) || 1,
        title: String(n.title || n.id),
        prereqs: []
      };
    }

    /* دمج الحواف من مصفوفة edges أو من خاصية prereqs داخل كل عقدة (الاتجاه: prereq -> node) */
    var rawEdges = [];
    if (Array.isArray(edges)) {
      for (var ei = 0; ei < edges.length; ei++) {
        var e = edges[ei];
        if (!e || !e.from || !e.to) continue;
        if (!nodeMap[e.from]) nodeMap[e.from] = { id: String(e.from), bookId: '', pageStart: 1, pageEnd: 1, title: String(e.from), prereqs: [] };
        if (!nodeMap[e.to]) nodeMap[e.to] = { id: String(e.to), bookId: '', pageStart: 1, pageEnd: 1, title: String(e.to), prereqs: [] };
        rawEdges.push({ from: String(e.from), to: String(e.to) });
      }
    }
    Object.keys(nodeMap).forEach(function (nid) {
      var orig = nodeList.find(function (x) { return x && String(x.id) === nid; });
      if (orig && Array.isArray(orig.prereqs)) {
        orig.prereqs.forEach(function (p) {
          if (p && nodeMap[String(p)]) rawEdges.push({ from: String(p), to: nid });
        });
      }
    });

    /* كسر الحلقات الذاتية وحلقات الـ DFS حتمياً */
    var removedEdges = [];
    var validEdges = [];
    var adj = {};
    var seenEdge = {};
    Object.keys(nodeMap).forEach(function (nid) { adj[nid] = []; });

    function canReach(src, target, visited) {
      if (src === target) return true;
      visited[src] = 1;
      var outs = adj[src] || [];
      for (var k = 0; k < outs.length; k++) {
        if (!visited[outs[k]] && canReach(outs[k], target, visited)) return true;
      }
      return false;
    }

    for (var j = 0; j < rawEdges.length; j++) {
      var ed = rawEdges[j];
      var ek = ed.from + '->' + ed.to;
      if (seenEdge[ek]) continue;
      seenEdge[ek] = 1;
      if (ed.from === ed.to) {
        removedEdges.push({ from: ed.from, to: ed.to, reason: 'self_loop' });
        continue;
      }
      if (canReach(ed.to, ed.from, {})) {
        removedEdges.push({ from: ed.from, to: ed.to, reason: 'cycle' });
        continue;
      }
      adj[ed.from].push(ed.to);
      validEdges.push(ed);
      nodeMap[ed.to].prereqs.push(ed.from);
    }

    return {
      nodes: Object.keys(nodeMap).map(function (k) { return nodeMap[k]; }),
      edges: validEdges,
      removedEdges: removedEdges,
      isValidDag: true
    };
  }

  function getPrerequisites(dag, nodeId, maxDepth) {
    var cap = Math.min(MAX_PREREQ_DEPTH, Math.max(0, maxDepth == null ? MAX_PREREQ_DEPTH : Number(maxDepth)));
    if (!dag || !nodeId || cap === 0) return [];
    var nodes = Array.isArray(dag.nodes) ? dag.nodes : [];
    var byId = {};
    for (var i = 0; i < nodes.length; i++) byId[nodes[i].id] = nodes[i];
    if (!byId[nodeId]) return [];

    var visited = {};
    visited[nodeId] = 1;
    var queue = [{ id: nodeId, depth: 0 }];
    var out = [];
    while (queue.length) {
      var cur = queue.shift();
      if (cur.depth >= cap) continue;
      var prereqs = (byId[cur.id] && byId[cur.id].prereqs) || [];
      for (var p = 0; p < prereqs.length; p++) {
        var pid = prereqs[p];
        if (visited[pid] || !byId[pid]) continue;
        visited[pid] = 1;
        out.push({ node: byId[pid], depth: cur.depth + 1 });
        queue.push({ id: pid, depth: cur.depth + 1 });
      }
    }
    return out;
  }

  /* ---------------- قاعدة بيانات الـ Worker المعزولة (jami3ati_rag_db) ---------------- */
  function attachWorkerRuntime(workerSelf) {
    var _db = null;

    function openRagDb() {
      if (_db) return Promise.resolve(_db);
      return new Promise(function (resolve, reject) {
        if (typeof indexedDB === 'undefined') { reject(new Error('NO_IDB_IN_WORKER')); return; }
        var req = indexedDB.open(RAG_DB_NAME, RAG_DB_VERSION);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
            var sc = db.createObjectStore(STORE_CHUNKS, { keyPath: 'key' });
            sc.createIndex('byUser', 'userId', { unique: false });
            sc.createIndex('byBook', ['userId', 'bookId'], { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_ALIASES)) {
            db.createObjectStore(STORE_ALIASES, { keyPath: 'key' });
          }
          if (!db.objectStoreNames.contains(STORE_DAG)) {
            db.createObjectStore(STORE_DAG, { keyPath: 'key' });
          }
        };
        req.onsuccess = function (e) {
          _db = e.target.result;
          _db.onversionchange = function () { try { _db.close(); } catch (err) {} _db = null; };
          resolve(_db);
        };
        req.onerror = function () { reject(req.error || new Error('RAG_DB_OPEN_FAILED')); };
      });
    }

    function ragTx(db, storeName, mode, syncFn) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(storeName, mode || 'readonly');
        var store = tx.objectStore(storeName);
        var out;
        tx.oncomplete = function () { resolve(out); };
        tx.onerror = function () { reject(tx.error || new Error('RAG_TX_ERROR')); };
        tx.onabort = function () { reject(tx.error || new Error('RAG_TX_ABORT')); };
        out = syncFn(store, tx);
      });
    }

    function getAllByIndex(storeName, indexName, keyVal) {
      return openRagDb().then(function (db) {
        return ragTx(db, storeName, 'readonly', function (store) {
          var box = { rows: [] };
          var req = store.index(indexName).getAll(keyVal);
          req.onsuccess = function () { box.rows = req.result || []; };
          return box;
        }).then(function (b) { return b.rows; });
      });
    }

    workerSelf.onmessage = async function (ev) {
      var msg = ev && ev.data;
      if (!msg || !msg.type) return;
      var id = msg.id || '';
      var type = msg.type;
      var uid = String(msg.userId || '');
      var payload = msg.payload || {};

      if (type === 'HELLO') {
        var okVer = Number(payload.protocolVersion || msg.protocolVersion) === APP_PROTOCOL_VERSION;
        workerSelf.postMessage({
          id: id,
          type: 'HELLO_ACK',
          ok: okVer,
          protocolVersion: APP_PROTOCOL_VERSION,
          error: okVer ? undefined : 'PROTOCOL_MISMATCH'
        });
        return;
      }

      if (Number(msg.protocolVersion) !== APP_PROTOCOL_VERSION) {
        workerSelf.postMessage({ id: id, ok: false, error: 'PROTOCOL_MISMATCH' });
        return;
      }

      try {
        if (type === 'INDEX_BATCH') {
          var pages = Array.isArray(payload.pages) ? payload.pages : [];
          if (pages.length > MAX_BATCH_PAGES) throw new Error('BATCH_EXCEEDS_5_PAGES');
          var bookId = String(payload.bookId || '');
          /* Compute-Before-Transact */
          var built = chunkPagesStreaming(pages, { userId: uid, bookId: bookId, maxChars: payload.maxChars });
          var rows = built.chunks.map(function (c) {
            return Object.assign({ key: uid + '::' + bookId + '::' + c.chunkId }, c);
          });
          var db = await openRagDb();
          await ragTx(db, STORE_CHUNKS, 'readwrite', function (store) {
            for (var i = 0; i < rows.length; i++) store.put(rows[i]);
          });
          workerSelf.postMessage({ id: id, ok: true, indexed: rows.length, ocrPages: built.ocrPages });
        } else if (type === 'SEARCH_HYBRID') {
          var bid = String(payload.bookId || '');
          var chunks = bid
            ? await getAllByIndex(STORE_CHUNKS, 'byBook', [uid, bid])
            : await getAllByIndex(STORE_CHUNKS, 'byUser', uid);
          var aliasMap = payload.aliasMap || {};
          if (!payload.aliasMap && payload.nodeId) {
            var dbA = await openRagDb();
            var aRes = await ragTx(dbA, STORE_ALIASES, 'readonly', function (store) {
              var box = { val: null };
              var r = store.get(uid + '::' + payload.nodeId);
              r.onsuccess = function () { box.val = r.result || null; };
              return box;
            });
            aliasMap = (aRes.val && aRes.val.map) || {};
          }
          var hits = searchHybrid(payload.query || '', chunks, aliasMap, { limit: payload.limit || 10 });
          workerSelf.postMessage({ id: id, ok: true, results: hits });
        } else if (type === 'SAVE_ALIASES') {
          var nodeId = String(payload.nodeId || 'global');
          var aliasRec = { key: uid + '::' + nodeId, userId: uid, nodeId: nodeId, map: payload.aliasMap || {}, updatedAt: Date.now() };
          var dbAl = await openRagDb();
          await ragTx(dbAl, STORE_ALIASES, 'readwrite', function (store) { store.put(aliasRec); });
          workerSelf.postMessage({ id: id, ok: true });
        } else if (type === 'SAVE_DAG') {
          var scope = String(payload.scope || 'global');
          var dag = validateAndBreakDagCycles(payload.nodes || [], payload.edges || []);
          var dagRec = { key: uid + '::' + scope, userId: uid, scope: scope, dag: dag, updatedAt: Date.now() };
          var dbD = await openRagDb();
          await ragTx(dbD, STORE_DAG, 'readwrite', function (store) { store.put(dagRec); });
          workerSelf.postMessage({ id: id, ok: true, dag: dag });
        } else if (type === 'DELETE_ENTITY') {
          var eid = String(payload.entityId || '');
          if (eid) {
            var rowsDel = await getAllByIndex(STORE_CHUNKS, 'byBook', [uid, eid]);
            var dbDel = await openRagDb();
            await ragTx(dbDel, STORE_CHUNKS, 'readwrite', function (store) {
              for (var d = 0; d < rowsDel.length; d++) store.delete(rowsDel[d].key);
            });
            await ragTx(dbDel, STORE_ALIASES, 'readwrite', function (store) { store.delete(uid + '::' + eid); });
            await ragTx(dbDel, STORE_DAG, 'readwrite', function (store) { store.delete(uid + '::' + eid); });
          }
          workerSelf.postMessage({ id: id, ok: true, deleted: eid });
        } else {
          workerSelf.postMessage({ id: id, ok: false, error: 'UNKNOWN_OP:' + type });
        }
      } catch (e) {
        workerSelf.postMessage({ id: id, ok: false, error: String((e && e.message) || e) });
      }
    };
  }

  return {
    APP_PROTOCOL_VERSION: APP_PROTOCOL_VERSION,
    MAX_BATCH_PAGES: MAX_BATCH_PAGES,
    OCR_MIN_MEANINGFUL_CHARS: OCR_MIN_MEANINGFUL_CHARS,
    MAX_PREREQ_DEPTH: MAX_PREREQ_DEPTH,
    normalizeArabic: normalizeArabic,
    detectReversedArabicLine: detectReversedArabicLine,
    extractFormulaTokens: extractFormulaTokens,
    tokenizeForSearch: tokenizeForSearch,
    detectNeedsOcr: detectNeedsOcr,
    chunkPagesStreaming: chunkPagesStreaming,
    searchHybrid: searchHybrid,
    validateAndBreakDagCycles: validateAndBreakDagCycles,
    getPrerequisites: getPrerequisites,
    attachWorkerRuntime: attachWorkerRuntime
  };
});

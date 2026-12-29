/* restore-backup.js — استرجاع من ملف النسخة الاحتياطية (ZIP الذي ينتجه backup-all.js).
   مبدأ العمل: يحلّل الملف أولاً ويقارنه بالسحابة دون أي كتابة، ويعرض قائمة، ثم يكتب فقط ما تحدّده أنت:
   • «ناقص في السحابة» (كتاب أو صف مفقود): محدَّد مسبقاً.
   • «تظليلات وملاحظات»: تُدمج مع الموجود ولا تستبدله (بمنطق hl-guard.js): غير محدَّد مسبقاً.
   • «حذفتَها أنت» (كتاب له شاهد حذف، أو قارئ مخصّص غير موجود): غير محدَّد مسبقاً.
   • «يختلف عن السحابة» (يستبدل نسخة السحابة بنسخة الملف): غير محدَّد مسبقاً.
   الكتابة بنفس دالة المزامنة rs_put مع التحقق من آخر تعديل، فلا تُكتب نسخة فوق نسخة أحدث دون علمك.
   لا يحذف شيئاً من السحابة أبداً. يحتاج backup-all.js قبله، وhl-guard.js وقت التشغيل. */
(function(){
'use strict';
if(window.FullRestore) return;
var FB = window.FullBackup;
if(!FB || !FB._crc32) return;
var crc32 = FB._crc32;
var RC = function(){ return window.ReaderCloud; };

/* ---------- قراءة ZIP ---------- */
function inflateRaw(u8){
  if(typeof DecompressionStream !== 'function') return Promise.reject(new Error('متصفحك لا يدعم فك الضغط. استعمل Chrome حديثاً.'));
  var s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(s).arrayBuffer().then(function(b){ return new Uint8Array(b); });
}
function readZip(buf){
  var u8 = new Uint8Array(buf), dv = new DataView(buf), i = u8.length - 22, min = Math.max(0, u8.length - 65557);
  for(; i >= min; i--) if(dv.getUint32(i, true) === 0x06054b50) break;
  if(i < min) throw new Error('الملف ليس ZIP صالحاً.');
  var n = dv.getUint16(i + 10, true), off = dv.getUint32(i + 16, true), files = {}, dec = new TextDecoder(), k;
  for(k = 0; k < n; k++){
    if(dv.getUint32(off, true) !== 0x02014b50) throw new Error('فهرس الملف تالف.');
    var nl = dv.getUint16(off + 28, true), el = dv.getUint16(off + 30, true), cl = dv.getUint16(off + 32, true);
    var name = dec.decode(u8.subarray(off + 46, off + 46 + nl));
    files[name] = { m: dv.getUint16(off + 10, true), crc: dv.getUint32(off + 16, true), cs: dv.getUint32(off + 20, true), lo: dv.getUint32(off + 42, true) };
    off += 46 + nl + el + cl;
  }
  return { u8: u8, dv: dv, files: files };
}
function extract(z, name){
  var f = z.files[name];
  if(!f) return Promise.reject(new Error('ملف ناقص داخل النسخة: ' + name));
  var start = f.lo + 30 + z.dv.getUint16(f.lo + 26, true) + z.dv.getUint16(f.lo + 28, true);
  var data = z.u8.subarray(start, start + f.cs);
  var p = f.m === 0 ? Promise.resolve(data) : (f.m === 8 ? inflateRaw(data).catch(function(e){ throw new Error(e && e.message ? e.message : 'الملف تالف (تعذّر فك الضغط): ' + name); }) : Promise.reject(new Error('طريقة ضغط غير مدعومة.')));
  return p.then(function(out){
    if(crc32(out) !== f.crc) throw new Error('الملف تالف (فشل فحص السلامة): ' + name);
    return out;
  });
}
function extractJSON(z, name){ return extract(z, name).then(function(u8){ return JSON.parse(new TextDecoder().decode(u8)); }); }

/* ---------- السحابة ---------- */
function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
function retry(fn, n){ var i = 0; function go(){ return fn().catch(function(e){ if(++i >= n) throw e; return sleep(700 * i).then(go); }); } return go(); }
function rsGet(hash, key){ return retry(function(){ return RC()._rpc('rs_get', { p_hash: hash, p_reader: key }); }, 3); }
function rsPut(hash, key, payload, expected){ return RC()._rpc('rs_put', { p_hash: hash, p_reader: key, p_payload: payload, p_expected: expected }); }
function putRow(hash, key, payload, tries){
  tries = tries || 0;
  return rsGet(hash, key).then(function(cur){ return rsPut(hash, key, payload, cur ? cur.updated_at : null); }).then(function(res){
    if(res && res.ok) return res;
    if(res && res.error === 'conflict' && tries < 4) return putRow(hash, key, payload, tries + 1);
    throw new Error((res && res.error) || 'put');
  });
}
function eachSeq(list, fn){ return list.reduce(function(p, x, i){ return p.then(function(){ return fn(x, i); }); }, Promise.resolve()); }
function readerTitle(key){
  try{
    if(typeof READERS !== 'undefined'){
      for(var i = 0; i < READERS.length; i++){
        var r = READERS[i], k = r.key || (typeof READER_KEYS !== 'undefined' && READER_KEYS[r.id]);
        if(k === key) return r.title || key;
      }
    }
  }catch(e){}
  return String(key).replace(/^myreader_userdata_/, '').replace(/_v1$/, '');
}
var DATA_RE = /^myreader_userdata_[a-z0-9_-]+_v1$/;
function readerKeyOf(key){ var m = /myreader_userdata_[a-z0-9_-]+?_v1/.exec(key); return m ? m[0] : ''; }
function rowLabel(key){
  if(key === 'research_files_v1') return 'ملفات البحث';
  if(DATA_RE.test(key)) return 'تظليلات وعلامات';
  if(/_bookprefs$/.test(key)) return 'ترتيب الكتب وأسماؤها';
  if(/^pe:/.test(key)) return 'تعديلات الفقرات (دمج وتقسيم)';
  if(/^last:/.test(key)) return 'آخر كتاب مفتوح';
  if(/^userbooks:/.test(key)) return 'كتب بالصيغة القديمة';
  return key;
}
function arr(x){ return Array.isArray(x) ? x : []; }

/* دمج صف القارئ: يضيف ما ينقص من النسخة إلى الحالي ولا يحذف ولا يستبدل.
   الإشارة التي لها شاهد حذف تُعاد بوقت (ts) جديد كي لا تُحذف ثانية عند المزامنة. */
function mergeData(current, backup){
  var G = window.HLGuard;
  if(!G) throw new Error('وحدة استرجاع التظليل غير محمّلة. حدّث الصفحة.');
  var out = Object.assign({ v: 1 }, current);
  var tomb = (current.tomb && current.tomb.b) || {};
  var list = arr(current.bookmarks).slice(), dead = [], added = 0;
  G._candidates(list, arr(backup.bookmarks)).forEach(function(c){
    added++;
    if(c.type === 'deleted' && !tomb[c.item.bookId + '|' + c.item.ts]) list.push(c.item);
    else dead.push(c);
  });
  out.bookmarks = dead.length ? G._apply(list, dead) : list;
  var themes = arr(current.savedThemes).slice();
  arr(backup.savedThemes).forEach(function(t){ if(themes.indexOf(t) < 0 && !((current.tomb && current.tomb.t) || {})[t]){ themes.push(t); added++; } });
  out.savedThemes = themes;
  var notes = arr(current.notes).slice(), ntomb = (current.tomb && current.tomb.n) || {};
  arr(backup.notes).forEach(function(n){
    var k = n && (n.bookId + '|' + n.ts);
    if(n && !ntomb[k] && !notes.some(function(x){ return x.bookId + '|' + x.ts === k; })){ notes.push(n); added++; }
  });
  out.notes = notes;
  out.readStatus = Object.assign({}, current.readStatus);
  Object.keys(backup.readStatus || {}).forEach(function(id){ if(backup.readStatus[id] && !out.readStatus[id]){ out.readStatus[id] = true; added++; } });
  out.readingPosition = Object.assign({}, backup.readingPosition, current.readingPosition);
  return { payload: out, added: added };
}

function sha256hex(s){
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function(buf){
    return Array.prototype.map.call(new Uint8Array(buf), function(b){ return ('0' + b.toString(16)).slice(-2); }).join('');
  });
}
/* بصمات نصوص الكتب من السحابة على دفعات. null إن لم تتوفر الدالة. */
function cloudDigests(hash, keys, say){
  var out = {}, chunks = [];
  for(var i = 0; i < keys.length; i += 20) chunks.push(keys.slice(i, i + 20));
  return eachSeq(chunks, function(c, i){
    say('مقارنة نصوص الكتب ' + (i + 1) + ' / ' + chunks.length + '…');
    return retry(function(){ return RC()._rpc('rs_digests', { p_hash: hash, p_keys: c }); }, 3).then(function(r){ Object.assign(out, r || {}); });
  }).then(function(){ return out; }, function(){ return null; });
}

/* ---------- التحليل (لا يكتب شيئاً) ---------- */
function analyze(file, say){
  say = say || function(){};
  var R = RC();
  if(!R || !R.configured() || !R.getCode()) return Promise.reject(new Error('اربط هذا الجهاز برمز المزامنة أولاً.'));
  var z, man, hash, cloudIdx = {}, bakIdx = {}, present = [], plan = { items: [], same: 0, textsChecked: true };
  return file.arrayBuffer().then(function(buf){
    say('جارٍ قراءة الملف…'); z = readZip(buf); return extractJSON(z, 'manifest.json');
  }).then(function(m){
    if(!m || !Array.isArray(m.rows)) throw new Error('هذا ليس ملف نسخة احتياطية من هذا الموقع.');
    man = m; plan.man = m; return R._hash();
  }).then(function(h){
    hash = h;
    var idxRows = man.rows.filter(function(r){ return /^userbooks2:/.test(r.key); });
    return eachSeq(idxRows, function(r){
      var K = r.key.slice('userbooks2:'.length);
      say('قراءة فهارس الكتب…');
      return rsGet(hash, r.key).then(function(c){ cloudIdx[K] = (c && c.payload) || null; })
        .then(function(){ return extractJSON(z, r.file); }).then(function(b){ bakIdx[K] = (b && b.payload) || null; });
    });
  }).then(function(){
    plan.cloudIdx = cloudIdx; plan.bakIdx = bakIdx;
    var rows = man.rows.filter(function(r){ return !/^userbooks2:/.test(r.key); });
    return eachSeq(rows, function(r, i){
      say('مقارنة ' + (i + 1) + ' / ' + rows.length + '…');
      var m = /^ub:([^:]+):(.+)$/.exec(r.key);
      if(m){
        var K = m[1], id = m[2], ci = cloudIdx[K];
        var item = { kind: 'book', key: r.key, file: r.file, readerKey: K, bookId: id, label: r.title || id, chars: r.chars || 0, bakUpdated: r.updated_at };
        if(ci && ci.books && ci.books[id]){ present.push(item); return; }
        item.status = (ci && ci.del && ci.del[id]) ? 'deleted' : 'new'; plan.items.push(item); return;
      }
      return Promise.all([rsGet(hash, r.key), extractJSON(z, r.file)]).then(function(x){
        var item = { kind: 'row', key: r.key, file: r.file, readerKey: readerKeyOf(r.key), label: rowLabel(r.key), bakUpdated: r.updated_at };
        var cur = x[0] && x[0].payload, bak = x[1].payload;
        if(cur == null){ item.status = 'new'; plan.items.push(item); return; }
        /* موضع القراءة وآخر كتاب يتغيّران دائماً: لا يُعدّان فرقاً */
        if(/^(last|userbooks):/.test(r.key) || JSON.stringify(cur) === JSON.stringify(bak)){ plan.same++; return; }
        if(DATA_RE.test(r.key)){
          var n = mergeData(cur, bak || {}).added;
          if(!n){ plan.same++; return; }
          item.status = 'merge'; item.added = n; plan.items.push(item); return;
        }
        item.status = 'diff'; item.cloudUpdated = x[0].updated_at; plan.items.push(item);
      });
    });
  }).then(function(){
    if(!present.length) return;
    return cloudDigests(hash, present.map(function(x){ return x.key; }), say).then(function(dig){
      if(!dig){ plan.textsChecked = false; plan.same += present.length; return; }
      return eachSeq(present, function(item){
        if(!dig[item.key]){ item.status = 'new'; plan.items.push(item); return; }
        return extractJSON(z, item.file).then(function(d){
          var b = (d.payload && d.payload.book) || {};
          return sha256hex((b.content || '') + '\u0001' + (b.title || ''));
        }).then(function(h){
          if(h === dig[item.key]){ plan.same++; return; }
          item.status = 'diff'; plan.items.push(item);
        });
      });
    });
  }).then(function(){
    var custom = man.custom || [];
    if(!custom.length) return;
    say('مقارنة القراء المخصّصين…');
    return retry(function(){ return R._rpc('rc_list', { p_hash: hash }); }, 3).then(function(r){
      if(!r || !r.ok) throw new Error('تعذّر جلب قائمة القراء المخصّصين.');
      var have = {}; (r.readers || []).forEach(function(e){ have[e.id] = 1; });
      custom.forEach(function(c){
        if(have[c.id]) plan.same++;
        else plan.items.push({ kind: 'custom', key: 'custom:' + c.id, file: c.file, customId: c.id, label: c.title || c.id, status: 'deleted' });
      });
    });
  }).then(function(){ plan._z = z; plan._hash = hash; return plan; });
}

/* دمج صف القارئ في السحابة، مع إعادة المحاولة عند التعارض */
function mergeRow(hash, key, backup, tries){
  tries = tries || 0;
  return rsGet(hash, key).then(function(cur){
    var payload = cur && cur.payload ? mergeData(cur.payload, backup || {}).payload : backup;
    return rsPut(hash, key, payload, cur ? cur.updated_at : null);
  }).then(function(res){
    if(res && res.ok) return res;
    if(res && res.error === 'conflict' && tries < 4) return mergeRow(hash, key, backup, tries + 1);
    throw new Error((res && res.error) || 'put');
  });
}

/* ---------- التنفيذ ---------- */
function updateIndex(hash, K, ch, tries){
  tries = tries || 0;
  return rsGet(hash, 'userbooks2:' + K).then(function(cur){
    var idx = (cur && cur.payload) || { v: 2, books: {}, del: {} };
    idx.books = idx.books || {}; idx.del = idx.del || {};
    Object.keys(ch.add).forEach(function(id){ idx.books[id] = ch.add[id]; delete idx.del[id]; });
    Object.keys(ch.bump).forEach(function(id){ idx.books[id] = (Number(idx.books[id]) || 1) + 1; });
    return rsPut(hash, 'userbooks2:' + K, idx, cur ? cur.updated_at : null);
  }).then(function(res){
    if(res && res.ok) return;
    if(res && res.error === 'conflict' && tries < 4) return updateIndex(hash, K, ch, tries + 1);
    throw new Error((res && res.error) || 'index');
  });
}
function restoreCustom(hash, z, item){
  return extractJSON(z, item.file).then(function(d){
    var e = d.entry, ch = d.chunks || [];
    return eachSeq(ch, function(data, i){
      return retry(function(){ return RC()._rpc('rc_put_chunk', { p_hash: hash, p_id: e.id, p_ver: e.ver, p_idx: i, p_data: data }); }, 3).then(function(r){
        if(!r || !r.ok) throw new Error((r && r.error) || 'chunk');
      });
    }).then(function(){
      return RC()._rpc('rc_commit', { p_hash: hash, p_id: e.id, p_ver: e.ver, p_n: ch.length, p_size: e.size || 0, p_meta: e.meta || {} });
    }).then(function(r){ if(!r || !r.ok) throw new Error((r && r.error) || 'commit'); });
  });
}
/* chosen: مصفوفة عناصر من plan.items. يعيد { ok, failed:[{label,error}] } */
function apply(plan, chosen, say){
  say = say || function(){};
  var hash = plan._hash, z = plan._z, changes = {}, res = { ok: 0, failed: [] };
  function ch(K){ return changes[K] || (changes[K] = { add: {}, bump: {} }); }
  return eachSeq(chosen, function(it, i){
    say('تنفيذ ' + (i + 1) + ' / ' + chosen.length + ' — ' + it.label);
    var p;
    if(it.kind === 'custom') p = restoreCustom(hash, z, it);
    else p = extractJSON(z, it.file).then(function(r){
      return DATA_RE.test(it.key) ? mergeRow(hash, it.key, r.payload) : putRow(hash, it.key, r.payload);
    }).then(function(){
      if(it.kind !== 'book') return;
      if(it.status !== 'diff'){
        var b = plan.bakIdx[it.readerKey], rev = Number(b && b.books && b.books[it.bookId]) || 1;
        ch(it.readerKey).add[it.bookId] = rev;
      }else{
        ch(it.readerKey).bump[it.bookId] = 1;
      }
    });
    return p.then(function(){ res.ok++; }, function(e){ res.failed.push({ label: it.label, error: String(e && e.message || e) }); });
  }).then(function(){
    return eachSeq(Object.keys(changes), function(K){
      say('تحديث فهرس الكتب…');
      return updateIndex(hash, K, changes[K]).catch(function(e){
        res.failed.push({ label: 'فهرس ' + readerTitle(K), error: String(e && e.message || e) });
      });
    });
  }).then(function(){ return res; });
}

/* ---------- الواجهة ---------- */
function open(){
  if(typeof window.openModal !== 'function' || typeof window.el !== 'function'){ alert('تعذّر فتح النافذة.'); return; }
  var el = window.el, plan = null, busy = false;
  var msg = el('div', { class: 'status', role: 'status', style: 'min-height:22px;margin:10px 0;white-space:pre-line' });
  var say = function(t){ msg.textContent = t; };
  var list = el('div', {});
  var fileIn = el('input', { type: 'file', accept: '.zip,application/zip', style: 'display:block;width:100%;margin:8px 0' });
  var anBtn = el('button', { type: 'button', text: '🔍 تحليل الملف (لا يكتب شيئاً)' });
  var checks = [];

  function render(){
    list.replaceChildren(); checks = [];
    var news = plan.items.filter(function(x){ return x.status === 'new'; });
    var diffs = plan.items.filter(function(x){ return x.status === 'diff'; });
    var merges = plan.items.filter(function(x){ return x.status === 'merge'; });
    var dels = plan.items.filter(function(x){ return x.status === 'deleted'; });
    list.appendChild(el('p', { style: 'font-weight:700', text: 'نتيجة المقارنة: ناقص ' + news.length + ' — تظليلات للدمج ' + merges.length + ' — يختلف ' + diffs.length + ' — حذفتَه ' + dels.length + ' — مطابق ' + plan.same + '.' }));
    if(plan.man.complete === false) list.appendChild(el('p', { text: '⚠ هذا الملف نسخة ناقصة: بعض البيانات لم تصل إليه وقت أخذه.' }));
    if(!plan.textsChecked) list.appendChild(el('p', { text: '⚠ تعذّرت مقارنة نصوص الكتب الموجودة، فحُسبت مطابقة دون فحص.' }));
    function section(title, note, arr, checked){
      if(!arr.length) return;
      list.appendChild(el('h3', { text: title }));
      list.appendChild(el('p', { style: 'font-size:14px', text: note }));
      var box = el('div', { style: 'max-height:36vh;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:6px 10px;margin:6px 0' });
      arr.forEach(function(it){
        var cb = el('input', { type: 'checkbox' }); cb.checked = checked; checks.push({ cb: cb, it: it });
        var where = it.kind === 'custom' ? 'قارئ مخصّص' : (it.readerKey ? readerTitle(it.readerKey) : '');
        var extra = it.kind === 'book' && it.chars ? ' — ' + Math.round(it.chars / 1000) + ' ألف حرف' : '';
        if(it.status === 'merge') extra += ' — يضيف ' + it.added + ' عنصراً';
        if(it.status === 'diff' && it.bakUpdated && it.cloudUpdated) extra += ' — نسخة الملف ' + (it.bakUpdated < it.cloudUpdated ? 'أقدم' : 'أحدث') + ' من السحابة';
        var what = it.kind === 'book' ? '📖 ' + it.label : (it.kind === 'custom' ? '🧩 ' + it.label : '🗂 ' + it.label);
        box.appendChild(el('label', { style: 'display:flex;gap:8px;align-items:flex-start;padding:5px 0;line-height:1.4' }, [cb, el('span', { text: what + (where ? '  ·  ' + where : '') + extra })]));
      });
      list.appendChild(box);
      var all = el('button', { type: 'button', class: 'secondary', text: 'تحديد/إلغاء الكل', onclick: function(){
        var any = arr.some(function(x){ return !checks.filter(function(c){ return c.it === x; })[0].cb.checked; });
        checks.forEach(function(c){ if(arr.indexOf(c.it) >= 0) c.cb.checked = any; });
      } });
      list.appendChild(all);
    }
    section('ناقص في السحابة', 'كتب أو صفوف مفقودة دون أن تحذفها. استرجاعها لا يمس شيئاً موجوداً.', news, true);
    section('تظليلات وملاحظات للدمج', 'تُضاف إلى الموجود ولا تستبدله. قد يكون بينها ما حذفتَه عمداً بعد النسخة.', merges, false);
    section('حذفتَها أنت (أو أُزيلت)', 'لن تعود إلا إذا حدّدتها.', dels, false);
    section('يختلف عن السحابة', 'استرجاع هذه يستبدل نسخة السحابة بنسخة الملف (الكتاب يعود إلى نصه وقت النسخة).', diffs, false);
    if(!plan.items.length){ list.appendChild(el('p', { text: '✓ لا شيء يحتاج استرجاعاً: السحابة تحوي كل ما في الملف.' })); return; }
    list.appendChild(el('div', { style: 'margin-top:10px' }, [el('button', { type: 'button', text: '♻ استرجع المحدَّد', onclick: go })]));
  }
  function go(){
    if(busy) return;
    var chosen = checks.filter(function(c){ return c.cb.checked; }).map(function(c){ return c.it; });
    if(!chosen.length){ say('لم تحدد شيئاً.'); return; }
    var nd = chosen.filter(function(x){ return x.status === 'diff'; }).length;
    if(nd && !confirm('حددتَ ' + nd + ' عنصراً سيستبدل نسخة السحابة. يُنصح بأخذ نسخة احتياطية جديدة قبل ذلك. متابعة؟')) return;
    busy = true;
    apply(plan, chosen, say).then(function(r){
      say('✓ تم استرجاع ' + r.ok + ' من ' + chosen.length + '.' + (r.failed.length
        ? '\n⚠ فشل ' + r.failed.length + ': ' + r.failed.slice(0, 5).map(function(f){ return f.label + ' (' + f.error + ')'; }).join('، ') +
          '\nإن كان الخطأ HTTP فقد تكون قاعدة البيانات جديدة ورمزك غير مسجّل فيها؛ أخبر Claude.'
        : '\nافتح الآن «المزامنة ← مزامنة كل القراء الآن» لتصل الكتب إلى هذا الجهاز، وتصل الأجهزة الأخرى عند فتح القارئ.'));
    }).catch(function(e){ say('⚠ ' + String(e && e.message || e)); }).then(function(){ busy = false; });
  }
  anBtn.addEventListener('click', function(){
    if(busy) return;
    var f = fileIn.files && fileIn.files[0];
    if(!f){ say('اختر ملف النسخة الاحتياطية (ZIP) أولاً.'); return; }
    busy = true; anBtn.disabled = true; list.replaceChildren(); plan = null;
    analyze(f, say).then(function(p){ plan = p; say('اكتمل التحليل. لم يُكتب شيء بعد.'); render(); })
      .catch(function(e){ say('⚠ ' + String(e && e.message || e)); })
      .then(function(){ busy = false; anBtn.disabled = false; });
  });
  var body = el('div', {}, [
    el('p', { text: 'اختر ملف النسخة الاحتياطية (readers-backup-….zip). سيُقارَن بالسحابة أولاً ثم تختار بنفسك ما يُرجَع. لا يُحذف شيء من السحابة أبداً.' }),
    fileIn,
    anBtn, msg, list
  ]);
  window.openModal('♻ استرجاع من نسخة احتياطية', body);
}

window.FullRestore = { analyze: analyze, apply: apply, open: open, _readZip: readZip, _extract: extract, _merge: mergeData };
window.openFullRestore = open;
})();

/* restore-backup.js — استرجاع من ملف النسخة الاحتياطية (ZIP الذي ينتجه backup-all.js).
   مبدأ العمل: يحلّل الملف أولاً ويقارنه بالسحابة دون أي كتابة، ويعرض قائمة، ثم يكتب فقط ما تحدّده أنت:
   • «ناقص في السحابة» (كتاب محذوف أو صف مفقود): محدَّد مسبقاً.
   • «يختلف عن السحابة» (يستبدل نسخة السحابة بنسخة الملف): غير محدَّد مسبقاً.
   الكتابة بنفس دالة المزامنة rs_put مع التحقق من آخر تعديل، فلا تُكتب نسخة فوق نسخة أحدث دون علمك.
   لا يحذف شيئاً من السحابة أبداً. يحتاج backup-all.js قبله. */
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

/* ---------- التحليل (لا يكتب شيئاً) ---------- */
function analyze(file, deep, say){
  say = say || function(){};
  var R = RC();
  if(!R || !R.configured() || !R.getCode()) return Promise.reject(new Error('اربط هذا الجهاز برمز المزامنة أولاً.'));
  var z, man, hash, cloudIdx = {}, bakIdx = {}, plan = { items: [], same: 0, deep: !!deep, problems: [] };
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
        var K = m[1], id = m[2], ci = cloudIdx[K], inCloud = !!(ci && ci.books && ci.books[id]);
        var item = { kind: 'book', key: r.key, file: r.file, readerKey: K, bookId: id, label: r.title || id, chars: r.chars || 0, bakUpdated: r.updated_at };
        if(!inCloud){ item.status = 'new'; plan.items.push(item); return; }
        if(!deep){ plan.same++; return; }
        return Promise.all([rsGet(hash, r.key), extractJSON(z, r.file)]).then(function(x){
          var cb = x[0] && x[0].payload && x[0].payload.book, bb = x[1].payload && x[1].payload.book;
          if(!cb || typeof cb.content !== 'string'){ item.status = 'new'; plan.items.push(item); return; }
          if(bb && cb.content === bb.content && cb.title === bb.title){ plan.same++; return; }
          item.status = 'diff'; item.cloudUpdated = x[0].updated_at; plan.items.push(item);
        });
      }
      return Promise.all([rsGet(hash, r.key), extractJSON(z, r.file)]).then(function(x){
        var item = { kind: 'row', key: r.key, file: r.file, readerKey: (/^myreader_userdata_[a-z0-9_]+?_v1/.exec(r.key.replace(/^[a-z]+:/, '')) || [''])[0], label: r.key, bakUpdated: r.updated_at };
        if(!x[0] || x[0].payload == null){ item.status = 'new'; plan.items.push(item); return; }
        if(JSON.stringify(x[0].payload) === JSON.stringify(x[1].payload)){ plan.same++; return; }
        item.status = 'diff'; item.cloudUpdated = x[0].updated_at; plan.items.push(item);
      });
    });
  }).then(function(){
    var custom = man.custom || [];
    if(!custom.length) return;
    say('مقارنة القراء المخصّصين…');
    return retry(function(){ return R._rpc('rc_list', { p_hash: hash }); }, 3).then(function(r){
      var have = {}; ((r && r.readers) || []).forEach(function(e){ have[e.id] = 1; });
      custom.forEach(function(c){
        if(have[c.id]) plan.same++;
        else plan.items.push({ kind: 'custom', key: 'custom:' + c.id, file: c.file, customId: c.id, label: c.title || c.id, status: 'new' });
      });
    });
  }).then(function(){ plan._z = z; plan._hash = hash; return plan; });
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
    else p = extractJSON(z, it.file).then(function(r){ return putRow(hash, it.key, r.payload); }).then(function(){
      if(it.kind !== 'book') return;
      if(it.status === 'new'){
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
  var deepCb = el('input', { type: 'checkbox', id: 'fr-deep' });
  var anBtn = el('button', { type: 'button', text: '🔍 تحليل الملف (لا يكتب شيئاً)' });
  var checks = [];

  function render(){
    list.replaceChildren(); checks = [];
    var news = plan.items.filter(function(x){ return x.status === 'new'; });
    var diffs = plan.items.filter(function(x){ return x.status === 'diff'; });
    list.appendChild(el('p', { style: 'font-weight:700', text: 'نتيجة المقارنة: ناقص في السحابة ' + news.length + ' — يختلف ' + diffs.length + ' — مطابق/موجود ' + plan.same + '.' }));
    function section(title, note, arr, checked){
      if(!arr.length) return;
      list.appendChild(el('h3', { text: title }));
      list.appendChild(el('p', { style: 'font-size:14px', text: note }));
      var box = el('div', { style: 'max-height:36vh;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:6px 10px;margin:6px 0' });
      arr.forEach(function(it){
        var cb = el('input', { type: 'checkbox' }); cb.checked = checked; checks.push({ cb: cb, it: it });
        var where = it.kind === 'custom' ? 'قارئ مخصّص' : (it.readerKey ? readerTitle(it.readerKey) : '');
        var extra = it.kind === 'book' && it.chars ? ' — ' + Math.round(it.chars / 1000) + ' ألف حرف' : '';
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
    section('ناقص في السحابة', 'كتب محذوفة أو صفوف مفقودة. استرجاعها آمن: لا يمس شيئاً موجوداً.', news, true);
    section('يختلف عن السحابة', 'استرجاع هذه يستبدل نسخة السحابة بنسخة الملف (الكتاب يعود إلى نصه وقت النسخة). بيانات القارئ (التظليل والعلامات) تُدمج الأجهزة نسخها المحلية فوقها عند المزامنة، فقد لا تعود إلى الحالة القديمة بالضبط.', diffs, false);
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
    analyze(f, deepCb.checked, say).then(function(p){ plan = p; say('اكتمل التحليل. لم يُكتب شيء بعد.'); render(); })
      .catch(function(e){ say('⚠ ' + String(e && e.message || e)); })
      .then(function(){ busy = false; anBtn.disabled = false; });
  });
  var body = el('div', {}, [
    el('p', { text: 'اختر ملف النسخة الاحتياطية (readers-backup-….zip). سيُقارَن بالسحابة أولاً ثم تختار بنفسك ما يُرجَع. لا يُحذف شيء من السحابة أبداً.' }),
    fileIn,
    el('label', { style: 'display:flex;gap:8px;align-items:flex-start;margin:6px 0;font-size:14px' }, [deepCb, el('span', { text: 'قارن أيضاً نصوص الكتب الموجودة (يحمّل كل الكتب من السحابة، نحو 55 م.ب؛ مفيد لاكتشاف كتاب تغيّر نصه).' })]),
    anBtn, msg, list
  ]);
  window.openModal('♻ استرجاع من نسخة احتياطية', body);
}

window.FullRestore = { analyze: analyze, apply: apply, open: open, _readZip: readZip, _extract: extract };
window.openFullRestore = open;
})();

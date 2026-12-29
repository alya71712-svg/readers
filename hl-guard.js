/* hl-guard.js — حماية التظليلات والإشارات وملاحظاتها (للصفحة الرئيسية).
   🕘 استرجاع تظليل: من سجل النسخ السحابي (rs_history) أو من ملف تظليلات.
   📥 ملف التظليلات: نسخة صغيرة من الإشارات وحدها، مع تذكير أسبوعي.
   لا يحذف ولا يستبدل شيئاً: المُسترجَع يُضاف بمفتاح (ts) جديد فلا تمحوه «شواهد الحذف» على أي جهاز. */
(function(){
'use strict';
if(window.HLGuard) return;
var LS_LAST = 'hl_export_last_v1', LS_LATER = 'hl_export_later_v1', WEEK = 7 * 86400000;
var KEY_RE = /^myreader_userdata_[a-z0-9_-]+_v1$/;

function arr(x){ return Array.isArray(x) ? x : []; }
function rc(){
  var R = window.ReaderCloud;
  if(!R || !R.configured || !R.configured()) throw new Error('المزامنة السحابية غير مفعّلة.');
  if(!R.getCode()) throw new Error('هذا الجهاز غير مربوط بالمزامنة. اربطه أولاً.');
  return R;
}
/* هل الإشارة القديمة موجودة الآن بصيغة ما؟ */
function twin(current, old){
  return current.filter(function(c){
    if(c.bookId !== old.bookId) return false;
    if(c.ts === old.ts || c.orig === (old.orig || old.ts) || c.ts === old.orig) return true;
    return !!old.snip && c.snip === old.snip && c.pid === old.pid && c.f1 === old.f1 && c.f2 === old.f2 && c.color === old.color;
  })[0] || null;
}
/* current: إشارات القارئ الآن. olds: صيغ سابقة. يعيد ما يمكن استرجاعه (محذوف، أو ملاحظة مفقودة). */
function candidates(current, olds){
  var seen = {}, out = [];
  olds.forEach(function(old){
    if(!old || old.ts == null) return;
    var t = twin(current, old), note = String(old.note || '').trim();
    if(t && (!note || String(t.note || '').indexOf(note) >= 0)) return;
    var id = [old.bookId, old.orig || old.ts, note].join('|');
    if(seen[id]) return;
    seen[id] = 1;
    out.push({ type: t ? 'note' : 'deleted', item: old });
  });
  return out;
}
/* يطبّق المختار على قائمة الإشارات ويعيد قائمة جديدة (الأصل لا يُعدَّل) */
function apply(current, chosen, now){
  now = now || Date.now();
  var list = current.map(function(x){ return Object.assign({}, x); });
  chosen.forEach(function(c, i){
    var old = c.item, t = twin(list, old), note = String(old.note || '').trim();
    if(t){
      if(!note || String(t.note || '').indexOf(note) >= 0) return;
      t.note = t.note ? t.note + '\n— ملاحظة سابقة: ' + note : note;
      t.nts = now + i;
    }else{
      var copy = Object.assign({}, old);
      copy.orig = old.orig || old.ts;
      copy.ts = now + i;
      if(copy.note) copy.nts = now + i;
      list.push(copy);
    }
  });
  return list;
}

/* ---------- السحابة ---------- */
function getRow(R, hash, key){ return R._rpc('rs_get', { p_hash: hash, p_reader: key }); }
function readerKeys(R){
  var keys = arr(R._keys).slice();
  var C = window.ReaderCustom;
  if(C && C.cached){
    try{ arr(C.cached()).forEach(function(e){ var k = e.meta && e.meta.key; if(k && keys.indexOf(k) < 0) keys.push(k); }); }catch(e){}
  }
  return keys;
}
function eachSeq(list, fn){ return list.reduce(function(p, x){ return p.then(function(){ return fn(x); }); }, Promise.resolve()); }
/* {key: payload} لكل قارئ له بيانات */
function currentRows(extra){
  var R = rc(), rows = {};
  return R._hash().then(function(hash){
    var keys = readerKeys(R);
    arr(extra).forEach(function(k){ if(KEY_RE.test(k) && keys.indexOf(k) < 0) keys.push(k); });
    return eachSeq(keys, function(k){
      return getRow(R, hash, k).then(function(r){ if(r && r.payload) rows[k] = r.payload; });
    }).then(function(){ return rows; });
  });
}
function restore(key, chosen, tries){
  var R = rc();
  return R._hash().then(function(hash){
    return getRow(R, hash, key).then(function(r){
      var p = Object.assign({ v: 1, bookmarks: [], notes: [], savedThemes: [], readStatus: {}, readingPosition: {} }, r && r.payload);
      p.bookmarks = apply(arr(p.bookmarks), chosen);
      return R._rpc('rs_put', { p_hash: hash, p_reader: key, p_payload: p, p_expected: r ? r.updated_at : null });
    }).then(function(res){
      if(res && res.ok) return res;
      if(res && res.error === 'conflict' && (tries || 0) < 4) return restore(key, chosen, (tries || 0) + 1);
      throw new Error('تعذّر الحفظ: ' + ((res && res.error) || ''));
    });
  });
}

/* ---------- ملف التظليلات ---------- */
function exportFile(){
  return currentRows().then(function(rows){
    var readers = {}, n = 0;
    Object.keys(rows).forEach(function(k){
      var b = arr(rows[k].bookmarks);
      if(b.length){ readers[k] = b; n += b.length; }
    });
    if(!n) throw new Error('لا توجد تظليلات في السحابة.');
    var blob = new Blob([JSON.stringify({ _type: 'readers-highlights', _version: 1, createdAt: new Date().toISOString(), readers: readers }, null, 1)], { type: 'application/json;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'readers-highlights-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 60000);
    try{ localStorage.setItem(LS_LAST, String(Date.now())); }catch(e){}
    var bar = document.getElementById('hl-remind'); if(bar) bar.remove();
    return n;
  });
}

/* ---------- الواجهة ---------- */
function readerTitle(key){
  try{
    for(var i = 0; i < READERS.length; i++){
      var r = READERS[i];
      if((r.key || READER_KEYS[r.id]) === key) return r.title || key;
    }
  }catch(e){}
  return String(key).replace(/^myreader_userdata_/, '').replace(/_v1$/, '');
}
function open(){
  var el = window.el, busy = false;
  var status = el('div', { class: 'status', role: 'status', style: 'min-height:22px;margin:10px 0;white-space:pre-line' });
  var box = el('div', {});
  function say(t){ status.textContent = t; }
  function fail(e){ say('⚠ ' + String(e && e.message || e)); }
  var btnStyle = 'min-height:44px;margin:4px 0;width:100%';

  function show(groups){
    box.replaceChildren();
    var picks = [], total = 0;
    Object.keys(groups).forEach(function(key){
      box.appendChild(el('p', { style: 'font-weight:700;margin-top:10px', text: readerTitle(key) }));
      groups[key].forEach(function(c){
        var cb = el('input', { type: 'checkbox', style: 'width:22px;height:22px;flex:none' });
        var it = c.item;
        var text = (c.type === 'deleted' ? '🗑 محذوف' : '📝 ملاحظة سابقة') + ' — ' + (it.title || it.bookId) +
          (typeof it.pid === 'number' ? ' — ف' + (it.pid + 1) : '') + '\n' + String(it.snip || '').slice(0, 140) +
          (it.note ? '\nملاحظتك: ' + it.note : '');
        box.appendChild(el('label', { style: 'display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid #8884' },
          [cb, el('span', { style: 'white-space:pre-line;overflow-wrap:anywhere', text: text })]));
        picks.push({ cb: cb, key: key, c: c }); total++;
      });
    });
    if(!total){ say('لا يوجد ما يُسترجع: كل ما في المصدر موجود الآن.'); return; }
    say('وُجد ' + total + '. حدّد ما تريد ثم اضغط «استرجاع المحدد». لا يُحذف شيء من الموجود.');
    box.appendChild(el('button', { type: 'button', style: btnStyle, text: '↩ استرجاع المحدد', onclick: function(){
      if(busy) return;
      var by = {};
      picks.forEach(function(p){ if(p.cb.checked) (by[p.key] = by[p.key] || []).push(p.c); });
      var keys = Object.keys(by);
      if(!keys.length){ say('لم تحدد شيئاً.'); return; }
      busy = true; say('جارٍ الاسترجاع…');
      eachSeq(keys, function(k){ return restore(k, by[k]); }).then(function(){
        box.replaceChildren();
        say('✓ تم الاسترجاع. افتح القارئ ليظهر (أو أعد تحميله إن كان مفتوحاً).');
        return window.ReaderCloud.syncAll();
      }).catch(fail).then(function(){ busy = false; });
    } }));
  }
  /* olds: {key:[items]} من السجل أو من ملف */
  function compare(olds){
    return currentRows(Object.keys(olds)).then(function(rows){
      var groups = {};
      Object.keys(olds).forEach(function(k){
        var found = candidates(arr(rows[k] && rows[k].bookmarks), olds[k]);
        if(found.length) groups[k] = found;
      });
      show(groups);
    });
  }
  function fromHistory(){
    say('جارٍ قراءة السجل…'); box.replaceChildren();
    var R;
    try{ R = rc(); }catch(e){ fail(e); return; }
    R._hash().then(function(hash){ return R._rpc('rs_history', { p_hash: hash }); }).then(function(rows){
      var olds = {};
      arr(rows).forEach(function(r){ (olds[r.reader] = olds[r.reader] || []).push(r.item); });
      return compare(olds);
    }).catch(fail);
  }
  var file = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none', onchange: function(){
    var f = file.files && file.files[0]; if(!f) return;
    say('جارٍ قراءة الملف…'); box.replaceChildren();
    f.text().then(function(t){
      var d = JSON.parse(t), olds = {};
      if(!d || d._type !== 'readers-highlights') throw new Error('هذا ليس ملف تظليلات (readers-highlights).');
      Object.keys(d.readers || {}).forEach(function(k){ if(KEY_RE.test(k)) olds[k] = arr(d.readers[k]); });
      return compare(olds);
    }).catch(fail);
    file.value = '';
  } });
  var body = el('div', {}, [
    el('p', { text: 'يعرض التظليلات والإشارات المحذوفة والملاحظات التي تغيّرت، ويعيد ما تختاره.' }),
    el('button', { type: 'button', style: btnStyle, text: '🕘 من سجل السحابة', onclick: fromHistory }),
    el('button', { type: 'button', style: btnStyle, text: '📂 من ملف تظليلات', onclick: function(){ file.click(); } }),
    el('button', { type: 'button', style: btnStyle, text: '📥 تنزيل ملف التظليلات الآن', onclick: function(){
      say('جارٍ التجهيز…');
      Promise.resolve().then(exportFile).then(function(n){ say('✓ نزل ملف فيه ' + n + ' تظليلاً وإشارة. احفظه في مكان خاص.'); }).catch(fail);
    } }),
    file, status, box
  ]);
  window.openModal('🕘 استرجاع تظليل', body);
}

/* ---------- تذكير أسبوعي ---------- */
function remind(){
  var R = window.ReaderCloud, last = 0, later = 0;
  try{ last = +localStorage.getItem(LS_LAST) || 0; later = +localStorage.getItem(LS_LATER) || 0; }catch(e){ return; }
  if(!R || !R.configured() || !R.getCode() || Date.now() - last < WEEK || Date.now() < later) return;
  var bar = document.createElement('div');
  bar.id = 'hl-remind'; bar.dir = 'rtl';
  bar.style.cssText = 'position:fixed;bottom:12px;left:8px;right:8px;max-width:560px;margin:0 auto;z-index:15;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 12px;border-radius:12px;border:2px solid #b45309;background:#fef3c7;color:#451a03;font:15px/1.6 system-ui,sans-serif';
  var t = document.createElement('div'); t.style.flex = '1 1 200px';
  t.textContent = last ? 'مرّ أسبوع على آخر ملف تظليلات.' : 'لم تنزّل ملف تظليلاتك بعد.';
  var css = 'min-height:44px;padding:6px 14px;border-radius:10px;border:1px solid #b45309;font:inherit;cursor:pointer;';
  var go = document.createElement('button'); go.type = 'button'; go.textContent = '📥 تنزيل';
  go.style.cssText = css + 'background:#b45309;color:#fff';
  go.onclick = function(){ exportFile().catch(function(e){ t.textContent = '⚠ ' + String(e && e.message || e); }); };
  var no = document.createElement('button'); no.type = 'button'; no.textContent = 'لاحقاً';
  no.style.cssText = css + 'background:transparent;color:inherit';
  no.onclick = function(){ try{ localStorage.setItem(LS_LATER, String(Date.now() + 86400000)); }catch(e){} bar.remove(); };
  bar.append(t, go, no);
  document.body.appendChild(bar);
}
if(typeof document !== 'undefined' && document.body) setTimeout(remind, 1500);

window.HLGuard = { open: open, exportFile: exportFile, restore: restore, _candidates: candidates, _apply: apply };
window.openHLRestore = open;
})();

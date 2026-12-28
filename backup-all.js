/* backup-all.js — نسخة احتياطية كاملة من السحابة (Supabase) إلى ملف ZIP واحد.
   للصفحة الرئيسية فقط. يقرأ ولا يكتب شيئاً في السحابة ولا يغيّر بيانات الجهاز.
   يجلب لكل قارئ: بياناته (تظليل/علامات)، ترتيب الكتب، فهرس الكتب، وكل كتاب بنصه الكامل،
   ثم القراء المخصّصين المرفوعين وملفات البحث. يضغط كل ملف (deflate) ويبني ZIP قياسياً بلا مكتبات خارجية.
   لا يوجد استرجاع آلي بعد؛ الملف الناتج صيغة JSON مقروءة يمكن إعادة رفعها لاحقاً. */
(function(){
'use strict';
if(window.FullBackup) return;

/* ---------- ZIP صغير ---------- */
var CRC_T = (function(){
  var t = new Uint32Array(256), i, j, c;
  for(i = 0; i < 256; i++){ c = i; for(j = 0; j < 8; j++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[i] = c >>> 0; }
  return t;
})();
function crc32(u8){
  var c = 0xFFFFFFFF, i, n = u8.length;
  for(i = 0; i < n; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function canDeflate(){ return typeof CompressionStream === 'function' && typeof Response === 'function' && typeof Blob === 'function'; }
function deflateRaw(u8){
  var s = new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Response(s).arrayBuffer().then(function(b){ return new Uint8Array(b); });
}
function dosStamp(d){
  return { t: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
           d: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}
function Zip(){
  this.parts = []; this.central = []; this.offset = 0; this.count = 0; this.enc = new TextEncoder(); this.stamp = dosStamp(new Date());
}
Zip.prototype.add = function(name, u8){
  var self = this, nameB = self.enc.encode(name);
  var crc = crc32(u8);
  var pack = (u8.length > 256 && canDeflate())
    ? deflateRaw(u8).then(function(c){ return c.length < u8.length ? { m: 8, d: c } : { m: 0, d: u8 }; }, function(){ return { m: 0, d: u8 }; })
    : Promise.resolve({ m: 0, d: u8 });
  return pack.then(function(p){
    var h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, p.m, true);
    h.setUint16(10, self.stamp.t, true); h.setUint16(12, self.stamp.d, true);
    h.setUint32(14, crc, true); h.setUint32(18, p.d.length, true); h.setUint32(22, u8.length, true);
    h.setUint16(26, nameB.length, true); h.setUint16(28, 0, true);
    var c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, p.m, true);
    c.setUint16(12, self.stamp.t, true); c.setUint16(14, self.stamp.d, true);
    c.setUint32(16, crc, true); c.setUint32(20, p.d.length, true); c.setUint32(24, u8.length, true);
    c.setUint16(28, nameB.length, true); c.setUint32(42, self.offset, true);
    self.central.push(new Uint8Array(c.buffer), nameB);
    var hb = new Uint8Array(h.buffer);
    self.parts.push(hb, nameB, p.d);
    self.offset += hb.length + nameB.length + p.d.length;
    self.count++;
  });
};
Zip.prototype.finish = function(){
  var size = 0, i;
  for(i = 0; i < this.central.length; i++) size += this.central[i].length;
  var e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, this.count, true); e.setUint16(10, this.count, true);
  e.setUint32(12, size, true); e.setUint32(16, this.offset, true);
  return new Blob(this.parts.concat(this.central, [new Uint8Array(e.buffer)]), { type: 'application/zip' });
};

/* ---------- الجلب ---------- */
function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
function retry(fn, n){
  var i = 0;
  function go(){ return fn().catch(function(err){ if(++i >= n) throw err; return sleep(700 * i).then(go); }); }
  return go();
}
function safeName(s){ return String(s).replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 150); }

/* ينفّذ النسخة ويعيد { blob, summary }. say(نص) لعرض التقدّم. */
function run(say){
  var RC = window.ReaderCloud;
  say = say || function(){};
  if(!RC || !RC.configured || !RC.configured()) return Promise.reject(new Error('المزامنة السحابية غير مفعّلة.'));
  if(!RC.getCode()) return Promise.reject(new Error('هذا الجهاز غير مربوط بالمزامنة. اربطه أولاً برمز المزامنة.'));
  var zip = new Zip(), enc = new TextEncoder(), hash, used = {}, manifest = { rows: [], custom: [], problems: [] };
  var stats = { readers: 0, books: 0, rows: 0, chars: 0 };

  function put(path, obj){ return zip.add(path, enc.encode(JSON.stringify(obj))); }
  function fileFor(key){
    var base = 'rows/' + safeName(key), f = base + '.json', k = 1;
    while(used[f]) f = base + '_' + (++k) + '.json';
    used[f] = 1; return f;
  }
  function getRow(key){
    return retry(function(){ return RC._rpc('rs_get', { p_hash: hash, p_reader: key }); }, 3);
  }
  /* صف واحد: يُحفظ إن وُجد. يعيد الصف أو null */
  function saveRow(key, extra){
    return getRow(key).then(function(r){
      if(!r || r.payload == null) return null;
      var f = fileFor(key);
      return put(f, { key: key, updated_at: r.updated_at, payload: r.payload }).then(function(){
        var item = { file: f, key: key, updated_at: r.updated_at };
        if(extra) extra(item, r.payload);
        manifest.rows.push(item); stats.rows++;
        return r;
      });
    }, function(err){
      manifest.problems.push({ key: key, error: String(err && err.message || err) });
      return null;
    });
  }
  function eachSeq(list, fn){
    return list.reduce(function(p, x){ return p.then(function(){ return fn(x); }); }, Promise.resolve());
  }

  return RC._hash().then(function(h){
    hash = h;
    var keys = (RC._keys || []).slice();
    /* القراء المخصّصون المرفوعون لاحقاً */
    var customP = (window.ReaderCustom && window.ReaderCustom.list)
      ? window.ReaderCustom.list().catch(function(){ return []; }) : Promise.resolve([]);
    return customP.then(function(custom){
      custom.forEach(function(e){
        var k = (e.meta && e.meta.key) || (window.ReaderCustom.keyFor && window.ReaderCustom.keyFor(e.id));
        if(k && keys.indexOf(k) < 0) keys.push(k);
      });
      return eachSeq(keys, function(K, i){
        say('القارئ ' + (i + 1) + ' / ' + keys.length + ' — البيانات والفهرس…');
        return saveRow(K).then(function(){
          return eachSeq([K + '_bookprefs', 'last:' + K, 'pe:' + K, 'userbooks:' + K], saveRow);
        }).then(function(){
          return saveRow('userbooks2:' + K);
        }).then(function(idxRow){
          var ids = Object.keys((idxRow && idxRow.payload && idxRow.payload.books) || {});
          stats.readers++;
          return eachSeq(ids, function(id, j){
            say('القارئ ' + (i + 1) + ' / ' + keys.length + ' — كتاب ' + (j + 1) + ' / ' + ids.length);
            return saveRow('ub:' + K + ':' + id, function(item, p){
              var b = (p && p.book) || {};
              item.title = b.title || b.name || '';
              item.chars = typeof b.content === 'string' ? b.content.length : 0;
              stats.chars += item.chars;
            }).then(function(r){ if(r) stats.books++; });
          });
        });
      }).then(function(){
        say('ملفات البحث…');
        return saveRow('research_files_v1');
      }).then(function(){
        return eachSeq(custom, function(e){
          say('قارئ مخصّص: ' + ((e.meta && e.meta.title) || e.id));
          var chunks = [], from = 0;
          function more(){
            if(from >= e.n) return Promise.resolve();
            return retry(function(){
              return RC._rpc('rc_get_chunks', { p_hash: hash, p_id: e.id, p_ver: e.ver, p_from: from, p_count: 4 });
            }, 3).then(function(r){
              var ch = (r && r.chunks) || [], want = Math.min(4, e.n - from);
              if(ch.length !== want) throw new Error('chunks');
              ch.forEach(function(c){ chunks.push(c); });
              from += want; return more();
            });
          }
          return more().then(function(){
            var f = 'custom/' + safeName(e.id) + '.json';
            return put(f, { entry: e, chunks: chunks }).then(function(){ manifest.custom.push({ file: f, id: e.id, title: (e.meta && e.meta.title) || '' }); });
          }).catch(function(err){ manifest.problems.push({ key: 'custom:' + e.id, error: String(err && err.message || err) }); });
        });
      });
    });
  }).then(function(){
    say('جارٍ بناء الملف…');
    manifest.createdAt = new Date().toISOString();
    manifest.stats = stats;
    manifest.note = 'كل ملف في rows/ بصيغة {key, updated_at, payload} كما هو في جدول reader_sync. الكتب: مفاتيح ub:<قارئ>:<معرّف>، وفي payload.book.content النص الكامل.';
    return put('manifest.json', manifest);
  }).then(function(){
    return { blob: zip.finish(), summary: { readers: stats.readers, books: stats.books, rows: stats.rows, chars: stats.chars, problems: manifest.problems.length, custom: manifest.custom.length } };
  });
}

function fileName(){ return 'readers-backup-' + new Date().toISOString().slice(0, 10) + '.zip'; }
function download(blob){
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = fileName(); a.rel = 'noopener';
  document.body.appendChild(a); a.click();
  setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 60000);
}

/* ---------- الواجهة (نافذة لوحة التحكم) ---------- */
function open(){
  if(typeof window.openModal !== 'function' || typeof window.el !== 'function'){ alert('تعذّر فتح النافذة.'); return; }
  var el = window.el, busy = false;
  var msg = el('div', { class: 'status', role: 'status', style: 'min-height:22px;margin:10px 0;white-space:pre-line' });
  var say = function(t){ msg.textContent = t; };
  var btn = el('button', { type: 'button', text: '💾 ابدأ النسخة الاحتياطية', onclick: function(){
    if(busy) return; busy = true; btn.disabled = true; say('جارٍ التجهيز…');
    run(say).then(function(res){
      var s = res.summary, mb = (res.blob.size / 1048576).toFixed(1);
      download(res.blob);
      say('✓ تم تنزيل الملف (' + mb + ' م.ب).\nالقراء: ' + s.readers + ' — الكتب: ' + s.books + ' — الصفوف: ' + s.rows + ' — قراء مخصّصون: ' + s.custom +
          (s.problems ? '\n⚠ تعذّر جلب ' + s.problems + ' صفاً (مذكورة في manifest.json داخل الملف). أعيدي المحاولة.' : '\nلم يُسجَّل أي خطأ.'));
    }).catch(function(err){
      say('⚠ تعذّرت النسخة: ' + String(err && err.message || err));
    }).then(function(){ busy = false; btn.disabled = false; });
  } });
  var body = el('div', {}, [
    el('p', { text: 'يجلب هذا الزر من السحابة كل كتبك وتظليلك وعلاماتك وترتيب الكتب والقراء المخصّصين، ويضعها في ملف ZIP واحد على جهازك. لا يغيّر شيئاً في السحابة.' }),
    el('p', { text: 'المدة: دقيقة إلى بضع دقائق حسب الاتصال. أبقِ الصفحة مفتوحة حتى ينتهي. يُفضّل الاتصال بالواي فاي.' }),
    el('p', { style: 'font-weight:700', text: '⚠ الملف يحوي نصوص كتب كاملة: احفظه في مكان خاص (Drive غير مشترك)، ولا ترفعه إلى GitHub ولا تنشره.' }),
    btn, msg
  ]);
  window.openModal('💾 نسخة احتياطية كاملة', body);
}

window.FullBackup = { run: run, open: open, _Zip: Zip, _crc32: crc32 };
window.openFullBackup = open;
})();

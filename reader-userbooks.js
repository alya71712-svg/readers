/* reader-userbooks.js v3 — مزامنة الكتب المضافة يدوياً («➕ إضافة كتاب») عبر تخزين المزامنة الخاص.
   صف لكل كتاب + فهرس في reader_sync (دالتا rs_get/rs_put، بنفس رمز المزامنة). لا شيء يُرفع إلى المستودع. */
(function(){
'use strict';

/* تقسيم فقرات الكتب المضافة يدوياً (حد 600 حرف) عند نهايات الجمل — يغيّر المسافات والأسطر فقط. */
function reflowBook(text){
  var MAX = 600;
  function pack(block){
    if(block.length <= MAX) return block;
    var units = [], re = /[.?!][”’"')\]]*\d{0,3}(?=\s+[“‘"(\[]?[A-Z؀-ۿ])|\n(?=\d{1,3}\. )/g, last = 0, m;
    while((m = re.exec(block))){
      var end = m.index + m[0].length;
      if(/(?:\b(?:Cf|cf|St|pp?|Op|Mund|Fug|Gen|[A-Z])\.|\b\d{1,2}\.)$/.test(block.slice(Math.max(0, end - 8), end))) continue;
      units.push(block.slice(last, end)); last = end;
    }
    units.push(block.slice(last));
    var out = [], cur = '';
    units.forEach(function(u){
      if(cur && (cur + u).trim().length > MAX){ out.push(cur.trim()); cur = ''; }
      cur += u;
      while(cur.trim().length > MAX){           // جملة أطول من الحد: نقطع عند أقرب مسافة
        cur = cur.trim();
        var k = Math.max(cur.lastIndexOf(' ', MAX), cur.lastIndexOf('\n', MAX));
        if(k < 1) k = MAX;
        out.push(cur.slice(0, k).trim()); cur = cur.slice(k);
      }
    });
    if(cur.trim()) out.push(cur.trim());
    return out.join('\n\n');
  }
  // أسطر فواصل الأقسام (====) وعناوينها تبقى كما هي
  return String(text).split(/(^={4,}[ \t]*\n(?:.*\n)?={4,}[ \t]*$)/m).map(function(part, i){
    if(i % 2) return part;
    // نحفظ الأسطر الملاصقة لفاصل القسم كما هي
    var lead = part.match(/^\s*/)[0], tail = part.slice(lead.length).match(/\s*$/)[0];
    var core = part.slice(lead.length, part.length - tail.length);
    return lead + core.split(/(\n[ \t\r]*\n)/).map(function(b, j){ return j % 2 ? b : pack(b); }).join('') + tail;
  }).join('');
}
function reflowUserBooks(){
  var changed = false;
  library.forEach(function(b){
    if(!/^b_/.test(b.id)) return;
    var t = reflowBook(b.content);
    if(t !== b.content){ b.content = t; changed = true; }
  });
  if(changed){ syncLibraryData(); buildSB(); }
}
if(typeof library !== 'undefined' && typeof submitAddBook === 'function'){
  var rawAdd = window.submitAddBook;
  window.submitAddBook = function(){
    var box = document.getElementById('ab-content');
    if(box && box.value.trim()) box.value = reflowBook(box.value.trim());
    return rawAdd.apply(this, arguments);
  };
  reflowUserBooks();
}
var C = window.ReaderCloud;
if(!C || typeof submitAddBook !== 'function' || typeof library === 'undefined') return;
var OLD = 'userbooks:' + LOCAL_STORAGE_KEY;     // صيغة v1: كل الكتب في صف واحد (تُقرأ مرة للنقل فقط)
var ROW = 'userbooks2:' + LOCAL_STORAGE_KEY;    // فهرس v2: المعرّفات والمحذوفات
function bookRow(id){ return 'ub:' + LOCAL_STORAGE_KEY + ':' + id; }   // صف مستقل لكل كتاب
var PEND = LOCAL_STORAGE_KEY + '_userbooks_pending';
var queue = Promise.resolve();

function say(m){ try{ toast(m); }catch(e){ console.log(m); } }
function readPend(){ try{ return JSON.parse(localStorage.getItem(PEND)) || {add:{},del:{}}; }catch(e){ return {add:{},del:{}}; } }
var pend = readPend();                         // تغييرات لم تصل السحابة بعد
function savePend(){ try{ localStorage.setItem(PEND, JSON.stringify(pend)); return true; }catch(e){ return false; } }

function apply(data){
  var changed = false;
  Object.keys(data.books).forEach(function(id){
    if(!library.some(function(b){ return b.id === id; })){ library.push(data.books[id]); changed = true; }
  });
  // الحذف المنقول من جهاز آخر
  for(var i = library.length - 1; i >= 0; i--){
    if(data.del[library[i].id]){ library.splice(i, 1); changed = true; }
  }
  if(changed){ syncLibraryData(); buildSB(); reflowUserBooks(); }
  return changed;
}

function get(hash, key){ return C._rpc('rs_get', {p_hash:hash, p_reader:key}); }
function put(hash, key, payload, tries){
  return get(hash, key).then(function(r){
    return C._rpc('rs_put', {p_hash:hash, p_reader:key, p_payload:payload, p_expected: r ? r.updated_at : null});
  }).then(function(res){
    if(res && res.ok) return;
    if(res && res.error === 'conflict' && (tries || 0) < 4) return put(hash, key, payload, (tries || 0) + 1);
    throw new Error((res && res.error) || 'put');
  });
}
function each(list, fn){ return list.reduce(function(p, x){ return p.then(function(){ return fn(x); }); }, Promise.resolve()); }

function run(attempt){
  return C._hash().then(function(hash){
    return get(hash, ROW).then(function(r){
      // أول مرة: انقل كتب الصيغة القديمة إلى قائمة الانتظار فتُرفع كلٌّ في صفها
      var old = r ? Promise.resolve() : get(hash, OLD).then(function(o){
        var d = o && o.payload; if(!d) return;
        Object.keys(d.books || {}).forEach(function(id){ if(!pend.del[id]) pend.add[id] = d.books[id]; });
        Object.keys(d.del || {}).forEach(function(id){ if(!pend.del[id]) pend.del[id] = d.del[id]; });
      });
      return old.then(function(){
        var idx = (r && r.payload) || {v:2, books:{}, del:{}};
        var add = Object.keys(pend.add), del = Object.keys(pend.del), sent = [], tooBig = false;
        // الكتب أولاً ثم الفهرس، فلا يشير الفهرس إلى كتاب لم يصل
        return each(add, function(id){
          return put(hash, bookRow(id), {book: pend.add[id]}).then(function(){ sent.push(id); })
            .catch(function(e){ if(e.message !== 'invalid') throw e; tooBig = true; });
        }).then(function(){
          sent.forEach(function(id){ idx.books[id] = 1; delete idx.del[id]; });
          del.forEach(function(id){ delete idx.books[id]; idx.del[id] = pend.del[id]; });
          if(!sent.length && !del.length) return;
          return C._rpc('rs_put', {p_hash:hash, p_reader:ROW, p_payload:idx, p_expected: r ? r.updated_at : null}).then(function(res){
            if(!res || !res.ok) throw new Error((res && res.error) === 'conflict' ? 'conflict' : 'put');
          });
        }).then(function(){
          // تفريغ صفوف الكتب المحذوفة لتحرير المساحة
          return each(del, function(id){ return put(hash, bookRow(id), {deleted:true}); });
        }).then(function(){
          sent.forEach(function(id){ delete pend.add[id]; });
          del.forEach(function(id){ delete pend.del[id]; });
          savePend();
          var got = 0;
          var missing = Object.keys(idx.books).filter(function(id){ return !library.some(function(b){ return b.id === id; }) && !pend.del[id]; });
          return each(missing, function(id){
            return get(hash, bookRow(id)).then(function(x){
              var bk = x && x.payload && x.payload.book;
              if(bk){ var one = {}; one[id] = bk; apply({books:one, del:{}}); got++; }
            });
          }).then(function(){
            apply({books:{}, del:idx.del});
            if(tooBig) say('⚠ كتاب أكبر من حد الكتاب الواحد (نحو 4 ميجا) ولم يُرفع');
            else if(sent.length || del.length) say('☁ تمت مزامنة الكتب المضافة');
            else if(got) say('☁ وصلت كتبك المضافة');
          });
        });
      });
    });
  }).catch(function(e){
    if(e.message === 'conflict' && attempt < 4) return run(attempt + 1);
    throw e;
  });
}
function sync(){
  if(!C.configured()) return queue;
  if(!C.getCode()){
    if(Object.keys(pend.add).length) say('⚠ المزامنة غير مفعّلة: لم يُرفع الكتاب (فعّلها من الصفحة الرئيسية)');
    return queue;
  }
  queue = queue.then(function(){ return run(1); }).catch(function(){
    say('⚠ تعذّرت مزامنة الكتب المضافة، ستُعاد المحاولة');
  });
  return queue;
}

var origAdd = window.submitAddBook;
window.submitAddBook = function(){
  var n = library.length;
  origAdd.apply(this, arguments);
  if(library.length > n){
    var b = library[library.length - 1];
    pend.add[b.id] = b;
    if(!savePend()) say('⚠ لا تغلق الصفحة حتى تظهر رسالة اكتمال المزامنة');
    sync();
  }
};
var origDel = window.deleteBook;
window.deleteBook = function(id){
  origDel.apply(this, arguments);
  if(!library.some(function(b){ return b.id === id; })){
    delete pend.add[id]; pend.del[id] = Date.now(); savePend(); sync();
  }
};
// إعادة تطبيق الكتب غير المرفوعة بعد إعادة فتح الصفحة
apply({books: pend.add, del: pend.del});
window.addEventListener('online', sync);
window.userBooksSync = sync;
sync();
})();

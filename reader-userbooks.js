/* reader-userbooks.js v1 — مزامنة الكتب المضافة يدوياً («➕ إضافة كتاب») عبر تخزين المزامنة الخاص.
   صف واحد لكل قارئ في reader_sync (دالتا rs_get/rs_put، بنفس رمز المزامنة). لا شيء يُرفع إلى المستودع. */
(function(){
'use strict';
var C = window.ReaderCloud;
if(!C || typeof submitAddBook !== 'function' || typeof library === 'undefined') return;
var ROW = 'userbooks:' + LOCAL_STORAGE_KEY;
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
  if(changed){ syncLibraryData(); buildSB(); }
  return changed;
}

function run(attempt){
  return C._hash().then(function(hash){
    return C._rpc('rs_get', {p_hash:hash, p_reader:ROW}).then(function(r){
      var data = (r && r.payload) || {v:1, books:{}, del:{}};
      var add = Object.keys(pend.add), del = Object.keys(pend.del);
      add.forEach(function(id){ data.books[id] = pend.add[id]; delete data.del[id]; });
      del.forEach(function(id){ delete data.books[id]; data.del[id] = pend.del[id]; });
      if(!add.length && !del.length){ if(apply(data)) say('☁ وصلت كتبك المضافة'); return; }
      return C._rpc('rs_put', {p_hash:hash, p_reader:ROW, p_payload:data, p_expected: r ? r.updated_at : null}).then(function(res){
        if(!res || !res.ok){
          if(res && res.error === 'conflict' && attempt < 4) return run(attempt + 1);
          throw new Error((res && res.error) || 'put');
        }
        add.forEach(function(id){ delete pend.add[id]; });
        del.forEach(function(id){ delete pend.del[id]; });
        savePend(); apply(data);
        say('☁ تمت مزامنة الكتب المضافة');
      });
    });
  });
}
function sync(){
  if(!C.configured()) return queue;
  if(!C.getCode()){
    if(Object.keys(pend.add).length) say('⚠ المزامنة غير مفعّلة: لم يُرفع الكتاب (فعّلها من الصفحة الرئيسية)');
    return queue;
  }
  queue = queue.then(function(){ return run(1); }).catch(function(e){
    say(e.message === 'invalid' ? '⚠ تعذّر الرفع: حجم الكتب المضافة أكبر من الحد' : '⚠ تعذّرت مزامنة الكتب المضافة، ستُعاد المحاولة');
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

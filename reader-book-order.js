/* reader-book-order.js — ترتيب يدوي لقائمة المصادر دون تغيير فهارس library الثابتة.
   يدعم السحب بالفأرة، السحب باللمس على المقبض، وأزرار أعلى/أسفل المناسبة للهاتف. */
(function(){
'use strict';
if(window.ReaderBookOrder) return;

function jsonArray(text){ try{ var v=JSON.parse(text||'[]'); return Array.isArray(v)?v:[]; }catch(_){ return []; } }
function bookIds(){ return (typeof library!=='undefined' && Array.isArray(library)) ? library.map(function(b){return b&&b.id;}).filter(Boolean) : []; }
function storageKey(){ return (typeof LOCAL_STORAGE_KEY==='string'?LOCAL_STORAGE_KEY:'reader')+'_book_order_v1'; }
function getSeed(){ var node=document.getElementById('reader-book-order-data'); return node?jsonArray(node.textContent):[]; }
var order=getSeed();
try{ var stored=localStorage.getItem(storageKey()); if(stored!==null) order=jsonArray(stored); }catch(_){ }
function normalize(){
  var ids=bookIds(), live=new Set(ids), next=[];
  order.forEach(function(id){ if(live.has(id)&&next.indexOf(id)<0) next.push(id); });
  ids.forEach(function(id){ if(next.indexOf(id)<0) next.push(id); });
  order=next;
  return order;
}
function writeSeed(){
  var node=document.getElementById('reader-book-order-data');
  if(!node){ node=document.createElement('script'); node.type='application/json'; node.id='reader-book-order-data'; (document.body||document.documentElement).appendChild(node); }
  node.textContent=JSON.stringify(normalize());
}
function indices(){
  normalize();
  var map=new Map(); bookIds().forEach(function(id,i){map.set(id,i);});
  return order.map(function(id){return map.get(id);}).filter(function(i){return Number.isInteger(i);});
}
function persist(){
  normalize();
  try{localStorage.setItem(storageKey(),JSON.stringify(order));}catch(_){ }
  writeSeed();
  if(typeof libraryDirty!=='undefined') libraryDirty=true;
  if(typeof updateLibrarySaveIndicator==='function') updateLibrarySaveIndicator();
}
function rebuild(){
  persist();
  if(typeof buildSB==='function') buildSB();
  if(typeof populateCompareSelects==='function') populateCompareSelects();
  if(typeof toast==='function') toast('تم تحديث ترتيب الكتب. اضغط «📚 حفظ» لتثبيته في نسخة القارئ.');
}
function move(id,delta){
  normalize(); var i=order.indexOf(id), j=i+delta;
  if(i<0||j<0||j>=order.length) return;
  var x=order.splice(i,1)[0]; order.splice(j,0,x); rebuild();
}
function moveBefore(id,targetId,after){
  normalize(); if(id===targetId) return;
  var from=order.indexOf(id), to=order.indexOf(targetId); if(from<0||to<0) return;
  var item=order.splice(from,1)[0]; to=order.indexOf(targetId)+(after?1:0); order.splice(to,0,item); rebuild();
}
function enhanceLegacyList(bl){
  var rows=Array.prototype.slice.call(bl.querySelectorAll('.bi'));
  if(!rows.length||rows.some(function(row){return row.hasAttribute('data-book-id');}))return;
  var books=new Map();library.forEach(function(book){if(book&&book.id)books.set(book.id,book);});
  var byId=new Map();
  rows.forEach(function(row){
    var i=Number((row.id||'').replace(/^bi/,'')),book=Number.isInteger(i)?library[i]:null;
    if(!book||!book.id)return;
    var id=book.id;row.setAttribute('data-book-id',id);row.draggable=true;byId.set(id,row);
    var title=row.querySelector('.bi-title');
    if(!row.querySelector('.bi-drag-handle')){
      var handle=document.createElement('button');handle.type='button';handle.className='bi-btn bi-drag-handle';handle.title='اسحب لترتيب المصدر';handle.setAttribute('aria-label','اسحب لترتيب المصدر');handle.textContent='⠿';
      if(title)row.insertBefore(handle,title);else row.insertBefore(handle,row.firstChild);
    }
    var actions=row.querySelector('.bi-actions');
    if(!actions){actions=document.createElement('span');actions.className='bi-actions';row.appendChild(actions);}
    if(!row.querySelector('.bi-order-btn'))[-1,1].forEach(function(delta){
      var button=document.createElement('button');button.type='button';button.className='bi-btn bi-order-btn';button.setAttribute('data-id',id);button.setAttribute('data-delta',String(delta));
      button.title=delta<0?'نقل إلى الأعلى':'نقل إلى الأسفل';button.setAttribute('aria-label',button.title);button.textContent=delta<0?'↑':'↓';actions.appendChild(button);
    });
    if(row.onclick&&!row.__readerBookOrderClickWrapped){
      var oldClick=row.onclick;row.onclick=function(e){if(e.target.closest('.bi-order-btn,.bi-drag-handle'))return;return oldClick.apply(this,arguments);};row.__readerBookOrderClickWrapped=true;
    }
  });
  if(!document.getElementById('reader-book-order-legacy-style')){
    var style=document.createElement('style');style.id='reader-book-order-legacy-style';style.textContent='.bi-actions{display:flex!important;gap:2px;flex-shrink:0}.bi-order-btn,.bi-drag-handle{min-width:20px;min-height:22px;padding:1px 3px;border-radius:3px;color:var(--text2);background:none;border:0;font:12px sans-serif;cursor:pointer}.bi-order-btn:hover,.bi-drag-handle:hover{color:var(--gold);background:var(--bg2)}.bi-drag-handle{touch-action:none;cursor:grab;font-size:15px}.bi-dragging{opacity:.45;outline:1px dashed var(--gold)}';
    (document.head||document.documentElement).appendChild(style);
  }
  var totals={};library.forEach(function(book){var cat=book&&book.category||'غير مصنف';totals[cat]=(totals[cat]||0)+1;});
  var fragment=document.createDocumentFragment(),lastCat=null;
  order.forEach(function(id){var row=byId.get(id),book=books.get(id);if(!row||!book)return;var cat=book.category||'غير مصنف';
    if(cat!==lastCat){var label=document.createElement('div');label.className='glabel';label.appendChild(document.createTextNode(cat+' '));var count=document.createElement('span');count.className='gcount';count.textContent='('+totals[cat]+')';label.appendChild(count);fragment.appendChild(label);lastCat=cat;}
    fragment.appendChild(row);
  });
  bl.replaceChildren(fragment);
}
function wrapLegacyBuilder(){
  var original=window.buildSB;if(typeof original!=='function'||original.__readerBookOrderWrapped)return;
  var wrapped=function(){var result=original.apply(this,arguments),bl=document.getElementById('bl');if(bl)enhanceLegacyList(bl);return result;};
  wrapped.__readerBookOrderWrapped=true;window.buildSB=wrapped;
}
function setDomOrder(bl){
  if(Array.prototype.some.call(bl.querySelectorAll('.bi'),function(n){return n.style.display==='none';})){
    announce('امسح البحث أولاً قبل سحب الكتب لإعادة ترتيب القائمة كاملة.');
    if(typeof buildSB==='function') buildSB();
    return;
  }
  var ids=Array.prototype.map.call(bl.querySelectorAll('.bi[data-book-id]'),function(n){return n.getAttribute('data-book-id');});
  if(!ids.length) return;
  var current=normalize(), set=new Set(ids), rest=current.filter(function(id){return !set.has(id);});
  // العناصر المخفية بفلتر البحث تبقى في مواقعها النسبية بعد القائمة المرئية.
  order=ids.concat(rest); rebuild();
}
function announce(message){ if(typeof toast==='function') toast(message); }
function hasFilteredRows(bl){ return Array.prototype.some.call(bl.querySelectorAll('.bi'),function(n){return n.style.display==='none';})||bl.querySelectorAll('.bi').length!==bookIds().length; }
function install(){
  if(typeof library==='undefined'||!Array.isArray(library)) return;
  normalize(); writeSeed();
  wrapLegacyBuilder();
  if(typeof buildSB==='function') buildSB();
  // يجعل السابق/التالي يتبع التسلسل الظاهر في الفهرس، مع إبقاء فهارس library ثابتة.
  window.nav=function(delta){
    if(typeof cur==='undefined'||cur<0||!library.length)return;
    var id=library[cur]&&library[cur].id, list=normalize(), at=list.indexOf(id);
    if(at<0)return;
    var next=(at+delta+list.length)%list.length;
    if(typeof indexOfBookId==='function'&&typeof showBook==='function') showBook(indexOfBookId(list[next]));
  };
  var bl=document.getElementById('bl'); if(!bl)return;
  bl.addEventListener('click',function(e){
    var btn=e.target.closest('.bi-order-btn'); if(!btn)return;
    e.preventDefault();e.stopPropagation();
    move(btn.getAttribute('data-id'),Number(btn.getAttribute('data-delta'))||0);
  });
  bl.addEventListener('dragstart',function(e){
    var row=e.target.closest('.bi[data-book-id]'); if(!row)return;
    if(hasFilteredRows(bl)){e.preventDefault();announce('امسح البحث أولاً قبل سحب الكتب لإعادة ترتيب القائمة كاملة.');return;}
    if(e.target.closest('.bi-order-btn')){e.preventDefault();return;}
    if(e.dataTransfer){e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',row.getAttribute('data-book-id'));}
    row.classList.add('bi-dragging');
  });
  bl.addEventListener('dragend',function(e){var row=e.target.closest('.bi');if(row)row.classList.remove('bi-dragging');});
  bl.addEventListener('dragover',function(e){
    var target=e.target.closest('.bi[data-book-id]'); if(!target)return;
    e.preventDefault(); if(e.dataTransfer)e.dataTransfer.dropEffect='move';
  });
  bl.addEventListener('drop',function(e){
    var target=e.target.closest('.bi[data-book-id]');if(!target)return;e.preventDefault();
    var id=e.dataTransfer&&e.dataTransfer.getData('text/plain'),targetId=target.getAttribute('data-book-id');
    var rect=target.getBoundingClientRect(),mid=rect.top+rect.height/2;
    var after=Math.abs(e.clientY-mid)<=4?order.indexOf(id)<order.indexOf(targetId):e.clientY>mid;
    moveBefore(id,targetId,after);
  });
  // سحب مطوّل من المقبض على الهاتف؛ الأزرار ↑↓ تبقى بديلاً مباشراً.
  var touch=null;
  bl.addEventListener('pointerdown',function(e){
    var handle=e.target.closest('.bi-drag-handle');if(!handle||e.pointerType==='mouse')return;
    if(hasFilteredRows(bl)){announce('امسح البحث أولاً قبل سحب الكتب لإعادة ترتيب القائمة كاملة.');return;}
    var row=handle.closest('.bi[data-book-id]'); if(!row)return;
    touch={id:row.getAttribute('data-book-id'),x:e.clientX,y:e.clientY,startY:e.clientY,started:false,timer:setTimeout(function(){if(touch){touch.started=true;row.classList.add('bi-dragging');}},180)};
  });
  bl.addEventListener('pointermove',function(e){
    if(!touch)return;
    if(!touch.started){if(Math.abs(e.clientY-touch.y)>10||Math.abs(e.clientX-touch.x)>10){clearTimeout(touch.timer);touch=null;}return;}
    e.preventDefault();var node=document.elementFromPoint(e.clientX,e.clientY),target=node&&node.closest('.bi[data-book-id]');
    if(!target||target.getAttribute('data-book-id')===touch.id)return;
    var rect=target.getBoundingClientRect(),mid=rect.top+rect.height/2;
    var before=Math.abs(e.clientY-mid)<=4?e.clientY<touch.startY:e.clientY<mid;
    var moving=bl.querySelector('.bi[data-book-id="'+CSS.escape(touch.id)+'"]');if(!moving)return;
    if(before)bl.insertBefore(moving,target);else bl.insertBefore(moving,target.nextSibling);
  },{passive:false});
  function finishTouch(){
    if(!touch)return;clearTimeout(touch.timer);var wasDrag=touch.started;
    bl.querySelectorAll('.bi-dragging').forEach(function(n){n.classList.remove('bi-dragging');});
    if(wasDrag)setDomOrder(bl);touch=null;
  }
  bl.addEventListener('pointerup',finishTouch);bl.addEventListener('pointercancel',finishTouch);
  var originalSave=window.saveReaderCopy;
  window.saveReaderCopy=function(){
    writeSeed();
    if(window.__customReaderId&&window.ReaderCustom&&typeof ReaderCustom.update==='function') return saveCustom();
    return typeof originalSave==='function'?originalSave.apply(this,arguments):undefined;
  };
  async function saveCustom(){
    try{
      if(document.documentElement.classList.contains('translated-ltr')||document.documentElement.classList.contains('translated-rtl')){
        if(!confirm('يبدو أن ترجمة كروم مفعّلة. احفظ القارئ باللغة المعروضة؟'))return;
      }
      if(typeof closeAllPanels==='function')closeAllPanels(); if(typeof hideSelPopup==='function')hideSelPopup();
      if(typeof syncLibraryData==='function')syncLibraryData();
      writeSeed();
      var clone=document.documentElement.cloneNode(true);
      clone.classList.remove('translated-ltr','translated-rtl');
      clone.setAttribute('lang','en');
      clone.querySelectorAll('#chp-body').forEach(function(n){n.innerHTML='';});
      clone.querySelectorAll('link[href*="translate_http"],#goog-gt-tt,iframe[name="votingFrame"]').forEach(function(n){n.remove();});
      clone.querySelectorAll('#cw1,#cw2').forEach(function(n){n.innerHTML='';});
      var html='<!DOCTYPE html>\n'+clone.outerHTML;
      if(typeof toast==='function')toast('جارٍ حفظ النسخة المحدّثة في مكتبتك…');
      await ReaderCustom.update(window.__customReaderId,html,function(msg){if(typeof toast==='function')toast(msg);});
      if(typeof libraryDirty!=='undefined')libraryDirty=false;
      if(typeof updateLibrarySaveIndicator==='function')updateLibrarySaveIndicator();
      if(typeof toast==='function')toast('✓ تم حفظ الكتب والترتيب في القارئ السحابي.');
    }catch(err){
      if(typeof toast==='function')toast('✕ تعذّر الحفظ: '+((err&&err.message)||err));
      else alert('تعذّر الحفظ: '+((err&&err.message)||err));
    }
  }
}
window.ReaderBookOrder={getOrder:function(){return normalize().slice();},indices:indices,move:move,install:install};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();

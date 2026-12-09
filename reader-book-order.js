/* reader-book-order.js v7 — مزامنة الترتيب والأسماء بين الأجهزة (صف <المفتاح>_bookprefs)؛ v6: ترتيب يدوي محفوظ (localStorage + IndexedDB) دون تغيير فهارس library الثابتة،
   مع إبقاء مواضع الكتب التي لم تصل بعد (المضافة يدوياً من السحابة)، وتغيير أسماء الكتب تغييراً حقيقياً (library[].title).
   يدعم السحب بالفأرة، السحب باللمس على المقبض، وأزرار أعلى/أسفل المناسبة للهاتف. */
(function(){
'use strict';
if(window.ReaderBookOrder) return;

function jsonArray(text){ try{ var v=JSON.parse(text||'[]'); return Array.isArray(v)?v:[]; }catch(_){ return []; } }
function bookIds(){ return (typeof library!=='undefined' && Array.isArray(library)) ? library.map(function(b){return b&&b.id;}).filter(Boolean) : []; }
function storageKey(){ return (typeof LOCAL_STORAGE_KEY==='string'?LOCAL_STORAGE_KEY:'reader')+'_book_order_v1'; }
function storageTimeKey(){ return storageKey()+'_saved_at'; }
function readStorageTime(){ try{ return Number(localStorage.getItem(storageTimeKey()))||0; }catch(_){ return 0; } }
var savedAt=readStorageTime(), orderRevision=0;
function orderDb(mode,callback){
  if(!window.indexedDB)return;
  try{
    var request=indexedDB.open('readers_book_order',1);
    request.onupgradeneeded=function(){ if(!request.result.objectStoreNames.contains('orders'))request.result.createObjectStore('orders'); };
    request.onsuccess=function(){
      var db=request.result,tx;
      try{tx=db.transaction('orders',mode);callback(tx.objectStore('orders'),db,tx);}
      catch(_){db.close();}
      if(tx){tx.oncomplete=tx.onerror=tx.onabort=function(){db.close();};}
    };
    request.onerror=function(){};
  }catch(_){ }
}
function saveOrderBackup(){
  normalize();var record={order:order.slice(),ts:savedAt||Date.now()};
  orderDb('readwrite',function(store){store.put(record,storageKey());});
}
function getSeed(){ var node=document.getElementById('reader-book-order-data'); return node?jsonArray(node.textContent):[]; }
var order=getSeed();
try{ var stored=localStorage.getItem(storageKey()); if(stored!==null) order=jsonArray(stored); }catch(_){ }
function visible(){ var lv=new Set(bookIds()); return order.filter(function(id){return lv.has(id);}); }
// order = القائمة الكاملة المحفوظة، وقد تحوي معرّفات كتب لم تُحمَّل بعد (تصل متأخرة من السحابة)؛ لا تُحذف حتى لا يضيع موضعها.
// القيمة المُعادة = الكتب الموجودة الآن فقط بالترتيب الظاهر.
function normalize(){
  var ids=bookIds(), live=new Set(ids), seen=new Set(), next=[];
  order.forEach(function(id){ if(typeof id==='string'&&id&&!seen.has(id)){seen.add(id);next.push(id);} });
  ids.forEach(function(id){ if(!seen.has(id)){seen.add(id);next.push(id);} });
  var ghosts=next.filter(function(id){return !live.has(id);});
  if(ghosts.length>500){ var drop=new Set(ghosts.slice(0,ghosts.length-500)); next=next.filter(function(id){return !drop.has(id);}); }
  order=next;
  return visible();
}
// يضع الترتيب المرئي الجديد في خانات الكتب الموجودة ويترك خانات المعرّفات الغائبة مكانها.
function mergeVisible(vis){
  var lv=new Set(bookIds()), k=0;
  order=order.map(function(id){ return lv.has(id) ? vis[k++] : id; });
}
function writeSeed(){
  var node=document.getElementById('reader-book-order-data');
  if(!node){ node=document.createElement('script'); node.type='application/json'; node.id='reader-book-order-data'; (document.body||document.documentElement).appendChild(node); }
  normalize();node.textContent=JSON.stringify(order);
}
function indices(){
  normalize();
  var map=new Map(); bookIds().forEach(function(id,i){map.set(id,i);});
  return order.map(function(id){return map.get(id);}).filter(function(i){return Number.isInteger(i);});
}
function persist(){
  normalize();
  savedAt=Math.max(Date.now(),savedAt+1);orderRevision++;
  try{localStorage.setItem(storageKey(),JSON.stringify(order));localStorage.setItem(storageTimeKey(),String(savedAt));}catch(_){ }
  saveOrderBackup();
  writeSeed();
  cloudSoon();
  if(typeof libraryDirty!=='undefined') libraryDirty=true;
  if(typeof updateLibrarySaveIndicator==='function') updateLibrarySaveIndicator();
}
function rebuild(){
  persist();
  if(typeof buildSB==='function') buildSB();
  if(typeof populateCompareSelects==='function') populateCompareSelects();
  if(typeof toast==='function') toast('✓ تم حفظ ترتيب الكتب على هذا الجهاز.');
}
function move(id,delta){
  var vis=normalize().slice(), i=vis.indexOf(id), j=i+delta;
  if(i<0||j<0||j>=vis.length) return;
  var x=vis.splice(i,1)[0]; vis.splice(j,0,x); mergeVisible(vis); rebuild();
}
function moveBefore(id,targetId,after){
  var vis=normalize().slice(); if(id===targetId) return;
  var from=vis.indexOf(id), to=vis.indexOf(targetId); if(from<0||to<0) return;
  var item=vis.splice(from,1)[0]; to=vis.indexOf(targetId)+(after?1:0); vis.splice(to,0,item); mergeVisible(vis); rebuild();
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
/* ===== مزامنة الترتيب والأسماء بين الأجهزة (صف واحد في reader_sync لكل قارئ: <المفتاح>_bookprefs) =====
   الترتيب: الأحدث كتابةً يفوز (ots). الأسماء: دمج لكل كتاب على حدة بحسب وقت تغييره (tts). */
var cloudTimer=null, cloudBusy=null, cloudAgain=false, lastCloudPull=0;
function cloudRow(){return baseKey()+'_bookprefs';}
function tmap(o){var out={};Object.keys(o||{}).forEach(function(k){var n=Number(o[k]);if(n>0)out[k]=n;});return out;}
function cloudReady(){var RC=window.ReaderCloud;return !!(RC&&RC.configured&&RC.configured()&&RC.getCode()&&RC._hash&&RC._rpc);}
function cloudRun(){
  if(!cloudReady())return Promise.resolve(false);
  var RC=window.ReaderCloud,row=cloudRow();
  return RC._hash().then(function(hash){
    function attempt(n){
      return RC._rpc('rs_get',{p_hash:hash,p_reader:row}).then(function(remote){
        var rp=(remote&&remote.payload)||null, rOrder=rp&&Array.isArray(rp.order)?rp.order.filter(function(x){return typeof x==='string';}):null;
        var rOts=Number(rp&&rp.ots)||0, rTitles=parseTitleMap(rp&&rp.titles), rOrig=parseTitleMap(rp&&rp.orig), rTts=tmap(rp&&rp.tts);
        var orderChanged=false, titlesChanged=false;
        // الترتيب: الأحدث يفوز
        if(rOrder&&rOts>savedAt){
          order=rOrder;savedAt=rOts;normalize();orderChanged=true;
          try{localStorage.setItem(storageKey(),JSON.stringify(order));localStorage.setItem(storageTimeKey(),String(savedAt));}catch(_){ }
          saveOrderBackup();writeSeed();
        }
        // الأسماء: لكل كتاب على حدة
        Object.keys(rTitles).forEach(function(id){
          if((rTts[id]||0)>(titleStore.tts[id]||0)){
            titleStore.titles[id]=rTitles[id];titleStore.tts[id]=rTts[id]||1;titlesChanged=true;
          }
          if(rOrig[id]&&!titleStore.orig[id])titleStore.orig[id]=rOrig[id];
        });
        if(titlesChanged){writeTitleStore();applyTitles();}
        // هل عند هذا الجهاز ما ليس في السحابة؟
        var need=!rp||(!rOrder&&savedAt>0)||savedAt>rOts;
        Object.keys(titleStore.titles).forEach(function(id){if((titleStore.tts[id]||0)>(rTts[id]||0)||!rTitles[id])need=true;});
        if(orderChanged||titlesChanged){
          if(typeof buildSB==='function')buildSB();
          if(typeof populateCompareSelects==='function'){try{populateCompareSelects();}catch(_){ }}
          var tb=document.getElementById('tb-title');if(tb&&typeof cur!=='undefined'&&cur>=0&&library[cur])tb.textContent=library[cur].title;
          if(typeof toast==='function')toast('☁ وصل ترتيب/أسماء الكتب من جهازك الآخر');
        }
        if(!need)return true;
        if(savedAt<=0&&!Object.keys(titleStore.titles).length)return true;
        normalize();
        var payload={v:1,order:order.slice(),ots:savedAt,titles:titleStore.titles,orig:titleStore.orig,tts:titleStore.tts};
        return RC._rpc('rs_put',{p_hash:hash,p_reader:row,p_payload:payload,p_expected:remote?remote.updated_at:null},true).then(function(res){
          if(res&&res.ok)return true;
          if(res&&res.error==='conflict'&&n<4)return attempt(n+1);
          throw new Error((res&&res.error)||'put');
        });
      });
    }
    return attempt(0);
  }).then(function(ok){lastCloudPull=Date.now();return ok;});
}
function cloudSync(){
  if(cloudBusy){cloudAgain=true;return cloudBusy;}
  cloudBusy=cloudRun().catch(function(e){console.warn('book prefs cloud sync',e);return false;}).then(function(r){
    cloudBusy=null;if(cloudAgain){cloudAgain=false;cloudSync();}return r;
  });
  return cloudBusy;
}
function cloudSoon(){clearTimeout(cloudTimer);cloudTimer=setTimeout(cloudSync,1200);}
function cloudInit(){
  if(!window.ReaderCloud)return;
  cloudSync();
  document.addEventListener('visibilitychange',function(){
    if(document.visibilityState==='hidden'){clearTimeout(cloudTimer);if(cloudTimer)cloudSync();}
    else if(Date.now()-lastCloudPull>15000)cloudSync();
  });
  window.addEventListener('online',cloudSync);
}
function parseTitleMap(value){
  try{
    var data=typeof value==='string'?JSON.parse(value):value;
    if(!data||typeof data!=='object'||Array.isArray(data))return Object.create(null);
    var out=Object.create(null);
    Object.keys(data).forEach(function(id){if(typeof data[id]==='string'){var title=data[id].trim().slice(0,300);if(title)out[id]=title;}});
    return out;
  }catch(_){return Object.create(null);}
}
function baseKey(){return (typeof LOCAL_STORAGE_KEY==='string'?LOCAL_STORAGE_KEY:'reader');}
function titleStorageKeyV1(){return baseKey()+'_book_titles_v1';}
function titleStoreKey(){return baseKey()+'_book_titles_v2';}
function readTitleSeed(){var node=document.getElementById('reader-book-title-data');return parseTitleMap(node?node.textContent:'{}');}
// أسماء الكتب الآن تغيير حقيقي في library[].title؛ هذا المخزن يعيد تطبيقها عند كل فتح، و orig يحفظ الاسم الذي كان قبل أول تغيير.
function normTitleStore(v){return {titles:parseTitleMap(v&&v.titles),orig:parseTitleMap(v&&v.orig),tts:tmap(v&&v.tts),ts:Number(v&&v.ts)||0,m:(v&&v.m)?1:0,migrated:false};}
function loadTitleStore(){
  var s=null;
  try{var raw=localStorage.getItem(titleStoreKey());if(raw!==null)s=normTitleStore(JSON.parse(raw));}catch(_){ }
  if(!s)s=normTitleStore(null);
  if(!s.m){
    // ترحيل أسماء النسخة القديمة (كانت طبقة عرض محلية فقط) لتصير أسماء حقيقية
    var old=readTitleSeed();
    try{var rawOld=localStorage.getItem(titleStorageKeyV1());if(rawOld!==null){var m=parseTitleMap(rawOld);Object.keys(m).forEach(function(id){old[id]=m[id];});}}catch(_){ }
    Object.keys(old).forEach(function(id){if(!s.titles[id]){s.titles[id]=old[id];s.tts[id]=1;}});
    s.m=1;s.migrated=true;
  }
  return s;
}
var titleStore=loadTitleStore();
function titleRecord(){return {v:2,m:1,titles:titleStore.titles,orig:titleStore.orig,tts:titleStore.tts,ts:titleStore.ts};}
function persistTitles(){
  titleStore.ts=Math.max(Date.now(),titleStore.ts+1);
  var ok=writeTitleStore();
  cloudSoon();
  return ok;
}
function writeTitleStore(){
  var ok=true;
  try{localStorage.setItem(titleStoreKey(),JSON.stringify(titleRecord()));}catch(_){ok=false;}
  var rec=titleRecord();orderDb('readwrite',function(store){store.put(rec,titleStoreKey());});
  if(ok){try{localStorage.removeItem(titleStorageKeyV1());}catch(_){ }}
  return ok;
}
function applyTitles(){
  var changed=false;
  library.forEach(function(book){
    if(!book||!book.id)return;
    var t=titleStore.titles[book.id];
    if(t&&book.title!==t){
      if(!titleStore.orig[book.id])titleStore.orig[book.id]=String(book.title||'').slice(0,300);
      book.title=t;changed=true;
    }
  });
  return changed;
}
function restoreTitleBackup(){
  var tsAtOpen=titleStore.ts;
  orderDb('readonly',function(store){
    var request=store.get(titleStoreKey());
    request.onsuccess=function(){
      var b=request.result;
      if(!b||!b.titles||Number(b.ts||0)<=titleStore.ts||titleStore.ts!==tsAtOpen)return;
      titleStore=normTitleStore(b);titleStore.m=1;
      try{localStorage.setItem(titleStoreKey(),JSON.stringify(titleRecord()));}catch(_){ }
      applyTitles();if(typeof buildSB==='function')buildSB();
    };
  });
}
function decorateTitles(bl){
  var books=new Map();library.forEach(function(book){if(book&&book.id)books.set(book.id,book);});
  bl.querySelectorAll('.bi[data-book-id]').forEach(function(row){
    var book=books.get(row.getAttribute('data-book-id')),label=row.querySelector('.bi-title');
    if(label&&book){label.title=book.title;label.setAttribute('aria-label',book.title);row.title=book.title;}
  });
}
function afterTitleChange(){
  if(typeof libraryDirty!=='undefined')libraryDirty=true;
  if(typeof updateLibrarySaveIndicator==='function')updateLibrarySaveIndicator();
  if(typeof buildSB==='function')buildSB();
  if(typeof populateCompareSelects==='function'){try{populateCompareSelects();}catch(_){ }}
  var tb=document.getElementById('tb-title');
  if(tb&&typeof cur!=='undefined'&&cur>=0&&library[cur])tb.textContent=library[cur].title;
}
var titleEditor=null;
function ensureTitleEditor(){
  if(titleEditor)return titleEditor;
  var style=document.createElement('style');style.id='reader-book-title-style';
  style.textContent='#reader-book-title-open{display:block;width:calc(100% - 20px);margin:8px 10px;padding:8px 10px;border:1px solid var(--gold);border-radius:5px;background:var(--bg2);color:var(--gold);font:12px sans-serif;cursor:pointer}#reader-book-title-overlay{position:fixed;inset:0;z-index:1200;display:none;align-items:center;justify-content:center;padding:12px;background:rgba(0,0,0,.65);direction:rtl}#reader-book-title-dialog{width:min(680px,100%);max-height:calc(100vh - 24px);display:flex;flex-direction:column;background:var(--bg2);color:var(--text);border:1px solid var(--gold);border-radius:9px;box-shadow:0 10px 40px #0009;padding:14px;box-sizing:border-box;font-family:sans-serif}#reader-book-title-head{display:flex;align-items:center;justify-content:space-between;gap:10px}#reader-book-title-head h2{font-size:16px;margin:0 0 8px;color:var(--gold)}#reader-book-title-close{font-size:20px;padding:4px 10px;border:1px solid var(--border);border-radius:5px;background:none;color:var(--text);cursor:pointer}#reader-book-title-help{font-size:12px;line-height:1.6;color:var(--text2);margin:4px 0 10px}#reader-book-title-search{box-sizing:border-box;width:100%;padding:10px;border:1px solid var(--border);border-radius:5px;background:var(--bg3);color:var(--text);font-size:16px;margin-bottom:8px}#reader-book-title-list{overflow:auto;min-height:80px;max-height:58vh;border:1px solid var(--border);border-radius:5px;padding:4px}#reader-book-title-list .rbt-row{display:block;padding:8px;border-bottom:1px solid var(--border)}#reader-book-title-list .rbt-row:last-child{border-bottom:0}#reader-book-title-list input{box-sizing:border-box;width:100%;padding:8px;border:1px solid var(--border);border-radius:4px;background:var(--bg3);color:var(--text);font-size:16px}#reader-book-title-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}#reader-book-title-actions button{flex:1;min-width:110px;padding:11px;border:1px solid var(--border);border-radius:5px;background:var(--bg3);color:var(--text);font-size:14px;cursor:pointer}#reader-book-title-actions .rbt-save{border-color:var(--gold);color:var(--gold)}';
  (document.head||document.documentElement).appendChild(style);
  var trigger=document.createElement('button');trigger.id='reader-book-title-open';trigger.type='button';trigger.textContent='✎ تغيير أسماء الكتب';trigger.title='تغيير اسم الكتاب فعلياً في هذا القارئ';
  var bl=document.getElementById('bl');if(bl&&bl.parentNode)bl.parentNode.insertBefore(trigger,bl);
  var overlay=document.createElement('div');overlay.id='reader-book-title-overlay';
  var dialog=document.createElement('div');dialog.id='reader-book-title-dialog';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','reader-book-title-heading');
  var head=document.createElement('div');head.id='reader-book-title-head';
  var heading=document.createElement('h2');heading.id='reader-book-title-heading';heading.textContent='✎ تغيير أسماء الكتب';
  var close=document.createElement('button');close.id='reader-book-title-close';close.type='button';close.setAttribute('aria-label','إغلاق');close.textContent='×';head.appendChild(heading);head.appendChild(close);
  var help=document.createElement('p');help.id='reader-book-title-help';help.textContent='عدّل الاسم ثم اضغط «حفظ الأسماء». يتغيّر اسم الكتاب فعلاً (الفهرس، عنوان الكتاب، قوائم المقارنة والتصدير) ويُحفظ على هذا الجهاز. نص الكتاب لا يتأثر.';
  var search=document.createElement('input');search.id='reader-book-title-search';search.type='search';search.placeholder='ابحث باسم الكتاب…';search.setAttribute('aria-label','ابحث عن كتاب لإعادة تسميته');
  var list=document.createElement('div');list.id='reader-book-title-list';
  var actions=document.createElement('div');actions.id='reader-book-title-actions';
  var cancel=document.createElement('button');cancel.type='button';cancel.textContent='إلغاء';
  var save=document.createElement('button');save.type='button';save.className='rbt-save';save.textContent='حفظ الأسماء';
  actions.appendChild(cancel);actions.appendChild(save);dialog.appendChild(head);dialog.appendChild(help);dialog.appendChild(search);dialog.appendChild(list);dialog.appendChild(actions);overlay.appendChild(dialog);document.body.appendChild(overlay);
  var entries=[];
  function filterRows(){var q=search.value.trim().toLocaleLowerCase();entries.forEach(function(entry){entry.row.hidden=!!q&&!(entry.book.title+' '+entry.input.value).toLocaleLowerCase().includes(q);});}
  function fillRows(){list.replaceChildren();entries=[];library.forEach(function(book){
    var row=document.createElement('label');row.className='rbt-row';
    var input=document.createElement('input');input.type='text';input.maxLength=300;input.value=book.title;input.setAttribute('aria-label','اسم الكتاب: '+book.title);
    input.addEventListener('input',filterRows);row.appendChild(input);list.appendChild(row);entries.push({row:row,input:input,book:book});
  });filterRows();}
  function hide(){overlay.style.display='none';document.removeEventListener('keydown',onKey);}
  function onKey(e){if(e.key==='Escape')hide();}
  function open(){fillRows();search.value='';filterRows();overlay.style.display='flex';document.addEventListener('keydown',onKey);search.focus();}
  close.addEventListener('click',hide);cancel.addEventListener('click',hide);overlay.addEventListener('click',function(e){if(e.target===overlay)hide();});
  trigger.addEventListener('click',open);search.addEventListener('input',filterRows);
  save.addEventListener('click',function(){
    var n=0;
    entries.forEach(function(entry){
      var book=entry.book,value=entry.input.value.trim().slice(0,300);
      if(!value||value===book.title)return;
      if(!titleStore.orig[book.id])titleStore.orig[book.id]=String(book.title||'').slice(0,300);
      book.title=value;n++;
      titleStore.titles[book.id]=value;titleStore.tts[book.id]=Math.max(Date.now(),(titleStore.tts[book.id]||0)+1);
    });
    var ok=n?persistTitles():true;
    if(n)afterTitleChange();
    hide();
    if(typeof toast==='function')toast(!n?'لم يتغيّر أي اسم.':(ok?'✓ تم تغيير '+n+' اسم وحُفظت على هذا الجهاز.':'⚠ تغيّرت الأسماء لكن تعذّر حفظها محلياً؛ اضغط «📚 حفظ» لتنزيل نسخة تحملها.'));
  });
  titleEditor={overlay:overlay,open:open};return titleEditor;
}
function removeTitleEditorForSave(){
  if(!titleEditor)return false;
  if(titleEditor.overlay)titleEditor.overlay.remove();
  var trigger=document.getElementById('reader-book-title-open');if(trigger)trigger.remove();
  var style=document.getElementById('reader-book-title-style');if(style)style.remove();
  titleEditor=null;return true;
}
function wrapLegacyBuilder(){
  var original=window.buildSB;if(typeof original!=='function'||original.__readerBookOrderWrapped)return;
  var wrapped=function(){applyTitles();var result=original.apply(this,arguments),bl=document.getElementById('bl');if(bl){enhanceLegacyList(bl);decorateTitles(bl);}return result;};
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
  mergeVisible(ids.concat(rest)); rebuild();
}
function announce(message){ if(typeof toast==='function') toast(message); }
function hasFilteredRows(bl){ return Array.prototype.some.call(bl.querySelectorAll('.bi'),function(n){return n.style.display==='none';})||bl.querySelectorAll('.bi').length!==bookIds().length; }
function install(){
  if(typeof library==='undefined'||!Array.isArray(library)) return;
  normalize(); writeSeed();
  if(titleStore.migrated){ titleStore.migrated=false; persistTitles(); }
  applyTitles();
  restoreTitleBackup();
  var revisionAtOpen=orderRevision, timeAtOpen=savedAt;
  cloudInit();
  orderDb('readonly',function(store,db){
    var request=store.get(storageKey());
    request.onsuccess=function(){
      var backup=request.result;
      if(!backup||!Array.isArray(backup.order)||Number(backup.ts||0)<=Math.max(timeAtOpen,savedAt)||orderRevision!==revisionAtOpen)return;
      order=backup.order;savedAt=Number(backup.ts)||Date.now();normalize();
      try{localStorage.setItem(storageKey(),JSON.stringify(order));localStorage.setItem(storageTimeKey(),String(savedAt));}catch(_){ }
      writeSeed();if(typeof buildSB==='function')buildSB();
    };
  });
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
  ensureTitleEditor();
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
    var restoreTitleUI=removeTitleEditorForSave();
    try{
      if(window.__customReaderId&&window.ReaderCustom&&typeof ReaderCustom.update==='function') return saveCustom();
      return typeof originalSave==='function'?originalSave.apply(this,arguments):undefined;
    }finally{if(restoreTitleUI)ensureTitleEditor();}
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
window.ReaderBookOrder={getOrder:function(){return normalize().slice();},indices:indices,move:move,install:install,getTitles:function(){return Object.assign({},titleStore.titles);}};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();

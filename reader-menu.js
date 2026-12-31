/* reader-menu.js v10 — القائمة الجانبية المنسدلة للوحة الأدوات العلوية (مشتركة بين القراء العشرة)
 *
 * v10: خيار تحميل القارئ بكتبه مع الإشارات والتظليلات وملاحظاتها.
 * v9: القارئ المخصّص (المرفوع من الصفحة الرئيسية) يحمّل نسخته من السحابة بدل ملف الموقع.
 * v8: زر «⬇ تحميل القارئ» في مجموعة المكتبة: تحميل قارئ فارغ (القالب my_reader.html) لتعبئته بالكتب ورفعه كقارئ جديد،
 *     أو تحميل ملف القارئ الحالي كما هو منشور. الملف المحمَّل تُحوَّل فيه مسارات السكربتات النسبية (../x.js) إلى روابط
 *     الموقع الكاملة فيعمل على الهاتف والحاسوب، ويبقى صالحاً بعد رفعه إلى مجلد readers.
 *
 * الفكرة: اللوحة العلوية صارت شريطاً نحيفاً فيه الأهم فقط (☰ + بحث عالمي + ابحث هنا + زر «🧰 الأدوات»)،
 * وبقية الأزرار تنتقل — هي نفسها بمعرّفاتها ومستمعيها — إلى درج جانبي مقسَّم إلى مجموعات مطويّة بسهم صغير.
 * لا نعيد بناء أي زر ولا نغيّر نصّه، فكل ما تضيفه السكربتات الأخرى (reader-ai / reader-academic) أو
 * يغيّره القارئ لاحقاً (مثل «☀ نهار» ↔ «🌙 ليل») يبقى يعمل كما هو. ما يُضاف للشريط بعد البناء يُصنَّف تلقائياً.
 */
(function(){
'use strict';
if(window.__readerMenuLoaded) return; window.__readerMenuLoaded=true;

var STORE_KEY='rm_open_groups_v1';
function $(id){ return document.getElementById(id); }
function mk(tag,attrs,kids){
  var e=document.createElement(tag), k;
  for(k in (attrs||{})){
    if(k==='text') e.textContent=attrs[k];
    else if(k==='class') e.className=attrs[k];
    else e.setAttribute(k,attrs[k]);
  }
  (kids||[]).forEach(function(c){ if(c) e.appendChild(c); });
  return e;
}
function lsGet(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }
function lsSet(k,v){ try{ localStorage.setItem(k,v); }catch(e){} }

/* ---------- المجموعات (الترتيب = ترتيب الظهور) ---------- */
var GROUPS=[
  {id:'search', ico:'🔍', title:'البحث والفهارس'},
  {id:'read',   ico:'🔖', title:'القراءة والإشارات'},
  {id:'view',   ico:'🎨', title:'العرض والخط', keep:true},   // أزرار تُضغط مراراً (حجم الخط…) فلا يُغلق الدرج بعدها
  {id:'ai',     ico:'🧠', title:'الذكاء الاصطناعي'},   // أزرار إجراء: يُغلق الدرج بعدها ليظهر ما فتحته (اختيار المحرك قائمة منسدلة فلا يغلقه)
  {id:'cmp',    ico:'⚡', title:'المقارنة'},
  {id:'share',  ico:'📤', title:'المشاركة والحفظ'},
  {id:'lib',    ico:'📚', title:'المكتبة'},
  {id:'other',  ico:'⋯',  title:'أخرى'}
];
function oc(n){ return n.getAttribute&&n.getAttribute('onclick')||''; }
function txt(n){ return (n.textContent||'').trim(); }
function has(n,re){ return re.test(oc(n)); }

/* يعيد: {g:'مجموعة', pair:'مفتاح زوج'?} أو null إن كان العنصر يبقى في الشريط العلوي */
function classify(n){
  if(n.nodeType!==1) return null;
  if(n.id==='rm-open'||n.id==='tb-title'||n.id==='tb-home') return null;   // يبقى في الشريط: ☰ و🏠 الرئيسية و🧰 الأدوات
  if(n.tagName==='INPUT'||n.tagName==='SCRIPT'||n.tagName==='STYLE') return null;
  if(n.tagName==='BUTTON'&&txt(n)==='☰') return null;            // مفتاح قائمة الكتب الجانبية: يبقى
  if(n.hasAttribute('data-rm-group')){
    var explicit=n.getAttribute('data-rm-group');
    if(GROUPS.some(function(g){return g.id===explicit;})) return {g:explicit};
  }
  if(has(n,/\b(openSP|toggleFind)\(/)) return {g:'search'};
  if(n.id==='reader-research-wrap') return {g:'ai'};   // منصات البحث العلمي ضمن الذكاء الاصطناعي
  if(has(n,/\b(openSearch2|openBookToc|openEntities)\(/)) return {g:'search'};
  if(has(n,/\b(toggleBM|addBM|openNotes|openTimeline|openStats)\(/)) return {g:'read'};
  if(has(n,/\bnav\(-?1\)/)) return {g:'read',pair:'nav'};
  if(has(n,/\bchFS\(/)) return {g:'view',pair:'fs'};
  if(n.id==='theme-btn'||n.id==='contrast-btn'||n.id==='chunk-size-btn'||has(n,/\bfixTranslateDir\(/)) return {g:'view'};
  if(has(n,/\bopenAI\(/)||n.classList.contains('ai-sel')) return {g:'ai'};
  if(n.hasAttribute('data-rai')){
    var t=txt(n);
    if(/^📤/.test(t)) return {g:'share'};
    if(t==='⚙'||/^(📖|💡|🔎|🔬)/.test(t)) return {g:'ai'};
  }
  if(n.id==='split-btn'||n.id==='close-compare-btn') return {g:'cmp'};
  if(has(n,/\b(exportCurrentBook|exportUserData)\(/)||n.classList.contains('tb-pair')||n.id==='save-reader-btn') return {g:'share'};
  if(has(n,/\bopenAddBook\(/)||n.id==='rm-download-btn') return {g:'lib'};
  return {g:'other'};
}

/* ---------- الأنماط ---------- */
function injectCss(){
  if($('rm-style')) return;
  var css=[
  /* الشريط النحيف: أزرار أكبر وأوضح من السابق */
  '#tb1.tb-merged.rm-bar{gap:6px;padding:4px 8px 6px;align-items:stretch}',
  '#tb1.tb-merged.rm-bar>.tbtn{flex:1 1 auto;min-height:42px;font-size:14px;padding:6px 8px;display:inline-flex;align-items:center;justify-content:center}',
  '#tb1.tb-merged.rm-bar>#rm-open{flex:1.25 1 auto;border-color:var(--gold,#c8a45a);color:var(--gold,#c8a45a);font-weight:700}',
  '#rm-open[aria-expanded=true]{background:rgba(200,164,90,.15)}',
  /* الدرج */
  '#rm-back{position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:700;opacity:0;visibility:hidden;transition:opacity .22s,visibility .22s}',
  '#rm-back.show{opacity:1;visibility:visible}',
  '#rm-drawer{position:fixed;top:0;bottom:0;right:0;width:min(88vw,350px);z-index:710;display:flex;flex-direction:column;direction:rtl;',
  '  background:var(--bg2,#1b2330);color:var(--text,#eee);border-left:1px solid var(--border,#444);box-shadow:-6px 0 28px rgba(0,0,0,.5);',
  '  height:100vh;height:100dvh;transform:translateX(104%);visibility:hidden;transition:transform .24s ease,visibility .24s;font-family:sans-serif}',
  '#rm-drawer.show{transform:none;visibility:visible}',
  '#rm-head{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--border,#444);flex-shrink:0}',
  '#rm-head strong{flex:1;font-size:16px;color:var(--gold,#c8a45a)}',
  '#rm-close{min-width:42px;min-height:42px;font-size:18px;background:none;color:inherit;border:1px solid var(--border,#444);border-radius:6px;cursor:pointer}',
  '#rm-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:6px 0 24px}',
  '.rm-g{border-bottom:1px solid var(--border,#444)}',
  '.rm-gh{display:flex;align-items:center;gap:10px;width:100%;min-height:52px;padding:10px 14px;background:none;border:0;color:inherit;',
  '  font:inherit;font-size:16px;text-align:right;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}',
  '.rm-gh:active{background:rgba(200,164,90,.1)}',
  '.rm-gi{font-size:20px;width:26px;text-align:center}',
  '.rm-gt{flex:1}',
  '.rm-gc{font-size:12px;color:var(--text2,#9aa);background:var(--bg3,#2a3444);border-radius:10px;padding:1px 8px}',
  '.rm-ar{font-size:15px;color:var(--text2,#9aa);transition:transform .2s}',
  '.rm-g.open>.rm-gh .rm-ar{transform:rotate(180deg)}',
  '.rm-g.open>.rm-gh{color:var(--gold,#c8a45a)}',
  '.rm-gb{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:4px 12px 14px}',
  '.rm-gb[hidden]{display:none}',
  '.rm-gb .tbtn,.rm-gb .reader-research-trigger{flex:none!important;width:100%;min-height:46px;padding:8px 6px;font-size:14px;white-space:normal;line-height:1.35;',
  '  display:flex;align-items:center;justify-content:center;text-align:center;box-sizing:border-box;touch-action:manipulation}',
  '.rm-sl{grid-column:1/-1;font-size:13px;color:var(--text2,#9aa);padding:4px 2px 0}',
  '.rm-gb .ai-sel{grid-column:1/-1;width:100%;min-height:46px;font-size:14px;padding:0 8px;box-sizing:border-box;appearance:auto;',
  '  background:var(--bg3,#2a3444);color:var(--blue,#7aa6c6);border:1px solid var(--blue,#7aa6c6);border-radius:4px;font-family:sans-serif}',
  '.rm-gb [onclick*="openAI("]{grid-column:1/-1}',
  '.rm-pair[data-rm-pair=fs] .tbtn{direction:ltr}',
  '.rm-gb .ai-b{border-color:var(--blue,#7aa6c6);color:var(--blue,#7aa6c6)}',
  '.rm-gb .reader-research-wrap{grid-column:1/-1;display:block}',
  '.rm-pair,.rm-gb .tb-pair{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;gap:8px}',
  '.rm-gb>.tbtn:last-child:nth-child(odd){grid-column:1/-1}',
  '.rm-gb #save-reader-btn,.rm-gb .tb-pair .tbtn{min-width:0}',
  /* كل اللوحات الجانبية: تكبير عام (zoom) لأن خطوطها 10–13px؛ لوحة التحليل العميق لها قواعدها الخاصة أدناه */
  '@media (max-width:700px){',
  '.rpanel{width:min(460px,97vw)!important}',
  '.rpanel{height:100vh;height:100dvh}',
  '.rpanel .rp-body{min-height:0;overscroll-behavior:contain}',
  '#abp .rp-body{padding-bottom:110px!important}',
  '.rpanel:not(#aip)>*{zoom:1.3}',
  '.rpanel:not(#aip) .rp-head .tbtn{min-height:40px}',
  '}',
  /* لوحة «التحليل العميق»: خط وخانات أكبر لسهولة القراءة على الهاتف */
  '#aip .rp-head{padding:14px 16px}',
  '#aip .rp-head h2{font-size:20px!important}',
  '#aip .rp-head .tbtn{min-width:46px;min-height:46px;font-size:18px}',
  '#aip .rp-body{padding:14px 16px!important;font-size:17px}',
  '#aip .rp-body>div[style*="gold"]{font-size:18px!important;line-height:1.6}',
  '#aip .ai-section{margin-bottom:18px}',
  '#aip .ai-section h4{font-size:16px!important;letter-spacing:0!important;text-transform:none!important;margin-bottom:10px!important;padding-bottom:6px!important}',
  '#aip #ent-tags{display:flex;flex-wrap:wrap;gap:8px}',
  '#aip .ai-tag{font-size:16px!important;padding:8px 14px!important;margin:0!important;border-radius:18px!important;line-height:1.3}',
  '#aip .ai-snippet{font-size:16px!important;line-height:1.8;padding:12px 14px!important}',
  '#aip .ai-btn{font-size:17px!important;min-height:54px;padding:12px!important;line-height:1.4;white-space:normal}',
  '#aip .ai-section>div:not(#ent-tags){font-size:14px!important;margin-top:6px}',
  '#aip .empty-panel{font-size:17px!important;padding:20px!important}',
  /* نافذة «تحميل القارئ» */
  '#rm-dl-back{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:720;display:none;align-items:center;justify-content:center;padding:14px}',
  '#rm-dl-back.show{display:flex}',
  '#rm-dl{direction:rtl;width:min(94vw,430px);max-height:92vh;max-height:92dvh;overflow-y:auto;background:var(--bg2,#1b2330);color:var(--text,#eee);',
  '  border:1px solid var(--border,#444);border-radius:10px;padding:14px;font-family:sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.6)}',
  '#rm-dl-head{display:flex;align-items:center;gap:8px}',
  '#rm-dl-head strong{flex:1;font-size:17px;color:var(--gold,#c8a45a)}',
  '#rm-dl-x{min-width:42px;min-height:42px;font-size:18px;background:none;color:inherit;border:1px solid var(--border,#444);border-radius:6px;cursor:pointer}',
  '.rm-dl-o{display:block;width:100%;text-align:right;margin:10px 0 0;padding:12px;border:1px solid var(--gold,#c8a45a);border-radius:8px;',
  '  background:var(--bg3,#2a3444);color:inherit;font:inherit;font-size:15px;cursor:pointer;touch-action:manipulation}',
  '.rm-dl-o strong{display:block;font-size:16px;color:var(--gold,#c8a45a);margin-bottom:4px}',
  '.rm-dl-o small{display:block;font-size:13px;line-height:1.7;color:var(--text2,#9aa)}',
  '.rm-dl-o[disabled]{opacity:.55}',
  '#rm-dl-st{margin-top:12px;font-size:14px;line-height:1.7;min-height:1.4em}',
  '#rm-dl-note{margin-top:8px;font-size:12px;line-height:1.7;color:var(--text2,#9aa)}',
  '@media (prefers-reduced-motion:reduce){#rm-drawer,#rm-back,.rm-ar{transition:none}}'
  ].join('\n');
  var st=mk('style',{id:'rm-style'}); st.textContent=css; document.head.appendChild(st);
}

/* ---------- تحميل القارئ ---------- */
var SITE_BASE='https://alya71712-svg.github.io/readers/';   // جذر الموقع المنشور (حيث توجد سكربتات القراء المشتركة)
var dlBack=null, dlStatus=null, dlBtns=[];

/* مسار ملف يُجلب بنسبة هذه الصفحة (القارئ في readers/ والقالب بجانبه)؛ خارج http(s) (مثل file://) نرجع لعنوان الموقع */
function fetchUrl(file){
  try{ if(/^https?:$/.test(location.protocol)) return new URL(file,location.href).href; }catch(e){}
  return SITE_BASE+'readers/'+file;
}
/* السكربتات المشتركة تُحمَّل في القارئات بمسار نسبي (../reader-ai.js…) فلا يعمل الملف خارج مجلد readers؛
   نحوّلها إلى روابط الموقع الكاملة في النسخة المحمَّلة فقط، فتعمل على الهاتف/الحاسوب وتبقى صالحة بعد الرفع لمجلد readers */
function absolutizeScripts(html){
  return html.replace(/(<script\b[^>]*?\bsrc="|<link\b[^>]*?\bhref=")\.\.\//g,function(m,a){ return a+SITE_BASE; });
}
function setDlStatus(msg,bad){
  if(!dlStatus) return;
  dlStatus.textContent=msg||''; dlStatus.style.color=bad?'var(--red,#e07a7a)':'inherit';
}
function setDlBusy(b){ dlBtns.forEach(function(x){ if(b) x.setAttribute('disabled',''); else x.removeAttribute('disabled'); }); }
function saveHtmlFile(name,text){
  var blob=new Blob([text],{type:'text/html;charset=utf-8'});
  var a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; a.style.display='none';
  document.body.appendChild(a); a.click();
  setTimeout(function(){ try{ URL.revokeObjectURL(a.href); }catch(e){} a.remove(); },60000);
  return blob.size;
}
function fmtSize(n){ return n>=1048576?(n/1048576).toFixed(1)+' ميجابايت':Math.max(1,Math.round(n/1024))+' كيلوبايت'; }
/* كل «قارئ فارغ» بمفتاح حفظ خاص به، كي لا تختلط كتبه وإشاراته مع القالب أو مع قارئ فارغ آخر */
function freshKey(html){
  if(html.indexOf("'myreader_userdata_template_base_v1'")<0) throw new Error('لم أجد مفتاح الحفظ في القالب');
  var id='r'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
  return html.split('template_base').join(id);
}
function downloadReader(kind){
  var today=new Date().toISOString().slice(0,10), name, url, mine=kind==='mine';
  if(mine&&!library.length){ setDlStatus('✕ لا كتب ظاهرة بعد. انتظر وصول كتبك ثم أعد المحاولة.',true); return; }
  var finish=function(html,fname){
    var done='';
    if(mine){
      html=embedPersonal(html);
      fname=fname.replace(/\.html?$/i,'').replace(/_\d{4}-\d\d-\d\d$/,'')+'_mine_'+today+'.html';
      done=' فيه '+library.length+' كتاباً و'+bookmarks.length+' إشارة/تظليلاً.';
    }
    if(kind==='empty') html=freshKey(html);
    var size=saveHtmlFile(fname,absolutizeScripts(html));
    setDlStatus('✓ نزّل المتصفح الملف «'+fname+'» ('+fmtSize(size)+').'+done+' ابحث عنه في مجلد التنزيلات.',false);
  };
  if(kind==='empty'){ url=fetchUrl('my_reader.html'); name='new_reader_'+today+'.html'; }
  else if(window.__customReaderId&&window.ReaderCustom){   // قارئ مخصّص: ملفه في السحابة (نسخة محلية إن وُجدت)
    // اسم لاتيني دائماً: بعض المتصفحات تُسقط الاسم العربي فيخرج الملف بلا امتداد .html فلا يمكن رفعه لاحقاً.
    // التعرّف على القارئ عند إعادة رفعه يتم من مفتاحه داخل الملف لا من اسمه.
    var cname='reader_'+window.__customReaderId+'_'+today+'.html';
    setDlBusy(true); setDlStatus('جارٍ تجهيز الملف…',false);
    window.ReaderCustom.getFreshHtml(window.__customReaderId,function(t){ setDlStatus(t,false); }).then(function(html){
      finish(html,cname);
    }).catch(function(e){
      setDlStatus('✕ تعذّر التحميل: '+((e&&e.message)||e),true);
    }).then(function(){ setDlBusy(false); });
    return;
  }
  else{
    if(!/^https?:$/.test(location.protocol)){ setDlStatus('افتح القارئ من الموقع أولاً ليمكن تحميله، أو اختر «قارئ فارغ».',true); return; }
    url=location.origin+location.pathname;
    try{ name=decodeURIComponent(location.pathname.split('/').pop()||''); }catch(e){ name=''; }
    if(!/\.html?$/i.test(name)) name='reader_'+today+'.html';
  }
  setDlBusy(true); setDlStatus('جارٍ التحميل… قد يستغرق ملف كبير بعض الوقت.',false);
  fetch(url,{cache:'no-store'}).then(function(r){
    if(!r.ok) throw new Error('HTTP '+r.status);
    return r.text();
  }).then(function(html){
    if(!/<\/html>\s*$/i.test(html)||html.indexOf('<body')<0) throw new Error('الملف المستلم غير مكتمل');
    finish(html,name);
  }).catch(function(e){
    setDlStatus('✕ تعذّر التحميل: '+((e&&e.message)||e)+' — تحقق من الاتصال ثم أعد المحاولة.',true);
  }).then(function(){ setDlBusy(false); });
}
/* نسخة شخصية: ملف القارئ المنشور + الكتب الظاهرة الآن + الإشارات والتظليلات وملاحظاتها.
   library نص JS لا تلمسه ترجمة كروم، فتُحفظ الكتب بلغتها الأصلية. */
function embedPersonal(html){
  var jsonTag=function(id,data){ return '<script type="application/json" id="'+id+'">'+toEmbeddableJSON(data)+'</scr'+'ipt>'; };
  var libRe=/<script[^>]*\bid="library-data"[^>]*>[\s\S]*?<\/script>/;
  if(!libRe.test(html)) throw new Error('لم أجد موضع الكتب في ملف القارئ');
  var pe=null; try{ pe=localStorage.getItem(LOCAL_STORAGE_KEY+'_paraedits'); }catch(e){}
  var seed={ id:Date.now().toString(36), paraedits:pe, data:{
    _type:'my-reader-userdata', _version:1, bookmarks:bookmarks, notes:notes, savedThemes:savedThemes,
    readStatus:readStatus, readingPosition:readingPosition,
    lastBookId:(cur>=0&&library[cur])?library[cur].id:null } };
  var parts=jsonTag('library-data',library)+'\n'+jsonTag('reader-userdata-seed',seed);
  if(window.ReaderBookOrder) parts+='\n'+jsonTag('reader-book-order-data',ReaderBookOrder.getOrder());
  html=html.replace(/<script[^>]*\bid="(?:reader-userdata-seed|reader-book-order-data)"[^>]*>[\s\S]*?<\/script>/g,'');
  return html.replace(libRe,function(){ return parts; });
}
function closeDownloadDialog(){ if(dlBack) dlBack.classList.remove('show'); }
function openDownloadDialog(){
  if(!dlBack){
    var x=mk('button',{type:'button',id:'rm-dl-x','aria-label':'إغلاق',text:'✕'});
    var oEmpty=mk('button',{type:'button',class:'rm-dl-o'},[
      mk('strong',{text:'📄 قارئ فارغ للتعبئة'}),
      mk('small',{text:'قالب بلا كتب. أضف إليه كتبك ثم اضغط «📚 حفظ» ليُحفظ الملف بكتبه، ثم ارفعه إلى مجلد readers في المستودع وسجّله في index.html ليظهر قارئاً جديداً في المكتبة.'})]);
    var oMine=mk('button',{type:'button',class:'rm-dl-o'},[
      mk('strong',{text:'📝 هذا القارئ مع كتبي وإشاراتي وتظليلاتي'}),
      mk('small',{text:'نسخة شخصية فيها الكتب الظاهرة الآن والإشارات والتظليلات وملاحظاتها. لا ترفعها إلى المستودع العام ولا تشاركها: فيها ملاحظاتك ونصوص كتبك.'})]);
    var oThis=mk('button',{type:'button',class:'rm-dl-o'},[
      mk('strong',{text:'📥 هذا القارئ كما هو منشور'}),
      mk('small',{text:'ملف القارئ كما في الموقع، بلا كتبك ولا إشاراتك ولا تظليلاتك.'})]);
    dlStatus=mk('div',{id:'rm-dl-st',role:'status','aria-live':'polite'});
    var box=mk('div',{id:'rm-dl',role:'dialog','aria-label':'تحميل القارئ'},[
      mk('div',{id:'rm-dl-head'},[mk('strong',{text:'⬇ تحميل القارئ'}),x]),
      oMine,oEmpty,oThis,dlStatus,
      mk('div',{id:'rm-dl-note',text:'يعمل الملف المحمَّل على الهاتف أو الحاسوب، لكنه يحتاج اتصالاً بالإنترنت لتحميل سكربتات القارئ المشتركة (القائمة والذكاء والمزامنة) من الموقع.'})]);
    dlBack=mk('div',{id:'rm-dl-back',translate:'no'},[box]);
    document.body.appendChild(dlBack);
    dlBtns=[oMine,oEmpty,oThis];
    oMine.addEventListener('click',function(){ downloadReader('mine'); });
    oEmpty.addEventListener('click',function(){ downloadReader('empty'); });
    oThis.addEventListener('click',function(){ downloadReader('this'); });
    x.addEventListener('click',closeDownloadDialog);
    dlBack.addEventListener('click',function(e){ if(e.target===dlBack) closeDownloadDialog(); });
    document.addEventListener('keydown',function(e){ if(e.key==='Escape') closeDownloadDialog(); });
  }
  setDlStatus('',false); setDlBusy(false);
  dlBack.classList.add('show');
}

/* ---------- البناء ---------- */
var tb1=null, drawer=null, back=null, openBtn=null, bodyEl=null, groupEls={}, lastFocus=null, built=false;

function openSet(){ try{ return JSON.parse(lsGet(STORE_KEY)||'[]')||[]; }catch(e){ return []; } }
function saveOpenSet(){
  var a=[]; Object.keys(groupEls).forEach(function(id){ if(groupEls[id].sec.classList.contains('open')) a.push(id); });
  lsSet(STORE_KEY,JSON.stringify(a));
}
function setGroupOpen(id,open){
  var g=groupEls[id]; if(!g) return;
  g.sec.classList.toggle('open',open);
  g.hd.setAttribute('aria-expanded',open?'true':'false');
  if(open) g.bd.removeAttribute('hidden'); else g.bd.setAttribute('hidden','');
}
function updateCounts(){
  Object.keys(groupEls).forEach(function(id){
    var g=groupEls[id], n=g.bd.querySelectorAll('button,select').length;
    g.cnt.textContent=n; g.sec.style.display=n?'':'none';
  });
}
function ensureGroup(id){
  if(groupEls[id]) return groupEls[id];
  var def=GROUPS.filter(function(x){ return x.id===id; })[0]; if(!def) return null;
  var bd=mk('div',{class:'rm-gb',hidden:'','data-rm-g':id,id:'rm-gb-'+id});
  var cnt=mk('span',{class:'rm-gc',text:'0'});
  var hd=mk('button',{type:'button',class:'rm-gh','aria-expanded':'false','aria-controls':'rm-gb-'+id},[
    mk('span',{class:'rm-gi',text:def.ico}),mk('span',{class:'rm-gt',text:def.title}),cnt,mk('span',{class:'rm-ar',text:'▾'})]);
  var sec=mk('section',{class:'rm-g','data-rm-sec':id},[hd,bd]);
  hd.addEventListener('click',function(){
    setGroupOpen(id,!sec.classList.contains('open')); saveOpenSet();
  });
  groupEls[id]={sec:sec,hd:hd,bd:bd,cnt:cnt,def:def};
  // ترتيب ثابت حسب GROUPS
  var order=GROUPS.map(function(x){ return x.id; }), idx=order.indexOf(id), ref=null;
  for(var i=idx+1;i<order.length&&!ref;i++){ if(groupEls[order[i]]) ref=groupEls[order[i]].sec; }
  bodyEl.insertBefore(sec,ref);
  return groupEls[id];
}
function place(n){
  var c=classify(n); if(!c) return false;
  var g=ensureGroup(c.g); if(!g) return false;
  if(n.tagName==='BUTTON'&&txt(n)==='⚙') n.textContent='⚙ إعدادات الذكاء';
  if(n.tagName==='BUTTON'&&c.pair==='nav'){   // ◀ ▶ وحدهما غير مفهومتين: هما تنقّل بين الكتب
    if(has(n,/nav\(-1\)/)){ n.textContent='◀ الكتاب السابق'; n.title='الكتاب السابق في المكتبة'; }
    else{ n.textContent='الكتاب التالي ▶'; n.title='الكتاب التالي في المكتبة'; }
  }
  if(c.pair){
    var pid='rm-pair-'+c.pair, pr=g.bd.querySelector('[data-rm-pair="'+c.pair+'"]');
    if(!pr){ pr=mk('div',{class:'rm-pair','data-rm-pair':c.pair,id:pid}); g.bd.appendChild(pr); }
    pr.appendChild(n);
  }else{
    if(n.tagName==='SELECT'&&n.classList.contains('ai-sel')){   // عنوان القائمة: «الذكاء المدمج»، وخياراتها Gemini / الذكاء المجاني
      g.bd.appendChild(mk('label',{class:'rm-sl','for':n.id||(n.id='rm-ai-sel'),text:'🧠 الذكاء المدمج — اختر المحرك:'}));
    }
    g.bd.appendChild(n);
  }
  return true;
}
function sweep(){
  if(!tb1) return;
  Array.prototype.slice.call(tb1.children).forEach(function(n){ place(n); });
  var rw=$('reader-research-wrap');   // عنصر بعرض كامل: في آخر مجموعة الذكاء كي تتوازن بقية الأزرار في صفوف مزدوجة
  if(rw&&groupEls.ai&&rw.parentNode===groupEls.ai.bd&&rw!==groupEls.ai.bd.lastChild) groupEls.ai.bd.appendChild(rw);
  updateCounts();
}

function openDrawer(){
  if(!built) return;
  lastFocus=document.activeElement;
  drawer.classList.add('show'); back.classList.add('show');
  openBtn.setAttribute('aria-expanded','true');
  try{ $('rm-close').focus({preventScroll:true}); }catch(e){}
}
function closeDrawer(noFocus){
  if(!built||!drawer.classList.contains('show')) return;
  drawer.classList.remove('show'); back.classList.remove('show');
  openBtn.setAttribute('aria-expanded','false');
  if(!noFocus){ try{ (lastFocus&&lastFocus.focus)?lastFocus.focus({preventScroll:true}):openBtn.focus({preventScroll:true}); }catch(e){} }
}

function build(){
  if(built) return;
  tb1=$('tb1'); if(!tb1||!document.body) return;
  injectCss();
  tb1.classList.add('rm-bar');
  var closeBtn=mk('button',{type:'button',id:'rm-close','aria-label':'إغلاق القائمة',text:'✕'});
  bodyEl=mk('div',{id:'rm-body'});
  drawer=mk('aside',{id:'rm-drawer',role:'dialog','aria-label':'أدوات القارئ',translate:'no'},[
    mk('div',{id:'rm-head'},[mk('strong',{text:'🧰 أدوات القارئ'}),closeBtn]),bodyEl]);
  back=mk('div',{id:'rm-back',translate:'no'});
  document.body.appendChild(back); document.body.appendChild(drawer);

  openBtn=mk('button',{type:'button',class:'tbtn',id:'rm-open',translate:'no','aria-haspopup':'dialog','aria-expanded':'false',
    'aria-controls':'rm-drawer',title:'فتح قائمة الأدوات',text:'🧰 الأدوات'});
  openBtn.addEventListener('click',function(e){ e.stopPropagation(); if(drawer.classList.contains('show')) closeDrawer(); else openDrawer(); });
  tb1.appendChild(openBtn);

  // زر التحميل: يُصنَّف تلقائياً في مجموعة «المكتبة» عبر sweep()
  var dlOpen=mk('button',{type:'button',class:'tbtn',id:'rm-download-btn',translate:'no',title:'تحميل قارئ فارغ للتعبئة، أو تحميل هذا القارئ',text:'⬇ تحميل القارئ'});
  dlOpen.addEventListener('click',openDownloadDialog);
  tb1.appendChild(dlOpen);

  sweep();
  var saved=openSet();
  Object.keys(groupEls).forEach(function(id){ setGroupOpen(id,saved.indexOf(id)>=0); });

  closeBtn.addEventListener('click',function(){ closeDrawer(); });
  back.addEventListener('click',function(){ closeDrawer(); });
  document.addEventListener('keydown',function(e){ if(e.key==='Escape') closeDrawer(); });

  // بعد ضغط أي زر إجراء يُغلق الدرج ليظهر ما فتحه — إلا مجموعة «العرض والخط» ومنصات البحث العلمي (نافذتها تُثبَّت على زرّها)
  drawer.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('button'); if(!b||b.classList.contains('rm-gh')||b.id==='rm-close') return;
    if(b.closest('#reader-research-wrap')) return;
    var gb=b.closest('.rm-gb'), id=gb&&gb.getAttribute('data-rm-g');
    if(id&&groupEls[id]&&groupEls[id].def.keep) return;
    setTimeout(function(){ closeDrawer(true); },0);
  });
  // سحبة نحو اليمين (خارج الشاشة) تُغلق الدرج
  var sx=0, sy=0, tr=false;
  drawer.addEventListener('touchstart',function(e){ var t=e.touches[0]; sx=t.clientX; sy=t.clientY; tr=true; },{passive:true});
  drawer.addEventListener('touchend',function(e){
    if(!tr) return; tr=false; var t=e.changedTouches[0], dx=t.clientX-sx, dy=t.clientY-sy;
    if(dx>70&&Math.abs(dy)<45) closeDrawer(true);
  },{passive:true});

  // أي زر يُضاف إلى الشريط لاحقاً من سكربت آخر يُصنَّف تلقائياً بدل أن يعود الشريط للازدحام
  try{
    new MutationObserver(function(muts){
      var add=false;
      muts.forEach(function(m){ Array.prototype.forEach.call(m.addedNodes,function(n){ if(n.parentNode===tb1&&classify(n)) add=true; }); });
      if(add) sweep();
    }).observe(tb1,{childList:true});
  }catch(e){}
  built=true;
}

/* نبني الدرج بمجرد ظهور شريط الأدوات، ولا نؤخره انتظاراً لحقن أدوات AI/البحث.
   كانت شروط ready() الصارمة تؤخر تنظيم الشريط حتى 6 ثوانٍ، فيظهر الشريط القديم مزدحماً
   وقد يبدو كأنه لم يُحدّث. sweep() وMutationObserver يصنفان الأزرار التي تصل لاحقاً. */
function init(){
  // حاول فوراً ثم أعد المحاولة عند ظهور tb1 أو تغير DOM؛ لا يعتمد على انتظار ثابت.
  try{ if($('tb1')){ build(); if(built) return; } }catch(e){}
  var n=0, t=setInterval(function(){
    n++;
    try{ if($('tb1')){ build(); if(built){ clearInterval(t); return; } } }catch(e){}
    if(n>100) clearInterval(t);
  },100);
  try{
    var mo=new MutationObserver(function(){
      if(!built&&$('tb1')){ try{build(); if(built) mo.disconnect();}catch(e){} }
    });
    mo.observe(document.documentElement,{childList:true,subtree:true});
  }catch(e){}
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init); else init();

window.ReaderMenu={ open:function(){ openDrawer(); }, close:function(){ closeDrawer(); }, sweep:sweep };
})();

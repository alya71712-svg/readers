/* reader-core.js — الكود المشترك لكل القارئات (العشر والمخصّصة). أي تعديل هنا يصل إليها جميعاً.
   إعدادات كل قارئ وبياناته (مفتاح الحفظ، العنوان، الخط الزمني…) في صفحته قبل تحميل هذا الملف. */
// نعطّل استعادة المتصفح التلقائية لموضع التمرير (يديرها المتصفح نفسه عند
// إعادة تحميل الصفحة أو التنقل خلف/أمام) لأنها تتسابق مع استعادتنا اليدوية
// للموضع أدناه (بحسب نسبة القراءة المحفوظة لكل كتاب) وقد تَغلبها بموضع
// مختلف. يجب ضبطها بأسرع نقطة ممكنة في تنفيذ الصفحة، قبل أي شيء آخر.
if('scrollRestoration' in history) history.scrollRestoration = 'manual';

/* ============================================================
   المكتبة — محتوى مضمّن دائم داخل وسم <script type="application/json"
   id="library-data"> أعلى هذا الوسم. يُقرأ مرة عند التحميل، ويُعاد
   تصديره لنفس الوسم عند أي إضافة أو حذف كتاب (انظر syncLibraryData)
   حتى يلتقط زر "📚 حفظ" أحدث نسخة عند تصدير ملف HTML كامل.

   كل عنصر: id (معرّف ثابت فريد — لا يتغير أبداً ولا يُعاد استخدامه)،
   title, author, category (تصنيف حسب نوع المصدر)، period،
   isPD (true = نص كامل مضمّن، false = صفحة مرجعية فقط)،
   content (النص الكامل)، sourceUrl (رابط المصدر الأصلي إن وُجد).

   مهم: كل البيانات المرتبطة بكتاب معيّن (bookmarks, notes, readStatus,
   نتائج البحث, فهرس الأعلام) تُخزَّن بمرجع "id" الثابت
   لا بترتيب المصفوفة (index)، لأن الترتيب يتغير عند الحذف بينما id
   يبقى ثابتاً — هذا يمنع تلف الإشارات المرجعية والملاحظات القديمة
   بعد حذف كتاب من منتصف المكتبة.
   ============================================================ */
let library = JSON.parse(document.getElementById('library-data').textContent);

/* يعيد تصدير مصفوفة library الحالية إلى وسم #library-data كنص JSON،
   مع تحويل رموز <,>,& إلى escape يوني-كود حتى لا يقطع أي نص متن
   يحتوي بالصدفة على تتابع يشبه وسم إغلاق الـ script قبل أوانه
   (مشكلة معروفة عند تضمين JSON عشوائي داخل script tags). */
function toEmbeddableJSON(data){
  return JSON.stringify(data, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}
function syncLibraryData(){
  document.getElementById('library-data').textContent = toEmbeddableJSON(library);
}
function genBookId(){
  return 'b_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,8);
}
function getBookById(id){ return library.find(b=>b.id===id) || null; }
function indexOfBookId(id){ return library.findIndex(b=>b.id===id); }
function showBookById(id){
  const i = indexOfBookId(id);
  if(i>=0) showBook(i);
  else toast('✕ هذا المصدر لم يعد موجوداً — ربما تم حذفه');
}

/* ===== إضافة كتاب / حذف كتاب — يعملان على المصفوفة مباشرة، ثم
   يُثبَّت التغيير في الملف نفسه فقط عند الضغط على "📚 حفظ"
   (saveReaderCopy). قبل ذلك يبقى التعديل في الذاكرة فقط، ولهذا
   beforeunload يحذّر إن أُغلقت الصفحة قبل الحفظ. ===== */
function openAddBook(){
  closeAllPanels();
  document.getElementById('abp').classList.add('show');
  updateCategoryList();
  setAbStatus('', '');
}
function closeAddBook(){ closePanel('abp'); }
function setAbStatus(msg, cls){
  const el = document.getElementById('ab-status'); if(!el) return;
  el.textContent = msg; el.className = 'ab-status' + (cls?(' '+cls):'');
}
function loadBookFile(ev){
  const file = ev.target.files[0]; if(!file) return;
  const rdr = new FileReader();
  rdr.onload = () => {
    let text = String(rdr.result);
    if(/\.html?$/i.test(file.name)){
      const tmp = document.createElement('div'); tmp.innerHTML = text;
      // مهم: نحذف script/style/noscript/template قبل قراءة textContent،
      // لأن textContent يضم نص هذه الوسوم حرفياً (أكواد CSS/JS كاملة)
      // ولا يستثنيها كما يفعل innerText على عنصر ظاهر فعلياً على الصفحة؛
      // بما أن tmp عنصر مؤقت غير مُلحَق بالمستند فإن innerText لا يعمل
      // عليه أصلاً، فكانت كل تنسيقات CSS تتسرّب داخل نص الكتاب المضاف.
      tmp.querySelectorAll('script, style, noscript, template').forEach(el => el.remove());
      text = tmp.textContent || tmp.innerText || text;
      text = text.replace(/\n{3,}/g, '\n\n').trim();
    }
    document.getElementById('ab-content').value = text;
    if(!document.getElementById('ab-title').value.trim()){
      document.getElementById('ab-title').value = file.name.replace(/\.[^.]+$/, '');
    }
    setAbStatus('✓ تم تحميل الملف (' + text.length.toLocaleString() + ' حرف)', 'ok');
  };
  rdr.onerror = () => setAbStatus('✕ تعذّرت قراءة الملف — جرّب لصق النص مباشرة', 'err');
  rdr.readAsText(file, 'utf-8');
}
function submitAddBook(){
  const title = document.getElementById('ab-title').value.trim();
  const content = document.getElementById('ab-content').value.trim();
  if(!title){ setAbStatus('✕ العنوان مطلوب', 'err'); document.getElementById('ab-title').focus(); return; }
  if(!content){ setAbStatus('✕ النص الكامل مطلوب — الصقه أعلاه أو ارفع ملفاً نصياً', 'err'); return; }
  const book = {
    id: genBookId(),
    title,
    author: document.getElementById('ab-author').value.trim(),
    category: document.getElementById('ab-category').value.trim() || 'غير مصنّف',
    period: document.getElementById('ab-period').value.trim(),
    isPD: document.getElementById('ab-ispd').checked,
    content,
    sourceUrl: document.getElementById('ab-url').value.trim()
  };
  library.push(book);
  markLibraryDirty();
  buildSB();
  showBook(library.length - 1);
  collapseSBIfNarrow(true);
  closeAddBook();
  ['ab-title','ab-author','ab-category','ab-period','ab-url','ab-content'].forEach(id=>{ document.getElementById(id).value=''; });
  document.getElementById('ab-ispd').checked = true;
  document.getElementById('ab-file-inp').value = '';
  toast('✓ أُضيف الكتاب — لا تنسَ "📚 حفظ" ليبقى دائماً في الملف');
}
function deleteBook(id){
  const book = getBookById(id); if(!book) return;
  const extra = (bookmarks.some(b=>b.bookId===id) || notes.some(n=>n.bookId===id))
    ? '\nستُحذف أيضاً أي إشارات مرجعية أو ملاحظات مرتبطة به.' : '';
  if(!confirm('هل تريد حذف "'+book.title+'" نهائياً من المكتبة؟'+extra+'\n(لن يُثبَّت الحذف في الملف إلا بعد "📚 حفظ")')) return;

  const wasCurId  = (cur  >= 0 && library[cur])  ? library[cur].id  : null;
  const wasCur2Id = (cur2 >= 0 && library[cur2]) ? library[cur2].id : null;

  library.splice(indexOfBookId(id), 1);
  bookmarks = bookmarks.filter(b=>b.bookId!==id);
  notes     = notes.filter(n=>n.bookId!==id);
  delete readStatus[id];
  markLibraryDirty(); markDirty();

  if(wasCurId === id){
    cur = -1;
    findMatchEls = null; lastFindQuery = '';
    document.getElementById('cw1').innerHTML = '<div class="empty-panel">اختر مصدراً من القائمة</div>';
    document.getElementById('tb-title').textContent = READER.tbTitle;
  } else if(wasCurId){
    cur = indexOfBookId(wasCurId);
  }
  if(wasCur2Id === id){
    if(library.length) showBook2(0); else { cur2=-1; document.getElementById('cw2').innerHTML='<div class="empty-panel">لا مصدر</div>'; }
  } else if(wasCur2Id){
    cur2 = indexOfBookId(wasCur2Id);
  }

  buildSB(); renderBM();
  toast('🗑 حُذف "'+book.title+'" — اضغط "📚 حفظ" لتثبيت الحذف');
}

/* يحفظ نسخة كاملة من ملف القارئ (بكل نصوصه الحالية) على جهاز
   الباحث. على متصفحات Chrome/Edge سطح المكتب يمكن الكتابة مباشرة
   فوق نفس الملف الأصلي عبر File System Access API؛ في غيرها
   (فايرفوكس، سفاري، الجوال) يُنزَّل ملف HTML جديد يُستبدَل به
   القديم يدوياً — وفي الحالتين يُضمَّن كل كتاب أُضيف داخل الملف
   نفسه، فيعمل من جديد على أي جهاز يُفتح عليه دون أي اتصال. */
let readerFileHandle = null;
async function saveReaderCopy(){
  closeAllPanels(); hideSelPopup();

  // إن كانت ترجمة كروم مفعّلة حالياً على الصفحة، فحفظ نسخة الآن سيُخزّن
  // النص المترجَم (وملحقات ترجمة كروم نفسها) بدل النص الأصلي داخل الملف —
  // هذا ما حدث فعلاً في نسخة سابقة من هذا الملف. ننبّه ونمنح فرصة الإلغاء.
  const isTranslated = document.documentElement.classList.contains('translated-ltr')
                     || document.documentElement.classList.contains('translated-rtl');
  if(isTranslated){
    const proceed = confirm('يبدو أن ترجمة كروم مفعّلة حالياً على الصفحة.\nإن تابعتَ سيُحفَظ النص المترجَم بدل الأصلي داخل الملف.\nللعودة للنص الأصلي أولاً: زر الترجمة في شريط عنوان كروم ← "إظهار النص الأصلي"، ثم أعد "📚 حفظ".\n\nالمتابعة رغم ذلك؟');
    if(!proceed) return;
  }

  syncLibraryData();

  // نلتقط نسخة (clone) من الصفحة بدل التعديل على الصفحة الحيّة، حتى لا
  // تتأثر قراءتك الحالية إطلاقاً أثناء الحفظ. داخل هذه النسخة فقط: نُفرغ
  // منطقتَي القراءة (أي كتاب مفتوح حالياً يُعاد بناؤه من جديد بواسطة
  // init()/showBook() عند فتح الملف لاحقاً، فتضمين نسخة "مُجهَّزة سلفاً"
  // منه هنا لا يفيد شيئاً ويُضاعف حجم الملف تقريباً بلا داعٍ)، ونحذف أي
  // بقايا لواجهة ترجمة كروم قد تكون تسرّبت للصفحة الحيّة (روابط CSS خارجية
  // تكسر مبدأ العمل بلا اتصال، وعناصر فقاعة الترجمة العائمة عديمة الفائدة
  // بلا الإضافة نفسها). في المقابل نُبقي سمة style وdata-ct-* على body كما
  // هي دون أي لمس — فيهما تباين النص/الخلفية المخصَّص الحالي (إن كان قد
  // ضُبط) فيُحفَظ تلقائياً مع هذه النسخة (راجع applyContrast أعلاه
  // وrestoreSavedContrast التي تقرأه عند فتح هذا الملف المحفوظ لاحقاً).
  const docClone = document.documentElement.cloneNode(true);
  docClone.classList.remove('translated-ltr', 'translated-rtl');
  docClone.setAttribute('lang', 'en'); // لا تُعلَن الصفحة عربية في الملف المحفوظ (النصوص المقروءة أجنبية) — راجع detectAndSetLang
  docClone.querySelectorAll('#chp-body').forEach(el => { el.innerHTML = ''; }); // لا نحفظ قائمة أجزاء كتاب مفتوح لحظة الحفظ
  docClone.querySelectorAll('link[href*="translate_http"]').forEach(el => el.remove());
  docClone.querySelectorAll('#goog-gt-tt, iframe[name="votingFrame"]').forEach(el => el.remove());
  const cw1c = docClone.querySelector('#cw1'), cw2c = docClone.querySelector('#cw2');
  const tbTitleC = docClone.querySelector('#tb-title');
  if(cw1c) cw1c.innerHTML = '<div id="empty-state" dir="rtl"><div class="es-icon">📜</div><h2>لا توجد كتب ظاهرة بعد</h2><p>إن لم يكن هذا الجهاز مربوطاً فاربطه من «المزامنة» في لوحة التحكم.<br>وإن كان مربوطاً فانتظر قليلاً حتى تصل كتبك، أو أضف كتاباً بزر «➕ إضافة كتاب».</p></div>';
  if(cw2c) cw2c.innerHTML = '';
  if(tbTitleC) tbTitleC.textContent = READER.tbTitle;
  docClone.querySelectorAll('#read-progress-fill, #read-progress-fill2').forEach(el => { el.style.width = '0%'; });
    docClone.querySelectorAll('script[src^="../"],link[href^="../"]').forEach(el=>{ const a = el.hasAttribute('src') ? 'src' : 'href'; el.setAttribute(a, 'https://alya71712-svg.github.io/readers/' + el.getAttribute(a).slice(3)); });

  const htmlContent = '<!DOCTYPE html>\n' + docClone.outerHTML;

  if(window.showSaveFilePicker){
    try{
      if(!readerFileHandle){
        readerFileHandle = await window.showSaveFilePicker({
          suggestedName: READER.fileName,
          types: [{description:'HTML', accept:{'text/html':['.html']}}]
        });
      }
      const w = await readerFileHandle.createWritable();
      await w.write(htmlContent);
      await w.close();
      libraryDirty = false; updateLibrarySaveIndicator();
      toast('✓ تم الحفظ مباشرة في نفس الملف');
      return;
    }catch(err){
      if(err && err.name==='AbortError') return;
      readerFileHandle = null; // نرجع لطريقة التنزيل العادية كبديل
    }
  }
  try{
    const blob = new Blob([htmlContent], {type:'text/html;charset=utf-8'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = READER.fileName;
    document.body.appendChild(a); a.click(); a.remove();
    libraryDirty = false; updateLibrarySaveIndicator();
    toast('✓ نزّل المتصفح نسخة كاملة جديدة — استبدل بها الملف القديم على جهازك');
  }catch(err){
    toast('✕ تعذّر الحفظ — جرّب متصفح Chrome أو Edge');
  }
}

/* قائمة النواقص — التصنيف الببليوغرافي الكامل المتفق عليه للمشروع.
   هذا الجدول يُحدَّث يدويًا كل ما يصل مصدر جديد أو يُكتشف مصدر إضافي. */
// missingSourcesRegistry: معرّف في صفحة القارئ نفسها

let cur = -1, cur2 = -1;
let currentPageIndex = []; // فهرس الصفحات (حقيقي أو تقريبي) للكتاب الحالي عند غياب فواصل ==== الفعلية
let currentPageIndexMeta = { real:false, first:1, last:1 }; // هل الفهرس الحالي بأرقام صفحات حقيقية أم تقريب؟
let splitMode = false, fs = 17, dark = true;
let ctBgL = 6, ctTextL = 90;
const CT_HUE = 218, CT_BG_SAT = 35, CT_TEXT_SAT = 41, CT_TEXT2_SAT = 17, CT_BORDER_SAT = 30;
let toolbarsVisible = true;
let findMatches = [], findIdx = 0;
let spResults = [], spGlobalHits = [], spIdx = 0, spTab = 0, spTwoWordMode = false;
let spCurBookMatches=[], spCurMatchIdx=0;
let selText = '', selBookId = null, selPid = null, selRangeSaved = null, pendingHlAbs = null;

/* ============================================================
   نظام الحفظ اليدوي — بلا localStorage
   بيانات القراءة الشخصية (إشارات، ملاحظات، مواضيع محفوظة، حالة
   القراءة) تُحفظ في الذاكرة أثناء الجلسة فقط، وتُصدَّر/تُستورد
   يدوياً كملف JSON صغير عبر زري "حفظ نسخة" و"استيراد نسخة".
   هذا يضمن أن نصوص القارئ نفسها تعمل فوراً على أي جهاز، بينما
   بيانات القراءة الشخصية تُنقَل بملف منفصل يختاره الباحث بنفسه.
   ============================================================ */
let bookmarks  = [];
let bmOpenGroups = new Set(); // أسماء (bookId) المجموعات المفتوحة حالياً في لوحة مرجعياتي، لتبقى مفتوحة عبر renderBM المتكررة (كحذف إشارة)
let notes      = [];
let savedThemes= [];
let readStatus = {};   // مفتاحه id الكتاب الثابت، وليس ترتيبه في المصفوفة
let readingPosition = {}; // نسبة موضع القراءة (0 إلى 1) لكل كتاب، لاستئناف القراءة من حيث توقفتَ
let dataDirty = false;
/* هدف قفز محدَّد (إشارة مرجعية/ملاحظة/نتيجة بحث عالمي) قيد التنفيذ حالياً.
   يُقرَأ من watchForLateContentRewrite ليعيد فرض القفزة نفسها بدل موضع
   القراءة العام المحفوظ عند كل محاولة تصحيح متأخرة — راجع applyPendingNavTarget. */
let pendingNavTarget = null;

/* ============================================================
   الحفظ التلقائي محلياً — طبقة فوق نظام التصدير اليدوي أعلاه.
   نفس بيانات القراءة (إشارات، ملاحظات، مواضيع محفوظة، حالة القراءة،
   وموضع القراءة داخل كل كتاب + آخر كتاب مفتوح) تُحفَظ تلقائياً في
   localStorage الخاص بهذا المتصفح فور أي تغيير، وتُستعاد تلقائياً
   عند فتح الملف من جديد — بلا أي زر يدوي وبلا استيراد ملف.
   مفتاح التخزين ثابت ومرتبط بهذا القارئ تحديداً (لا بمسار الملف على
   القرص) حتى لا يتداخل مع قرّاء أخرى مبنية بنفس القالب.
   زرا "💾 حفظ نسخة" و"📥 استيراد نسخة" يبقيان متاحين، لكنهما الآن
   خياريان: نسخة احتياطية قابلة للنقل إلى جهاز آخر، لا ضرورة يومية. */
// LOCAL_STORAGE_KEY: معرّف في صفحة القارئ نفسها
let localStorageOK = true;
function warnSaveFailed(){
  if(document.getElementById('save-fail-bar') || !document.body) return;
  const bar = document.createElement('div');
  bar.id = 'save-fail-bar'; bar.setAttribute('role','alert'); bar.dir = 'rtl';
  bar.style.cssText = 'position:fixed;top:64px;left:8px;right:8px;max-width:560px;margin:0 auto;z-index:99991;padding:10px 12px;border-radius:12px;border:2px solid #b91c1c;background:#fee2e2;color:#450a0a;font:15px/1.6 system-ui,sans-serif';
  bar.textContent = '⚠ تعذّر الحفظ على هذا الجهاز (قد تكون مساحة المتصفح ممتلئة). لا تغلق الصفحة قبل التأكد من المزامنة أو تنزيل ملف التظليلات. (اضغط للإخفاء)';
  bar.onclick = () => bar.remove();
  document.body.appendChild(bar);
}
function saveUserDataLocal(){
  if(!localStorageOK){ warnSaveFailed(); try{ if(window.ReaderCloud) ReaderCloud.schedulePush(); }catch(_e){} return; }
  try{
    const payload = {
      _type:'my-reader-userdata', _version:1, savedAt:new Date().toISOString(),
      bookmarks, notes, savedThemes, readStatus, readingPosition,
      lastBookId: (cur>=0 && library[cur]) ? (preferredLastBookId = library[cur].id) : preferredLastBookId
    };
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    try{ if(window.ReaderCloud) ReaderCloud.schedulePush(); }catch(_e){} // مزامنة سحابية (cloud-sync.js) — لا تؤثر على الحفظ المحلي إن غابت
  }catch(err){
    warnSaveFailed(); // نعيد المحاولة مع التغيير التالي، ونرسل إلى السحابة ما في الذاكرة
    try{ if(window.ReaderCloud) ReaderCloud.schedulePush(); }catch(_e){}
  }
}
function loadUserDataLocal(){
  try{
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if(!raw) return null;
    const data = JSON.parse(raw);
    if(data._type !== 'my-reader-userdata') return null;
    bookmarks   = data.bookmarks   || [];
    notes       = data.notes       || [];
    savedThemes = data.savedThemes || [];
    readStatus  = data.readStatus  || {};
    readingPosition = data.readingPosition || {};
    migrateBookIdAliases(data);
    if(READER.keepLastBook) preferredLastBookId = data.lastBookId || preferredLastBookId || null;
    return data;
  }catch(err){
    localStorageOK = false;
    return null;
  }
}

/* بيانات مضمَّنة في نسخة محمَّلة («⬇ تحميل القارئ ← مع إشاراتي»). تُدمج مرة واحدة لكل ملف،
   فلا يعود ما حذفتَه بعدها. لا تُطبَّق على الموقع نفسه: هناك المزامنة هي المصدر. */
function readUserDataSeed(){
  if(location.hostname === 'alya71712-svg.github.io') return null;
  const el = document.getElementById('reader-userdata-seed'); if(!el) return null;
  try{ const s = JSON.parse(el.textContent); return (s && s.id && s.data) ? s : null; }catch(_e){ return null; }
}
/* الوصل والفصل يدوياً: يُكتب الآن قبل أن يقرأه reader-paraedit.js، ولا يغلب تعديلاً محلياً موجوداً */
(function(){
  const s = readUserDataSeed(); if(!s || !s.paraedits) return;
  try{ const k = LOCAL_STORAGE_KEY + '_paraedits'; if(localStorage.getItem(k) === null) localStorage.setItem(k, s.paraedits); }catch(_e){}
})();
function applyUserDataSeed(){
  const s = readUserDataSeed(); if(!s) return false;
  const flag = LOCAL_STORAGE_KEY + '_seed_' + s.id;
  try{ if(localStorage.getItem(flag)) return false; }catch(_e){}
  mergeImportedData(s.data);
  preferredLastBookId = preferredLastBookId || s.data.lastBookId || null;
  saveUserDataLocal();
  try{ localStorage.setItem(flag, '1'); }catch(_e){}
  return true;
}

function markDirty(){ dataDirty = true; updateSaveIndicator(); saveUserDataLocal(); }
function updateSaveIndicator(){
  const el = document.getElementById('save-indicator');
  if(el) el.style.display = dataDirty ? 'inline-flex' : 'none';
}

/* تعديلات المكتبة نفسها (إضافة/حذف كتاب) منفصلة عن بيانات القراءة
   أعلاه: تُحفظ بتنزيل نسخة HTML كاملة جديدة من زر "📚 حفظ"،
   لا بملف JSON صغير، لأن الكتب المضافة جزء من محتوى الملف الدائم. */
let libraryDirty = false;
function markLibraryDirty(){ libraryDirty = true; syncLibraryData(); updateLibrarySaveIndicator(); }
function updateLibrarySaveIndicator(){
  const el = document.getElementById('lib-save-indicator');
  if(el) el.style.display = libraryDirty ? 'inline-flex' : 'none';
}
function exportUserData(){
  const payload = { _type:'my-reader-userdata', _version:1, exportedAt:new Date().toISOString(), bookmarks, notes, savedThemes, readStatus, readingPosition };
  const blob = new Blob([JSON.stringify(payload,null,2)], {type:'application/json;charset=utf-8'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  // اسم الملف يتضمّن اسم هذا القارئ تحديداً، حتى يمكن تمييزه بسهولة إن
  // تراكمت نسخ احتياطية من عدّة قرّاء (فيلون، أوريجانوس...) بنفس التاريخ.
  a.download = READER.exportName + '-reader-بياناتي-' + new Date().toISOString().slice(0,10) + '.json';
  a.click();
  dataDirty = false; updateSaveIndicator();
  toast('✓ تم حفظ نسخة بياناتك — احتفظ بالملف كنسخة احتياطية أو لنقلها إلى جهاز آخر');
}
/* دمج ملف مستورد مع الموجود: لا يُحذف شيء. ما سبق حذفه يعود بمفتاح جديد كي لا تحذفه المزامنة ثانية. */
function mergeImportedData(data){
  let tomb = {};
  try{ tomb = (JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY + '_cloudstate') || '{}').tomb || {}).b || {}; }catch(_e){}
  let now = Date.now();
  (data.bookmarks || []).forEach(old => {
    if(!old || old.ts == null) return;
    const t = bookmarks.find(c => c.bookId === old.bookId && (c.ts === old.ts || c.orig === old.ts));
    if(t){
      if(old.note && String(t.note || '').indexOf(old.note) < 0){ t.note = t.note ? t.note + '\n— من الملف: ' + old.note : old.note; t.nts = now++; }
      return;
    }
    const copy = Object.assign({}, old);
    if(tomb[old.bookId + '|' + old.ts]){ copy.orig = old.orig || old.ts; copy.ts = now++; if(copy.note) copy.nts = copy.ts; }
    bookmarks.push(copy);
  });
  (data.notes || []).forEach(n => { if(n && !notes.some(c => c.bookId === n.bookId && c.ts === n.ts)) notes.push(n); });
  (data.savedThemes || []).forEach(x => { if(savedThemes.indexOf(x) < 0) savedThemes.push(x); });
  readStatus = Object.assign({}, data.readStatus || {}, readStatus);
  readingPosition = Object.assign({}, data.readingPosition || {}, readingPosition);
}
function triggerImportUserData(){ document.getElementById('import-file-inp').click(); }
function importUserData(evt){
  const file = evt.target.files && evt.target.files[0]; if(!file) return;
  const reader = new FileReader();
  reader.onload = function(e){
    try{
      const data = JSON.parse(e.target.result);
      if(data._type !== 'my-reader-userdata') throw new Error('bad-type');
      mergeImportedData(data);
      dataDirty = false; updateSaveIndicator();
      saveUserDataLocal(); // البيانات المستوردة تصبح فوراً هي النسخة المحفوظة تلقائياً في هذا المتصفح
      buildSB(); renderBM(); renderSavedThemes();
      toast('✓ تم استيراد بياناتك ودمجها في الحفظ التلقائي لهذا المتصفح');
    }catch(err){ toast('✕ الملف غير صالح — تأكد أنه ملف تصدير من هذا القارئ'); }
    evt.target.value = '';
  };
  reader.readAsText(file);
}

/* ===== SIDEBAR — grouped by category ===== */
function updateProjProgress(){
  const reg = missingSourcesRegistry.length > 0; // قائمة نواقص فارغة: يُحسب تقدّم القراءة بدلها
  const done = reg ? missingSourcesRegistry.filter(s=>s.status==='done').length : library.filter(b=>readStatus[b.id]).length;
  const total = reg ? missingSourcesRegistry.length : library.length;
  const pct = total ? Math.round(done/total*100) : 0;
  const t = document.getElementById('proj-progress-text');
  const f = document.getElementById('proj-progress-fill');
  if(t) t.textContent = done + ' / ' + total;
  if(f) f.style.width = pct + '%';
}
function buildSB(){
  entityIndexCache = null;
  const bl = document.getElementById('bl'); bl.innerHTML = '';
  document.getElementById('sb-stat').textContent = library.length + ' مصدر';
  updateProjProgress();
  updateCategoryList();
  if(!library.length){
    bl.innerHTML = (window.ReaderCloud && !ReaderCloud.getCode())
      ? '<div class="empty-panel">هذا الجهاز غير مربوط بالمزامنة.<br><a href="../index.html#sync" style="display:inline-block;padding:10px 14px;color:var(--gold)">☁ ربط الجهاز</a></div>'
      : '<div class="empty-panel">لا كتب ظاهرة بعد.<br>استخدم زر «➕ إضافة كتاب» لبدء المكتبة.</div>';
    buildP2Sel();
    return;
  }
  const ordered = window.ReaderBookOrder ? ReaderBookOrder.indices() : library.map((_,i)=>i);
  let lastCat = null;
  const categoryTotals = {};
  library.forEach(b=>{ const c=b.category||'غير مصنف'; categoryTotals[c]=(categoryTotals[c]||0)+1; });
  ordered.forEach(i=>{
    const book = library[i];
    if(!book) return;
    const cat = book.category || 'غير مصنف';
    if(cat !== lastCat){
      const label = document.createElement('div'); label.className='glabel';
      label.innerHTML = escapeHtml(cat) + ' <span class="gcount">('+categoryTotals[cat]+')</span>';
      bl.appendChild(label); lastCat = cat;
    }
    const d = document.createElement('div');
    const isRead = readStatus[book.id];
    d.className = 'bi' + (i === cur ? ' on' : '') + (isRead ? ' read' : '');
    d.id = 'bi' + i;
    d.setAttribute('data-book-id',book.id);
    d.draggable = true;
    const badge = book.isPD ? '' : '<span class="ref-mark" title="صفحة مرجعية">REF</span>';
    d.innerHTML = `<span class="read-dot"></span><button class="bi-btn bi-drag-handle" type="button" title="اسحب لترتيب المصدر" aria-label="اسحب لترتيب المصدر">⠿</button><span class="bi-title">${escapeHtml(book.title)}</span>${badge}<span class="bi-actions"><button class="bi-btn bi-order-btn" type="button" data-id="" data-delta="-1" title="نقل إلى الأعلى" aria-label="نقل إلى الأعلى">↑</button><button class="bi-btn bi-order-btn" type="button" data-id="" data-delta="1" title="نقل إلى الأسفل" aria-label="نقل إلى الأسفل">↓</button><button class="bi-btn del" type="button" title="حذف من المكتبة">🗑</button></span>`;
    d.querySelectorAll('.bi-order-btn').forEach(btn=>btn.setAttribute('data-id',book.id));
    d.onclick = (e) => { if(e.target.closest('.bi-order-btn,.bi-drag-handle')) return; collapseSBIfNarrow(false); showBook(i); };
    d.querySelector('.bi-btn.del').onclick = (e) => { e.stopPropagation(); deleteBook(book.id); };
    bl.appendChild(d);
  });
  buildP2Sel();
}

function filterBooks(q){
  q = q.toLowerCase();
  document.querySelectorAll('.bi').forEach(d => {
    d.style.display = (!q || d.textContent.toLowerCase().includes(q)) ? '' : 'none';
  });
}

/* ===== SHOW BOOK ===== */
/* استخراج فهرس داخلي للمصادر الطويلة: يبحث عن فواصل من نوع
   ====...====\nعنوان القسم\n====...==== ويحوّلها لعناوين قابلة للنقر */
function extractSections(content){
  const lines = content.split('\n');
  const sections = [];
  for(let li=0; li<lines.length; li++){
    if(/^=+$/.test(lines[li].trim()) && lines[li+1] && lines[li+1].trim() && lines[li+2] && /^=+$/.test(lines[li+2].trim())){
      const title = lines[li+1].trim();
      if(title.length < 80) sections.push({title, lineIdx: li});
    }
  }
  return sections;
}
function toArabicDigits(n){
  const d = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
  return String(n).replace(/[0-9]/g, c => d[+c]);
}
// معرّف فقرة ثابت: أول سطر بعد فاصل (سطر فارغ، أو حدود عنوان قسم ====) يبدأ فقرة جديدة.
// أسطر ==== والعنوان بينها لا تُحتسب فقرات ولا تُمنح رقماً.
function paragraphStartLines(lines, sections){
  const skip = new Set();
  (sections||[]).forEach(s=>{ skip.add(s.lineIdx); skip.add(s.lineIdx+1); skip.add(s.lineIdx+2); });
  const starts = [];
  let atStart = true;
  let curLen = 0; // طول الفقرة الحالية منذ آخر بداية — يفرض حد 600 حرف تلقائياً حتى بلا سطر فارغ، لضمان الكتب المضافة مستقبلاً بلا تجهيز يدوي
  for(let li=0; li<lines.length; li++){
    if(skip.has(li) || lines[li].trim() === ''){ atStart = true; curLen = 0; continue; }
    if(atStart || curLen > 600){ starts.push(li); atStart = false; curLen = 0; }
    curLen += lines[li].length + 1;
  }
  return starts;
}
function renderBookWithTOC(content){
  const sections = extractSections(content);
  if(!sections.length) return { html: null, toc: '' }; // لا حاجة لأي HTML داخل النص — العرض سيستخدم textContent مباشرة (أسرع بكثير مع النصوص الطويلة)
  const escaped = escapeHtml(content);
  const lines = content.split('\n');
  const paraStarts = paragraphStartLines(lines, sections);
  let html = '';
  let sIdx = 0;
  let pIdx = 0;
  const escLines = escaped.split('\n');
  for(let li=0; li<lines.length; li++){
    if(sIdx < sections.length && li === sections[sIdx].lineIdx){
      html += '<span id="sec' + sIdx + '" class="sec-anchor"></span>';
      sIdx++;
    }
    if(pIdx < paraStarts.length && li === paraStarts[pIdx]){
      pIdx++;
      html += '<span id="para'+pIdx+'" class="sec-anchor"></span><span class="para-num" translate="no" data-pid="'+pIdx+'">'+pIdx+'</span>';
    }
    html += escLines[li] + '\n';
  }
  const toc = '<div class="toc-box"><div class="toc-title">📑 فهرس هذا المصدر</div>' +
    sections.map((s,i)=>'<div class="toc-item" onclick="jumpToSection('+i+')">'+escapeHtml(s.title)+'</div>').join('') +
    '</div>';
  return { html, toc };
}
function jumpToSection(i){
  userNavSerial++; pendingNavTarget = null;
  ensureSectionChunk(i);
  const el = document.getElementById('sec'+i);
  if(el) el.scrollIntoView({block:'start', behavior:'auto'});
}
/* ===== حاوية التمرير الرئيسية =====
   التمرير صار داخل اللوحة (#cw1) لا في النافذة، لذا كل حساب موضع/نسبة/انتقال
   يجب أن يقرأ من #cw1 ويكتب إليه؛ تمرير النافذة نفسها لم يعد يتحرك أبداً. */
function getMainScroller(){ return document.getElementById('cw1') || document.scrollingElement || document.documentElement; }
/* مرساة الفقرة (span فارغ) قد تسبق الشارة الحمراء بسطر فارغ؛ نتمركز على الشارة
   الظاهرة نفسها كي تتطابق نقطة الانتقال مع نقطة «أول فقرة ظاهرة» عند الحفظ. */
function paraVisualTarget(el){ const n = el && el.nextElementSibling; return (n && n.classList && n.classList.contains('para-num')) ? n : el; }
function scrollMainTo(y){ const sc = getMainScroller(); sc.scrollTop = Math.max(0, y); }
function getParagraphAnchor(pid){
  const bookText = document.getElementById('bookText');
  if(!bookText || !Number.isFinite(Number(pid))) return null;
  // نبحث ضمن #bookText تحديداً لا document.getElementById المطلق — إجراء
  // احترازي بسيط لا يغيّر شيئاً حالياً (لوحة المقارنة تعرض نصاً خاماً بلا
  // أي معرّفات فقرات، فلا تعارض ممكناً معها اليوم)، لكنه يبقي الكود آمناً
  // إن أُضيفت مستقبلاً معرّفات مشابهة هناك.
  return bookText.querySelector('#para'+CSS.escape(String(pid))) || null;
}
function scrollToParagraphAnchor(pid){
  ensureParaChunk(pid);
  const el = getParagraphAnchor(pid);
  if(!el) return false;
  // scrollIntoView({block:'start'}) قد يضع أعلى الفقرة خلف شريط الأدوات
  // الثابت (#sticky-tb-wrap، position:sticky بلا أي تعويض scroll-margin في
  // الـCSS) — نحسب الموضع صراحةً بالنسبة للوثيقة، ونطرح ارتفاع الشريط
  // الفعلي وقت الاستدعاء (فيبقى صحيحاً سواء كانت الأشرطة ظاهرة أو مخفية).
  // الشريط الثابت صار خارج حاوية التمرير (#cw1) فلا يغطي الفقرة؛ يكفي هامش صغير.
  const sc = getMainScroller();
  const y = sc.scrollTop + (paraVisualTarget(el).getBoundingClientRect().top - sc.getBoundingClientRect().top) - 12;
  scrollMainTo(y);
  return true;
}
function jumpToParagraph(n){
  scrollToParagraphAnchor(n);
}
/* رقم أول فقرة ظاهرة حالياً أعلى الشاشة — أساس نظام "العودة عبر الفقرة"
   المستقل بجانب نظام الصفحة (انظر saveCurrentParagraphAsPosition
   وrestoreScrollForCurrentBook). نمسح شارات .para-num بترتيب ظهورها في
   المستند (نفس ترتيب DOM) ونتوقف عند أول شارة لم تتجاوز حافة الشاشة
   العلوية بعد — فالشارة السابقة لها هي "أول فقرة ظاهرة". النطاق محصور
   داخل #bookText عمداً كي لا يلتقط شارات .para-num الأخرى الموجودة في
   لوحة فهرس الكتاب (renderBookToc) حتى لو كانت مخفية حالياً. */
function getFirstVisibleParagraphPid(){
  const container = document.getElementById('bookText');
  if(!container) return null;
  const badges = container.querySelectorAll('.para-num');
  if(!badges.length) return null;
  let result = null;
  for(let i=0; i<badges.length; i++){
    if(badges[i].getBoundingClientRect().top <= getMainScroller().getBoundingClientRect().top + 20){ result = badges[i]; continue; }
    break;
  }
  if(!result) result = badges[0]; // ما زلنا قبل أول فقرة (بداية الكتاب تماماً)
  const pid = parseInt(result.getAttribute('data-pid'), 10);
  return isNaN(pid) ? null : pid;
}
/* نظير getFirstVisibleParagraphPid لكن لعقدة DOM محدَّدة (بداية تحديد نصي)
   بدل موضع التمرير — أساس إرساء الإشارات المرجعية/التظليل/الملاحظات بالفقرة
   بجانب نظام النص المحفوظ (snip) القائم، بنفس فلسفة "كلا النظامين معاً"
   المعتمَدة في موضعك بالكتاب أعلاه. نمسح شارات .para-num بترتيب المستند
   ونتوقف عند أول شارة تأتي بعد node (compareDocumentPosition) — فالشارة
   السابقة لها هي فقرة node. */
function getParagraphIdForNode(container, node){
  if(!container || !node) return null;
  const badges = container.querySelectorAll('.para-num');
  if(!badges.length) return null;
  let result = null;
  for(let i=0; i<badges.length; i++){
    const rel = badges[i].compareDocumentPosition(node);
    if(rel & Node.DOCUMENT_POSITION_FOLLOWING){ result = badges[i]; continue; }
    break;
  }
  if(!result) result = badges[0];
  const pid = parseInt(result.getAttribute('data-pid'), 10);
  return isNaN(pid) ? null : pid;
}
/* الإزاحة المطلقة (بعدد الأحرف) لبداية عنصر ضمن container.textContent —
   عبر Range حقيقي بدل مشي TreeWalker يدوي، فتُطابق حساباتُه تماماً ما
   يستخدمه container.textContent نفسه. أساس getParagraphTextRange أدناه. */
function absoluteOffsetOfElement(container, el){
  const range = document.createRange();
  range.selectNodeContents(container);
  range.setEnd(el, 0);
  return range.toString().length;
}
/* نطاق نص فقرة واحدة (بالإزاحة المطلقة ضمن container.textContent) — بين
   شارتها وشارة الفقرة التالية (pid+1، بما أن الترقيم متتالٍ دوماً من
   splitParagraphOffsets/renderContentWithPageMarkers)، أو نهاية النص إن
   كانت آخر فقرة. يُستخدم للبحث عن مقتطف محفوظ ضمن فقرته فقط بدل الكتاب
   كله — أضيق فأسرع وأدق، ويظل يعمل حتى لو تكرر نفس المقطع في فقرات أخرى. */
function getParagraphTextRange(container, pid){
  const startEl = document.getElementById('para'+pid);
  if(!startEl) return null;
  const start = absoluteOffsetOfElement(container, startEl);
  const nextEl = document.getElementById('para'+(pid+1));
  const end = nextEl ? absoluteOffsetOfElement(container, nextEl) : container.textContent.length;
  return { start, end };
}
/* ===== موضعك في الكتاب — شارة رقم الصفحة الحالية + نافذة الانتقال المباشر
   لأي صفحة. تعتمد فقط على حساب نسبة التمرير الحالية (scrollTop/scrollHeight)
   في لحظة الطلب نفسها — لا تحاول "تذكّر" أو "استعادة" أي شيء من جلسة سابقة،
   فلا تتأثر إطلاقاً بمتى تنتهي ترجمة كروم من إعادة كتابة الصفحة: أياً كان
   النص المعروض فعلياً في تلك اللحظة (عربياً أصلياً أو مترجَماً)، النسبة
   تعكس موضعك الحقيقي عليه. الاستخدام يدوي بالكامل: تفتح النافذة لترى رقم
   صفحتك الحالية وتتذكّرينها بنفسك، وتكتبينها لاحقاً في نفس النافذة للعودة
   إليها — لا حفظ تلقائي هنا يعتمد على تطابق نص أو توقيت. ===== */
function getTotalPages(book){
  const map = getPageMap(book);
  if(map.anchors) return map.anchors[map.anchors.length-1].page;
  return Math.max(1, Math.ceil((book.content||'').length / PAGE_CHARS));
}
function getMinPage(book){
  const map = getPageMap(book);
  return map.anchors ? map.anchors[0].page : 1;
}
function getCurrentPageEstimate(){
  if(cur<0 || !library[cur]) return 1;
  const ratio = getViewRatio();
  const book = library[cur];
  const map = getPageMap(book);
  if(map.anchors){
    return offsetToPageFromAnchors(map.anchors, ratio * map.displayContent.length);
  }
  const total = getTotalPages(book);
  return Math.min(total, Math.max(1, Math.round(ratio*(total-1)) + 1));
}
function updatePagePill(){
  const pill = document.getElementById('page-pill');
  if(cur<0 || !library[cur]){ pill.classList.remove('show'); return; }
  const total = getTotalPages(library[cur]);
  if(total <= 1){ pill.classList.remove('show'); return; }
  if(!pill.classList.contains('show')) pill.classList.add('show');
  const _pillEl = document.getElementById('page-pill-txt'), _pillTxt = total + ' / ' + getCurrentPageEstimate();
  if(_pillEl.textContent !== _pillTxt) _pillEl.textContent = _pillTxt; // لا نلمس DOM إن لم يتغيّر الرقم
}
function openPagePos(){
  if(cur<0 || !library[cur]) return;
  closeAllPanels();
  const book = library[cur];
  const total = getTotalPages(book);
  const minP = getMinPage(book);
  document.getElementById('pp-big').textContent = 'صفحة ' + getCurrentPageEstimate() + ' من ' + total;
  const inp = document.getElementById('pp-inp');
  inp.value = ''; inp.max = total; inp.min = minP;
  const curPid = getFirstVisibleParagraphPid();
  document.getElementById('pp-pid-big').textContent = curPid ? ('الفقرة ' + curPid) : 'الفقرة —';
  document.getElementById('pp-pid-inp').value = '';
  document.getElementById('pp').classList.add('show');
  inp.focus();
}
function goToPageFromInput(){
  if(cur<0 || !library[cur]) return;
  const book = library[cur];
  const total = getTotalPages(book);
  const minP = getMinPage(book);
  let n = parseInt(document.getElementById('pp-inp').value, 10);
  if(!n || n<minP) n = minP;
  if(n>total) n = total;
  userNavSerial++; pendingNavTarget = null;
  const map = getPageMap(book);
  let ratio;
  if(map.anchors){
    const off = pageToOffsetFromAnchors(map.anchors, n);
    ratio = map.displayContent.length>0 ? off/map.displayContent.length : 0;
  } else {
    ratio = total>1 ? (n-1)/(total-1) : 0;
  }
  setViewRatio(ratio);
  closePanel('pp');
  setTimeout(updatePagePill, 50);
}
function saveCurrentPageAsPosition(){
  // حفظ صريح فوري (بجانب الحفظ التلقائي المستمر أثناء التمرير في
  // scheduleSavePosition) — نظام الصفحة هذا مستقل تماماً عن نظام الفقرة
  // المجاور (saveCurrentParagraphAsPosition تحتها) ويعملان معاً بطلب
  // المستخدم؛ activeMode يسجّل أيّهما آخر اختيار صريح، وهو ما تعتمده
  // restoreScrollForCurrentBook عند فتح الكتاب من جديد. الدمج عبر
  // Object.assign (لا استبدال الكائن بالكامل) يحافظ على أي pid محفوظ
  // سلفاً كي يبقى متاحاً للعودة إليه لاحقاً بالضغط على زر 🔖 مجدداً.
  if(cur<0 || !library[cur]) return;
  const ratio = getViewRatio();
  const p = getCurrentPageEstimate();
  const id = library[cur].id;
  readingPosition[id] = Object.assign({}, readingPosition[id], { ratio, page: p, ts: Date.now(), activeMode: 'page' });
  markDirty();
  toast('✓ تم حفظ صفحة ' + p + ' — سيفتح الكتاب عليها تلقائياً في المرة القادمة');
  closePanel('pp');
}
function saveCurrentParagraphAsPosition(){
  // نظير saveCurrentPageAsPosition أعلاه لكن عبر رقم الفقرة الثابت بدل
  // رقم الصفحة التقريبي — أدقّ لأنه لا يتأثر أبداً بإعادة معايرة نظام
  // ترقيم الصفحات مستقبلاً (راجع KNOWN_PAGE_RANGES وتعليقات فهرس
  // الصفحات أعلاه). كلا الزرّين يعملان معاً: الدمج عبر Object.assign
  // يُبقي page/ratio المحفوظين سلفاً كما هما، فقط activeMode يتحوّل هنا
  // إلى 'pid' ليصبح هو المعتمَد عند فتح الكتاب من جديد.
  if(cur<0 || !library[cur]) return;
  const pid = getFirstVisibleParagraphPid();
  if(!pid){ toast('⚠ تعذّر تحديد رقم الفقرة الحالية'); return; }
  const id = library[cur].id;
  // مقطع نصي احتياطي قصير من بداية الفقرة — يتيح لاحقاً العثور عليها حتى لو
  // اختفى معرّف "para"+pid من الصفحة (تغيّر بنيتها، كترجمة كروم التلقائية
  // مثلاً)، تماماً كما تفعل الإشارات المرجعية والملاحظات بالفعل عبر فكرة
  // مطابقة مشابهة (m.snip) — راجع restoreScrollForCurrentBook أدناه.
  let pidSnip = '';
  const bookTextEl = document.getElementById('bookText');
  if(bookTextEl){
    const pr = getParagraphTextRange(bookTextEl, pid);
    if(pr) pidSnip = bookTextEl.textContent.slice(pr.start, pr.end).trim().slice(0, 80);
  }
  readingPosition[id] = Object.assign({}, readingPosition[id], { pid, pidTs: Date.now(), activeMode: 'pid', pidSnip });
  markDirty();
  rememberLastRead(pid);
  toast('✓ تم حفظ الفقرة ' + pid + ' — سيفتح الكتاب عندها تلقائياً في المرة القادمة');
  closePanel('pp');
}
function goToParagraphFromInput(){
  // نظير goToPageFromInput أعلاه، لكن مباشر بلا حساب نسبة: رقم الفقرة
  // معرّف DOM ثابت (id="para"+n) فالانتقال إليه مباشر تماماً كـjumpToParagraph.
  if(cur<0 || !library[cur]) return;
  const n = parseInt(document.getElementById('pp-pid-inp').value, 10);
  if(!n || n<1) return;
  userNavSerial++; pendingNavTarget = null;
  ensureParaChunk(n);
  const el = document.getElementById('para'+n);
  if(!el){ toast('⚠ لم يُعثر على فقرة بهذا الرقم في هذا الكتاب'); return; }
  el.scrollIntoView({block:'start', behavior:'auto'});
  closePanel('pp');
  setTimeout(updatePagePill, 50);
}
/* ===== فهرس الصفحات — حقيقي إن أمكن، تقريبي حين يتعذّر =====
   ثلاث طبقات كشف بالترتيب قبل اللجوء للتقريب الحسابي القديم:
   1) علامات داخلية بصيغة (p.N) — مثل Oxford Scholarship Online.
   2) أسطر رقم مفرد معزولة — بقايا فواصل صفحات من استخراج PDF.
   3) نطاق حقيقي معروف يدوياً (KNOWN_PAGE_RANGES) حين تتأكد هوية المصدر من
      استشهاد أكاديمي دون أن تبقى علامات داخل النص المستخرَج نفسه.
   أي علامة من (1) أو (2) تُحذف من نص القراءة الفعلي (displayContent) فلا
   تظهر كرقم غريب وسط الفقرات. حين لا يتوفر أي من الثلاثة، يبقى التقريب
   القديم بالضبط كما كان — لا تراجع في أي نص. */
const PAGE_CHARS = 1800; // تقدير أحرف الصفحة الواحدة — فقط حين لا توجد بيانات حقيقية
const PAGE_STEP = 25;    // أقصى تباعد بين مدخلات الفهرس (يضيق تلقائياً للنصوص القصيرة)

// KNOWN_PAGE_RANGES: معرّف في صفحة القارئ نفسها

function detectInlinePageMarkers(content){
  const re = /\(p\.\s?([ivxlcdm]+|\d+)\)/gi;
  const items = []; let m;
  while((m = re.exec(content)) !== null){
    const isNum = /^\d+$/.test(m[1]);
    items.push({start:m.index, end:m.index+m[0].length, page: isNum?parseInt(m[1],10):null});
  }
  return items;
}
function detectIsolatedPageMarkers(content){
  const items = [];
  const lines = content.split('\n');
  let idx = 0;
  for(const line of lines){
    const t = line.trim();
    if(/^\d{1,4}$/.test(t)) items.push({start:idx, end:idx+line.length, page:parseInt(t,10)});
    idx += line.length + 1;
  }
  return items;
}
/* بعض المصادر (خصوصاً Oxford Scholarship Online) تستخدم صيغة (p.N) أيضاً في
   إحالات داخلية عابرة ("انظر ص. 252") لا تمثّل فاصل صفحة حقيقياً في موضعها —
   ما يُدخل قيماً شاذة تكسر التسلسل. نستخرج أطول متتالية تصاعدية صارمة (Longest
   Increasing Subsequence) حسب رقم الصفحة، بترتيب ظهورها في النص، فتُستبعد هذه
   الشذوذ تلقائياً بلا أي قائمة استثناءات يدوية. */
function longestIncreasingSubsequenceIndices(items){
  const withPage = items.map((it,i)=>({i,page:it.page})).filter(x=>x.page!==null);
  const n = withPage.length; if(n===0) return [];
  const tails = [], prev = new Array(n).fill(-1);
  for(let k=0;k<n;k++){
    const p = withPage[k].page;
    let lo=0, hi=tails.length;
    while(lo<hi){ const mid=(lo+hi)>>1; if(withPage[tails[mid]].page < p) lo=mid+1; else hi=mid; }
    if(lo>0) prev[k] = tails[lo-1];
    if(lo===tails.length) tails.push(k); else tails[lo]=k;
  }
  const chain = []; let k = tails[tails.length-1];
  while(k !== -1){ chain.push(withPage[k].i); k = prev[k]; }
  chain.reverse();
  return chain; // فهارس ضمن items الأصلية
}
function buildAnchorsFromItems(content, items){
  const lisIdx = new Set(longestIncreasingSubsequenceIndices(items));
  const sorted = items.map((it,i)=>({...it, origIdx:i})).sort((a,b)=>a.start-b.start);
  let display = '', cursor = 0, removed = 0;
  const shiftedStart = new Array(items.length);
  for(const it of sorted){
    display += content.slice(cursor, it.start);
    shiftedStart[it.origIdx] = it.start - removed;
    removed += it.end - it.start;
    cursor = it.end;
  }
  display += content.slice(cursor);
  const anchors = items
    .map((it,i)=> lisIdx.has(i) ? {page:it.page, offset:shiftedStart[i]} : null)
    .filter(Boolean);
  return {display, anchors};
}
function isReliablePageSequence(anchors, contentLength){
  // ملاحظة: anchors هنا مضمونة تصاعدية صارماً بالفعل (ناتجة عن LIS)
  if(!anchors || anchors.length < 6) return false;
  const pageSpan = anchors[anchors.length-1].page - anchors[0].page;
  if(pageSpan <= 0) return false;
  const offSpan = anchors[anchors.length-1].offset - anchors[0].offset;
  const charsPerPage = offSpan / pageSpan;
  if(charsPerPage < 300 || charsPerPage > 9000) return false; // كثافة معقولة لصفحة مطبوعة فعلية
  if(offSpan < contentLength * 0.5) return false; // يجب أن تغطي المراسي نصف النص الفعلي على الأقل، وإلا فهي جزئية جداً لتُعتمَد
  return true;
}
const pageMapCache = {};
function getPageMap(book){
  if(pageMapCache[book.id]) return pageMapCache[book.id];
  const content = book.content || '';
  let result;
  const inlineBuilt = buildAnchorsFromItems(content, detectInlinePageMarkers(content));
  if(isReliablePageSequence(inlineBuilt.anchors, content.length)){
    result = {mode:'inline', anchors: inlineBuilt.anchors, displayContent: inlineBuilt.display};
  } else {
    const isoBuilt = buildAnchorsFromItems(content, detectIsolatedPageMarkers(content));
    if(isReliablePageSequence(isoBuilt.anchors, content.length)){
      result = {mode:'isolated', anchors: isoBuilt.anchors, displayContent: isoBuilt.display};
    } else if(KNOWN_PAGE_RANGES[book.id]){
      const kr = KNOWN_PAGE_RANGES[book.id];
      result = {mode:'calibrated', anchors:[{offset:0,page:kr.start},{offset:content.length,page:kr.end}], displayContent:content};
    } else {
      result = {mode:'estimate', anchors:null, displayContent:content};
    }
  }
  pageMapCache[book.id] = result;
  return result;
}
function pageToOffsetFromAnchors(anchors, targetPage){
  if(targetPage <= anchors[0].page) return anchors[0].offset;
  const last = anchors[anchors.length-1];
  if(targetPage >= last.page) return last.offset;
  for(let i=0;i<anchors.length-1;i++){
    if(targetPage >= anchors[i].page && targetPage <= anchors[i+1].page){
      const span = anchors[i+1].page - anchors[i].page;
      const r = span>0 ? (targetPage-anchors[i].page)/span : 0;
      return anchors[i].offset + r*(anchors[i+1].offset-anchors[i].offset);
    }
  }
  return last.offset;
}
function offsetToPageFromAnchors(anchors, offset){
  if(offset <= anchors[0].offset) return anchors[0].page;
  const last = anchors[anchors.length-1];
  if(offset >= last.offset) return last.page;
  for(let i=0;i<anchors.length-1;i++){
    if(offset >= anchors[i].offset && offset <= anchors[i+1].offset){
      const span = anchors[i+1].offset - anchors[i].offset;
      const r = span>0 ? (offset-anchors[i].offset)/span : 0;
      return Math.round(anchors[i].page + r*(anchors[i+1].page-anchors[i].page));
    }
  }
  return last.page;
}
/* رقم الصفحة التقريبي (بنفس فلسفة نظام الصفحات القائم بأكمله: تقريبي
   دوماً، راجع فهرس الصفحات وrestoreScrollForCurrentBook) الموافق لموضع
   حرفي معيّن داخل book.content — نمرّر موضعاً من مساحة content الخام
   مباشرة (لا displayContent) لتبسيط الاستدعاء من findTwoWordCooccurrences؛
   الفارق بينهما هو طول نصوص علامات الصفحة المُزالة فقط، وهو ضئيل نسبياً
   (ولا يهم عملياً هنا أصلاً بما أن الهدف هو "نفس الصفحة تقريباً" لا رقم صفحة
   استشهاد دقيق) فلا يستدعي تعقيد إضافي. */
function getPageForOffset(book, offset){
  const map = getPageMap(book);
  if(map.anchors) return offsetToPageFromAnchors(map.anchors, offset);
  return Math.max(1, Math.floor(offset / PAGE_CHARS) + 1);
}
function buildPageFallback(book){
  const map = getPageMap(book);
  const content = map.displayContent;
  if(!map.anchors){
    // لا بيانات حقيقية: التقريب القديم بلا أي تغيير
    const totalPages = Math.max(1, Math.ceil(content.length / PAGE_CHARS));
    const pageNums = [1];
    for(let p = PAGE_STEP; p <= totalPages; p += PAGE_STEP) pageNums.push(p);
    const seen = new Set(); const entries = [];
    pageNums.forEach(p=>{
      let off = Math.min(content.length - 1, (p - 1) * PAGE_CHARS);
      const nl = content.lastIndexOf('\n', off);
      if(nl > 0) off = nl + 1;
      if(!seen.has(off)){ seen.add(off); entries.push({page:p, offset:off}); }
    });
    return {entries, real:false};
  }
  // بيانات حقيقية: تباعد يضيق تلقائياً للنصوص القصيرة (~6 مداخل) ويبقى PAGE_STEP للطويلة
  const first = map.anchors[0].page, last = map.anchors[map.anchors.length-1].page;
  const span = last - first;
  const step = span < PAGE_STEP*3 ? Math.max(1, Math.round(span/6)) : PAGE_STEP;
  const pageNums = [first];
  const startStep = Math.ceil(first/step)*step;
  for(let p=startStep; p<last; p+=step) if(p>first) pageNums.push(p);
  if(pageNums[pageNums.length-1] !== last) pageNums.push(last);
  const seen = new Set(); const entries = [];
  pageNums.forEach(p=>{
    let off = Math.round(pageToOffsetFromAnchors(map.anchors, p));
    off = Math.max(0, Math.min(content.length-1, off));
    const nl = content.lastIndexOf('\n', off);
    if(nl > 0) off = nl + 1;
    const key = Math.round(off/50); // تجميع خفيف لتفادي مداخل شبه متطابقة الموضع
    if(!seen.has(key)){ seen.add(key); entries.push({page:p, offset:off}); }
  });
  return {entries, real:true};
}
function splitParagraphOffsets(content){
  // معرّف فقرة ثابت: تقسيم عند كل سطرين فارغين متتاليين أو أكثر (\n{2,})، ثم
  // أي فقرة ناتجة أطول من 600 حرف تُقسم تكرارياً عند أقرب مسافة لمنتصفها —
  // يضمن التزام الكتب المضافة مستقبلاً بلا تجهيز يدوي. نفس منهج قارئ another_heraclius.
  const re = /\n{2,}/g;
  const rawStarts = [0];
  let m;
  while((m = re.exec(content))) rawStarts.push(m.index + m[0].length);
  // نتحقق أن المقطع من كل حد وحتى الحد التالي (لا حتى نهاية الكتاب كله) يحوي
  // نصاً حقيقياً؛ الفحص القديم (بقية النص كله) كان يمرّر أي حد تقريباً بلا
  // استثناء، فبقايا فاصل صفحة مُزال (سطر مسافات وحيد بين فقرتين حقيقيتين
  // مثلاً) كانت تُرقَّم كفقرة مستقلة فارغة تماماً رغم خلوّها من أي محتوى.
  const bounds = [];
  for(let i=0; i<rawStarts.length; i++){
    const s = rawStarts[i];
    const segEnd = (i+1<rawStarts.length) ? rawStarts[i+1] : content.length;
    if(s < content.length && content.slice(s, segEnd).trim().length) bounds.push(s);
  }
  const PLIMIT = 600;
  function splitLongRange(lo, hi){
    if(hi - lo <= PLIMIT) return [lo];
    const mid = Math.floor((lo+hi)/2);
    let left = content.lastIndexOf(' ', mid), right = content.indexOf(' ', mid);
    if(left <= lo) left = -1;
    if(right === -1 || right >= hi) right = -1;
    let c;
    if(left === -1 && right === -1) c = mid;
    else if(left === -1) c = right + 1;
    else if(right === -1) c = left + 1;
    else c = (mid - left) <= (right - mid) ? left + 1 : right + 1;
    if(c <= lo || c >= hi) c = mid;
    return splitLongRange(lo, c).concat(splitLongRange(c, hi));
  }
  const paras = [];
  for(let i=0; i<bounds.length; i++){
    const lo = bounds[i], hi = (i+1<bounds.length ? bounds[i+1] : content.length);
    paras.push(...splitLongRange(lo, hi));
  }
  return paras;
}
function renderContentWithPageMarkers(container, content, entries, idPrefix){
  idPrefix = idPrefix || "";
  const paraOffsets = splitParagraphOffsets(content);
  const footnoteParas = (READER.footnotes ? detectFootnoteParagraphs(content, paraOffsets) : new Set());
  const marks = [];
  entries.forEach((e,i)=> marks.push({offset:e.offset, kind:'page', i}));
  paraOffsets.forEach((off,idx)=> marks.push({offset:off, kind:'para', n:idx+1}));
  marks.sort((a,b)=> a.offset - b.offset || (a.kind==='para' ? -1 : 1));
  const frag = document.createDocumentFragment();
  let last = 0;
  let curIsFootnote = false; // حالة الفقرة الجارية عند إدراج كل مقطع نص بينها وبين العلامة التالية
  const appendText = (text) => {
    if(!text) return;
    if(curIsFootnote){
      const s = document.createElement('span');
      s.className = 'footnote-text';
      s.textContent = text;
      frag.appendChild(s);
    } else {
      frag.appendChild(document.createTextNode(text));
    }
  };
  marks.forEach(mk=>{
    if(mk.offset > last) appendText(content.slice(last, mk.offset));
    const m = document.createElement('span');
    if(mk.kind === 'page'){
      m.id = idPrefix + 'pg' + mk.i;
      frag.appendChild(m);
    } else {
      const anchor = document.createElement('span');
      anchor.id = idPrefix + 'para' + mk.n;
      anchor.className = 'sec-anchor';
      frag.appendChild(anchor);
      const isFn = footnoteParas.has(mk.n);
      m.className = 'para-num' + (isFn ? ' para-num-footnote' : '');
      m.setAttribute('translate', 'no');
      m.setAttribute('data-pid', mk.n);
      m.textContent = String(mk.n);
      frag.appendChild(m);
      curIsFootnote = isFn;
    }
    last = mk.offset;
  });
  appendText(content.slice(last));
  container.textContent = '';
  container.appendChild(frag);
}
function jumpToPage(id){
  userNavSerial++; pendingNavTarget = null;
  ensurePageChunk(id);
  const el = document.getElementById(id);
  if(el) el.scrollIntoView({block:'start', behavior:'auto'});
}
/* ===== وضع العرض بالأجزاء (Chunk mode) =====
   ترجمة كروم التلقائية تعالج نص الصفحة كله دفعة واحدة؛ ومع كتاب من مئات الآلاف (بل ملايين) الأحرف
   كانت الترجمة تنقطع أو تتراجع إلى لغة الأصل تلقائياً، وكان أي تغيّر في الارتفاع فوق موضع القراءة
   يُزيح العرض. الحل: لا يوجد في DOM إلا جزء واحد من الكتاب (افتراضياً ≈20 ألف حرف) مع أزرار للتنقل
   بين الأجزاء. أرقام الفقرات عالمية وثابتة (para N) كما هي بالضبط، فلا يتأثر أي شيء محفوظ
   (الإشارات المرجعية، الملاحظات، الموضع). حجم 0 = الكتاب كاملاً (السلوك القديم حرفياً). */
const CHUNK_SIZES = [10000, 20000, 40000, 0];
const CHUNK_PREF_KEY = LOCAL_STORAGE_KEY + '_chunk';
let chunkSize = 20000;
try{
  const _cs = localStorage.getItem(CHUNK_PREF_KEY);
  if(_cs !== null && CHUNK_SIZES.indexOf(parseInt(_cs, 10)) >= 0) chunkSize = parseInt(_cs, 10);
}catch(e){}
let chunkState = null;          // {bookId, k, plan} حين يكون الكتاب المعروض مجزَّأً، وإلا null
const chunkPlanCache = {};      // «bookId|size» ← خطة التقسيم
let userNavSerial = 0;          // يزداد عند كل تنقّل صريح من المستخدم فتتوقف محاولات الاستعادة المتأخرة
let findStartAtEnd = false;     // ▲ عبر الأجزاء: ابدأ من آخر نتيجة في الجزء الجديد

function chunkActive(){
  return !!(chunkState && cur >= 0 && library[cur] && chunkState.bookId === library[cur].id);
}
function chunkWanted(book, map){
  if(!chunkSize) return false;
  return map.displayContent.length > chunkSize * 2; // الكتب القصيرة تبقى كاملة
}
/* خطة التقسيم: كل جزء = مجموعة فقرات متتالية (حدودها حدود الفقرات نفسها) لا يقل حجمها عن chunkSize،
   فلا تُقطع فقرة أبداً. a/z: إزاحتا بداية ونهاية الجزء في displayContent؛ p0/p1: أول وآخر رقم فقرة عالمي. */
function buildChunkPlan(book, size){
  // المفتاح يشمل طول النص كي لا تُستعمل خطة قديمة إن استُبدل نص الكتاب (حذف/إضافة بالمعرّف نفسه)
  const key = book.id + '|' + size + '|' + book.content.length;
  if(chunkPlanCache[key]) return chunkPlanCache[key];
  const secs = extractSections(book.content);
  const plan = secs.length ? buildSectionChunkPlan(book, size, secs) : buildFlatChunkPlan(book, size);
  chunkPlanCache[key] = plan;
  return plan;
}
/* كتاب بفواصل أقسام (====العنوان====): الفكرة نفسها لكن بوحدة السطر لا الحرف. حدود الأجزاء عند بدايات الفقرات،
   وتُضمّ ترويسة القسم (الفاصل/العنوان/الفاصل) إلى الجزء الذي يبدأ بأول فقرة تليها. أرقام الفقرات عالمية
   كما في renderBookWithTOC تماماً، فتبقى كل الإشارات والملاحظات المحفوظة صالحة. */
function buildSectionChunkPlan(book, size, sections){
  const content = book.content, lines = content.split('\n');
  const paraStarts = paragraphStartLines(lines, sections), n = paraStarts.length, N = lines.length;
  const lineOff = new Array(N + 1);
  let o = 0;
  for(let i = 0; i < N; i++){ lineOff[i] = o; o += lines[i].length + 1; }
  lineOff[N] = content.length;
  const hdr = new Set();
  sections.forEach(s => { hdr.add(s.lineIdx); hdr.add(s.lineIdx + 1); hdr.add(s.lineIdx + 2); });
  // سطر بداية الجزء الذي تبدأ فقرته رقم i: نتراجع فوق الأسطر الفارغة وأي ترويسات أقسام متتالية تسبقها
  const startLine = i => {
    let la = paraStarts[i];
    for(;;){
      let q = la - 1;
      while(q >= 0 && lines[q].trim() === '') q--;
      if(q >= 2 && hdr.has(q) && hdr.has(q - 1) && hdr.has(q - 2)) la = q - 2; else break;
    }
    return la;
  };
  const chunks = [];
  let i0 = 0;
  for(let i = 0; i < n; i++){
    const la = chunks.length === 0 ? 0 : startLine(i0);
    const lz = (i + 1 < n) ? startLine(i + 1) : N;
    const endOff = (i + 1 < n) ? lineOff[lz] : content.length;
    if(endOff - lineOff[la] >= size || i === n - 1){
      chunks.push({p0: i0 + 1, p1: i + 1, la, lz, a: lineOff[la], z: endOff});
      i0 = i + 1;
    }
  }
  if(chunks.length > 1){
    const L = chunks[chunks.length - 1], P = chunks[chunks.length - 2];
    if(L.z - L.a < size / 4){ P.p1 = L.p1; P.z = L.z; P.lz = L.lz; chunks.pop(); }
  }
  if(!chunks.length) chunks.push({p0: 1, p1: 0, la: 0, lz: N, a: 0, z: content.length});
  // الأقسام التي تبدأ داخل كل جزء: s0 = عدد الأقسام قبل بدايته، s1 = عددها حتى نهايته
  let sp = 0;
  chunks.forEach(ch => {
    while(sp < sections.length && sections[sp].lineIdx < ch.la) sp++;
    ch.s0 = sp;
    let e = sp;
    while(e < sections.length && sections[e].lineIdx < ch.lz) e++;
    ch.s1 = e;
    // يبدأ الجزء في منتصف قسم (تتمة) ما لم يكن أول أسطره ترويسة قسم جديد
    ch.cont = ch.s0 > 0 && !(ch.s0 < sections.length && sections[ch.s0].lineIdx === ch.la);
  });
  return {kind: 'lines', map: null, content, lines, sections, paraStarts, chunks, total: content.length, entries: [], real: false, size};
}
function buildFlatChunkPlan(book, size){
  const map = getPageMap(book);
  const content = map.displayContent;
  const paraOffs = splitParagraphOffsets(content);
  const n = paraOffs.length;
  const chunks = [];
  let i0 = 0;
  for(let i = 0; i < n; i++){
    const endOfPara = (i + 1 < n) ? paraOffs[i + 1] : content.length;
    if(endOfPara - paraOffs[i0] >= size || i === n - 1){
      chunks.push({p0: i0 + 1, p1: i + 1, a: (chunks.length === 0 ? 0 : paraOffs[i0]), z: endOfPara});
      i0 = i + 1;
    }
  }
  // جزء أخير ضئيل جداً يُدمج في سابقه
  if(chunks.length > 1){
    const L = chunks[chunks.length - 1], P = chunks[chunks.length - 2];
    if(L.z - L.a < size / 4){ P.p1 = L.p1; P.z = L.z; chunks.pop(); }
  }
  if(!chunks.length) chunks.push({p0: 1, p1: 0, a: 0, z: content.length});
  const fb = buildPageFallback(book);
  return {kind: 'flat', map, content, paraOffs, chunks, total: content.length, entries: fb.entries, real: fb.real, size};
}
function chunkIndexForOffset(plan, off){
  const ch = plan.chunks;
  if(!(off > 0)) return 0;
  let lo = 0, hi = ch.length - 1;
  while(lo < hi){ const mid = (lo + hi + 1) >> 1; if(ch[mid].a <= off) lo = mid; else hi = mid - 1; }
  return lo;
}
function chunkIndexForPid(plan, pid){
  const ch = plan.chunks;
  if(!(pid >= 1) || pid > ch[ch.length - 1].p1) return -1;
  let lo = 0, hi = ch.length - 1;
  while(lo < hi){ const mid = (lo + hi) >> 1; if(ch[mid].p1 >= pid) hi = mid; else lo = mid + 1; }
  return lo;
}
/* يرسم الجزء k داخل الحاوية: نفس بنية renderContentWithPageMarkers تماماً (مرساة + شارة لكل فقرة،
   وعلامات الصفحات)، لكن بأرقام فقرات عالمية ولنطاق الجزء فقط. */
function renderChunkInto(container, plan, k){
  if(plan.kind === 'lines') return renderSectionChunkInto(container, plan, k);
  const ch = plan.chunks[k], content = plan.content;
  // قارئ أوريجانوس يميّز فقرات الحواشي (footnote-text / para-num-footnote) — نكرّر منطقه نفسه إن وُجدت دالة الكشف
  const fnSet = (READER.footnotes)
    ? (plan.footnotes || (plan.footnotes = detectFootnoteParagraphs(content, plan.paraOffs))) : null;
  let curFn = false;
  const addText = txt => {
    if(!txt) return;
    if(curFn){ const s = document.createElement('span'); s.className = 'footnote-text'; s.textContent = txt; frag.appendChild(s); }
    else frag.appendChild(document.createTextNode(txt));
  };
  const marks = [], lastK = (k === plan.chunks.length - 1);
  // علامة صفحة عند نهاية النص تماماً (offset == طول النص) تخصّ الجزء الأخير، كما في العرض الكامل — وإلا لا يجد فهرس الصفحات مرساتها
  plan.entries.forEach((e, i) => { if(e.offset >= ch.a && (e.offset < ch.z || lastK)) marks.push({offset: e.offset, kind: 'page', i}); });
  for(let p = ch.p0; p <= ch.p1; p++) marks.push({offset: plan.paraOffs[p - 1], kind: 'para', n: p});
  marks.sort((a, b) => a.offset - b.offset || (a.kind === 'para' ? -1 : 1));
  const frag = document.createDocumentFragment();
  let last = ch.a;
  marks.forEach(mk => {
    if(mk.offset > last) addText(content.slice(last, mk.offset));
    const m = document.createElement('span');
    if(mk.kind === 'page'){
      m.id = 'pg' + mk.i;
      frag.appendChild(m);
    } else {
      const anchor = document.createElement('span');
      anchor.id = 'para' + mk.n;
      anchor.className = 'sec-anchor';
      frag.appendChild(anchor);
      const isFn = !!(fnSet && fnSet.has(mk.n));
      m.className = 'para-num' + (isFn ? ' para-num-footnote' : '');
      m.setAttribute('translate', 'no');
      m.setAttribute('data-pid', mk.n);
      m.textContent = String(mk.n);
      frag.appendChild(m);
      curFn = isFn;
    }
    last = Math.max(last, mk.offset);
  });
  addText(content.slice(last, ch.z));
  container.textContent = '';
  container.appendChild(frag);
}
/* رسم جزء من كتاب بفواصل أقسام: نفس بنية renderBookWithTOC (مرساة القسم + مرساة وشارة الفقرة العالمية + السطر) لأسطر الجزء فقط */
function renderSectionChunkInto(container, plan, k){
  const ch = plan.chunks[k], lines = plan.lines, secs = plan.sections, ps = plan.paraStarts;
  let sIdx = ch.s0, pIdx = ch.p0 - 1, html = '';
  for(let li = ch.la; li < ch.lz; li++){
    if(sIdx < secs.length && li === secs[sIdx].lineIdx){ html += '<span id="sec' + sIdx + '" class="sec-anchor"></span>'; sIdx++; }
    if(pIdx < ps.length && li === ps[pIdx]){
      pIdx++;
      html += '<span id="para' + pIdx + '" class="sec-anchor"></span><span class="para-num" translate="no" data-pid="' + pIdx + '">' + pIdx + '</span>';
    }
    html += escapeHtml(lines[li]) + '\n';
  }
  container.innerHTML = html;
}
/* فهرس الأقسام (صندوق أعلى الكتاب) — نفس نص renderBookWithTOC، بلا بناء HTML الكتاب كله */
function sectionTocHtml(sections){
  return '<div class="toc-box"><div class="toc-title">📑 فهرس هذا المصدر</div>' +
    sections.map((s, i) => '<div class="toc-item" onclick="jumpToSection(' + i + ')">' + escapeHtml(s.title) + '</div>').join('') +
    '</div>';
}
function chunkIndexForLine(plan, line){
  const ch = plan.chunks;
  let lo = 0, hi = ch.length - 1;
  while(lo < hi){ const mid = (lo + hi + 1) >> 1; if(ch[mid].la <= line) lo = mid; else hi = mid - 1; }
  return lo;
}
/* «انتقل إلى قسم»: يُحضر الجزء الحاوي لترويسة القسم قبل التمرير إليها */
function ensureSectionChunk(i){
  if(!chunkActive() || chunkState.plan.kind !== 'lines') return;
  const s = chunkState.plan.sections[i]; if(!s) return;
  const k = chunkIndexForLine(chunkState.plan, s.lineIdx);
  if(k !== chunkState.k) showChunk(k, {keepScroll: true});
}
/* وصف نطاق الأقسام التي يمسّها الجزء (للكتب ذات الأقسام فقط) */
function chunkSecLabel(plan, ch){
  if(plan.kind !== 'lines') return '';
  const first = ch.cont ? ch.s0 : ch.s0 + 1, last = ch.s1;
  if(last < 1 || last < first) return '';
  return first === last ? 'القسم ' + first : 'الأقسام ' + first + '–' + last;
}
/* نسبة الموضع المقابلة لرقم صفحة محفوظ — بنفس معادلة goToPageFromInput (عبر مراسي الصفحات الحقيقية إن وُجدت)
   فيتطابق الذهاب والعودة. التقريب الخطي القديم (page-min)/(total-min) كان يُزيح الاستعادة عشرات الفقرات
   في الكتب الكبيرة لأن حروف الصفحات غير متساوية. */
function savedPageRatio(book, sp){
  const total = getTotalPages(book), minP = getMinPage(book);
  const clamped = Math.min(total, Math.max(minP, sp.page));
  const map = getPageMap(book);
  let pageRatio;
  if(map.anchors){
    const off = pageToOffsetFromAnchors(map.anchors, clamped);
    pageRatio = map.displayContent.length > 0 ? off / map.displayContent.length : 0;
  } else {
    pageRatio = total > minP ? (clamped - minP) / (total - minP) : 0;
  }
  // إن انحرفت كثيراً عن النسبة الخام المحفوظة معها (رقم صفحة بمقياس ترقيم قديم تغيّر لاحقاً) نفضّل النسبة الخام
  return (typeof sp.ratio === 'number' && Math.abs(pageRatio - sp.ratio) > 0.15) ? sp.ratio : pageRatio;
}
/* الجزء الذي يُفتح عليه كتاب جديد: الجزء الحاوي لموضعه المحفوظ (نفس منطق restoreScrollForCurrentBook)،
   فلا يُرسم جزء ثم يُهدم لجزء آخر (كل رسم/هدم يُضيّع ترجمة كروم). */
function initialChunkFor(book, plan){
  const sp = readingPosition[book.id];
  if(!sp) return 0;
  if(sp.activeMode === 'pid' && sp.pid){
    const k = chunkIndexForPid(plan, sp.pid);
    if(k >= 0) return k;
  }
  let r = null;
  if(sp.page && sp.page > 1) r = savedPageRatio(book, sp);
  else if(sp.ratio > 0.01) r = sp.ratio;
  return r == null ? 0 : chunkIndexForOffset(plan, r * plan.total);
}
/* مرجع إحداثيات #bookText داخل حاوية التمرير: النسبة المحلية تُحسب بالنسبة للنص نفسه لا للحاوية كلها
   (التي تحوي فوقه بيانات الكتاب وفهرس الصفحات)، فلا تتشوّه النسبة بارتفاع تلك العناصر. */
function chunkLocalMetrics(){
  const sc = getMainScroller(), bt = document.getElementById('bookText');
  if(!bt) return null;
  const top = bt.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
  return {sc, top, h: bt.offsetHeight};
}
/* موضع القراءة العالمي (0..1) = نسبة موضع أعلى الشاشة من كامل الكتاب، أياً كان الجزء المعروض.
   في العرض الكامل يبقى الحساب القديم حرفياً (scrollTop/(scrollHeight-clientHeight)). */
function getViewRatio(){
  const se = getMainScroller();
  if(!chunkActive()){
    const sh = se.scrollHeight - se.clientHeight;
    return sh > 0 ? Math.min(1, Math.max(0, se.scrollTop / sh)) : 0;
  }
  const plan = chunkState.plan, ch = plan.chunks[chunkState.k], m = chunkLocalMetrics();
  let local = 0;
  if(m && m.h > 0) local = Math.min(1, Math.max(0, (se.scrollTop - m.top) / m.h));
  return Math.min(1, Math.max(0, (ch.a + local * (ch.z - ch.a)) / plan.total));
}
function setViewRatio(r){
  r = Math.min(1, Math.max(0, +r || 0));
  const se = getMainScroller();
  if(!chunkActive()){
    const sh = se.scrollHeight - se.clientHeight;
    if(sh > 0) scrollMainTo(r * sh);
    return;
  }
  const plan = chunkState.plan, off = r * plan.total, k = chunkIndexForOffset(plan, off);
  if(k !== chunkState.k) showChunk(k, {keepScroll: true});
  const ch = plan.chunks[k], m = chunkLocalMetrics();
  const local = ch.z > ch.a ? Math.min(1, Math.max(0, (off - ch.a) / (ch.z - ch.a))) : 0;
  if(m) scrollMainTo(m.top + local * m.h);
}
/* تبديل الجزء المعروض. opts.top: ابدأ من أعلى الجزء (شريطه) — opts.keepScroll: لا تحرّك التمرير (المستدعي يتكفّل)
   opts.force: أعد الرسم حتى لو كان هو نفسه الجزء الحالي. */
function showChunk(k, opts){
  opts = opts || {};
  if(!chunkActive()) return false;
  const plan = chunkState.plan;
  k = Math.max(0, Math.min(plan.chunks.length - 1, k | 0));
  const bt = document.getElementById('bookText'); if(!bt) return false;
  if(k === chunkState.k && !opts.force){ updateChunkBars(); return true; }
  chunkState.k = k;
  renderChunkInto(bt, plan, k);
  delete bt._hlDone; delete bt._hlSig;
  findMatchEls = null; lastFindQuery = '';
  try{ showFindNavPill(false); const fs_ = document.getElementById('find-stat'); if(fs_) fs_.textContent = ''; }catch(e){}
  applyPersistentHighlights(bt, library[cur]);
  updateChunkBars();
  if(opts.top){
    const bar = document.getElementById('chunk-top');
    const sc = getMainScroller();
    if(k === 0 || !bar) scrollMainTo(0);
    else scrollMainTo(bar.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 4);
  } else if(!opts.keepScroll){
    scrollMainTo(0);
  }
  return true;
}
/* هل يقع تظليل/إشارة محفوظة (ذات رقم فقرة) ضمن الجزء المعروض الآن؟ (بلا pid: تُجرَّب كما كانت) */
function chunkAcceptsMark(m){
  if(!chunkActive() || typeof m.pid !== 'number') return true;
  const ch = chunkState.plan.chunks[chunkState.k];
  return m.pid >= ch.p0 && m.pid <= ch.p1;
}
function ensureParaChunk(pid){
  if(!chunkActive()) return false;
  const k = chunkIndexForPid(chunkState.plan, Number(pid));
  if(k < 0) return false;
  if(k !== chunkState.k) showChunk(k, {keepScroll: true});
  return true;
}
function ensurePageChunk(id){
  if(!chunkActive()) return;
  const m = /^pg(\d+)$/.exec(String(id)); if(!m) return;
  const e = chunkState.plan.entries[parseInt(m[1], 10)]; if(!e) return;
  const k = chunkIndexForOffset(chunkState.plan, e.offset);
  if(k !== chunkState.k) showChunk(k, {keepScroll: true});
}
/* قبل تنفيذ هدف قفز (نتيجة بحث عالمي/إشارة/فقرة) نُحضر الجزء الذي يحويه. */
function prepareChunkForTarget(t){
  if(!chunkActive() || !t) return;
  const plan = chunkState.plan;
  if(t.type === 'para' || (t.type === 'snippet' && typeof t.pid === 'number')){
    ensureParaChunk(t.pid);
    return;
  }
  if(t.type === 'globalhit'){
    if(t._chunkBook === chunkState.bookId && t._chunkDone) return; // سبق تهيئته (الاستدعاءات المتكررة من watchForLateContentRewrite)
    let off = -1;
    if(t.mt && t.ord >= 0){
      let i = plan.content.indexOf(t.mt), n = 0;
      while(i >= 0 && n < t.ord){ i = plan.content.indexOf(t.mt, i + 1); n++; }
      if(i >= 0 && n === t.ord) off = i;
    }
    const exact = off >= 0;
    if(!exact) off = Math.round((t.ratio || 0) * plan.total);
    const k = chunkIndexForOffset(plan, off);
    if(k !== chunkState.k) showChunk(k, {keepScroll: true});
    const ch = plan.chunks[k];
    // ترتيب الظهور داخل هذا الجزء وحده (النص الذي يطابَق عليه الآن هو نص الجزء فقط)
    if(exact){
      let n = 0, i = plan.content.indexOf(t.mt, ch.a);
      while(i >= 0 && i < off){ n++; i = plan.content.indexOf(t.mt, i + 1); }
      t.ord = n;
    }
    t.ratioLocal = ch.z > ch.a ? Math.min(1, Math.max(0, (off - ch.a) / (ch.z - ch.a))) : 0;
    t._chunkBook = chunkState.bookId; t._chunkDone = true;
  }
}
/* ---- شريطا التنقل بين الأجزاء ---- */
function chunkBarHtml(pos){
  // الزر الأوسط «الجزء N / T ▾» (cb-pick) يفتح لوحة اختيار الجزء. لا نستخدم <select> الأصلي: كانت لمسته تُمرَّر إلى
  // معالج الوضع الغامر (ملء الشاشة) فتُغلق قائمته فور فتحها على الهاتف؛ واللوحة أوضح وتُظهر نطاق فقرات كل جزء.
  return '<div class="chunk-bar chunk-bar-' + pos + '" id="chunk-' + pos + '" translate="no">'
    + '<button class="tbtn cb-prev" onclick="chunkStep(-1)">‹ السابق</button>'
    + '<button class="cb-pick cb-info" onclick="openChunkPicker()" aria-label="اختيار الجزء"><span class="cp-main"></span><span class="cp-sub"></span></button>'
    + '<button class="tbtn cb-next" onclick="chunkStep(1)">التالي ›</button>'
    + '<button class="tbtn cb-size" onclick="cycleChunkSize()" title="تغيير حجم الجزء"></button>'
    + '</div>';
}
function updateChunkBars(){
  if(!chunkActive()) return;
  const plan = chunkState.plan, k = chunkState.k, n = plan.chunks.length, ch = plan.chunks[k];
  ['top', 'bottom'].forEach(pos => {
    const bar = document.getElementById('chunk-' + pos); if(!bar) return;
    const pk = bar.querySelector('.cb-pick');
    if(pk){
      const m = pk.querySelector('.cp-main'), s = pk.querySelector('.cp-sub');
      const sl = chunkSecLabel(plan, ch);
      const t1 = 'الجزء ' + (k + 1) + ' / ' + n, t2 = 'الفقرات ' + ch.p0 + '–' + ch.p1 + (sl ? ' · ' + sl : '');
      if(m && m.textContent !== t1) m.textContent = t1;
      if(s && s.textContent !== t2) s.textContent = t2;
    }
    const pv = bar.querySelector('.cb-prev'), nx = bar.querySelector('.cb-next');
    if(pv) pv.disabled = (k === 0);
    if(nx) nx.disabled = (k === n - 1);
    const sz = bar.querySelector('.cb-size');
    if(sz){ const t2 = '📖 حجم الجزء: ' + chunkSizeLabel(plan.size); if(sz.textContent !== t2) sz.textContent = t2; }
  });
  updateChunkBtn();
}
function chunkSizeLabel(sz){ return !sz ? 'كامل' : (sz === 10000 ? '10 آلاف' : (sz / 1000) + ' ألف'); }
function updateChunkBtn(){
  const b = document.getElementById('chunk-size-btn'); if(!b) return;
  const t = '📖 أجزاء: ' + chunkSizeLabel(chunkSize);
  if(b.textContent !== t) b.textContent = t;
}
function chunkGoto(k){
  if(!chunkActive()) return;
  userNavSerial++; pendingNavTarget = null;
  showChunk(k, {top: true, force: false});
  scheduleSavePosition(getViewRatio());
}
function chunkStep(d){ if(chunkActive()) chunkGoto(chunkState.k + d); }
/* ---- لوحة اختيار الجزء (تُفتح من الزر الأوسط في الشريطين) ---- */
function openChunkPicker(){
  if(!chunkActive()) return;
  closeAllPanels();
  document.getElementById('chp').classList.add('show');
  renderChunkPicker();
}
function renderChunkPicker(){
  const body = document.getElementById('chp-body'); if(!body) return;
  if(!chunkActive()){ body.innerHTML = '<div class="empty-panel">هذا الكتاب معروض كاملاً — لا توجد أجزاء للاختيار</div>'; return; }
  const plan = chunkState.plan, n = plan.chunks.length, k = chunkState.k, book = library[cur];
  let h = '<div class="chp-meta">' + escapeHtml(book ? book.title : '') + '<br>' + n + ' جزءاً · حجم الجزء: ' + chunkSizeLabel(plan.size) + ' · الجزء الحالي: ' + (k + 1) + '</div>'
    + '<div class="chp-go"><input id="chp-num" type="number" min="1" max="' + n + '" inputmode="numeric" enterkeyhint="go" placeholder="رقم الجزء (1–' + n + ')" onkeydown="if(event.key===\'Enter\')chunkPickerGo()"><button class="tbtn" onclick="chunkPickerGo()">انتقال</button></div>'
    + '<div class="chp-quick"><button class="tbtn" onclick="chunkPickerPick(0)">⏮ أول جزء</button><button class="tbtn" onclick="chunkPickerPick(' + (n - 1) + ')">آخر جزء ⏭</button></div>'
    + '<div class="chp-list" onclick="chunkPickerClick(event)">';
  for(let i = 0; i < n; i++){
    const c = plan.chunks[i], sl = chunkSecLabel(plan, c);
    h += '<button class="chp-item' + (i === k ? ' cur' : '') + '" data-k="' + i + '"><span class="chp-n">الجزء ' + (i + 1) + '</span><span class="chp-r">الفقرات ' + c.p0 + '–' + c.p1 + (sl ? '<br><small>' + sl + '</small>' : '') + '</span></button>';
  }
  body.innerHTML = h + '</div>';
  // نُنزل الجزء الحالي إلى منتصف القائمة (حساب يدوي: scrollIntoView قد يحرّك الصفحة كلها واللوحة ما زالت خارج الشاشة)
  const cu = body.querySelector('.chp-item.cur');
  if(cu){ const rb = body.getBoundingClientRect(), rc = cu.getBoundingClientRect(); body.scrollTop += (rc.top - rb.top) - (body.clientHeight - rc.height) / 2; }
  else body.scrollTop = 0;
}
function chunkPickerClick(e){
  const b = e && e.target && e.target.closest ? e.target.closest('.chp-item') : null;
  if(b) chunkPickerPick(+b.dataset.k);
}
function chunkPickerPick(k){
  if(!chunkActive()) return;
  closePanel('chp');
  // الجزء الحالي نفسه: نغلق اللوحة فقط دون تحريك موضع القراءة
  if(k !== chunkState.k) chunkGoto(k);
}
function chunkPickerGo(){
  if(!chunkActive()) return;
  const inp = document.getElementById('chp-num'), n = chunkState.plan.chunks.length;
  const v = inp ? parseInt(inp.value, 10) : NaN;
  if(!(v >= 1 && v <= n)){ toast('رقم الجزء بين 1 و ' + n); if(inp){ inp.focus(); inp.select(); } return; }
  chunkPickerPick(v - 1);
}
function cycleChunkSize(){
  const i = CHUNK_SIZES.indexOf(chunkSize);
  chunkSize = CHUNK_SIZES[(i + 1) % CHUNK_SIZES.length];
  try{ localStorage.setItem(CHUNK_PREF_KEY, String(chunkSize)); }catch(e){}
  updateChunkBtn();
  if(cur >= 0 && library[cur]){
    const pid = getFirstVisibleParagraphPid(), r = getViewRatio();
    userNavSerial++;
    showBook(cur, true);
    pendingNavTarget = pid ? {type: 'para', pid, ratio: r} : {type: 'ratio', ratio: r};
    requestAnimationFrame(applyPendingNavTarget);
  }
  toast(chunkSize ? ('📖 عرض الكتاب على أجزاء — نحو ' + chunkSizeLabel(chunkSize) + ' حرف للجزء') : '📖 عرض الكتاب كاملاً (بلا أجزاء)');
}
/* «ابحث هنا» عبر الأجزاء: أول جزء (باتجاه dir، دورياً، بعد الجزء الحالي) توجد فيه مطابقة، أو -1. */
function findAcrossChunks(q, fuzzy, startK, dir){
  const plan = chunkState.plan, n = plan.chunks.length;
  for(let s = 1; s < n; s++){
    const k = (((startK + dir * s) % n) + n) % n, ch = plan.chunks[k];
    fuzzyCapHit = false;
    if(matchesInCleanText(plan.content.slice(ch.a, ch.z), q, {fuzzy}).length) return k;
  }
  return -1;
}

function openBookToc(){
  closeAllPanels(); document.getElementById('btocp').classList.add('show');
  renderBookToc();
}
let bookTocCache = null;
function renderBookToc(){
  const el = document.getElementById('btoc-body');
  if(cur<0 || !library[cur]){ bookTocCache = null; el.innerHTML = '<div class="empty-panel">لا كتاب مفتوح حالياً</div>'; return; }
  const book = library[cur];
  const cached = bookTocCache;
  if(cached && cached.id===book.id && cached.content===book.content && cached.title===book.title && cached.pages===currentPageIndex && cached.pageMeta===currentPageIndexMeta){
    // اللوحة تحتفظ بعناصرها عند الإغلاق؛ لا نعيد تحليل HTML أو إنشاء DOM عند إعادة فتح الكتاب نفسه.
    return;
  }
  // استخدم تقسيم الأسطر نفسه لاستخراج الأقسام وحساب الفقرات، بدلاً من تقسيم النص مرتين.
  const lines = book.content.split('\n');
  const sections = [];
  for(let li=0; li<lines.length; li++){
    if(/^=+$/.test(lines[li].trim()) && lines[li+1] && lines[li+1].trim() && lines[li+2] && /^=+$/.test(lines[li+2].trim())){
      const title = lines[li+1].trim();
      if(title.length < 80) sections.push({title, lineIdx: li});
    }
  }
  let out = '<div style="font-size:11px;color:var(--text2);font-family:sans-serif;margin-bottom:10px">'+escapeHtml(book.title)+'</div>';
  const paraRow = (n, text) => '<div class="toc-item" style="padding-inline-start:20px;font-size:11px" onclick="jumpToParagraph('+n+');closePanel(\'btocp\')"><span class="para-num" translate="no" style="font-size:9px;padding:0 4px;margin-inline-end:6px">'+n+'</span> '+escapeHtml(text)+'</div>';

  if(sections.length){
    // ترقيم الفقرات هنا مطابق تماماً لما يُعرض فعلياً في النص (نفس دالة renderBookWithTOC)
    const paraLines = paragraphStartLines(lines, sections);
    const previewFromLine = li => {
      const t = lines.slice(li, li+6).join(' ').replace(/\s+/g,' ').trim();
      return t.length>70 ? t.slice(0,70)+'…' : t;
    };
    // فقرات ما قبل أول قسم (مقدمة/عنوان) — لها رقمها الثابت أيضاً ولا يجوز إسقاطها
    let pi = 0;
    while(pi<paraLines.length && paraLines[pi]<sections[0].lineIdx){
      out += paraRow(pi+1, previewFromLine(paraLines[pi]));
      pi++;
    }
    sections.forEach((s,si)=>{
      const to = (si+1<sections.length) ? sections[si+1].lineIdx : lines.length;
      out += '<div class="toc-item" style="font-weight:700;color:var(--gold)" onclick="jumpToSection('+si+');closePanel(\'btocp\')">'+escapeHtml(s.title)+'</div>';
      // paraLines مرتبة؛ تقدّم بمؤشر واحد بدلاً من إعادة فحص جميع الفقرات لكل قسم.
      while(pi<paraLines.length && paraLines[pi]<to){
        out += paraRow(pi+1, previewFromLine(paraLines[pi]));
        pi++;
      }
    });
  } else {
    // لا فواصل أقسام — نعرض فهرس الصفحات (كما كان) وفهرس الفقرات معاً
    out += '<div style="font-size:11px;color:var(--text2);font-family:sans-serif;margin-bottom:10px">لا فواصل أقسام في هذا النص — إليك فهرسَي الصفحات والفقرات</div>';
    if(currentPageIndex.length > 1){
      const label = currentPageIndexMeta.real
        ? '📑 فهرس الصفحات (أرقام حقيقية '+currentPageIndexMeta.first+'–'+currentPageIndexMeta.last+')'
        : '📑 فهرس الصفحات (تقريبي، كل '+PAGE_STEP+' صفحة)';
      out += '<div style="font-size:11px;color:var(--gold);font-family:sans-serif;margin-bottom:6px">'+label+'</div>';
      out += currentPageIndex.map(e=>'<div class="toc-item" onclick="jumpToPage(\''+e.id+'\');closePanel(\'btocp\')">'+escapeHtml(e.label)+'</div>').join('');
    }
    // ترقيم الفقرات هنا مطابق تماماً لمسار renderContentWithPageMarkers
    const paraOffsets = splitParagraphOffsets(book.content);
    if(paraOffsets.length){
      out += '<div style="font-size:11px;color:var(--gold);font-family:sans-serif;margin:14px 0 6px;border-top:1px dashed var(--border);padding-top:10px">📖 فهرس الفقرات ('+paraOffsets.length+' فقرة)</div>';
      paraOffsets.forEach((off,idx)=>{
        const raw = book.content.slice(off, off+100).replace(/\s+/g,' ').trim();
        out += paraRow(idx+1, raw.length>70 ? raw.slice(0,70)+'…' : raw);
      });
    } else if(currentPageIndex.length<=1){
      out += '<div class="empty-panel">هذا المصدر أقصر من أن يحتاج فهرساً</div>';
    }
  }
  bookTocCache = {id:book.id, content:book.content, title:book.title, pages:currentPageIndex, pageMeta:currentPageIndexMeta, html:out};
  el.innerHTML = out;
}

/* منطق استعادة موضع التمرير منفصل في دالة قائمة بذاتها (لا كتلة مضمّنة في
   showBook) حتى يمكن استدعاؤه مرة أخرى بعد استقرار الصفحة تماماً — مثلاً
   إن أعاد كروم رسم النص لاحقاً (كترجمة تلقائية لكتاب غير عربي)، ما يغيّر
   الارتفاع الكلي للصفحة بعد أن نكون قد مررنا إليها بالفعل. */
function restoreScrollForCurrentBook(){
  if(cur<0 || !library[cur]) return;
  const book = library[cur];
  const savedPos = readingPosition[book.id];
  if(!savedPos) return;
  // نظاما الصفحة والفقرة مستقلّان ويعملان معاً (راجع saveCurrentPageAsPosition
  // وsaveCurrentParagraphAsPosition) — activeMode يسجّل آخر اختيار صريح
  // للمستخدم بينهما. نعتمد الفقرة أولاً حين تكون هي المختارة صراحةً ووُجد
  // عنصرها فعلاً في العرض الحالي؛ التراجع لمنطق الصفحة/النسبة أدناه يبقى
  // كما كان تماماً — إما لأن activeMode='page'، أو لأن بيانات قديمة سابقة
  // لهذه الميزة لا تحمل pid إطلاقاً، أو لتعذّر العثور على عنصر الفقرة.
  if(savedPos.activeMode === 'pid' && savedPos.pid){
    if(READER.robustRestore ? restoreBySavedParagraphRobust(savedPos.pid) : scrollToParagraphAnchor(savedPos.pid)) return;
    // معرّف الفقرة غير موجود في العرض الحالي (تغيّرت بنيته، كترجمة كروم
    // مثلاً) — نتراجع لنفس آلية البحث النصي المرنة التي تعتمد عليها أصلاً
    // الإشارات المرجعية والملاحظات (pendingNavTarget من نوع 'snippet' عبر
    // applyPendingNavTarget)، بدل القفز مباشرة لموضع الصفحة التقريبي أدناه —
    // لكن فقط إن وُجد المقطع فعلاً ضمن النص الحالي، وإلا نكمل للأسفل كالمعتاد.
    if(savedPos.pidSnip){
      const bookTextEl = document.getElementById('bookText');
      if(bookTextEl && bookTextEl.textContent.indexOf(savedPos.pidSnip) >= 0){
        pendingNavTarget = { type:'snippet', snip: savedPos.pidSnip, pid: savedPos.pid };
        applyPendingNavTarget();
        return;
      }
    }
  }
  const se = getMainScroller();
  const sh = se.scrollHeight - se.clientHeight;
  if(sh <= 0 && !chunkActive()) return;
  if(savedPos.page && savedPos.page > 1){
    // رقم الصفحة هو الأساس المعتمَد للاستعادة: نسبة ثابتة من إجمالي عدد
    // الصفحات لا تتأثر بتغيّر طول النص المعروض فعلياً (كترجمة كروم).
    // savedPageRatio تحوّل الصفحة إلى نسبة بمراسي الصفحات نفسها التي تحسب بها getCurrentPageEstimate
    // (عكسها تماماً)، بدل التقريب الخطي القديم الذي كان يُزيح الاستعادة عشرات الفقرات في الكتب الكبيرة.
    setViewRatio(savedPageRatio(book, savedPos));
  } else if(savedPos.ratio > 0.01){
    // بيانات محفوظة من نسخة سابقة بلا رقم صفحة — نستخدم النسبة كحل احتياطي فقط
    setViewRatio(savedPos.ratio);
  }
}
/* نظير restoreScrollForCurrentBook لكن لهدف قفز محدَّد بدل موضع القراءة
   العام: تستدعيها كل من jumpToSnippet/jumpToGlobalHit فور القفز، ويعيد
   watchForLateContentRewrite استدعاءها في كل محاولة تصحيح متأخرة طالما
   pendingNavTarget ما زال مضبوطاً — هذا ما يمنع قفزات الإشارات المرجعية
   والملاحظات ونتائج البحث من الانتكاس تلقائياً لموضع القراءة القديم خلال
   الثانية التالية لها (كانت هذه المشكلة تجعل الضغط على إشارة مرجعية يبدو
   بلا أثر). */
function applyPendingNavTarget(){
  const t = pendingNavTarget; if(!t) return;
  const el = document.getElementById('bookText'); if(!el) return;
  prepareChunkForTarget(t);
  if(t.type === 'ratio'){
    setViewRatio(t.ratio);
    return;
  }
  if(t.type === 'para'){
    // إشارة موضع محفوظة بمعرّف فقرة ثابت (بلا نص محدَّد) — انتقال مباشر
    // بلا أي حساب نسبة، فلا يتأثر إطلاقاً بتغيّر طول النص المعروض. نتراجع
    // للنسبة المرفقة فقط إن تعذّر العثور على عنصر الفقرة (نادر جداً).
    if(scrollToParagraphAnchor(t.pid)) return;
    if(typeof t.ratio === 'number' && t.ratio > 0.01) setViewRatio(t.ratio);
    return;
  }
  if(t.type === 'snippet'){
    if(!t.snip) return;
    const raw = el.textContent;
    // نجرّب أولاً نطاق فقرة t.pid تحديداً (أضيق بكثير من الكتاب كله، وأدق:
    // لا يلتبس بتكرار المقطع نفسه في فقرة أخرى) — قبل التراجع لمنطق البحث
    // القديم عبر الكتاب كله أدناه، الذي يبقى كما كان تماماً للبيانات القديمة
    // بلا pid أو حين تعذّر العثور على عنصر الفقرة نفسه.
    if(typeof t.pid === 'number'){
      const pr = getParagraphTextRange(el, t.pid);
      if(pr){
        const localIdx = raw.slice(pr.start, pr.end).indexOf(t.snip);
        if(localIdx >= 0){
          const idx = pr.start + localIdx;
          const re = new RegExp(t.snip.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi');
          let m, idxs=[]; while((m=re.exec(raw))!==null) idxs.push(m.index);
          const targetN = Math.max(0, idxs.indexOf(idx));
          lastFindQuery = t.snip;
          applyHighlights(raw, idxs, t.snip.length, targetN);
          return;
        }
        // المقطع المحفوظ غير موجود حرفياً ضمن هذه الفقرة تحديداً (مثال:
        // ترجمة كروم غيّرت صياغتها) — بدل الاختفاء الصامت (كما في المسار
        // القديم أدناه)، ننتقل للفقرة كاملة ونُعلّمها تعليماً تقريبياً
        // متقطّعاً مؤقتاً، فتبقى الإشارة مفيدة حتى بلا تطابق حرفي.
        { const _lo = findSnipLoose(el, t.snip); if(_lo){ lastFindQuery = t.snip; applyHighlights(raw, [_lo.start], _lo.end - _lo.start, 0); return; } } // مقطع يعبر فقرات
        const pidEl = getParagraphAnchor(t.pid);
        if(pidEl){
          scrollToParagraphAnchor(t.pid);
          const badge = pidEl.nextElementSibling; // شارة .para-num المجاورة — نعلّمها بدل نص الفقرة نفسه (لا عنصر مستقل يلفّه)
          if(badge){ badge.classList.add('approx-nav-hl'); setTimeout(()=>badge.classList.remove('approx-nav-hl'), 3000); }
          return;
        }
      }
    }
    const idx = raw.indexOf(t.snip);
    if(idx<0 && chunkActive() && !t._chunkSearched){
      // المقطع ليس في الجزء المعروض: نبحث عنه في بقية الأجزاء (مرة واحدة) وننتقل إلى جزئه
      t._chunkSearched = true;
      const _pl = chunkState.plan, _off = _pl.content.indexOf(t.snip);
      if(_off >= 0){ showChunk(chunkIndexForOffset(_pl, _off), {keepScroll:true}); return applyPendingNavTarget(); }
    }
    if(idx<0){
      const _lo2 = findSnipLoose(el, t.snip);
      if(_lo2){ lastFindQuery = t.snip; applyHighlights(raw, [_lo2.start], _lo2.end - _lo2.start, 0); }
      return; // وإلا: النص المترجَم لم يستقر بعد على هذه الجولة؛ ستُعاد المحاولة في التالية
    }
    const re = new RegExp(t.snip.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi');
    let m, idxs=[]; while((m=re.exec(raw))!==null) idxs.push(m.index);
    const targetN = Math.max(0, idxs.indexOf(idx));
    lastFindQuery = t.snip;
    applyHighlights(raw, idxs, t.snip.length, targetN);
    return;
  }
  if(t.type === 'globalhit'){
    const q = t.query; if(!q) return;
    const raw = el.textContent;
    // نخزّن نتيجة المطابقة على الهدف نفسه: watchForLateContentRewrite تستدعي هذه الدالة كل ~650ms،
    // ولا داعي لإعادة مطابقة كتاب كامل (وقد تكون ضبابية) في كل مرة ما دام النص لم يتغيّر.
    let c = t._c;
    if(!c || c.len !== raw.length){
      const cl = bookTextClean(el);
      fuzzyCapHit = false;
      let hits = matchesInCleanText(cl.text, q, {fuzzy:t.fuzzy, stem:t.stem, regexSrc:t.regexSrc});
      const truncHere = !!t.fuzzy && fuzzyCapHit;
      // موضع الظهور المقصود بدقة: النص الحرفي الذي طابقته النتيجة وترتيبه بين ظهوراته الحرفية في الكتاب.
      // هذا لا يتأثر بنمط البحث (حرفي/جذر/ضبابي/كلمتان) ولا بإزاحات شارات الفقرات في نص العرض —
      // أما مقارنة t.pos بإزاحات نص العرض فكانت تفشل دائماً فتقفز لأول ظهور في الكتاب.
      let P = -1;
      if(t.mt && t.ord >= 0){
        let i = cl.text.indexOf(t.mt), k = 0;
        while(i >= 0 && k < t.ord){ i = cl.text.indexOf(t.mt, i + 1); k++; }
        if(i >= 0 && k === t.ord) P = i;
      }
      if(!hits.length && P >= 0) hits = [{pos:P, len:t.mt.length}];
      let targetN = -1;
      if(hits.length){
        if(P >= 0){
          targetN = hits.findIndex(m => m.pos === P);
          if(targetN < 0){ let best = Infinity; hits.forEach((m,n)=>{ const d = Math.abs(m.pos - P); if(d < best){ best = d; targetN = n; } }); }
        } else {
          targetN = Math.min(hits.length - 1, Math.max(0, Math.round(((chunkActive() && typeof t.ratioLocal === 'number' ? t.ratioLocal : t.ratio) || 0) * (hits.length - 1))));
        }
      }
      c = t._c = { len: raw.length, targetN, trunc: truncHere, idxs: hits.map(m => { const s = cl.toDomStart(m.pos), e = cl.toDomEnd(m.pos + m.len); return {pos:s, len:Math.max(1, e - s)}; }) };
    }
    if(!c.idxs.length){
      // لا مطابقة في النص المعروض (كترجمة كروم لمصدر أجنبي): نقترب على الأقل من موضع النتيجة بنسبته من الكتاب
      if(typeof t.ratio === 'number' && t.ratio > 0) setViewRatio(t.ratio);
      return;
    }
    // مفتاح البحث بنفس صيغة findNext، فيواصل ▲/▼ من الموضع الحالي بدل إعادة البحث من أول الكتاب
    lastFindQuery = q + '|fuzzy:' + (!!t.fuzzy);
    document.getElementById('find-inp').value = q;
    const ff = document.getElementById('find-fuzzy'); if(ff) ff.checked = !!t.fuzzy;
    // عمداً لا نُظهر #find-bar هنا: كانت تضيف صفاً لشريط الأدوات فيتسبب
    // باختفاء جزء منه. #find-nav-pill (ثابتة الموضع) تكفي وحدها للتنقل.
    findTruncated = !!c.trunc;
    applyHighlights(raw, c.idxs, 0, c.targetN);
  }
}
/* نراقب أي إعادة كتابة لاحقة لنص الكتاب المعروض — وأهم سبب لها عملياً:
   ترجمة كروم التلقائية لمصدر غير عربي، تُبدّل textContent بالكامل بعد أن
   نكون طبّقنا التظليلات وموضع القراءة على النص الأصلي، وقد تفعل ذلك على
   دفعات لا رصد لحظة توقفها بدقة (خصوصاً في نص طويل). فبدل الاعتماد على
   رصد التغييرات، نُعيد المحاولة فعلياً كل نحو 650ms لمدة ~14 ثانية: تطبيق
   التظليلات (بحث عن نص مترجَم داخل نص مترجَم مرة أخرى، لأن الإشارة نفسها
   سُجِّلت من النص المعروض وقتها) وتصحيح موضع القراءة على الارتفاع الجديد.
   نتوقف نهائياً فور تبديل الكتاب، ونكفّ عن فرض الموضع (لا التظليل) فور
   أن تبدأ التمرير بنفسك، حتى لا نُنازع قراءتك. */
function isChromeTranslated(){
  return /\btranslated-(ltr|rtl)\b/.test(document.documentElement.className);
}
function watchForLateContentRewrite(bookId){
  let attempts = 0, userTookOver = false;
  const mySerial = userNavSerial; // أي تنقّل صريح لاحق (أزرار الأجزاء، فهرس الصفحات...) يُنهي هذه المحاولات
  const maxAttempts = 22;
  const onUserInput = () => { userTookOver = true; pendingNavTarget = null; };
  window.addEventListener('wheel', onUserInput, {passive:true, once:true});
  window.addEventListener('touchmove', onUserInput, {passive:true, once:true});
  window.addEventListener('keydown', onUserInput, {once:true});
  const tick = () => {
    attempts++;
    if(cur<0 || !library[cur] || library[cur].id !== bookId) return; // بُدِّل الكتاب أصلاً، نتوقف نهائياً
    // بمجرد أن تبدأ ترجمة كروم نكفّ نهائياً عن أي كتابة في DOM أو تمرير تلقائي: هذه المحاولات الدورية
    // (تظليل/تمرير/لفّ عقد نصية) كانت تعمل بعد الترجمة بلا أي تدخل منك، وهي الكود الوحيد الذي يعمل تلقائياً.
    if(isChromeTranslated()) return;
    if(mySerial !== userNavSerial) return;
    applyPersistentHighlights(document.getElementById('bookText'), library[cur]);
    if(!userTookOver){ if(pendingNavTarget) applyPendingNavTarget(); else if(!chunkActive()) restoreScrollForCurrentBook(); }
    if(attempts < maxAttempts) setTimeout(tick, 650);
  };
  setTimeout(tick, 650);
}
function showBook(i, forceRebuild){
  /* إعادة فتح الكتاب المعروض أصلاً (قفزة إلى إشارة/ملاحظة/نتيجة بحث/فقرة داخل الكتاب نفسه، إغلاق نافذة...)
     كانت تهدم #bookText وتبنيه من جديد، فتضيع ترجمة كروم فيعود النص إلى لغته الأصلية.
     الآن إن كان الكتاب نفسه مرسوماً بالفعل نُبقي عقد النص كما هي (المترجمة) ونُعيد فقط ضبط حالة البحث والموضع. */
  const _same = library[i], _btNow = document.getElementById('bookText');
  if(!forceRebuild && _same && _btNow && _btNow.dataset.bookId === _same.id && document.getElementById('cw1').contains(_btNow)){
    cur = i; pendingNavTarget = null; preferredLastBookId = _same.id;
    readStatus[_same.id] = true; markDirty();
    unwrapFindHighlights(_btNow); delete _btNow._hlSig;
    findMatchEls = null; lastFindQuery = '';
    if(!chunkActive()) restoreScrollForCurrentBook();
    watchForLateContentRewrite(_same.id);
    updatePagePill();
    buildSB();
    if(document.getElementById('btocp') && document.getElementById('btocp').classList.contains('show')) renderBookToc();
    return;
  }
  cur = i; const book = library[i];
  preferredLastBookId = book.id;
  pendingNavTarget = null; // فتح عادي ما لم تُحدَّد قفزة صريحة بعد هذا السطر مباشرة (jumpToSnippet/jumpToGlobalHit)
  readStatus[book.id] = true; markDirty();
  detectAndSetLang(book.content);
  findMatchEls = null; lastFindQuery = ''; // نتائج البحث السابقة تخص كتاباً آخر، فلا تصلح بعد تبديل العرض
  document.getElementById('tb-title').textContent = book.title;
  const srcRow = book.sourceUrl ? `<div class="sm-row"><span class="sm-label">الرابط</span><span><a href="${escapeHtml(book.sourceUrl)}" target="_blank" rel="noopener" style="color:var(--blue)">🔗 المصدر الأصلي</a></span></div>` : '';
  const meta = `<div class="src-meta ${book.isPD?'':'reftype'}">
    <div class="sm-row"><span class="sm-label">المؤلف</span><span>${escapeHtml(book.author||'—')}</span></div>
    <div class="sm-row"><span class="sm-label">التصنيف</span><span>${escapeHtml(book.category||'—')}</span></div>
    <div class="sm-row"><span class="sm-label">التاريخ</span><span>${escapeHtml(book.period||'—')}</span></div>
    <div class="sm-row"><span class="sm-label">النوع</span><span>${book.isPD?'نص كامل مضمّن':'صفحة مرجعية — راجع الرابط الأصلي للنص الكامل'}</span></div>
    ${srcRow}
  </div>`;
  // كتاب بفواصل أقسام طويل: يُعرض على أجزاء أيضاً، فلا نبني HTML الكتاب كله بل فهرس الأقسام فقط
  let _secPlan = null; chunkState = null;
  if(chunkSize && book.content.length > chunkSize * 2 && extractSections(book.content).length){
    _secPlan = buildChunkPlan(book, chunkSize);
    if(_secPlan.chunks.length < 2) _secPlan = null;
  }
  const { html, toc } = _secPlan ? { html: '', toc: sectionTocHtml(_secPlan.sections) } : renderBookWithTOC(book.content);
  const cw1 = document.getElementById('cw1');
  if(html === null){
    // لا فواصل ==== حقيقية: نبني فهرس صفحات — حقيقياً إن أمكن كشفه، تقريبياً غير ذلك
    const { entries, real } = buildPageFallback(book);
    const map = getPageMap(book);
    currentPageIndex = entries.map((e,i)=>({label:'صفحة '+e.page, id:'pg'+i}));
    currentPageIndexMeta = { real, first: entries.length?entries[0].page:1, last: entries.length?entries[entries.length-1].page:1 };
    const label = real
      ? '📑 فهرس بأرقام الصفحات الحقيقية ('+currentPageIndexMeta.first+'–'+currentPageIndexMeta.last+')'
      : '📑 فهرس تقريبي (كل '+PAGE_STEP+' صفحة)';
    const pageBox = currentPageIndex.length > 1
      ? '<div class="toc-box"><div class="toc-title">'+label+'</div>' +
        currentPageIndex.map(e=>'<div class="toc-item" onclick="jumpToPage(\''+e.id+'\')">'+escapeHtml(e.label)+'</div>').join('') +
        '</div>'
      : '';
    // وضع الأجزاء: لا يوجد في DOM إلا جزء واحد من الكتاب (راجع كتلة «وضع العرض بالأجزاء»)
    let _plan = null; chunkState = null;
    if(chunkWanted(book, map)){ _plan = buildChunkPlan(book, chunkSize); if(_plan.chunks.length < 2) _plan = null; }
    if(_plan){
      const _k0 = initialChunkFor(book, _plan);
      chunkState = {bookId: book.id, k: _k0, plan: _plan};
      cw1.innerHTML = meta + pageBox + chunkBarHtml('top') + '<div class="ct" id="bookText"></div>' + chunkBarHtml('bottom');
      renderChunkInto(document.getElementById('bookText'), _plan, _k0);
      updateChunkBars();
    } else {
      cw1.innerHTML = meta + pageBox + '<div class="ct" id="bookText"></div>';
      // النص الفعلي يُدرَج عبر عقد نصية (createTextNode) لا innerHTML، فيبقى العرض
      // سريعاً كسابقه تماماً مهما طال النص، مع علامات فهرسة خفيفة الوزن بينها.
      // نستخدم displayContent (بعد حذف أي علامة صفحة حقيقية مكتشَفة) لا النص الخام،
      // فلا تظهر أرقام غريبة وسط الفقرات.
      renderContentWithPageMarkers(document.getElementById('bookText'), map.displayContent, entries);
    }
  } else {
    chunkState = null;
    currentPageIndex = [];
    currentPageIndexMeta = { real:false, first:1, last:1 };
    if(_secPlan){
      const _ks = initialChunkFor(book, _secPlan);
      chunkState = {bookId: book.id, k: _ks, plan: _secPlan};
      cw1.innerHTML = meta + toc + chunkBarHtml('top') + '<div class="ct" id="bookText"></div>' + chunkBarHtml('bottom');
      renderChunkInto(document.getElementById('bookText'), _secPlan, _ks);
      updateChunkBars();
    } else {
      cw1.innerHTML = meta + toc + '<div class="ct" id="bookText"></div>';
      document.getElementById('bookText').innerHTML = html;
    }
  }
  document.getElementById('bookText').dataset.bookId = book.id;
  applyPersistentHighlights(document.getElementById('bookText'), book);
  scrollMainTo(0); // كتاب يُفتح يبدأ من أعلاه — لا يرث إزاحة الكتاب السابق — ثم تعيد الدالة التالية موضعه المحفوظ إن وُجد
  restoreScrollForCurrentBook();
  watchForLateContentRewrite(book.id);
  setTimeout(function(){ if(!isChromeTranslated() && Date.now() >= _trFreezeUntil){ const p = getFirstVisibleParagraphPid(); if(p) _trPid = p; } }, 1200); // نقطة البداية لإعادة التثبيت عند الترجمة
  updatePagePill();
  buildSB();
  if(document.getElementById('btocp') && document.getElementById('btocp').classList.contains('show')) renderBookToc();
}

function escapeHtml(s){ const d=document.createElement('div'); d.textContent=s; return d.innerHTML; }

function nav(dir){ if(cur<0||!library.length) return; let n=cur+dir; if(n<0)n=library.length-1; if(n>=library.length)n=0; showBook(n); }

/* ===== BOOK COMPARISON ===== */
function cmpNorm(s){return arNormalize(String(s||'')).replace(/\u00ad/g,'').replace(/[“”„«»"']/g,' ').replace(/\s+/g,' ').trim();}
function cmpTokens(s){return cmpNorm(s).split(/\s+/).filter(w=>w.length>1);}
function cmpRx(s){return s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}
function cmpMark(text,phrase){var a=escapeHtml(text),b=escapeHtml(phrase);return b?a.replace(new RegExp(cmpRx(b),'gi'),'<mark>$&</mark>'):a;}
function populateCompareSelects(){var a=document.getElementById('cmp-book1'),b=document.getElementById('cmp-book2');if(!a||!b)return;var opts=library.map((x,i)=>'<option value="'+i+'">'+escapeHtml(x.title||('كتاب '+(i+1)))+'</option>').join('');a.innerHTML=opts;b.innerHTML=opts;if(cur>=0&&cur<library.length)a.value=cur;var second=library.length>1?((cur>=0?cur+1:1)%library.length):0;if(cur2>=0&&cur2<library.length&&cur2!==cur)second=cur2;b.value=second;}
function openBookCompare(){closeAllPanels();populateCompareSelects();var p=document.getElementById('cmp-panel');if(p)p.classList.add('show');}
function closeBookCompare(){
  closePanel('cmp-panel');
  if(splitMode) closeComparisonMode();
}
function toggleBookComparePanel(){var p=document.getElementById('cmp-panel');if(p&&p.classList.contains('show')){closePanel('cmp-panel');}else{openBookCompare();}}
function toggleSplitFromCompare(){
  var a=parseInt(document.getElementById('cmp-book1').value), b=parseInt(document.getElementById('cmp-book2').value);
  if(isNaN(a) || isNaN(b) || !library[a] || !library[b] || a===b){
    toast('اختر كتابين مختلفين أولاً');
    return;
  }
  closePanel('cmp-panel');
  startSplitWithBooks(a,b);
}
function cmpIndex(tokens,n){var m=new Map();for(var i=0;i<=tokens.length-n;i++){var k=tokens.slice(i,i+n).join(' ');if(!m.has(k))m.set(k,[]);var ar=m.get(k);if(ar.length<5)ar.push(i);}return m;}
function runBookCompare(){var ai=parseInt(document.getElementById('cmp-book1').value),bi=parseInt(document.getElementById('cmp-book2').value),stat=document.getElementById('cmp-stat'),out=document.getElementById('cmp-results'),thresholdEl=document.getElementById('cmp-min-words'),minWords=thresholdEl?parseInt(thresholdEl.value,10):4;if(minWords!==3&&minWords!==4)minWords=4;if(ai===bi){stat.textContent='اختر كتابين مختلفين للمقارنة.';return;}if(!library[ai]||!library[bi]){stat.textContent='اختر كتابين صحيحين أولاً.';return;}var A=cmpTokens(library[ai].content||''),B=cmpTokens(library[bi].content||'');if(!A.length||!B.length){stat.textContent='أحد الكتابين لا يحتوي نصاً قابلاً للمقارنة.';return;}stat.textContent='جارٍ فحص العبارات المشتركة…';out.innerHTML='<div class="cmp-empty">انتظر لحظة…</div>';setTimeout(function(){var n=minWords,idx=cmpIndex(A,n),hits=[],seen=new Set();for(var j=0;j<=B.length-n;j++){var key=B.slice(j,j+n).join(' '),poss=idx.get(key);if(!poss)continue;for(var z=0;z<poss.length;z++){var i=poss[z],id=i+'|'+j;if(seen.has(id))continue;seen.add(id);var len=n;while(i+len<A.length&&j+len<B.length&&A[i+len]===B[j+len])len++;if(len>=minWords)hits.push({i:i,j:j,len:len});}}hits.sort((x,y)=>y.len-x.len);var keep=[];hits.forEach(function(h){if(keep.length>=80)return;var dup=keep.some(function(k){return Math.abs(k.i-h.i)<Math.min(k.len,h.len)&&Math.abs(k.j-h.j)<Math.min(k.len,h.len);});if(!dup)keep.push(h);});stat.textContent='تم العثور على '+keep.length+' موضعاً مشتركاً، كل منها '+minWords+' كلمات متتابعة أو أكثر.';if(!keep.length){out.innerHTML='<div class="cmp-empty">لم أعثر على عبارات متطابقة طويلة بما يكفي.<br>هذه مقارنة نصية حرفية، وليست مقارنة دلالية بالمعنى.</div>';return;}out.innerHTML=keep.map(function(h,k){var phrase=A.slice(h.i,h.i+h.len).join(' '),a=A.slice(Math.max(0,h.i-14),Math.min(A.length,h.i+h.len+14)).join(' '),b=B.slice(Math.max(0,h.j-14),Math.min(B.length,h.j+h.len+14)).join(' ');return '<div class="cmp-hit"><div class="cmp-hit-head"><span>الموضع '+(k+1)+'</span><span>'+h.len+' كلمة متتابعة</span></div><div class="cmp-hit-text"><b>الكتاب الأول:</b> '+cmpMark(a,phrase)+'</div><div class="cmp-hit-text" style="margin-top:7px"><b>الكتاب الثاني:</b> '+cmpMark(b,phrase)+'</div></div>';}).join('');},30);}

/* ===== SEMANTIC SEARCH INSIDE BOOK COMPARISON =====
   بحث دلالي محلي: لا يعتمد على API خارجي، لذلك لا يدّعي فهماً لغوياً كاملاً.
   يوسّع السؤال إلى صيغ الكلمة/جذرها، ثم يرتّب السياقات بحسب كثافة المصطلح وقرب كلماته.
*/
function openCompareSemantic(){
  var a=document.getElementById('cmp-book1'),b=document.getElementById('cmp-book2');
  if(!a||!b||a.value===b.value){toast('اختر كتابين مختلفين أولاً');return;}
  var box=document.getElementById('cmp-semantic'); if(box) box.style.display=box.style.display==='none'?'block':'none';
  var inp=document.getElementById('cmp-sem-inp'); if(inp){inp.focus();}
}
function closeCompareSemantic(){
  var box=document.getElementById('cmp-semantic');
  if(box) box.style.display='none';
  var inp=document.getElementById('cmp-sem-inp');
  var stat=document.getElementById('cmp-sem-stat');
  var results=document.getElementById('cmp-sem-results');
  if(inp) inp.value='';
  if(stat) stat.textContent='';
  if(results) results.innerHTML='';
}
function cmpSemanticTerms(q){
  /* البحث يجب أن يكون غير حساس لحالة الأحرف، خصوصاً في الكتب الإنجليزية.
     cmpSemanticBlocks() يطبّع النص إلى lowercase، لذلك يجب تطبيع الاستعلام بالطريقة نفسها. */
  var raw=arNormalize(q||'').trim().toLowerCase();
  var words=raw.split(/\s+/).filter(w=>w.length>1);
  var out=[]; words.forEach(function(w){
    out.push(w);
    try{ var st=arLightStem(w); if(st&&st.length>2) out.push(st); }catch(e){}
  });
  return [...new Set(out)];
}
function cmpSemanticBlocks(content){
  var text=cmpNorm(content||'').replace(/\s+/g,' ').trim();
  if(!text)return [];
  var parts=text.split(/(?<=[.!؟؛:])\s+|\n+/).map(function(x){return x.trim();}).filter(function(x){return x.length>35;});
  if(parts.length<3){
    parts=[]; for(var i=0;i<text.length;i+=650) parts.push(text.slice(i,i+850));
  }
  return parts;
}
function runCompareSemantic(){
  var ai=parseInt(document.getElementById('cmp-book1').value),bi=parseInt(document.getElementById('cmp-book2').value);
  var q=(document.getElementById('cmp-sem-inp')||{}).value||'';
  var stat=document.getElementById('cmp-sem-stat'),out=document.getElementById('cmp-sem-results');
  if(!library[ai]||!library[bi]||ai===bi){if(stat)stat.textContent='اختر كتابين مختلفين أولاً.';return;}
  q=q.trim(); if(!q){if(stat)stat.textContent='اكتب موضوعاً أو مفهوماً للبحث.';return;}
  var terms=cmpSemanticTerms(q); if(!terms.length)return;
  var fuzzy=fuzzyEnabled('cmp-sem-fuzzy');
  if(stat)stat.textContent='جارٍ البحث الدلالي المحلي في الكتابين…';
  if(out)out.innerHTML='<div class="cmp-empty">انتظر لحظة…</div>';
  setTimeout(function(){
    var books=[{b:library[ai],i:ai},{b:library[bi],i:bi}], all=[];
    var simMemo=new Map();
    function fuzzySimMemo(t,v){ var mm=simMemo.get(t); if(!mm){mm=new Map();simMemo.set(t,mm);} var r=mm.get(v); if(r===undefined){r=fuzzySimilarityFast(v,t);mm.set(v,r);} return r; }
    books.forEach(function(x){
      var blocks=cmpSemanticBlocks(x.b.content||'');
      var scored=blocks.map(function(text,idx){
        var norm=arNormalize(text),score=0,found=[],toks=null;
        terms.forEach(function(t){
          if(!t)return;
          var re=new RegExp(cmpRx(t),'g'),m,c=0; while((m=re.exec(norm))!==null){c++;if(c>12)break;}
          if(c){score+=c*(t===terms[0]?3:2);found.push(t);}
          else if(fuzzy){
            // نقسّم الكتلة إلى كلمات مرة واحدة لكل المصطلحات، ونحسب تشابه كل شكل كلمة مع كل مصطلح مرة واحدة لكل بحث
            if(toks===null) toks=fuzzyTokenList(norm,true,true);
            var best=-1;
            for(var z=0;z<toks.length;z++){ var s=fuzzySimMemo(t,toks[z].value); if(s>best)best=s; }
            if(best>=FUZZY_MIN_SIMILARITY){score+=best*(t===terms[0]?3:2);found.push(t);}
          }
        });
        // مكافأة للتقارب بين كلمات الاستعلام داخل السياق
        var positions=terms.map(function(t){var p=norm.indexOf(t);return p;}).filter(function(p){return p>=0;});
        if(positions.length>1){var span=Math.max.apply(null,positions)-Math.min.apply(null,positions);if(span<260)score+=3;}
        return {text:text,score:score,idx:idx,found:[...new Set(found)]};
      }).filter(function(h){return h.score>0;}).sort(function(a,b){return b.score-a.score;}).slice(0,25);
      x.hits=scored; all=all.concat(scored.map(function(h){return {book:x.b,bookIndex:x.i,h:h};}));
    });
    var total=all.length;
    if(stat)stat.textContent='تم العثور على '+total+' سياقاً مرتبطاً بالمفهوم، مرتبة حسب درجة المطابقة.';
    if(!total){if(out)out.innerHTML='<div class="cmp-empty">لم أعثر على سياقات مرتبطة بهذا المفهوم في الكتابين.</div>';return;}
    if(out)out.innerHTML=books.map(function(x){
      var title=escapeHtml(x.b.title||'الكتاب');
      var html='<div style="font-weight:700;margin:12px 0 6px">📖 '+title+' — '+x.hits.length+' موضع</div>';
      html+=x.hits.map(function(h,k){
        var snippet=h.text.length>900?h.text.slice(0,900)+'…':h.text;
        var marked=escapeHtml(snippet);
        h.found.forEach(function(t){if(t.length>1)marked=marked.replace(new RegExp(cmpRx(escapeHtml(t)),'gi'),'<mark>$&</mark>');});
        return '<div class="cmp-hit" style="cursor:pointer" onclick="showBook('+x.i+')"><div class="cmp-hit-head"><span>الموضع '+(k+1)+'</span><span>درجة '+h.score+'</span></div><div class="cmp-hit-text">'+marked+'</div></div>';
      }).join('');
      return html;
    }).join('');
  },30);
}

/* ===== SPLIT VIEW ===== */
function buildP2Sel(){
  const sel = document.getElementById('p2sel'); if(!sel) return;
  sel.innerHTML = library.map((b,i)=>`<option value="${i}">${escapeHtml(b.title)}</option>`).join('');
}
function updateCategoryList(){
  const dl = document.getElementById('ab-cat-list'); if(!dl) return;
  const cats = [...new Set(library.map(b=>b.category).filter(Boolean))];
  dl.innerHTML = cats.map(c=>`<option value="${escapeHtml(c)}"></option>`).join('');
}
/* ===== تتبّع اللوحة الثانية في المقارنة =====
   للوحة الثانية (#cw2) شريط تقدّمها وحفظ موضعها التلقائي وحدها، نظير ما
   تفعله اللوحة الأولى؛ والاستعادة تجري عند عرض الكتاب في اللوحة الثانية. */
let savePos2Timer = null;
function pageFromRatioFor(book, ratio){
  const map = getPageMap(book);
  if(map.anchors) return offsetToPageFromAnchors(map.anchors, ratio * map.displayContent.length);
  const total = getTotalPages(book);
  return Math.min(total, Math.max(1, Math.round(ratio*(total-1)) + 1));
}
function onScroll2(){
  const c = document.getElementById('cw2');
  if(!c || !splitMode || cur2 < 0 || !library[cur2]) return;
  const max = c.scrollHeight - c.clientHeight;
  const r = max > 0 ? Math.min(1, Math.max(0, c.scrollTop / max)) : 0;
  const f = document.getElementById('read-progress-fill2'); if(f) f.style.width = (r*100) + '%';
  clearTimeout(savePos2Timer);
  savePos2Timer = setTimeout(()=>{
    if(cur2 < 0 || !library[cur2]) return;
    const book = library[cur2], id = book.id, prev = readingPosition[id];
    if(!prev || Math.abs((prev.ratio || 0) - r) > 0.01){
      readingPosition[id] = Object.assign({}, prev, { ratio: r, page: pageFromRatioFor(book, r), ts: Date.now() });
      markDirty();
    }
  }, 900);
}
function restoreScroll2(){
  const c = document.getElementById('cw2');
  if(!c || !splitMode || cur2 < 0 || !library[cur2]) return;
  const pos = readingPosition[library[cur2].id];
  const max = c.scrollHeight - c.clientHeight;
  if(pos && typeof pos.ratio === 'number' && pos.ratio > 0.01 && max > 0) c.scrollTop = pos.ratio * max;
  onScroll2();
}
function startSplitWithBooks(a, b){
  if(!library[a] || !library[b]) return;
  splitMode = true;
  var area = document.getElementById('content-area');
  var pane1 = document.getElementById('pane1'), pane2 = document.getElementById('pane2');
  if(area){ area.style.display='flex'; area.style.flexDirection='column'; area.style.height='0'; area.style.minHeight='0'; }
  if(pane1){ pane1.style.display='flex'; pane1.style.flex='0 0 50%'; pane1.style.height='50%'; pane1.style.minHeight='0'; pane1.style.minWidth='0'; }
  if(pane2){ pane2.style.display='flex'; pane2.style.flex='0 0 50%'; pane2.style.height='50%'; pane2.style.minHeight='0'; pane2.style.minWidth='0'; }
  var btn = document.getElementById('split-btn'); if(btn) btn.classList.add('on');
  showBook(a, true);
  showBook2(b);
  requestAnimationFrame(function(){
    var p2 = document.getElementById('pane2');
    if(p2){ p2.style.display='flex'; p2.style.flex='0 0 50%'; p2.style.height='50%'; p2.style.minHeight='0'; p2.style.minWidth='0'; }
    var c2 = document.getElementById('cw2');
    if(c2 && !c2.textContent.trim() && library[b]) showBook2(b);
  });
}
function closeComparisonMode(){
  splitMode=false;
  var area=document.getElementById('content-area');
  var pane1=document.getElementById('pane1'), pane2=document.getElementById('pane2');
  if(area){ area.style.display='flex'; area.style.flexDirection='column'; area.style.height='0'; area.style.minHeight='0'; }
  if(pane2){ pane2.style.display='none'; pane2.style.flex='1 1 100%'; pane2.style.height='100%'; }
  if(pane1){ pane1.style.display='flex'; pane1.style.flex='1 1 100%'; pane1.style.height='100%'; pane1.style.minHeight='0'; }
  var btn=document.getElementById('split-btn');
  if(btn){ btn.classList.remove('on'); btn.textContent='⚡ مقارنة'; }
  if(typeof cur==='number' && cur>=0 && library[cur]) showBook(cur, true);
}
function toggleComparisonMode(){
  if(splitMode){ closeComparisonMode(); } else { openBookCompare(); }
}
function toggleSplit(){
  /* فتح/إغلاق وضع المقارنة بطريقة صريحة، لأن الاعتماد على قيمة
     splitMode وحدها قد يترك الزر في حالة لا تطابق العرض الفعلي للوحة. */
  const pane2 = document.getElementById('pane2');
  const btn = document.getElementById('split-btn');
  if(!pane2) return;

  const currentlyHidden = getComputedStyle(pane2).display === 'none';
  splitMode = currentlyHidden;
  pane2.style.display = splitMode ? 'flex' : 'none';
  if(btn) btn.classList.toggle('on', splitMode);

  if(splitMode && library.length){
    buildP2Sel();

    /* عند فتح المقارنة لأول مرة، اختر كتاباً مختلفاً عن الكتاب الحالي
       حتى يظهر الفرق فوراً بدلاً من عرض الكتاب نفسه في اللوحتين. */
    let second = cur2;
    if(second < 0 || second === cur){
      second = library.length > 1 ? ((cur >= 0 ? cur + 1 : 0) % library.length) : 0;
    }
    showBook2(second);
  }
}

/* إتاحة الدالة صراحةً لزر onclick حتى لا تتأثر في بعض المتصفحات
   أو بعد ترجمة الصفحة بآلية النطاق العالمي. */
window.toggleSplit = toggleSplit;

function showBook2(i){
  i = parseInt(i); const book = library[i];
  const cw2 = document.getElementById('cw2');
  if(!cw2) return;
  if(!book){ cw2.innerHTML = '<div class="empty-panel">لا مصدر</div>'; cur2 = -1; return; }
  cur2 = i;
  /* لا نعتمد على textContent وحده في حالة المقارنة؛ نضع عنوان الكتاب
     والنص في اللوحة الثانية بحيث يكون وجود الكتاب مرئياً فوراً. */
  const meta2 = '<div class="src-meta"><div class="sm-row"><span class="sm-label">الكتاب الثاني</span><span>'+escapeHtml(book.title||('كتاب '+(i+1)))+'</span></div></div>';
  cw2.innerHTML = meta2 + '<div class="ct" id="bookText2"></div>';
  const text=document.getElementById('bookText2');
  if(text){
    const content = book.content || 'لا يوجد نص كامل لهذا المصدر.';
    /* استخدم نفس مولّد شارات الفقرات في الكتاب الأول، مع بادئة للمعرّفات
       حتى لا تتكرر id="para1" بين اللوحتين عند العرض المتجاور. */
    const rendered = renderBookWithTOC(content);
    if(rendered.html !== null){
      text.innerHTML = rendered.html
        .replace(/id="para/g, 'id="book2-para')
        .replace(/id="sec/g, 'id="book2-sec');
    }else{
      // نفس نص القراءة في اللوحة الأولى (بعد حذف علامات الصفحات المكتشَفة) ليتطابق العرض في اللوحتين
      renderContentWithPageMarkers(text, book.content ? getPageMap(book).displayContent : content, [], 'book2-');
    }
  }
  cw2.scrollTop = 0; // كتاب جديد في اللوحة الثانية يبدأ من أعلاه ما لم يكن له موضع محفوظ
  const sel = document.getElementById('p2sel');
  if(sel) sel.value = i;
  requestAnimationFrame(restoreScroll2);
}

/* ===== TOOLBAR / THEME / FONT ===== */
function toggleSB(){ document.getElementById('sb').classList.toggle('hide'); }
/* هاتف/شاشة ضيّقة (<600px): الشريط الجانبي (300px) يلتهم عرض النص كله، فيُطوى تلقائياً عند الفتح وبعد اختيار كتاب منه؛ ويعود بزر ☰.
   animate=false عند الفتح: بلا انزلاق مرئي. */
function collapseSBIfNarrow(animate){
  if(!window.matchMedia || !window.matchMedia('(max-width:600px)').matches) return;
  const sb = document.getElementById('sb'); if(!sb || sb.classList.contains('hide')) return;
  if(!animate) sb.style.transition = 'none';
  sb.classList.add('hide');
  if(!animate) setTimeout(()=>{ sb.style.transition = ''; }, 80);
}
function updateToolbarFab(){
  const b = document.getElementById('tb-fab'); if(!b) return;
  b.classList.toggle('bars-hidden', !toolbarsVisible);
  const ic = b.querySelector('.fab-ic'), tx = b.querySelector('.fab-tx');
  if(ic) ic.textContent = toolbarsVisible ? '▲' : '▼';
  if(tx) tx.textContent = toolbarsVisible ? 'إخفاء' : 'الأدوات';
  const lbl = toolbarsVisible ? 'إخفاء لوحة التحكم' : 'إظهار لوحة التحكم';
  b.setAttribute('aria-label', lbl); b.title = lbl;
}
function toggleToolbars(){
  toolbarsVisible = !toolbarsVisible;
  document.getElementById('tb1').style.display = toolbarsVisible?'flex':'none';
  document.getElementById('tb2').style.display = toolbarsVisible?'flex':'none';
  document.getElementById('tb-hider').classList.toggle('bars-hidden', !toolbarsVisible);
  document.getElementById('hider-label').textContent = toolbarsVisible?'▼ إخفاء الأدوات':'▲ إظهار الأدوات';
  updateToolbarFab();
}
function chFS(d){ fs=Math.max(12,Math.min(28,fs+d)); document.documentElement.style.setProperty('--fs',fs+'px'); }
function toggleTheme(){
  dark=!dark; document.body.classList.toggle('light',!dark); document.getElementById('theme-btn').textContent = dark?'☀ نهار':'🌙 ليل';
  ctBgL = 6; ctTextL = 90;
  const bs = document.getElementById('ct-bg-slider'); if(bs) bs.value = 6;
  const ts = document.getElementById('ct-text-slider'); if(ts) ts.value = 90;
  ['--bg','--bg2','--bg3','--border','--text','--text2'].forEach(p=>document.body.style.removeProperty(p));
  delete document.body.dataset.ctBg; delete document.body.dataset.ctText;
}
/* تحكم يدوي دقيق في تباين النص/الخلفية عبر HSL بنفس صُبغة فيلو الأساسية
   (218°) — يُعدَّل السطوع (Lightness) فقط تاركاً التشبّع ثابتاً، فيبقى
   طابع اللون نفسه أياً كانت درجة الفتح/التعتيم المختارة. يُطبَّق كنمط
   inline على body فيتفوّق تلقائياً على :root وعلى body.light معاً، فيعمل
   بصرف النظر عن كون القارئ في وضع ليل أو نهار حالياً. toggleTheme أعلاه
   يزيل هذا التخصيص عند كل ضغطة عليه، حتى يبقى التبديل السريع ليل/نهار
   يعمل بلا مفاجآت حتى بعد ضبط يدوي سابق. */
function ctHslToRgb(h,s,l){
  s/=100; l/=100;
  const k = n => (n + h/30) % 12;
  const a = s * Math.min(l, 1-l);
  const f = n => l - a*Math.max(-1, Math.min(k(n)-3, Math.min(9-k(n),1)));
  return [Math.round(f(0)*255), Math.round(f(8)*255), Math.round(f(4)*255)];
}
function ctLuminance(rgb){
  const lin = c => { c/=255; return c<=0.03928 ? c/12.92 : Math.pow((c+0.055)/1.055,2.4); };
  return 0.2126*lin(rgb[0])+0.7152*lin(rgb[1])+0.0722*lin(rgb[2]);
}
function updateContrastDisplay(){
  const bgv = document.getElementById('ct-bg-val'); if(bgv) bgv.textContent = ctBgL+'%';
  const txv = document.getElementById('ct-text-val'); if(txv) txv.textContent = ctTextL+'%';
  const L1 = ctLuminance(ctHslToRgb(CT_HUE, CT_TEXT_SAT, ctTextL));
  const L2 = ctLuminance(ctHslToRgb(CT_HUE, CT_BG_SAT, ctBgL));
  const hi = Math.max(L1,L2), lo = Math.min(L1,L2);
  const ratio = (hi+0.05)/(lo+0.05);
  const lbl = ratio>=7 ? 'ممتاز' : ratio>=4.5 ? 'جيد' : ratio>=3 ? 'مقبول' : 'منخفض';
  const rt = document.getElementById('ct-ratio'); if(rt) rt.textContent = ratio.toFixed(1)+':1 — '+lbl;
}
function applyContrast(){
  const b = document.body.style;
  b.setProperty('--bg', `hsl(${CT_HUE} ${CT_BG_SAT}% ${ctBgL}%)`);
  b.setProperty('--bg2', `hsl(${CT_HUE} ${CT_BG_SAT}% ${Math.min(96,ctBgL+4.9)}%)`);
  b.setProperty('--bg3', `hsl(${CT_HUE} ${CT_BG_SAT}% ${Math.min(97,ctBgL+9.6)}%)`);
  b.setProperty('--border', `hsl(${CT_HUE} ${CT_BORDER_SAT}% ${Math.min(98,ctBgL+16.3)}%)`);
  b.setProperty('--text', `hsl(${CT_HUE} ${CT_TEXT_SAT}% ${ctTextL}%)`);
  b.setProperty('--text2', `hsl(${CT_HUE} ${CT_TEXT2_SAT}% ${Math.max(ctBgL+10,ctTextL-25.5)}%)`);
  // نُخزّن الرقمين كـ data-attribute على body (لا فقط كنمط CSS) لأن
  // "📚 حفظ" يستنسخ documentElement بكل خصائصه الحيّة بما فيها
  // سمة style وأي data-* — فتُحفَظ هذه القيم تلقائياً داخل ملف HTML
  // الناتج، وrestoreSavedContrast (تُستدعى من init) تقرأها عند فتح تلك
  // النسخة المحفوظة لاحقاً وتُزامن بها المنزلقين ومتغيّرات JS، بدل
  // الاكتفاء بمجرّد بقاء المظهر البصري الساكن دون أن يعرف الكود قيمته.
  document.body.dataset.ctBg = ctBgL;
  document.body.dataset.ctText = ctTextL;
  updateContrastDisplay();
}
function ctBgChange(v){ ctBgL = +v; applyContrast(); }
function ctTextChange(v){ ctTextL = +v; applyContrast(); }
function ctReset(){
  ctBgL = 6; ctTextL = 90;
  const bs = document.getElementById('ct-bg-slider'); if(bs) bs.value = 6;
  const ts = document.getElementById('ct-text-slider'); if(ts) ts.value = 90;
  ['--bg','--bg2','--bg3','--border','--text','--text2'].forEach(p=>document.body.style.removeProperty(p));
  delete document.body.dataset.ctBg; delete document.body.dataset.ctText;
  updateContrastDisplay();
}
function openContrast(){ closeAllPanels(); document.getElementById('ctp').classList.add('show'); updateContrastDisplay(); }
/* تُستدعى مرة واحدة من init(): إن كان هذا الملف نسخة محفوظة سابقاً
   بتباين مخصَّص (راجع التعليق داخل applyContrast)، تُزامِن ctBgL/ctTextL
   وموضع المنزلقين مع القيم المحفوظة بالفعل — المظهر البصري نفسه لا
   يحتاج شيئاً هنا لأنه أصلاً ساكن داخل سمة style على body ويُطبَّق فور
   تحليل الصفحة؛ هذه الدالة فقط تُطلع الكود على تلك القيمة. */
function restoreSavedContrast(){
  const savedBg = document.body.dataset.ctBg, savedText = document.body.dataset.ctText;
  if(savedBg === undefined || savedText === undefined) return;
  ctBgL = parseFloat(savedBg); ctTextL = parseFloat(savedText);
  const bs = document.getElementById('ct-bg-slider'); if(bs) bs.value = ctBgL;
  const ts = document.getElementById('ct-text-slider'); if(ts) ts.value = ctTextL;
}

/* زر "↔ تصحيح الاتجاه": تفعيل/إلغاء يدوي مستقل تماماً عن كلاس كروم — يعمل
   حتى لو تأخّر كروم في إضافة translated-rtl أو لم يضِفه، وعلى عكس أي
   bookmarklet يحقن style ثابت لا يُزال، الضغطة الثانية تُلغيه وتُرجع
   #cw1/#cw2 لحالتهما التلقائية (مفيد لو ضُغط بالخطأ أثناء قراءة نص أصلي
   غير مترجَم). dir HTML attribute يُضبط أيضاً (وليس فقط CSS) لصالح قارئات
   الشاشة، تماشياً مع نفس فكرة document.body.dir في الكود اللي أرسلتِه. */
function fixTranslateDir(){
  const cw1 = document.getElementById('cw1'), cw2 = document.getElementById('cw2');
  const on = cw1.classList.toggle('force-rtl');
  cw2.classList.toggle('force-rtl', on);
  cw1.dir = on ? 'rtl' : ''; cw2.dir = on ? 'rtl' : '';
  toast(on ? '✓ فُرض الاتجاه يمين ← يسار يدويًا (اضغط الزر مجدداً للإلغاء)' : '↺ أُلغي الإجبار اليدوي — الاتجاه رجع لوضعه التلقائي');
}

/* ===== FIND IN PAGE ===== */
let lastFindQuery = '';
let findMatchEls = null; // عناصر <span> لنتائج البحث الحالية داخل الكتاب المفتوح، لتفادي إعادة بناء كل النص عند مجرد الانتقال بين النتائج
function toggleFind(){ const b=document.getElementById('find-bar'); b.classList.toggle('show'); if(b.classList.contains('show')) document.getElementById('find-inp').focus(); else closeFind(); }
function closeFind(){ document.getElementById('find-bar').classList.remove('show'); clearHighlights(); showFindNavPill(false); }
/* يزيل وسوم <span class="hl"/"hl-cur"> فقط (نصاً مكانها)، بلا لمس أي
   عنصر آخر داخل الحاوية — لا تغليف كروم للترجمة (<font> لكل جملة) ولا
   علامات الصفحات/الأقسام الفارغة (pgN/secN). el.textContent=el.textContent
   القديمة كانت تهدم كل ذلك، فتُحدث نفس "لخبطة" الترجمة التي تُصلحها
   applyHighlights أدناه، لكن عند إغلاق شريط البحث بدل عند كل تظليل. */
function unwrapFindHighlights(el){
  el.querySelectorAll('span.hl,span.hl-cur').forEach(span=>{
    span.replaceWith(document.createTextNode(span.textContent));
  });
}
function clearHighlights(){
  const el = document.getElementById('bookText');
  if(el){ unwrapFindHighlights(el); delete el._hlSig; }
  findMatchEls = null; lastFindQuery = '';
}
function showFindNavPill(visible, statText){
  const pill = document.getElementById('find-nav-pill'); if(!pill) return;
  pill.classList.toggle('show', !!visible);
  if(visible) document.getElementById('find-nav-stat').textContent = statText||'';
}
/* ===== نص العرض النظيف (بلا شارات أرقام الفقرات) =====
   شارات .para-num نصٌّ حقيقي داخل #bookText.textContent (رقم الفقرة يلتصق بأول كلمة
   فيها)، فإن بحثنا في textContent مباشرة فسدت الإزاحات: الكلمة الأولى تصير "12Herikalio"
   في البحث الضبابي، وبحث رقمي مثل «628» يطابق شارة الفقرة نفسها لا النص. bookTextClean
   تبني نسخة نظيفة بلا الشارات مع خريطة رجوع إلى إزاحات textContent الحقيقية التي تعمل
   بها applyHighlights. */
function bookTextClean(el){
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const parts = [], segC = [], segD = [];
  let dom = 0, clean = 0, n;
  while((n = w.nextNode())){
    const v = n.nodeValue, L = v.length, p = n.parentElement;
    if(p && p.closest('.para-num')){ dom += L; continue; }
    parts.push(v); segC.push(clean); segD.push(dom);
    clean += L; dom += L;
  }
  const find = (ci, isEnd) => {
    let lo = 0, hi = segC.length - 1, r = 0;
    while(lo <= hi){
      const mid = (lo + hi) >> 1;
      if(isEnd ? segC[mid] < ci : segC[mid] <= ci){ r = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return r;
  };
  return {
    text: parts.join(''),
    toDomStart(ci){ if(!segC.length) return ci; const s = find(ci, false); return segD[s] + (ci - segC[s]); },
    toDomEnd(ce){ if(!segC.length) return ce; const s = find(ce, true); return segD[s] + (ce - segC[s]); },
    // عكس الخريطة: إزاحة textContent ← إزاحة النص النظيف (ما وقع داخل شارة رقم فقرة يُسقَط على نهاية النص الذي قبلها)
    toClean(di){
      if(!segC.length) return di;
      if(di <= segD[0]) return 0; // قبل أول نص (داخل شارة الفقرة الأولى أو قبلها)
      let lo = 0, hi = segD.length - 1, r = 0;
      while(lo <= hi){ const mid = (lo + hi) >> 1; if(segD[mid] <= di){ r = mid; lo = mid + 1; } else hi = mid - 1; }
      return segC[r] + Math.min(di - segD[r], parts[r].length);
    }
  };
}
/* كل مطابقات استعلام داخل نص (بإزاحات ذلك النص نفسه): o.fuzzy = بحث ضبابي، o.stem = جذر خفيف،
   o.regexSrc = نمط جاهز (الشرائح الجاهزة)، وإلا بحث حرفي مطبَّع (الأرض = الارض، بلا تشكيل، بلا حالة أحرف).
   مشتركة بين «ابحث هنا» والانتقال لنتيجة بحث عام/موضوعي، فلا تختلف المواضع بينها. */
function matchesInCleanText(text, q, o){
  o = o || {};
  if(o.fuzzy) return fuzzyMatchesForText(text, q, 'phrase', true, true).map(h=>({pos:h.pos, len:h.len}));
  if(o.stem) return findStemMatches(text, arLightStem(q));
  let src;
  if(o.regexSrc) src = o.regexSrc;
  else { const nq = arNormalize(q); if(!nq) return []; src = advEsc(nq); }
  const nm = arNormalizeMap(text), re = new RegExp(src, 'gi'), out = []; let m;
  while((m = re.exec(nm.norm)) !== null){
    const s = nm.map[m.index], e = nm.map[m.index + m[0].length];
    out.push({pos:s, len:Math.max(1, e - s)});
    if(m[0].length === 0) re.lastIndex++;
  }
  return out;
}
/* يبني تظليل كل مواضع مطابقة بالمشي على عُقد DOM النصية فقط (TreeWalker)
   وتقسيم ما يتقاطع منها مع كل مطابقة إلى نص+span — تماماً كأسلوب
   applyPersistentHighlights أعلاه، بدل هدم #bookText بالكامل
   (innerHTML='' ثم إعادة بنائه من نص خام) كما كانت تفعل النسخة السابقة.
   الهدم الكامل كان يمحو أيضاً تغليف كروم للجمل المترجَمة (عنصر
   <font>/<span> منفصل لكل جملة، انظر تعليق CSS أعلى الملف) وعلامات
   الصفحات/الأقسام الفارغة (pgN/secN)، وبما أنّ watchForLateContentRewrite
   تُعيد استدعاء هذه الدالة كل ~650ms لعدة ثوانٍ بعد أي بحث أو قفزة لإشارة
   مرجعية، كان هذا يعني هدم العنصر وإعادة بنائه عشرات المرّات بينما كروم
   تحاول أيضاً ترجمته في نفس اللحظة — فيتنازع النظامان على نفس العُقد
   وتظهر النتيجة كلخبطة وتشوّه في النص المترجَم. المسّ هنا يطال فقط عُقد
   <span class="hl"/"hl-cur"> من تمرير سابق ثم العُقد النصية المتقاطعة
   فعلياً مع مطابقة جديدة — كل شيء آخر يبقى سليماً بلا لمس. توقيع hlSig
   يمنع أيضاً أي إعادة عمل إن كانت نفس المطابقات بالضبط قد طُبّقت من
   قبل (يحدث هذا كثيراً بعد استقرار الترجمة، حين تستمر
   watchForLateContentRewrite بإعادة المحاولة رغم أن شيئاً لم يتغيّر). */
function applyHighlights(raw, idxs, qLen, targetN){
  const el = document.getElementById('bookText'); if(!el) return;
  const idxsKey = idxs.map(idx => typeof idx==='object' ? (idx.pos+':'+idx.len) : idx).join(',');
  const sig = raw.length+'|'+idxsKey+'|'+qLen+'|'+targetN;
  if(el._hlSig === sig) return;
  unwrapFindHighlights(el);
  // idxs قد تكون أرقام مواضع مجردة (بحث حرفي، qLen موحّد لكل التطابقات — السلوك
  // الأصلي القديم دون أي تغيير)، أو كائنات {pos,len} (وضع البحث بالجذر، حيث
  // تختلف أطوال الصيغ المطابقة فيما بينها فلا يصلح طول واحد مشترك للجميع).
  const ranges = idxs.map((idx,n)=> typeof idx==='object' ? {start:idx.pos, end:idx.pos+idx.len, n} : {start:idx, end:idx+qLen, n});
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes = []; let tn;
  while(tn = walker.nextNode()) nodes.push(tn);
  const spans = idxs.map(()=>[]); // كل مطابقة قد تُغطّى بأكثر من span واحد إن كانت تتقاطع جملتين مترجَمتين
  let pos = 0;
  nodes.forEach(node=>{
    const nodeStart = pos, nodeEnd = pos + node.nodeValue.length;
    pos = nodeEnd;
    const hit = ranges.filter(r => r.start < nodeEnd && r.end > nodeStart);
    if(!hit.length) return;
    const frag = document.createDocumentFragment();
    let cursor = nodeStart;
    hit.forEach(r=>{
      const s = Math.max(r.start, nodeStart), e = Math.min(r.end, nodeEnd);
      if(s > cursor) frag.appendChild(document.createTextNode(node.nodeValue.slice(cursor-nodeStart, s-nodeStart)));
      const span = document.createElement('span');
      span.className = r.n===targetN ? 'hl-cur' : 'hl';
      span.textContent = node.nodeValue.slice(s-nodeStart, e-nodeStart);
      frag.appendChild(span);
      spans[r.n].push(span);
      cursor = e;
    });
    if(cursor < nodeEnd) frag.appendChild(document.createTextNode(node.nodeValue.slice(cursor-nodeStart)));
    node.parentNode.replaceChild(frag, node);
  });
  el._hlSig = sig;
  findMatchEls = spans; // مصفوفة مصفوفات: findMatchEls[n] كل الـspans التي تُكوّن المطابقة رقم n
  findIdx = targetN;
  const statText = (targetN+1)+' / '+findCountLabel(idxs.length);
  document.getElementById('find-stat').textContent = statText;
  showFindNavPill(true, statText);
  const curEls = findMatchEls[targetN]; if(curEls && curEls[0]) curEls[0].scrollIntoView({block:'center',behavior:'auto'});
}
function findNext(dir){
  const q = document.getElementById('find-inp').value.trim();
  if(!q || cur<0) return;
  pendingNavTarget = null; userNavSerial++; // استخدام صريح للبحث: ينهي أي قفزة معلّقة (فلا تعيد محاولاتها المتأخرة الجزء/الموضع السابق)
  const el = document.getElementById('bookText'); if(!el) return;
  const fuzzy=fuzzyEnabled('find-fuzzy');
  const findKey=q+'|fuzzy:'+fuzzy;

  if(findKey !== lastFindQuery){
    // كلمة بحث جديدة فعلاً: نمسح المواضع ونبني التظليل مرة واحدة فقط
    const raw = el.textContent;
    // نبحث في النص النظيف (بلا شارات أرقام الفقرات) ثم نحوّل المواضع إلى إزاحات textContent التي يعمل بها التظليل
    const cl = bookTextClean(el);
    fuzzyCapHit = false;
    const idxs = matchesInCleanText(cl.text, q, {fuzzy}).map(m=>{ const s = cl.toDomStart(m.pos), e = cl.toDomEnd(m.pos + m.len); return {pos:s, len:Math.max(1, e - s)}; });
    findTruncated = !!fuzzy && fuzzyCapHit; // بلغ البحث الضبابي سقف المطابقات: نُنبّه المستخدم أن هناك مطابقات أخرى لم تُظلَّل
    lastFindQuery = findKey;
    if(!idxs.length){
      if(chunkActive()){
        // لا مطابقة في هذا الجزء: ننتقل إلى أقرب جزء (دورياً) فيه مطابقة
        const _k2 = findAcrossChunks(q, fuzzy, chunkState.k, findStartAtEnd ? -1 : 1);
        if(_k2 >= 0){ showChunk(_k2, {top:true}); toast('↪ لا نتائج هنا — انتقلتُ إلى الجزء '+(_k2+1)+' من '+chunkState.plan.chunks.length); return findNext(1); }
      }
      unwrapFindHighlights(el); delete el._hlSig;
      findMatchEls = null;
      document.getElementById('find-stat').textContent='لا نتائج';
      showFindNavPill(false);
      return;
    }
    if(findTruncated) toast('⚠ بلغ البحث الحدّ الأقصى ('+FUZZY_MAX_HITS+' مطابقة) — قد توجد مطابقات أخرى لم تُظلَّل');
    const _t0 = findStartAtEnd ? idxs.length - 1 : 0; findStartAtEnd = false;
    applyHighlights(raw, idxs, 0, _t0);
    return;
  }
  // نفس كلمة البحث مع ضغط ▲/▼: مجرد تبديل العنصر "الحالي" فورياً
  // دون أي إعادة بناء — هذا ما يجعل التنقل بين نتائج كثيرة سلساً.
  if(!findMatchEls || !findMatchEls.length) return;
  if(chunkActive()){
    // عند تجاوز آخر/أول نتيجة في الجزء ننتقل إلى الجزء التالي/السابق الذي فيه مطابقة
    const _wrapNext = dir > 0 && findIdx === findMatchEls.length - 1, _wrapPrev = dir < 0 && findIdx === 0;
    if(_wrapNext || _wrapPrev){
      const _k2 = findAcrossChunks(q, fuzzy, chunkState.k, dir > 0 ? 1 : -1);
      if(_k2 >= 0){ findStartAtEnd = _wrapPrev; showChunk(_k2, {top:true}); return findNext(dir > 0 ? 1 : -1); }
    }
  }
  findMatchEls[findIdx].forEach(s=>s.className='hl');
  findIdx = ((findIdx+dir)+findMatchEls.length)%findMatchEls.length;
  findMatchEls[findIdx].forEach(s=>s.className='hl-cur');
  const statText = (findIdx+1)+' / '+findCountLabel(findMatchEls.length);
  document.getElementById('find-stat').textContent = statText;
  showFindNavPill(true, statText);
  if(findMatchEls[findIdx][0]) findMatchEls[findIdx][0].scrollIntoView({block:'center',behavior:'auto'});
}
/* تجمع كل مواضع "ابحث هنا" الحالية داخل الكتاب المفتوح (نص العرض الحالي
   bookText، بنفس منطق findNext) مع سياقاتها، وتفتح لوحة 🧠 التحليل العميق
   الموجودة أصلاً — لا لوحة جديدة — بسؤال جاهز عبر renderAIQuestionBox
   المشتركة، مطابقةً لآلية زر البحث الموضوعي والبحث العالمي تماماً. */
function renderFindHereAIBox(){
  const q = document.getElementById('find-inp').value.trim();
  if(!q || cur<0) return;
  const el = document.getElementById('bookText'); if(!el) return;
  const raw = bookTextClean(el).text; // بلا شارات أرقام الفقرات، وبنفس مطابقة «ابحث هنا» تماماً
  const snippets = matchesInCleanText(raw, q, {fuzzy:fuzzyEnabled('find-fuzzy')}).slice(0, SP_MAX_HITS_PER_BOOK)
    .map(h=>raw.slice(Math.max(0, h.pos-50), h.pos+h.len+50));
  if(!snippets.length) return;
  closeAllPanels();
  document.getElementById('aip').classList.add('show');
  const body = document.getElementById('ai-body'); body.innerHTML='';
  const box=document.createElement('div'); box.id='find-ai-box';
  body.appendChild(box);
  renderAIQuestionBox('find-ai-box', q, [{title: library[cur].title, snippets}]);
}

/* ===== SCROLL PROGRESS ===== */
/* ===== بقاء القارئ عند الفقرة نفسها عند تشغيل/إيقاف ترجمة كروم =====
   الترجمة تغيّر طول النص (العربية أطول/أقصر من الأصل) فيبقى scrollTop بالبكسل كما هو ويقع على فقرة أخرى (70 ← 89).
   الحل: نتذكّر رقم أول فقرة ظاهرة (لا البكسل) من آخر تمرير فعلي للمستخدم، وعند تبدّل حالة الترجمة نعيد التمرير
   إلى مرساة تلك الفقرة على دفعات قصيرة، ونتوقف فور أي لمس/تمرير من المستخدم. تمرير فقط — بلا أي كتابة في DOM. */
let _trPid = null, _trInputTs = 0, _trFreezeUntil = 0, _trWasTranslated = false;
['wheel','touchstart','touchmove','mousedown','keydown'].forEach(function(ev){
  window.addEventListener(ev, function(){ _trInputTs = Date.now(); }, {passive:true, capture:true});
});
function trackReadingPid(){
  const now = Date.now();
  if(now < _trFreezeUntil || now - _trInputTs > 2000) return; // لا نسجّل إلا بعد تمرير المستخدم نفسه، وليس تحرّكاً ناتجاً عن إعادة التخطيط
  const p = getFirstVisibleParagraphPid(); if(p) _trPid = p;
}
function reanchorAfterTranslation(){
  _trWasTranslated = isChromeTranslated();
  const pid = _trPid, t0 = Date.now(); _trFreezeUntil = t0 + 12000;
  if(!pid || cur < 0) return;
  [150, 500, 1200, 2500, 4500, 7500, 11000].forEach(function(ms){
    setTimeout(function(){
      if(_trInputTs > t0) return; // المستخدم تحرّك بنفسه بعد التبديل: لا ننازعه
      try{ scrollToParagraphAnchor(pid); }catch(_e){}
    }, ms);
  });
}
try{
  new MutationObserver(function(){
    if(isChromeTranslated() !== _trWasTranslated) reanchorAfterTranslation();
  }).observe(document.documentElement, {attributes:true, attributeFilter:['class']});
}catch(_e){}
function onScroll(){
  trackReadingPid();
  const pct = getViewRatio() * 100;
  document.getElementById('read-progress-fill').style.width = pct+'%';
  scheduleSavePosition(pct/100);
  updatePagePill();
}
/* يسجّل آخر كتاب وآخر فقرة قُرئت ليعرضها مستطيل «تابع القراءة» في الصفحة الرئيسية.
   مفتاح مشترك بين كل القراء (نفس الأصل على github.io) — يحتفظ بالأحدث فقط. */
function rememberLastRead(forcePid){
  try{
    if(cur<0 || !library[cur]) return;
    const pid = forcePid || getFirstVisibleParagraphPid();
    localStorage.setItem('readers_last_detail', JSON.stringify({
      file: (location.pathname.split('/').pop() || ''),
      bookId: library[cur].id,
      title: library[cur].title || '',
      pid: pid || null,
      ts: Date.now()
    }));
  }catch(e){}
}
let savePosTimer = null;
function scheduleSavePosition(ratio){
  if(cur<0 || !library[cur]) return;
  clearTimeout(savePosTimer);
  savePosTimer = setTimeout(()=>{
    if(cur<0 || !library[cur]) return; // قد يُحذف الكتاب الحالي قبل انتهاء المؤقّت
    const id = library[cur].id;
    const prev = readingPosition[id];
    if(!prev || Math.abs(prev.ratio - ratio) > 0.01){
      // نحفظ رقم الصفحة التقريبي مع النسبة كما كان تماماً. الدمج عبر
      // Object.assign (لا استبدال الكائن بالكامل) ضروري هنا تحديداً: هذا
      // التتبّع يعمل تلقائياً مع كل تمرير، فلو استبدلنا الكائن بالكامل
      // لمحا أي pid/activeMode='pid' محفوظ صراحةً بزر 🔖 بمجرد تمرير
      // عابر. لا نغيّر activeMode هنا أبداً — فهذا تتبّع خلفية صامت، لا
      // اختيار صريح من المستخدم، ويجب ألا يُبطل اختياره عبر الفقرة.
      readingPosition[id] = Object.assign({}, prev, { ratio, page: getCurrentPageEstimate(), ts: Date.now() });
      markDirty();
    }
    rememberLastRead();
  }, 900);
}

/* ===== GLOBAL SEARCH ===== */
function openSP(){ closeAllPanels(); document.getElementById('sp').classList.add('show'); document.getElementById('sp-inp').focus(); }
const SP_MAX_HITS_PER_BOOK = 200; // حد أقصى لنتائج البحث من كل كتاب — يمنع التجمّد مع كلمة شائعة داخل كتاب كبير جداً
let spTruncated = false, spTruncBooks = [], spFuzzyRun = false; // كتب بلغت سقف النتائج + هل كان البحث ضبابياً (لنص الإشعار)
/* يبحث عن صفحات كتاب واحد يرد فيها اللفظان معاً (أياً كان ترتيبهما أو
   تباعدهما داخل الصفحة، بخلاف البحث المعتاد الذي يطابق عبارة واحدة متصلة
   حرفياً) — الأساس المشترك وراء خانة "كلمة ثانية (اختياري)" في كل من
   🔍 البحث العالمي و📚 البحث الموضوعي أدناه. نطابق كل لفظ على حدة عبر نفس
   بنية التطبيع القائمة أصلاً (getNormalizedBook، كما في doSP/doThemeSearch)
   كي تُعثر "الارض" أيضاً على "الأرض" مثلاً، ثم نُسقط كل موضع مطابقة على
   صفحته التقريبية فنعرف أي الصفحات ورد فيها اللفظان معاً. */
function findFuzzyTwoWordCooccurrences(book,w1Raw,w2Raw){
  const content=book.content||'', p1=fuzzyMatchesForText(content,w1Raw,'phrase',true,true,FUZZY_COOC_CAP), p2=fuzzyMatchesForText(content,w2Raw,'phrase',true,true,FUZZY_COOC_CAP);
  if(!p1.length||!p2.length)return [];
  const byPage=new Map(), add=(arr,key)=>arr.forEach(h=>{const page=getPageForOffset(book,h.pos);if(!byPage.has(page))byPage.set(page,{p1:[],p2:[]});byPage.get(page)[key].push(h);});
  add(p1,'p1'); add(p2,'p2'); const hits=[];
  byPage.forEach((v,page)=>{if(v.p1.length&&v.p2.length){const f1=v.p1[0],f2=v.p2[0],useFirst=f1.pos<=f2.pos,a=useFirst?f1:f2,start=Math.max(0,a.pos-60);hits.push({bookId:book.id,page,pos:a.pos,len:a.len,fuzzy:true,anchorWord:useFirst?w1Raw:w2Raw,snip:content.slice(start,a.pos+140)});}});
  hits.sort((a,b)=>a.page-b.page);
  return hits.slice(0,SP_MAX_HITS_PER_BOOK);
}
function findTwoWordCooccurrences(book, w1Raw, w2Raw){
  const w1 = arNormalize((w1Raw||'').trim()), w2 = arNormalize((w2Raw||'').trim());
  if(!w1 || !w2) return [];
  const {norm, map} = getNormalizedBook(book);
  const positionsOf = (needle) => {
    const esc = needle.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const re = new RegExp(esc,'gi');
    const arr = []; let m;
    while((m = re.exec(norm)) !== null){
      arr.push({off: map[m.index], len: map[m.index+needle.length] - map[m.index]});
      if(arr.length >= SP_MAX_HITS_PER_BOOK*4) break; // سقف أعلى من المعتاد لأننا سنُصفّي لاحقاً بتجميع الصفحة
    }
    return arr;
  };
  const pos1 = positionsOf(w1), pos2 = positionsOf(w2);
  if(!pos1.length || !pos2.length) return [];
  const byPage = new Map();
  const add = (o, which) => {
    const p = getPageForOffset(book, o.off);
    if(!byPage.has(p)) byPage.set(p, {p1:[], p2:[]});
    byPage.get(p)[which].push(o);
  };
  pos1.forEach(o => add(o,'p1'));
  pos2.forEach(o => add(o,'p2'));
  const hits = [];
  byPage.forEach((v, page) => {
    if(v.p1.length && v.p2.length){
      const f1 = v.p1[0], f2 = v.p2[0];
      const useFirst = f1.off <= f2.off, a = useFirst ? f1 : f2;
      // anchorWord: اللفظ الأصلي (غير المطبَّع) الواقع فعلياً عند a.off —
      // يُمرَّر لاحقاً إلى jumpToGlobalHit كي يظلل الكلمة الصحيحة عند الانتقال.
      const anchorWord = useFirst ? w1Raw : w2Raw;
      const start = Math.max(0, a.off-60);
      hits.push({ bookId: book.id, page, pos: a.off, len: a.len, anchorWord, snip: book.content.slice(start, a.off+140) });
    }
  });
  hits.sort((a,b)=> a.page - b.page);
  if(hits.length > SP_MAX_HITS_PER_BOOK) hits.length = SP_MAX_HITS_PER_BOOK;
  return hits;
}
/* تبني HTML شذرة نتيجة واحدة، لكل من البحث العادي (عبارة واحدة متصلة —
   يظلَّل h.relPos..h.relPos+h.len فقط) ووضع الكلمتين معاً (h.isTwoWord —
   نظلّل كل ظهور لأي من اللفظين داخل الشذرة، فقد يظهر أحدهما أو كلاهما
   أكثر من مرة). مشتركة بين renderSP وdoThemeSearch لتفادي تكرار المنطق. */
function renderHitSnippetHtml(h){
  if(h.isTwoWord){
    // نظلّل الكلمة الفعلية المطابقة (لا نص الاستعلام فقط): مطبَّعاً (الأرض = الارض) أو ضبابياً (Herikalio)
    return '<div class="sr-snip">…'+markSnippetWords(h.snip, [h.q1, h.q2], !!h.fuzzy)+'…</div>';
  }
  const before = escapeHtml(h.snip.slice(0,h.relPos));
  const mid = escapeHtml(h.snip.slice(h.relPos, h.relPos+h.len));
  const after = escapeHtml(h.snip.slice(h.relPos+h.len));
  return '<div class="sr-snip">…'+before+'<mark>'+mid+'</mark>'+after+'…</div>';
}
/* يظلّل داخل شذرة نص كل ظهور لأي من الكلمات: حرفياً بعد التطبيع (حالة الأحرف والتشكيل والهمزات)
   أو ضبابياً — فيُظلَّل الكلمة الفعلية الموجودة في النص لا الكلمة المكتوبة في مربع البحث. */
function markSnippetWords(text, words, fuzzy){
  const ranges = [], nm = fuzzy ? null : arNormalizeMap(text);
  words.filter(Boolean).forEach(w=>{
    if(fuzzy){ fuzzyMatchesForText(text, w, 'phrase', true, true).forEach(m=>ranges.push([m.pos, m.pos+m.len])); return; }
    const nq = arNormalize(w); if(!nq) return;
    const re = new RegExp(advEsc(nq), 'gi'); let m;
    while((m = re.exec(nm.norm)) !== null){
      ranges.push([nm.map[m.index], nm.map[m.index + nq.length]]);
      if(!m[0].length) re.lastIndex++;
    }
  });
  ranges.sort((a,b)=>a[0]-b[0]);
  let html = '', cur = 0;
  ranges.forEach(r=>{ if(r[0] < cur) return; html += escapeHtml(text.slice(cur, r[0])) + '<mark>' + escapeHtml(text.slice(r[0], r[1])) + '</mark>'; cur = r[1]; });
  return html + escapeHtml(text.slice(cur));
}
function doSP(){
  const qRaw = document.getElementById('sp-inp').value.trim(); if(!qRaw) return;
  const q2Raw = document.getElementById('sp-inp2').value.trim();
  const fuzzy=fuzzyEnabled('sp-fuzzy');
  spGlobalHits = []; spTruncated = false; spTruncBooks = []; spFuzzyRun = fuzzy; spTwoWordMode = !!q2Raw;
  if(q2Raw){
    // وضع "كلمتان معاً/AND": نتائج على مستوى الصفحة (اللفظان معاً في تقدير
    // الصفحة نفسه) عبر findTwoWordCooccurrences المشتركة، بدل مطابقة عبارة
    // حرفية واحدة متصلة كما في المسار المعتاد أدناه.
    library.forEach((b)=>{
      fuzzyCapHit = false;
      const hits = fuzzy ? findFuzzyTwoWordCooccurrences(b, qRaw, q2Raw) : findTwoWordCooccurrences(b, qRaw, q2Raw);
      if(hits.length >= SP_MAX_HITS_PER_BOOK || (fuzzy && fuzzyCapHit)){ spTruncated = true; spTruncBooks.push(b.title); }
      hits.forEach(h=> spGlobalHits.push(Object.assign({isTwoWord:true, q1:qRaw, q2:q2Raw}, h)));
    });
  } else if(fuzzy){
    library.forEach((b)=>{
      fuzzyCapHit = false;
      const fhits = fuzzyMatchesForText(b.content||'',qRaw,'phrase',true,true);
      if(fuzzyCapHit){ spTruncated = true; spTruncBooks.push(b.title); } // اقتُطعت المطابقات عند السقف
      fhits.forEach(h=>{
        const start=Math.max(0,h.pos-50);
        spGlobalHits.push({bookId:b.id,pos:h.pos,len:h.len,relPos:h.pos-start,snip:b.content.slice(start,h.pos+h.len+50),fuzzy:true,score:h.score});
      });
    });
  } else {
    // نطبّق arNormalize على الاستعلام ونطابق ضد النسخة المطبَّعة من كل كتاب
    // (getNormalizedBook)، ثم نُعيد map[] كل موضع مطابقة إلى موضعه الحقيقي في
    // b.content — هذا ما يجعل البحث عن "الارض" (بلا همزة) يجد "الأرض" أيضاً.
    const qNorm = arNormalize(qRaw);
    const qNormEsc = qNorm.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    library.forEach((b)=>{
      const {norm, map} = getNormalizedBook(b);
      const re = new RegExp(qNormEsc,'gi'); // كائن جديد لكل كتاب — يمنع تسرّب lastIndex بين كتاب وآخر عند بلوغ سقف الاقتطاع
      let m, countThisBook = 0;
      while((m=re.exec(norm))!==null){
        const origStart = map[m.index], origEnd = map[m.index+qNorm.length];
        const start = Math.max(0, origStart-50);
        spGlobalHits.push({bookId:b.id, pos:origStart, len:origEnd-origStart, relPos:origStart-start, snip: b.content.slice(start, origEnd+50)});
        countThisBook++;
        if(countThisBook >= SP_MAX_HITS_PER_BOOK){ if(re.exec(norm) !== null){ spTruncated = true; spTruncBooks.push(b.title); } break; } // لا إنذار إلا إن وُجدت مطابقة إضافية فعلاً
      }
    });
  }
  spIdx = 0;
  renderSP();
}
function renderSP(){
  const res = document.getElementById('sp-res'); res.innerHTML='';
  document.getElementById('sp-stat-t').textContent = spGlobalHits.length + (spTwoWordMode ? ' صفحة تحوي الكلمتين معاً' : ' نتيجة') + (spTruncated ? ' (توقّف العدّ عند '+SP_MAX_HITS_PER_BOOK+' لكل كتاب — دقّق الكلمة لنتائج أقل وأدق)' : '');
  const frag = document.createDocumentFragment();
  if(spTruncated){ const tn=document.createElement('div'); tn.innerHTML=truncNoteHtml(spTruncBooks, spFuzzyRun); if(tn.firstChild) frag.appendChild(tn.firstChild); }
  const byBook = {}; // نحسبها هنا مرة واحدة — يستخدمها تبويب "حسب الكتاب" وزر الذكاء الاصطناعي معاً
  spGlobalHits.forEach(h=>{ (byBook[h.bookId]=byBook[h.bookId]||[]).push(h); });
  if(spTab===0){
    spGlobalHits.forEach((h,i)=>{
      const book = getBookById(h.bookId); if(!book) return;
      const d=document.createElement('div'); d.className='sr';
      const bookLabel = escapeHtml(book.title) + (h.isTwoWord ? ' — صفحة '+h.page : '');
      const snipHtml = renderHitSnippetHtml(h);
      d.innerHTML = '<div class="sr-book">'+bookLabel+'</div>' + snipHtml;
      d.onclick = ()=>{ spIdx=i; jumpToGlobalHit(h, h.isTwoWord?h.anchorWord:undefined); closePanel('sp'); };
      frag.appendChild(d);
    });
  } else {
    Object.keys(byBook).forEach(bid=>{
      const book = getBookById(bid); if(!book) return;
      const hits = byBook[bid];
      const groupWrap = document.createElement('div'); groupWrap.className='bm-group';
      const head = document.createElement('button'); head.className='bm-group-head'; head.type='button';
      head.innerHTML = '<span class="bm-group-count">'+hits.length+'</span><span class="bm-group-title"><span class="bm-group-arrow">▸</span> '+escapeHtml(book.title)+'</span>';
      const body = document.createElement('div'); body.className='bm-group-body';
      const buildBody = () => {
        body.innerHTML = '';
        hits.slice(0, THEME_SNIPPET_DISPLAY_CAP).forEach(h=>{
          const d=document.createElement('div'); d.className='sr';
          const snipHtml = renderHitSnippetHtml(h);
          d.innerHTML = (h.isTwoWord ? '<div class="sr-book" style="font-size:10.5px">صفحة '+h.page+'</div>' : '') + snipHtml;
          d.onclick = ()=>{ const idx=spGlobalHits.indexOf(h); if(idx>=0) spIdx=idx; jumpToGlobalHit(h, h.isTwoWord?h.anchorWord:undefined); closePanel('sp'); };
          body.appendChild(d);
        });
        if(hits.length > THEME_SNIPPET_DISPLAY_CAP){
          const more=document.createElement('div'); more.style.cssText='padding:3px 10px 8px;font-size:11px;color:var(--text2)';
          more.textContent='+ '+(hits.length-THEME_SNIPPET_DISPLAY_CAP)+' نتيجة أخرى في هذا الكتاب';
          body.appendChild(more);
        }
      };
      head.onclick = () => {
        const open = groupWrap.classList.toggle('open');
        head.querySelector('.bm-group-arrow').textContent = open ? '▾' : '▸';
        if(open) buildBody();
      };
      groupWrap.appendChild(head); groupWrap.appendChild(body);
      frag.appendChild(groupWrap);
    });
  }
  res.appendChild(frag);
  if(spGlobalHits.length){
    const aiBtn=document.createElement('button'); aiBtn.className='tbtn';
    aiBtn.style.cssText='width:100%;margin-top:8px;padding:8px';
    aiBtn.textContent='🧠 جهّز سؤالاً للذكاء الاصطناعي عن هذا الموضوع';
    aiBtn.onclick=()=>{
      const q = document.getElementById('sp-inp').value.trim();
      const groups = Object.keys(byBook).map(bid=>{
        const book = getBookById(bid);
        return {title: book?book.title:'', snippets: byBook[bid].map(h=>h.snip)};
      });
      renderAIQuestionBox('sp-ai-box', q, groups);
    };
    res.appendChild(aiBtn);
    const aiBox=document.createElement('div'); aiBox.id='sp-ai-box';
    res.appendChild(aiBox);
  }
}
/* ينتقل لموضع نتيجة بحث عالمي محددة داخل الكتاب المفتوح ويلوّنها،
   بنفس منطق findNext لكن بالاعتماد على النص الأصلي للمصدر بدل
   نص العرض الحالي، لضمان دقة الموضع حتى مع وجود فهرس أو ميتاداتا فوق النص. */
function jumpToGlobalHit(hit, q, stem, regexSrc){
  q = q || document.getElementById('sp-inp').value.trim();
  showBookById(hit.bookId);
  // نحفظ مع الهدف «النص الحرفي المطابَق» وترتيبه بين ظهوراته الحرفية في الكتاب (mt/ord)، ونسبة موضعه من
  // الكتاب (ratio) احتياطاً. هذه وحدها تحدّد الظهور المقصود بدقة مهما كان نمط البحث، وتُطابَق لاحقاً على نص العرض
  // النظيف في applyPendingNavTarget؛ pendingNavTarget يبقيها مفروضة في محاولات watchForLateContentRewrite اللاحقة.
  // q اختياري: البحث الموضوعي يمرّره صراحة (حقله theme-inp مختلف عن sp-inp)؛ نداءات البحث العالمي لا تمرره فيُقرأ من sp-inp.
  // stem اختياري: true لنتيجة "بحث بالجذر" (تظليل كل الصيغ المطابقة للجذر). regexSrc اختياري: نمط جاهز للشرائح الجاهزة.
  const book = getBookById(hit.bookId);
  let mt = '', ord = -1, ratio = 0;
  if(book && typeof hit.pos === 'number'){
    const c = book.content || '';
    ratio = c.length ? hit.pos / c.length : 0;
    const len = (typeof hit.len === 'number' && hit.len > 0) ? hit.len : 0;
    mt = len ? c.substr(hit.pos, len) : '';
    if(mt){ ord = 0; let i = c.indexOf(mt); while(i >= 0 && i < hit.pos){ ord++; i = c.indexOf(mt, i + 1); } }
  }
  pendingNavTarget = {type:'globalhit', query:q, pos:hit.pos, stem: !!stem, fuzzy: !!hit.fuzzy, regexSrc: regexSrc || null, mt, ord, ratio};
  requestAnimationFrame(applyPendingNavTarget);
}
function switchTab(t){ spTab=t; document.getElementById('tab0').classList.toggle('on',t===0); document.getElementById('tab1').classList.toggle('on',t===1); renderSP(); }
function spNav(dir){ if(!spGlobalHits.length) return; spIdx=((spIdx+dir)+spGlobalHits.length)%spGlobalHits.length; const h=spGlobalHits[spIdx]; jumpToGlobalHit(h, h.isTwoWord?h.anchorWord:undefined); closePanel('sp'); }

/* ===== ARABIC LIGHT STEMMING (توحيد صيغ الكلمة الواحدة: تعريف/جمع/ضمائر متصلة) =====
   هذا "تفريغ صرفي خفيف" (light stemming) يزيل أشهر البادئات واللواحق العربية،
   وليس استخراجاً حقيقياً للجذر الثلاثي — ذاك يتطلب تحليلاً بالأوزان الصرفية
   ومعجماً، وقد يُرجع كلمات مختلفة المعنى كلياً لنفس الجذر المجرّد. هذا الأسلوب
   أضيق عمداً: يوحّد فقط صيغ نفس الكلمة (كـ"زوجة/الزوجة/الزوجات/زوجته" التي
   تُختزل كلها إلى "زوج")، ويُبقي عمداً كلمات الوزن المختلف منفصلة رغم اشتراكها
   بالجذر (كـ"خلافة" و"خليفة" رغم أن كليهما من خ-ل-ف)، ولا يلتقط الجموع المكسّرة
   غير المنتظمة (كـ"أزواج" لـ"زوج"، أو"بطاركة" لـ"بطريرك"، أو"أباطرة" لـ"إمبراطور")
   لأنها تُغيّر البنية الداخلية للكلمة لا مجرد إضافة زوائد — تلك تحتاج بحثاً
   منفصلاً بصيغتها. البادئات المفردة الحرف (و ف ب ك ل بمفردها) مستبعدة عمداً
   لأنها تكسر الحرف الأول من كلمات كثيرة جداً (مثال حقيقي واجهناه أثناء
   الاختبار: "كتاب" كانت تُختزل خطأً إلى "تاب" لو أُزيل الكاف كبادئة "كـ"). */
function arNormalize(s){
  return String(s||'').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g,'')   // تشكيل
    .replace(/ـ+/g,'')                                    // تطويل
    .replace(/[إأآٱٲٳٵ]/g,'ا')                            // الألف المقطوعة/الممدودة
    .replace(/[ىی]/g,'ي')                                 // الألف المقصورة والياء الفارسية
    .replace(/[ةۀە]/g,'ه')
    .replace(/[ؤۆ]/g,'و')
    .replace(/[ئ]/g,'ي')
    .replace(/[كک]/g,'ك');
}
/* ===== تطبيع مع حفظ المواضع (normalization + position map) =====
   arNormalize وحدها كافية لمقارنة كلمة بكلمة (كما في arLightStem)، لكنها
   غير كافية للبحث الحرفي/الموضوعي المباشر: ذاك يحتاج معرفة الموضع *الأصلي*
   الدقيق لكل تطابق داخل نص الكتاب الخام حتى يُظلَّل الموضع الصحيح ويُقتطف
   السياق الصحيح — وحذف التشكيل/التطويل يُغيّر طول النص فيُفسد أي حساب
   مواضع مباشر بعد arNormalize. الحل: نمرّ على النص حرفاً حرفاً، ولكل حرف
   يبقى بعد التطبيع نُسجّل موضعه الأصلي في map؛ فـ map[i] هو موضع الحرف i
   من النص المطبَّع داخل النص الخام. حارس أخير (map.push(text.length)) يسمح
   بحساب "ما بعد نهاية آخر تطابق" أيضاً دون تحقق خاص من الحافة. */
const AR_DIACRITICS_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED]/;
const AR_NORM_MAP_CHARS = {'إ':'ا','أ':'ا','آ':'ا','ٱ':'ا','ٲ':'ا','ٳ':'ا','ٵ':'ا','ى':'ي','ی':'ي','ة':'ه','ۀ':'ه','ە':'ه','ؤ':'و','ۆ':'و','ئ':'ي','ک':'ك'};
/* نسخة سريعة وخفيفة الذاكرة: نفس المخرجات تماماً (norm نصاً، map بإزاحات الحروف الأصلية)
   لكن بلا مصفوفات JS عملاقة ولا اختبار regex لكل حرف — map الآن Int32Array (4 بايت/حرف بدل ~8+)
   وحرف التطبيع يُحسب بجدول بحث مباشر. كانت المصفوفتان القديمتان تلتهمان مئات الميغابايت مع الكتب
   الكبيرة عند أول بحث، فتُبطئ المتصفح (خصوصاً الهاتف). */
const AR_NORM_LUT = (function(){ const t = new Uint16Array(0x700); for(let i=0;i<t.length;i++) t[i]=i;
  for(const k in AR_NORM_MAP_CHARS){ const code = k.charCodeAt(0); if(code < t.length && k.length===1) t[code] = AR_NORM_MAP_CHARS[k].charCodeAt(0); }
  return t; })();
function arNormalizeMap(text){
  text = String(text);
  const n = text.length, map = new Int32Array(n + 1), codes = new Uint16Array(n);
  let w = 0;
  for(let i=0; i<n; i++){
    const c = text.charCodeAt(i);
    if(c >= 0x640 && c <= 0x6ED && (c===0x640 || (c>=0x64B && c<=0x65F) || c===0x670 || c>=0x6D6)) continue; // تطويل + تشكيل
    codes[w] = c < 0x700 ? AR_NORM_LUT[c] : c;
    map[w] = i; w++;
  }
  map[w] = n;
  let norm = '';
  for(let i=0; i<w; i+=16384) norm += String.fromCharCode.apply(null, codes.subarray(i, Math.min(w, i+16384)));
  return {norm, map: map.subarray(0, w + 1)};
}
/* تُخزَّن النسخة المطبَّعة وخريطتها على كائن الكتاب نفسه (نمط مطابق تماماً
   لـ entityIndexCache): تُبنى مرة واحدة فقط عند أول بحث يلمس هذا الكتاب،
   لا مع كل ضغطة بحث جديدة — مهم لأن بعض كتب هذا القارئ طويلة نسبياً. */
function getNormalizedBook(b){
  if(!b._normCache) b._normCache = arNormalizeMap(b.content);
  return b._normCache;
}
const AR_PREFIXES = ['بال','كال','فال','وال','لل','ال'];
const AR_SUFFIXES_MULTI = ['تين','تان','هما','كما','تما','ون','ين','ات','ان','هم','هن','كم','كن','نا','ها','وا','تم','تن'];
const AR_SUFFIXES_SINGLE = ['ه','ك','ي','ت']; // حارس أدنى أشد (٣ أحرف متبقية لا ٢) لتقليل خطر بتر جذر حقيقي قصير
function arLightStem(word){
  let w = arNormalize(word);
  for(const p of AR_PREFIXES){ if(w.startsWith(p) && w.length-p.length>=2){ w=w.slice(p.length); break; } }
  for(let pass=0; pass<2; pass++){ // مرّتان: تكفي لحالات مركّبة مثل "زوجتها" (ها ثم ت)
    let stripped=false;
    for(const s of AR_SUFFIXES_MULTI){ if(w.endsWith(s) && w.length-s.length>=2){ w=w.slice(0,-s.length); stripped=true; break; } }
    if(!stripped) for(const s of AR_SUFFIXES_SINGLE){ if(w.endsWith(s) && w.length-s.length>=3){ w=w.slice(0,-s.length); stripped=true; break; } }
    if(!stripped) break;
  }
  return w;
}
const AR_TOKEN_RE_SRC = '[\\u0600-\\u06FF]+';
/* كل الكلمات المطابقة لنفس الجذر الخفيف لمصطلح بحث ضمن نص، بمواضعها وأطوالها
   الفعلية (تتفاوت الأطوال هنا خلافاً للبحث الحرفي؛ applyHighlights تتعرّف على
   idxs ككائنات {pos,len} في هذا المسار). تُستخدم من doThemeSearch عند البناء
   ومن applyPendingNavTarget عند العودة لتحديد الموضع داخل الكتاب المفتوح —
   نفس الدالة تماماً في الحالتين لضمان اتساق المواضع بينهما. */
function findStemMatches(text, queryStem, capN){
  capN = capN || SP_MAX_HITS_PER_BOOK;
  const re = new RegExp(AR_TOKEN_RE_SRC,'g');
  let m, out=[];
  while((m=re.exec(text))!==null){
    if(arLightStem(m[0])===queryStem){ out.push({pos:m.index, len:m[0].length}); if(out.length>=capN) break; }
  }
  return out;
}

/* ===== THEME SEARCH ===== */
function openSearch2(){ closeAllPanels(); document.getElementById('s2p').classList.add('show'); renderSavedThemes(); buildThemePresetChips(); }
const THEME_SNIPPET_DISPLAY_CAP = 12; // أقصى عدد مقتطفات تُعرض فعلياً لكل كتاب داخل اللوحة حتى لا تُغرقها مصطلحات شائعة؛ عدّاد العنوان يبقى دقيقاً حتى سقف الأمان SP_MAX_HITS_PER_BOOK نفسه المستخدم في البحث العالمي
const THEME_SNIP_PAD = 50;
function doThemeSearch(){
  const q = document.getElementById('theme-inp').value.trim(); if(!q) return;
  const q2 = document.getElementById('theme-inp2').value.trim();
  const fuzzy=fuzzyEnabled('theme-fuzzy');
  const res = document.getElementById('theme-res'); res.innerHTML='';
  // وضع الجذر يُطبَّق فقط على مصطلح كلمة واحدة (لا مسافات) بلا كلمة ثانية —
  // لعبارة من كلمتين أو وضع "كلمتان معاً" نعود تلقائياً للبحث الحرفي المعتاد.
  const rootMode = !q2 && document.getElementById('theme-root-toggle').checked && !/\s/.test(q) && /[\u0600-\u06FF]/.test(q);
  const qStem = rootMode ? arLightStem(q) : null;
  const qNorm = arNormalize(q);
  const qNormEsc = qNorm.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  function collectHits(b){
    fuzzyCapHit = false;
    if(q2){
      // وضع "كلمتان معاً/AND" — نتائج على مستوى الصفحة عبر نفس الدالة
      // المشتركة المستخدمة في 🔍 البحث العالمي (findTwoWordCooccurrences).
      return (fuzzy ? findFuzzyTwoWordCooccurrences(b, q, q2) : findTwoWordCooccurrences(b, q, q2)).map(h=>Object.assign({isTwoWord:true, q1:q, q2:q2}, h));
    }
    const content = b.content;
    let raw;
    if(fuzzy){
      return fuzzyMatchesForText(content,q,'phrase',true,true).map(h=>({pos:h.pos,len:h.len,snip:content.slice(Math.max(0,h.pos-THEME_SNIP_PAD),h.pos+h.len+THEME_SNIP_PAD),relPos:Math.min(THEME_SNIP_PAD,h.pos),fuzzy:true,score:h.score}));
    }
    if(rootMode){
      raw = findStemMatches(content, qStem, SP_MAX_HITS_PER_BOOK);
    } else {
      // نطابق ضد النسخة المطبَّعة من الكتاب (نفس منطق doSP) بدل content مباشرة،
      // حتى تُعثر عبارة "الشيخ" مثلاً على "الشيخ"/"الشيخة" بصرف النظر عن اختلاف
      // الهمزة أو التاء المربوطة — وتُعاد مواضع/أطوال حقيقية من content الأصلي
      // عبر map[]، لا من النص المطبَّع.
      const {norm, map} = getNormalizedBook(b);
      const re = new RegExp(qNormEsc,'gi');
      let m; raw=[];
      while((m=re.exec(norm))!==null){
        raw.push({pos:map[m.index], len:map[m.index+qNorm.length]-map[m.index]});
        if(raw.length>=SP_MAX_HITS_PER_BOOK) break;
      }
    }
    return raw.map(h=>{
      const start = Math.max(0, h.pos-THEME_SNIP_PAD);
      return {pos:h.pos, len:h.len, snip:content.slice(start, h.pos+h.len+THEME_SNIP_PAD), relPos:h.pos-start};
    });
  }
  const byBook = []; // [{book, hits:[{bookId,pos,len,snip,relPos}], truncated}]
  library.forEach((b)=>{
    const hits = collectHits(b);
    if(!hits.length) return;
    hits.forEach(h=>h.bookId=b.id);
    byBook.push({book:b, hits, truncated: (fuzzy && !q2) ? fuzzyCapHit : (hits.length>=SP_MAX_HITS_PER_BOOK || (fuzzy && fuzzyCapHit))});
  });
  window.__lastThemeSearch = {q:q, q2:q2, fuzzy:fuzzy, rootMode:rootMode, byBook:byBook}; // يقرؤها زر «تصدير النتائج» (reader-ai.js)
  if(!byBook.length){
    res.innerHTML='<div class="empty-panel">'+(q2 ? 'لا صفحة تحوي الكلمتين معاً' : 'لا نتائج لهذا الموضوع'+(rootMode?'<br><span style="font-size:11px">جرّب تعطيل "بحث بمشتقات الكلمة" لبحث حرفي دقيق</span>':''))+'</div>';
    return;
  }
  const frag = document.createDocumentFragment();
  const truncBooks = byBook.filter(x=>x.truncated).map(x=>x.book.title);
  if(truncBooks.length){ const tn=document.createElement('div'); tn.innerHTML=truncNoteHtml(truncBooks, fuzzy); if(tn.firstChild) frag.appendChild(tn.firstChild); }
  byBook.forEach(({book, hits, truncated})=>{
    const groupWrap = document.createElement('div'); groupWrap.className='bm-group';
    const head = document.createElement('button'); head.className='bm-group-head'; head.type='button';
    head.innerHTML = '<span class="bm-group-count">'+hits.length+(truncated?'+':'')+'</span><span class="bm-group-title"><span class="bm-group-arrow">▸</span> '+escapeHtml(book.title)+'</span>';
    const body = document.createElement('div'); body.className='bm-group-body';
    const buildBody = () => {
      body.innerHTML = '';
      hits.slice(0, THEME_SNIPPET_DISPLAY_CAP).forEach(h=>{
        const d=document.createElement('div'); d.className='sr';
        d.innerHTML = (h.isTwoWord ? '<div class="sr-book" style="font-size:10.5px">صفحة '+h.page+'</div>' : '') + renderHitSnippetHtml(h);
        d.onclick=()=>{ jumpToGlobalHit(h, h.isTwoWord?h.anchorWord:q, h.isTwoWord?false:rootMode); closePanel('s2p'); };
        body.appendChild(d);
      });
      if(hits.length > THEME_SNIPPET_DISPLAY_CAP){
        const more=document.createElement('div'); more.style.cssText='padding:3px 10px 8px;font-size:11px;color:var(--text2)';
        more.textContent='+ '+(hits.length-THEME_SNIPPET_DISPLAY_CAP)+' نتيجة أخرى في هذا الكتاب';
        body.appendChild(more);
      }
    };
    head.onclick = () => {
      const open = groupWrap.classList.toggle('open');
      head.querySelector('.bm-group-arrow').textContent = open ? '▾' : '▸';
      if(open) buildBody();
    };
    groupWrap.appendChild(head); groupWrap.appendChild(body);
    frag.appendChild(groupWrap);
  });
  res.appendChild(frag);
  if(byBook.length>=2){
    const hitBooks = byBook.map(x=>x.book.id);
    const cmp=document.createElement('button'); cmp.className='tbtn on';
    cmp.style.cssText='width:100%;margin-top:8px;padding:8px';
    cmp.textContent='⚡ قارن أول مصدرين يذكران هذا الموضوع';
    cmp.onclick=()=>{
      closePanel('s2p'); startSplitWithBooks(indexOfBookId(hitBooks[0]), indexOfBookId(hitBooks[1]));
    };
    res.appendChild(cmp);
  }
  const aiBtn=document.createElement('button'); aiBtn.className='tbtn';
  aiBtn.style.cssText='width:100%;margin-top:8px;padding:8px';
  aiBtn.textContent='🧠 جهّز سؤالاً للذكاء الاصطناعي عن هذا الموضوع';
  aiBtn.onclick=()=>{
    const groups = byBook.map(({book,hits})=>({title:book.title, snippets:hits.map(h=>h.snip)}));
    renderAIQuestionBox('theme-ai-box', q, groups, rootMode?'(وصيغه المشتقة)':'');
  };
  res.appendChild(aiBtn);
  const aiBox=document.createElement('div'); aiBox.id='theme-ai-box';
  res.appendChild(aiBox);
}
/* ===== AI QUESTION BOX (مشتركة بين البحث الموضوعي والبحث العالمي و"ابحث هنا") =====
   تبني مربع سؤال جاهز (نص + نسخ للحافظة) يجمع سياقات مكتشفة عبر مصدر واحد أو
   أكثر، ليُلصق في Claude.ai ويُسأل عن المقصود بالمصطلح في كل موضع والفرق بين
   موضع وآخر. تستقبل شكلاً موحّداً groups=[{title, snippets:[نص خام غير
   مهروب...]}] بصرف النظر عن الآلية الداخلية لكل بحث (حرفي/بالجذر/عبر مكتبة
   أو داخل كتاب واحد). تفرض داخلياً سقف THEME_SNIPPET_DISPLAY_CAP لكل مجموعة
   مهما كان حجم ما مُرِّر إليها، فلا يُغرق المستخدَمون سؤال الذكاء الاصطناعي
   بمئات المقتطفات لكلمة شائعة. نفس آلية "📋 نسخ مقطع التحليل" الموجودة أصلاً
   في لوحة 🧠 التحليل العميق (renderAI) — إذ لا يمكن لملف HTML مستقل الاتصال
   بواجهة Claude API مباشرة بأمان بلا مفتاح API، فالمسار الأسلم والمُختبَر
   فعلاً في هذا القارئ هو تركيب سؤال جاهز ونسخه يدوياً. */
/* دالة نسخ موحّدة يستخدمها كل زر "📋 نسخ" في الملف (سؤال الذكاء الاصطناعي،
   مقطع التحليل، الاقتباس). تُجرّب navigator.clipboard أولاً، ثم تتراجع تلقائياً
   لطريقة document.execCommand('copy') الأقدم عند فشله أو عدم توفره — وهو ما
   يحدث فعلاً حين يُفتح هذا الملف مباشرة من الجهاز (file://) بدل خادم https،
   إذ يمنع بعض المتصفحات إذن الحافظة الحديث في هذه الحالة بصمت (بلا أي خطأ
   ظاهر) فيبدو الزر وكأنه "لا يفعل شيئاً". عند فشل الطريقتين معاً، تُحدَّد نص
   textarea المُعطى (إن وُجد، كصندوق سؤال الذكاء الاصطناعي) ليُنسخ يدوياً
   بـ Ctrl+C مع رسالة صريحة، بدل ترك المستخدمة تظن أن النسخ تم دون أن يتم. */
function copyToClipboard(text, successMsg, ta){
  const tempTa = !ta;
  if(tempTa){
    ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly','');
    ta.style.cssText='position:fixed;top:-9999px;left:-9999px';
    document.body.appendChild(ta);
  }
  function legacyFallback(){
    try{
      ta.focus(); ta.select();
      if(document.execCommand('copy')){ toast(successMsg); if(tempTa) ta.remove(); return; }
    }catch(err){}
    if(tempTa) ta.remove(); else ta.select();
    toast(tempTa ? 'تعذّر النسخ التلقائي — حاول مجدداً' : 'تعذّر النسخ التلقائي — النص محدد أعلاه، اضغط Ctrl+C');
  }
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(()=>{ toast(successMsg); if(tempTa) ta.remove(); }).catch(legacyFallback);
  } else {
    legacyFallback();
  }
}
function renderAIQuestionBox(boxId, q, groups, qualifier){
  const box = document.getElementById(boxId); if(!box) return;
  let prompt = 'أريد فهم المقصود بمصطلح "'+q+'"'+(qualifier?' '+qualifier:'')+' في كل موضع من المواضع التالية'+(groups.length>1?' عبر مصادر مختلفة':'')+', ومقارنة الفرق في المعنى أو الاستخدام بين موضع وآخر:\n\n';
  groups.forEach(({title, snippets})=>{
    if(title){ prompt += '— '+title+':\n'; }
    snippets.slice(0, THEME_SNIPPET_DISPLAY_CAP).forEach((s,i)=>{
      prompt += '  '+(i+1)+') …'+s.replace(/\s+/g,' ').trim()+'…\n';
    });
    if(snippets.length > THEME_SNIPPET_DISPLAY_CAP){ prompt += '  (+ '+(snippets.length-THEME_SNIPPET_DISPLAY_CAP)+' مواضع أخرى لم تُدرَج هنا اختصاراً)\n'; }
    prompt += '\n';
  });
  prompt += 'أرجو: (١) شرح المقصود بالمصطلح في كل موضع تحديداً، (٢) توضيح الفروق بين المواضع المختلفة، (٣) أي ملاحظة على تطور أو تعدد استخدام المصطلح عبر هذه المصادر.';
  box.innerHTML='';
  const ta=document.createElement('textarea'); ta.readOnly=true; ta.value=prompt;
  ta.style.cssText='width:100%;background:var(--bg2);border:1px solid var(--border);color:var(--text);padding:6px 8px;font-size:12px;border-radius:3px;resize:vertical;min-height:140px;outline:none;font-family:sans-serif;margin-top:8px';
  box.appendChild(ta);
  const copyBtn=document.createElement('button'); copyBtn.className='tbtn on';
  copyBtn.style.cssText='width:100%;margin-top:6px;padding:8px';
  copyBtn.textContent='📋 نسخ السؤال لـ Claude.ai';
  copyBtn.onclick=()=>{ copyToClipboard(prompt, '✓ تم النسخ — الصقه في Claude.ai', ta); };
  box.appendChild(copyBtn);
  const note=document.createElement('div'); note.style.cssText='font-size:11px;color:var(--text2);font-family:sans-serif;margin-top:4px';
  note.textContent='يتطلب اتصالاً بالإنترنت لفتح Claude.ai ولصق السؤال هناك';
  box.appendChild(note);
}
function saveTheme(){
  const q=document.getElementById('theme-inp').value.trim(); if(!q) return;
  if(!savedThemes.includes(q)){ savedThemes.push(q); markDirty(); }
  renderSavedThemes(); toast('✓ تم حفظ الموضوع');
}
function renderSavedThemes(){
  const el=document.getElementById('saved-themes'); el.innerHTML='';
  savedThemes.forEach(t=>{
    const c=document.createElement('div'); c.className='chip';
    c.innerHTML=t+' <span class="chip-del">✕</span>';
    c.querySelector('.chip-del').onclick=(e)=>{ e.stopPropagation(); savedThemes=savedThemes.filter(x=>x!==t); markDirty(); renderSavedThemes(); };
    c.onclick=()=>{ document.getElementById('theme-inp').value=t; doThemeSearch(); };
    el.appendChild(c);
  });
}

/* ===== BOOKMARKS ===== */
function toggleBM(){ closeAllPanels(); document.getElementById('bmp').classList.add('show'); renderBM(); }
const HL_COLORS = ['rgba(255,238,0,.65)','rgba(140,255,120,.65)','rgba(77,225,255,.65)','rgba(255,120,120,.65)'];
function addBM(){
  if(cur<0) return;
  const sel = window.getSelection().toString().trim();
  const bm = {bookId:library[cur].id, title:library[cur].title, snip: sel ? sel.slice(0,BM_SNIP_MAX) : '(بداية الصفحة)', ts:Date.now()};
  if(sel){
    bm.color = HL_COLORS[0];
    bm.pid = selPid; // رقم الفقرة الثابت من لحظة التحديد — أدق من موضع النص وحده
    const _meta = computeSelMeta();
    if(_meta && _meta.f1 != null){ ['pid2','f1','f2','s1','s2','n1','n2','ss1','ss2'].forEach(k => { if(_meta[k] != null) bm[k] = _meta[k]; }); }
    pendingHlAbs = _meta ? {ts:bm.ts, a:_meta.a, b:_meta.b} : null;
  } else {
    // بلا تحديد نص: نسجّل نسبة موضع التمرير الحالي داخل الإشارة نفسها،
    // حتى تُعيدك jumpToSnippet لاحقاً لنفس النقطة بدقة مهما تحرّكتَ
    // بعدها في الكتاب — لا تعتمد فقط على متتبّع الموضع العام للكتاب.
    // pid هنا (أول فقرة ظاهرة أعلى الشاشة الآن) نظير resume-position
    // بالضبط — يُفضَّل عند الاستعادة على النسبة الخام (انظر jumpToSnippet).
    bm.ratio = getViewRatio();
    bm.pid = getFirstVisibleParagraphPid();
  }
  bookmarks.push(bm);
  markDirty();
  toast(sel ? '✓ تم تظليل النص وإضافته كإشارة مرجعية' : '✓ تم حفظ موضعك الحالي كإشارة مرجعية');
  if(sel){ hideSelPopup(); applyPersistentHighlights(document.getElementById('bookText'), library[cur]); pendingHlAbs = null; autoOpenBmNote(bm.ts, bm.bookId); }
}
/* ===== تقسيم الفقرة إلى جمل (لتثبيت التظليل برقم الفقرة + رقم الجملة) =====
   الفكرة: كروم يترجم جملة بجملة فيبقى عدد الجمل وترتيبها ثابتاً وإن تغيّرت الصياغة، بخلاف طول النص ومواضع الأحرف.
   القاعدة تعمل على اللاتينية والعربية معاً. لا تُقطع الجملة عند: اختصار شائع (Dr. St. cf. …) أو حرف مفرد (A. B.)
   أو حين يلي النقطةَ حرفٌ صغير أو رقم. إن اختلف عدد الجمل لاحقاً عمّا حُفظ نعود للنسبة داخل الفقرة. */
const SENT_ABBR = new Set(['dr','mr','mrs','ms','st','sts','vs','cf','ca','ed','eds','vol','vols','no','nos','pp','fr','mt','ch','chs','fig','figs','ibid','op','cit','esp','viz','etc','trans','repr','rev','lit','prof','jr','sr','ff','col','cols','fol','fols','sq','sqq','vv','gen','ex','lev','num','deut','ps','prov','isa','jer','ezek','matt','lk','jn','rom','cor','gal','eph','phil','heb','rev','ant','bell','hist','eccl','leg','op']);
function splitSentences(text){
  const out = [], n = text.length;
  let start = 0, m;
  const re = /[.!?؟\u037E…۔]+["'”’»)\]]*(?=\s|$)/g;
  const firstNonSpace = i => { while(i < n && /\s/.test(text.charAt(i))) i++; return i; };
  while((m = re.exec(text)) !== null){
    const endPos = m.index + m[0].length;
    if(m[0].charAt(0) === '.'){
      const wm = /([\p{L}\p{N}]+)$/u.exec(text.slice(Math.max(start, m.index - 14), m.index));
      const w = wm ? wm[1] : '';
      if(w.length === 1 || SENT_ABBR.has(w.toLowerCase())) continue;
      const j = firstNonSpace(endPos);
      if(j < n && (/\p{Ll}/u.test(text.charAt(j)) || /\d/.test(text.charAt(j)))) continue;
    }
    const s0 = firstNonSpace(start);
    if(endPos > s0) out.push([s0, endPos]);
    start = endPos;
  }
  const s0 = firstNonSpace(start);
  let e = n; while(e > s0 && /\s/.test(text.charAt(e - 1))) e--;
  if(e > s0) out.push([s0, e]);
  return out;
}
/* جمل فقرة (نطاقها pr في textContent) بإزاحات textContent، بلا نص شارات أرقام الفقرات. */
function paraSentencesDom(cl, pr){
  const cs = cl.toClean(pr.start), ce = cl.toClean(pr.end);
  return splitSentences(cl.text.slice(cs, ce)).map(x => [cl.toDomStart(cs + x[0]), cl.toDomEnd(cs + x[1])]);
}
/* رقم الجملة (من 0) التي تحوي إزاحة textContent معيّنة داخل فقرة، مع عدد جمل الفقرة. atEnd: الإزاحة نهاية تحديد (حرفها الأخير هو ما قبلها). */
function sentenceIndexAt(sents, off, atEnd){
  if(!sents.length) return null;
  let o = atEnd ? off - 1 : off;
  let k = -1;
  for(let i = 0; i < sents.length; i++){
    if(o < sents[i][1]){ k = i; break; }
  }
  if(k < 0) k = sents.length - 1;
  if(atEnd && o < sents[k][0] && k > 0) k--; // الإزاحة في فراغ قبل الجملة: نهاية التحديد تخصّ التي قبلها
  return {i:k, n:sents.length};
}
/* حقول الموضع المحفوظة مع الإشارة: pid2 (فقرة النهاية)، f1/f2 (نسبة الموضع داخل الفقرة)، s1/s2 (رقم الجملة) وn1/n2 (عدد جمل الفقرة).
   a/b إزاحتا البداية والنهاية في textContent؛ p1/p2 نطاقا فقرتي البداية والنهاية؛ cl = bookTextClean للحاوية. */
function selectionPositionFields(cl, p1, p2, a, b, pid2){
  if(!p1 || !p2 || !(p1.end > p1.start) || !(p2.end > p2.start)) return null;
  const cut = v => Math.max(0, Math.min(1, v));
  const out = { pid2: pid2,
    f1: Math.round(cut((a - p1.start) / (p1.end - p1.start)) * 10000) / 10000,
    f2: Math.round(cut((b - p2.start) / (p2.end - p2.start)) * 10000) / 10000 };
  try{
    const s1 = sentenceIndexAt(paraSentencesDom(cl, p1), a, false);
    const s2 = (p2 === p1 || (p2.start === p1.start && p2.end === p1.end)) ? sentenceIndexAt(paraSentencesDom(cl, p1), b, true) : sentenceIndexAt(paraSentencesDom(cl, p2), b, true);
    if(s1 && s2){
      out.s1 = s1.i; out.n1 = s1.n; out.s2 = s2.i; out.n2 = s2.n;
      // موضع البداية/النهاية كنسبة داخل جملتيهما — يُظلَّل به الجزء المحدَّد فقط لا الجملة كاملة
      const L1 = paraSentencesDom(cl, p1), L2 = (p2 === p1 || (p2.start === p1.start && p2.end === p1.end)) ? L1 : paraSentencesDom(cl, p2);
      const A = L1[s1.i], B = L2[s2.i];
      if(A && B && A[1] > A[0] && B[1] > B[0]){
        out.ss1 = Math.round(cut((a - A[0]) / (A[1] - A[0])) * 10000) / 10000;
        out.ss2 = Math.round(cut((b - B[0]) / (B[1] - B[0])) * 10000) / 10000;
      }
    }
  }catch(_e){}
  return out;
}
/* موضع التحديد الحالي بالأرقام: إزاحتا بدايته ونهايته في textContent (للتظليل الفوري الدقيق)، ثم — مستقلةً عن لغة
   النص المعروض — رقم الفقرة ورقم الجملة ونسبة الموضع داخل الفقرة (انظر selectionPositionFields). تُحفظ في الإشارة
   فيُعاد التظليل لاحقاً حتى لو تغيّر النص (ترجمة كروم تُغيّر الصياغة فلا يتطابق النص المحفوظ حرفياً). */
function computeSelMeta(){
  try{
    const bt = document.getElementById('bookText'), r = selRangeSaved;
    if(!bt || !r || !bt.contains(r.startContainer) || !bt.contains(r.endContainer)) return null;
    const pre = document.createRange(); pre.selectNodeContents(bt);
    pre.setEnd(r.startContainer, r.startOffset); const a = pre.toString().length;
    pre.setEnd(r.endContainer, r.endOffset); const b = pre.toString().length;
    if(!(b > a)) return null;
    const out = {a, b};
    const pid2 = getParagraphIdForNode(bt, r.endContainer);
    if(typeof selPid === 'number' && typeof pid2 === 'number'){
      const f = selectionPositionFields(bookTextClean(bt), getParagraphTextRange(bt, selPid), getParagraphTextRange(bt, pid2), a, b, pid2);
      if(f) Object.assign(out, f);
    }
    return out;
  }catch(_e){ return null; }
}
function highlightSelection(color, forceNote){
  if(cur<0) return;
  // على بعض الأجهزة تُلغي لمسةُ زر التظليل التحديدَ قبل تنفيذها: نعود لنص التحديد المحفوظ ما دامت النافذة ظاهرة
  const _pop = document.getElementById('sel-popup');
  const sel = window.getSelection().toString().trim() || ((_pop && _pop.classList.contains('show')) ? String(selText || '').trim() : '');
  if(!sel){ toast('حدّد نصاً أولاً'); return; }
  const hlTs = Date.now(), hlBook = library[cur].id;
  const hlBm = {bookId:hlBook, title:library[cur].title, snip: sel.slice(0,BM_SNIP_MAX), ts:hlTs, color, pid: selPid};
  const _meta = computeSelMeta();
  if(_meta && _meta.f1 != null){ ['pid2','f1','f2','s1','s2','n1','n2','ss1','ss2'].forEach(k => { if(_meta[k] != null) hlBm[k] = _meta[k]; }); }
  pendingHlAbs = _meta ? {ts:hlTs, a:_meta.a, b:_meta.b} : null;
  bookmarks.push(hlBm);
  markDirty();
  hideSelPopup();
  toast('✓ تم تظليل النص وإضافته كإشارة مرجعية');
  applyPersistentHighlights(document.getElementById('bookText'), library[cur]);
  pendingHlAbs = null;
  autoOpenBmNote(hlTs, hlBook, forceNote);
}
/* يلوّن كل الإشارات المرجعية ذات اللون الخاصة بكتاب معيّن فوق نصه الحالي، عبر
   المشي على عُقد DOM النصية فقط (TreeWalker) وتقسيم ما يتقاطع منها مع نطاق
   إشارة إلى نص+span، بلا لمس أي عناصر أخرى موجودة (فهرس الأقسام أو الصفحات). */
/* إزاحات بدايات فقرات محدَّدة (pid → موضع حرفي ضمن container.textContent) بمرور واحد فقط على
   العُقد — بدل getParagraphTextRange التي تعيد بناء Range فوق النص كله مرتين لكل إشارة وفي كل
   محاولة متأخرة (O(حجم النص × عدد الإشارات)). النتيجة مطابقة تماماً لها. */
function paragraphOffsetsFor(container, wanted){
  const res = new Map();
  if(!container || !wanted.size) return res;
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let pos = 0, node, left = wanted.size;
  while((node = walker.nextNode())){
    if(node.nodeType === 3){ pos += node.nodeValue.length; continue; }
    const id = node.id;
    if(id && id.length > 4 && id.charCodeAt(0) === 112 && id.startsWith('para')){
      const k = parseInt(id.slice(4), 10);
      if(wanted.has(k) && !res.has(k)){ res.set(k, pos); if(--left === 0) break; }
    }
  }
  return res;
}
/* أقصى طول نصّ يُحفظ مع كل تظليل/إشارة: نحو 4 صفحات تقديرية (الصفحة ≈ 1800 حرف). كان 1000 فيُقصّ التحديد الكبير. */
const BM_SNIP_MAX = 8000;
/* يجد مقطعاً محفوظاً داخل نص الكتاب المعروض مع تجاهل شارات أرقام الفقرات (.para-num) وتسامح في المسافات والأسطر.
   سبب وجوده: textContent يحوي أرقام الشارات بين الفقرات بينما نص التحديد المحفوظ (selection.toString) لا يحويها،
   فكان indexOf الحرفي يفشل لكل تحديد يعبر حدود فقرة، فيختفي التظليل عند النقر خارجاً. يعيد إزاحات textContent. */
function findSnipLoose(container, snip){
  const q = String(snip || '').replace(/…$/, '').trim();
  if(!container || !q) return null;
  const cl = bookTextClean(container);
  const src = q.split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*');
  let m;
  try{ m = new RegExp(src).exec(cl.text); }catch(_e){ return null; }
  if(!m || !m[0].length) return null;
  return { start: cl.toDomStart(m.index), end: cl.toDomEnd(m.index + m[0].length) };
}
/* تنظيف التظليلات المكرّرة: إشارات (تظليلات) لكتاب واحد على المقطع نفسه تماماً — الكتاب والفقرة ونص التحديد (ونسبة الموضع
   إن وُجدت في الاثنتين) — تُبقي الأحدث وتحذف الأقدم. لا يُحذف أبداً ما عليه ملاحظة. مرة واحدة لكل كتاب في كل جلسة. */
const _dedupedBooks = new Set();
function dedupeBookmarks(bookId){
  const marks = bookmarks.filter(b => b.bookId === bookId && b.color && b.snip && b.snip !== '(بداية الصفحة)' && typeof b.pid === 'number');
  if(marks.length < 2) return 0;
  const groups = new Map();
  marks.forEach(b => {
    const k = b.pid + '|' + (typeof b.pid2 === 'number' ? b.pid2 : b.pid) + '|' + b.snip.trim();
    if(!groups.has(k)) groups.set(k, []);
    groups.get(k).push(b);
  });
  const drop = new Set();
  groups.forEach(g => {
    if(g.length < 2) return;
    g.sort((x, y) => y.ts - x.ts); // الأحدث أولاً
    g.forEach((b, i) => {
      if(i === 0 || b.note) return;
      const newer = g.slice(0, i).some(n => !(typeof n.f1 === 'number' && typeof b.f1 === 'number' && (n.f1 !== b.f1 || n.f2 !== b.f2)));
      if(newer) drop.add(b);
    });
  });
  if(!drop.size) return 0;
  for(let i = bookmarks.length - 1; i >= 0; i--) if(drop.has(bookmarks[i])) bookmarks.splice(i, 1);
  markDirty();
  try{ renderBM(); }catch(_e){}
  return drop.size;
}
function applyPersistentHighlights(container, book){
  if(!container || !book) return;
  if(!_dedupedBooks.has(book.id) && bookmarks.some(b => b.bookId === book.id)){
    _dedupedBooks.add(book.id);
    try{ const n = dedupeBookmarks(book.id); if(n) toast('✓ حُذف ' + n + ' تظليل مكرّر (بلا ملاحظة)'); }catch(_e){}
  }
  const marks = bookmarks.filter(b => b.bookId===book.id && b.color && b.snip && b.snip!=='(بداية الصفحة)');
  if(!marks.length) return;
  // نتذكّر — على عنصر الحاوي نفسه — أي إشارات سبق تطبيقها بنجاح فعلاً، حتى
  // لا نُعيد تغليف نفس المقطع داخل نفسه مع كل محاولة متكررة من
  // watchForLateContentRewrite (قد تُستدعى هذه الدالة أكثر من 20 مرة لنفس
  // الكتاب أثناء انتظار استقرار ترجمة كروم).
  // «مُطبَّق» = يوجد فعلاً في النص وسمٌ data-ts له الآن (لا علَم محفوظ قد يبقى بعد أن تُبدَّل عقد النص فيضيع التظليل)
  const _have = new Set();
  container.querySelectorAll('.persist-hl[data-ts]').forEach(s => _have.add(s.getAttribute('data-ts')));
  const pending = marks.filter(m => !_have.has(String(m.ts)) && chunkAcceptsMark(m));
  if(!pending.length) return;
  const full = container.textContent;
  const ranges = [];
  const _wantedPids = new Set();
  pending.forEach(m=>{ if(typeof m.pid === 'number'){ _wantedPids.add(m.pid); _wantedPids.add(m.pid+1); if(typeof m.pid2 === 'number'){ _wantedPids.add(m.pid2); _wantedPids.add(m.pid2+1); } } });
  const _paraOffs = paragraphOffsetsFor(container, _wantedPids);
  let _cl = null; const getCl = () => _cl || (_cl = bookTextClean(container));
  let _backfilled = false;
  const _paraRange = pid => _paraOffs.has(pid) ? { start:_paraOffs.get(pid), end:(_paraOffs.has(pid+1) ? _paraOffs.get(pid+1) : full.length) } : null;
  pending.forEach(m=>{
    const q = m.snip.replace(/…$/,'').trim();
    if(!q) return;
    // نفضّل البحث ضمن نطاق فقرة الإشارة (m.pid) تحديداً — أضيق وأدق من
    // الكتاب كله، ويتجنّب الالتباس لو تكرر نفس المقطع في فقرة أخرى؛ نتراجع
    // للبحث القديم (كامل full) حين لا يوجد pid (بيانات قديمة) أو تعذّر
    // العثور على نطاق الفقرة أو لم يُعثر على q ضمنه تحديداً.
    let idx = -1, endIdx = -1, approx = false;
    const _nz = s => String(s).replace(/\s+/g, '');
    if(pendingHlAbs && pendingHlAbs.ts === m.ts && pendingHlAbs.b > pendingHlAbs.a && pendingHlAbs.b <= full.length
       && _nz(full.slice(pendingHlAbs.a, pendingHlAbs.b)).indexOf(_nz(q)) === 0){
      idx = pendingHlAbs.a; endIdx = pendingHlAbs.b; // تحديد لتوّه: نطاقه الفعلي معروف بدقة — لا بحث نصي
    }
    if(idx < 0 && typeof m.pid === 'number'){
      const pr = _paraRange(m.pid);
      if(pr){
        const localIdx = full.slice(pr.start, pr.end).indexOf(q);
        if(localIdx >= 0) idx = pr.start + localIdx;
      }
    }
    if(idx < 0) idx = full.indexOf(q);
    if(endIdx < 0) endIdx = idx + q.length;
    if(idx < 0){ const lo = findSnipLoose(container, q); if(lo){ idx = lo.start; endIdx = lo.end; } } // تحديد عبر فقرات / مسافات مختلفة
    if(idx < 0 && typeof m.pid === 'number'){
      // لم يتطابق النص المحفوظ مع النص المعروض (شائع مع ترجمة كروم): نبقي التظليل بدل إسقاطه —
      // بنسبة موضعه داخل الفقرة (f1/f2) مضبوطة على حدود الكلمات، أو بالفقرة كاملة للإشارات القديمة بلا نسب.
      const p1 = _paraRange(m.pid), p2 = (typeof m.pid2 === 'number') ? _paraRange(m.pid2) : p1;
      if(p1 && p2){
        let s = p1.start, e = p2.end, bySent = false;
        // 1) رقم الفقرة + رقم الجملة: يُعتمد إن بقي عدد جمل الفقرتين كما حُفظ
        if(typeof m.s1 === 'number' && typeof m.s2 === 'number' && typeof m.n1 === 'number' && typeof m.n2 === 'number'){
          try{
            const L1 = paraSentencesDom(getCl(), p1), L2 = (p2 === p1) ? L1 : paraSentencesDom(getCl(), p2);
            if(L1.length === m.n1 && L2.length === m.n2 && m.s1 < L1.length && m.s2 < L2.length && L2[m.s2][1] > L1[m.s1][0]){
              s = L1[m.s1][0]; e = L2[m.s2][1]; bySent = true;
              if(typeof m.ss1 === 'number' && typeof m.ss2 === 'number'){
                // الجزء المحدَّد داخل الجملة فقط، مضبوطاً على حدود الكلمات
                const s0 = s, e0 = e;
                s = L1[m.s1][0] + Math.round(m.ss1 * (L1[m.s1][1] - L1[m.s1][0]));
                e = L2[m.s2][0] + Math.round(m.ss2 * (L2[m.s2][1] - L2[m.s2][0]));
                while(s > s0 && !/\s/.test(full.charAt(s - 1))) s--;
                while(e < e0 && e < full.length && !/\s/.test(full.charAt(e))) e++;
                if(!(e > s)){ s = s0; e = e0; }
              }
            }
          }catch(_e){}
        }
        // 2) نسبة الموضع داخل الفقرة، مضبوطة على حدود الكلمات
        if(!bySent && typeof m.f1 === 'number' && typeof m.f2 === 'number'){
          s = p1.start + Math.round(m.f1 * (p1.end - p1.start));
          e = p2.start + Math.round(m.f2 * (p2.end - p2.start));
          while(s > p1.start && !/\s/.test(full.charAt(s - 1))) s--;
          while(e < p2.end && e < full.length && !/\s/.test(full.charAt(e))) e++;
        }
        // 3) وإلا الفقرة كاملة (إشارات قديمة بلا موضع محفوظ)
        if(e > s){ idx = s; endIdx = e; approx = true; }
      }
    }
    if(idx>=0){
      ranges.push({start:idx, end:endIdx, color:m.color, ts:m.ts, approx});
      // إشارة قديمة بلا موضع محفوظ وقد وُجد نصها فعلاً داخل فقرة واحدة: نحفظ موضعها (فقرة+جملة+نسبة) كي لا تضيع لاحقاً
      if(m.s1 === undefined && m.f1 === undefined && typeof m.pid === 'number' && !(pendingHlAbs && pendingHlAbs.ts === m.ts)){
        const q1 = _paraRange(m.pid);
        if(q1 && idx >= q1.start && endIdx <= q1.end){
          try{
            const f = selectionPositionFields(getCl(), q1, q1, idx, endIdx, m.pid);
            if(f){ Object.assign(m, f); _backfilled = true; }
          }catch(_e){}
        }
      }
    }
  });
  if(_backfilled) markDirty();
  if(!ranges.length) return;
  ranges.sort((a,b)=>a.start-b.start);
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const nodes = []; let tn;
  while(tn = walker.nextNode()) nodes.push(tn);
  let pos = 0;
  nodes.forEach(node=>{
    const nodeStart = pos, nodeEnd = pos + node.nodeValue.length;
    pos = nodeEnd;
    if(node.parentElement && node.parentElement.closest('.para-num')) return; // لا نُظلّل أرقام الشارات نفسها
    const hit = ranges.filter(r => r.start < nodeEnd && r.end > nodeStart);
    if(!hit.length) return;
    // تقسيم العقدة إلى مقاطع بحسب حدود كل التظليلات: كل مقطع يُكتب مرة واحدة فقط ويُلوَّن بلون أحدث إشارة تغطيه.
    // (كانت الحلقة السابقة تكتب نص كل تظليل على حدة، فإذا تداخل تظليلان تكرّر النص المتداخل في الصفحة.)
    const cuts = new Set([nodeStart, nodeEnd]);
    hit.forEach(r => { cuts.add(Math.max(r.start, nodeStart)); cuts.add(Math.min(r.end, nodeEnd)); });
    const pts = Array.from(cuts).sort((a,b)=>a-b);
    const segs = [];
    for(let i = 0; i + 1 < pts.length; i++){
      const p = pts[i], q = pts[i+1];
      if(q <= p) continue;
      let top = null;
      hit.forEach(r => { if(r.start <= p && r.end >= q && (!top || r.ts >= top.ts)) top = r; });
      const last = segs[segs.length - 1];
      if(last && last.r === top && last.e === p) last.e = q; else segs.push({s:p, e:q, r:top});
    }
    const lastSegOf = new Map();
    segs.forEach((g, i) => { if(g.r) lastSegOf.set(g.r, i); });
    const frag = document.createDocumentFragment();
    segs.forEach((g, i) => {
      const txt = node.nodeValue.slice(g.s - nodeStart, g.e - nodeStart);
      if(!g.r){ frag.appendChild(document.createTextNode(txt)); return; }
      const span = document.createElement('span');
      span.className = 'persist-hl' + (g.r.approx ? ' persist-hl-approx' : '');
      if(g.r.approx) span.title = 'تظليل تقريبي (الموضع محسوب لا مطابق حرفياً)';
      span.setAttribute('data-ts', String(g.r.ts));
      span.style.background = g.r.color;
      span.textContent = txt;
      frag.appendChild(span);
      // مربع الملاحظة بعد آخر جزء ظاهر من هذا التظليل، وفقط إن انتهى التظليل داخل هذه العقدة
      if(g.r.end <= nodeEnd && lastSegOf.get(g.r) === i) frag.appendChild(makeBmNoteChip(g.r.ts, book.id));
    });
    node.parentNode.replaceChild(frag, node);
  });
}
/* بعد انتهاء ترجمة كروم: أعد تطبيق أي تظليل ناقص. آمنة وتكرارها بلا أثر — لا تمسّ إلا تظليلاً لا وسمَ له في النص. */
(function(){
  let timers = [];
  function reapply(){
    try{ if(cur >= 0 && library[cur]) applyPersistentHighlights(document.getElementById('bookText'), library[cur]); }catch(_e){}
  }
  try{
    new MutationObserver(function(){
      if(!isChromeTranslated()) return;
      timers.forEach(clearTimeout);
      timers = [1200, 4000, 9000].map(ms => setTimeout(reapply, ms));
    }).observe(document.documentElement, {attributes:true, attributeFilter:['class']});
  }catch(_e){}
})();
/* ينتقل لمقتطف نصي محفوظ (من إشارة مرجعية أو ملاحظة) داخل كتاب،
   ويلوّنه إن وُجد، أو يفتح بداية الكتاب فقط إن كان المقتطف عاماً
   (مثل "(بداية الصفحة)") أو تعذّر إيجاده حرفياً في النص. إن كان
   الكتاب المرجعي قد حُذف، showBookById تعرض تنبيهاً بدل الانهيار. */
function jumpToSnippet(bookId, snip, ratio, pid){
  const i = indexOfBookId(bookId);
  if(i<0){ toast('✕ هذا المصدر لم يعد موجوداً — ربما تم حذفه'); return; }
  showBook(i);
  if(!snip || snip==='(بداية الصفحة)'){
    // إشارة بلا نص محدَّد: نفضّل معرّف الفقرة الثابت (pid) — أدق وأثبت من
    // النسبة الخام، ولا يتأثر بتغيّر طول النص المعروض (كترجمة كروم) — بنفس
    // فلسفة activeMode='pid' في نظام موضعك بالكتاب أعلاه؛ النسبة تبقى معه
    // احتياطاً إن تعذّر العثور على عنصر الفقرة (pendingNavTarget من نوع 'para').
    pendingNavTarget = (typeof pid === 'number')
      ? {type:'para', pid, ratio: (typeof ratio==='number'?ratio:undefined)}
      : (typeof ratio === 'number' && ratio > 0.01) ? {type:'ratio', ratio} : null;
    if(pendingNavTarget) requestAnimationFrame(applyPendingNavTarget);
    return;
  }
  pendingNavTarget = {type:'snippet', snip: snip.replace(/…$/,'').trim(), pid: (typeof pid==='number'?pid:undefined)};
  requestAnimationFrame(applyPendingNavTarget);
}
/* تعرض الإشارات المرجعية مجمّعة حسب الكتاب بدل قائمة مسطّحة واحدة —
   ضرورية مع الاستخدام الكثيف حيث قد تصل الإشارات لمئات عبر عشرات
   الكتب. عنوان كل كتاب رأس قابل للطي/البسط (accordion): ضغطة تفتح
   قائمة إشاراته فقط، وضغطة أخرى تُغلقها. ترتيب المجموعات يتبع ترتيب
   الكتب في المكتبة نفسها (مع وضع أي كتاب مرجعي حُذف من المكتبة لاحقاً
   في آخر القائمة بدل إخفاء إشاراته). bmOpenGroups تُبقي حالة الفتح/الطي
   محفوظة عبر إعادات renderBM المتكررة (كحذف إشارة من داخل مجموعة). */
/* رقم الفقرة (أو المدى «70–72») بجوار كل إشارة في لوحة مرجعياتي */
function bmParaLabel(b){
  if(typeof b.pid !== 'number') return '';
  const r = (typeof b.pid2 === 'number' && b.pid2 !== b.pid) ? (Math.min(b.pid,b.pid2)+'–'+Math.max(b.pid,b.pid2)) : String(b.pid);
  return '<span class="bm-para" translate="no" title="رقم الفقرة">ف'+r+'</span>';
}
function renderBM(){
  const el=document.getElementById('bm-list'); el.innerHTML='';
  // رقم كل إشارة = رقمها في «تصدير مرتب» (reader-numbers.js)؛ يُحسب من بيانات كل القراء مع بيانات هذا القارئ الحيّة
  let bmNums=null; try{ if(window.ReaderNumbers) bmNums=ReaderNumbers.forReader(LOCAL_STORAGE_KEY,{bookmarks:bookmarks,notes:(typeof notes!=='undefined'?notes:[])}); }catch(_e){ bmNums=null; }
  if(!bookmarks.length){ el.innerHTML='<div class="empty-panel">لا إشارات بعد</div>'; return; }
  const byBook = new Map();
  bookmarks.forEach(b=>{ if(!byBook.has(b.bookId)) byBook.set(b.bookId, []); byBook.get(b.bookId).push(b); });
  const order = library.map(bk=>bk.id).filter(id=>byBook.has(id));
  byBook.forEach((_,bid)=>{ if(!order.includes(bid)) order.push(bid); });
  order.forEach(bid=>{
    const group = byBook.get(bid);
    const groupWrap = document.createElement('div'); groupWrap.className='bm-group';
    const head = document.createElement('button'); head.className='bm-group-head'; head.type='button';
    head.innerHTML = '<span class="bm-group-count">'+group.length+'</span><span class="bm-group-title"><span class="bm-group-arrow">▸</span> '+escapeHtml(group[0].title)+'</span>';
    const body = document.createElement('div'); body.className='bm-group-body';
    const buildBody = () => {
      body.innerHTML = '';
      group.forEach(b=>{
        const d=document.createElement('div'); d.className='bmi';
        const dot = b.color ? '<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:'+b.color.replace(',.4)',',1)')+';margin-left:5px;vertical-align:middle"></span>' : '';
        const preview = b.snip.length>80 ? b.snip.slice(0,80)+'…' : b.snip;
        d.innerHTML='<button class="del-btn" onclick="delBM('+b.ts+',event)">✕</button><button class="bmi-note-btn" type="button" title="ملاحظة على الإشارة">'+(b.note?'📝':'✎')+'</button><div class="bmi-s">'+bmParaLabel(b)+(bmNums?'<span class="bm-no" title="رقمه في «تصدير مرتب»">'+bmNums.numOf(false,b.bookId,b.ts)+'</span>':'')+dot+escapeHtml(preview)+'</div>'+(b.note?'<div class="bmi-note">'+escapeHtml(b.note)+'</div>':'');
        d.querySelector('.bmi-note-btn').onclick=(ev)=>{ ev.stopPropagation(); openBmNote(b.ts, b.bookId); };
        d.onclick=(e)=>{ if(e.target.closest('.del-btn, .bmi-note-btn'))return; jumpToSnippet(b.bookId, b.snip, b.ratio, b.pid); closePanel('bmp'); };
        body.appendChild(d);
      });
    };
    if(bmOpenGroups.has(bid)){ groupWrap.classList.add('open'); head.querySelector('.bm-group-arrow').textContent='▾'; buildBody(); }
    head.onclick = () => {
      const open = groupWrap.classList.toggle('open');
      head.querySelector('.bm-group-arrow').textContent = open ? '▾' : '▸';
      if(open){ bmOpenGroups.add(bid); buildBody(); } else { bmOpenGroups.delete(bid); }
    };
    groupWrap.appendChild(head); groupWrap.appendChild(body);
    el.appendChild(groupWrap);
  });
}
function delBM(ts,e){ e.stopPropagation(); const idx=bookmarks.findIndex(b=>b.ts===ts); if(idx>=0) bookmarks.splice(idx,1); markDirty(); renderBM(); }

/* ===== ملاحظة على كل إشارة مرجعية =====
   كل تظليل (إشارة مرجعية لها لون) يحمل مربعاً صغيراً .bm-note-chip بجواره في النص: فارغاً (✎ باهتاً) حتى
   تكتب له ملاحظة، ثم 📝 مُلوَّناً بعد الحفظ. الضغط عليه يفتح مربع الكتابة؛ «حفظ» يخزّن النص داخل الإشارة نفسها
   (bm.note، و bm.nts = وقت آخر تعديل — يعتمد عليه cloud-sync.js لحسم التعارض بين الأجهزة).
   المربع الصغير زرّ بلا أي نص حقيقي داخله (الرمز يُرسَم بـ ::before) كي لا يدخل في textContent فتنزاح
   مواضع التظليل والبحث وأرقام الفقرات المحسوبة منه. الإشارات بلا نص محدَّد (موضع فقط) لا تظهر في النص،
   فتُكتب ملاحظتها من زر ✎ في لوحة الإشارات. */
let bmNoteEditing = null;
function findBMByTs(ts, bookId){ return bookmarks.find(b => b.ts === ts && (bookId == null || b.bookId === bookId)) || null; }
function bmNoteTitle(b){ return b && b.note ? ('ملاحظتك: ' + b.note) : 'أضف ملاحظة على هذه الإشارة'; }
function makeBmNoteChip(ts, bookId){
  const b = findBMByTs(ts, bookId);
  const c = document.createElement('button');
  c.type = 'button';
  c.className = 'bm-note-chip' + (b && b.note ? ' has' : '');
  c.setAttribute('data-ts', String(ts));
  c.setAttribute('data-bid', String(bookId));
  c.setAttribute('translate', 'no');
  c.setAttribute('contenteditable', 'false');
  c.title = bmNoteTitle(b);
  return c;
}
function refreshBmNoteChips(){
  document.querySelectorAll('.bm-note-chip').forEach(c => {
    const b = findBMByTs(Number(c.getAttribute('data-ts')), c.getAttribute('data-bid'));
    if(!b){ c.remove(); return; }
    c.classList.toggle('has', !!b.note);
    c.title = bmNoteTitle(b);
  });
}
/* فتح مربع الملاحظة تلقائياً بعد كل تظليل جديد (يُحفظ الخيار في localStorage؛ الافتراضي: مفعّل).
   الإلغاء/Esc يُبقي التظليل كما هو بلا ملاحظة. */
const AUTO_NOTE_KEY = 'readers_autonote_v1';
function autoNoteOn(){ try{ return localStorage.getItem(AUTO_NOTE_KEY) !== '0'; }catch(_e){ return true; } }
function setAutoNote(on){ try{ localStorage.setItem(AUTO_NOTE_KEY, on ? '1' : '0'); }catch(_e){} }
function autoOpenBmNote(ts, bookId, force){
  if(!force && !autoNoteOn()) return;
  setTimeout(() => { try{ openBmNote(ts, bookId); }catch(_e){} }, 60);
}
function ensureAutoNoteToggle(){
  if(document.getElementById('bmnote-auto')) return;
  const btns = document.getElementById('bmnote-btns'); if(!btns || !btns.parentNode) return;
  const lab = document.createElement('label');
  lab.id = 'bmnote-auto';
  lab.style.cssText = 'display:flex;align-items:center;gap:8px;margin:8px 0;font:13px sans-serif;color:var(--text2);cursor:pointer';
  const cb = document.createElement('input');
  cb.type = 'checkbox'; cb.style.cssText = 'width:20px;height:20px';
  cb.checked = autoNoteOn();
  cb.addEventListener('change', () => setAutoNote(cb.checked));
  lab.appendChild(cb);
  lab.appendChild(document.createTextNode('افتح هذا المربع تلقائياً بعد كل تظليل'));
  btns.parentNode.insertBefore(lab, btns);
}
function openBmNote(ts, bookId){
  const b = findBMByTs(ts, bookId); if(!b) return;
  bmNoteEditing = { ts: b.ts, bookId: b.bookId };
  hideSelPopup();
  ensureAutoNoteToggle();
  { const cb = document.querySelector('#bmnote-auto input'); if(cb) cb.checked = autoNoteOn(); }
  ensureHlDeleteBtn(b);
  const hasText = b.snip && b.snip !== '(بداية الصفحة)';
  document.getElementById('bmnote-ctx').textContent = hasText ? (b.snip.length > 160 ? b.snip.slice(0, 160) + '…' : b.snip) : '(إشارة بلا نص محدَّد — موضع في الكتاب)';
  const inp = document.getElementById('bmnote-inp');
  inp.value = b.note || '';
  document.getElementById('bmnote-del').style.display = b.note ? '' : 'none';
  document.getElementById('bmnote-ov').classList.add('show');
  setTimeout(() => { try{ inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }catch(_e){} }, 50);
}
function closeBmNote(){
  bmNoteEditing = null;
  const ov = document.getElementById('bmnote-ov'); if(ov) ov.classList.remove('show');
}
function saveBmNote(){
  if(!bmNoteEditing) return;
  const b = findBMByTs(bmNoteEditing.ts, bmNoteEditing.bookId);
  const txt = document.getElementById('bmnote-inp').value.trim();
  if(b && txt !== (b.note || '')){
    if(txt) b.note = txt; else delete b.note;
    b.nts = Date.now();
    markDirty();
    refreshBmNoteChips();
    renderBM();
    toast(txt ? '✓ تم حفظ الملاحظة بجوار الإشارة' : '✓ حُذفت ملاحظة الإشارة');
  }
  closeBmNote();
}
function deleteBmNote(){ document.getElementById('bmnote-inp').value = ''; saveBmNote(); }
/* زر «حذف التظليل والملاحظة»: يُنشأ من هنا (الكود مشترك) فلا يلزم تعديل مربع الملاحظة في كل قارئ.
   يحذف الإشارة نفسها (بملاحظتها) من القائمة ويزيل تظليلها ومربعها من النص فوراً. يسأل تأكيداً قبل الحذف. */
function ensureHlDeleteBtn(b){
  let btn = document.getElementById('bmnote-delhl');
  if(!btn){
    const btns = document.getElementById('bmnote-btns'); if(!btns) return;
    btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'bmnote-delhl'; btn.className = 'tbtn';
    btn.style.cssText = 'border-color:#e57373;color:#e57373';
    btn.addEventListener('click', deleteBmHighlight);
    const after = document.getElementById('bmnote-del');
    if(after && after.parentNode === btns) btns.insertBefore(btn, after.nextSibling); else btns.appendChild(btn);
  }
  btn.textContent = (b && b.color) ? '🗑 حذف التظليل والملاحظة' : '🗑 حذف الإشارة';
}
function deleteBmHighlight(){
  if(!bmNoteEditing) return;
  const ts = bmNoteEditing.ts, bookId = bmNoteEditing.bookId;
  const b = findBMByTs(ts, bookId);
  if(!b){ closeBmNote(); return; }
  const what = b.color ? (b.note ? 'التظليل والملاحظة معاً' : 'هذا التظليل') : 'هذه الإشارة';
  if(!confirm('حذف ' + what + '؟ لا يمكن التراجع.')) return;
  const i = bookmarks.indexOf(b); if(i >= 0) bookmarks.splice(i, 1);
  markDirty();
  closeBmNote();
  const bt = document.getElementById('bookText');
  if(bt){
    bt.querySelectorAll('.persist-hl[data-ts="' + ts + '"]').forEach(sp => {
      const par = sp.parentNode; if(!par) return;
      while(sp.firstChild) par.insertBefore(sp.firstChild, sp); // نُبقي أي تظليل متداخل داخله
      par.removeChild(sp);
    });
    bt.querySelectorAll('.bm-note-chip[data-ts="' + ts + '"]').forEach(c => c.remove());
    try{ if(cur >= 0 && library[cur]) applyPersistentHighlights(bt, library[cur]); }catch(_e){} // يُظهر ما كان محجوباً تحته
  }
  renderBM();
  toast('✓ تم الحذف');
}
document.addEventListener('click', function(e){
  const c = e.target && e.target.closest ? e.target.closest('.bm-note-chip') : null;
  if(!c) return;
  e.preventDefault(); e.stopPropagation();
  openBmNote(Number(c.getAttribute('data-ts')), c.getAttribute('data-bid'));
}, true);
document.addEventListener('keydown', function(e){
  const ov = document.getElementById('bmnote-ov');
  if(!ov || !ov.classList.contains('show')) return;
  if(e.key === 'Escape'){ e.preventDefault(); closeBmNote(); }
  else if(e.key === 'Enter' && (e.ctrlKey || e.metaKey)){ e.preventDefault(); saveBmNote(); }
});


/* ===== STATS ===== */
function openStats(){ closeAllPanels(); document.getElementById('stp').classList.add('show'); renderStats(); }
function renderStats(){
  const el=document.getElementById('st-body'); el.innerHTML='';
  if(cur<0){ el.innerHTML='<div class="empty-panel">افتح مصدراً أولاً</div>'; return; }
  const text=library[cur].content;
  const words=text.toLowerCase().split(/\W+/).filter(w=>w.length>2);
  const stopWords=new Set(['the','and','was','for','that','with','his','had','but','not','who','they','were','from','all','are','this','have','has','him','her','their','which','when','also','into','upon','them','been','then','what','out','one','its','any','our','did','she','said','now','shall','came','went','made','come','those','there','will','would','could','should','than','more','after','before','being','some','such','even','very','most','these','your','about','over','through','while']);
  const freq={};
  words.forEach(w=>{if(!stopWords.has(w)&&w.length>3)freq[w]=(freq[w]||0)+1;});
  const topWords=Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0,20);
  const maxFreq=topWords[0]?topWords[0][1]:1;
  el.innerHTML='<div style="font-size:13px;color:var(--gold);font-family:sans-serif;margin-bottom:12px;font-weight:bold">'+library[cur].title+'</div>';
  const grid=document.createElement('div'); grid.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px';
  [{label:'الأحرف',val:text.length.toLocaleString()},{label:'الكلمات',val:words.length.toLocaleString()},{label:'الفقرات',val:text.split(/\n\n+/).length.toLocaleString()},{label:'كلمات مختلفة',val:new Set(words).size.toLocaleString()}].forEach(s=>{
    const b=document.createElement('div'); b.className='stat-box';
    b.innerHTML='<div class="stat-num">'+s.val+'</div><div class="stat-label">'+s.label+'</div>';
    grid.appendChild(b);
  });
  el.appendChild(grid);
  const fb=document.createElement('div'); fb.className='stat-box';
  fb.innerHTML='<h4>الكلمات الأكثر تكراراً</h4>';
  topWords.forEach(([w,c])=>{
    const item=document.createElement('div'); item.className='freq-item';
    item.innerHTML='<div class="freq-word">'+w+'</div><div class="freq-bar-wrap"><div class="freq-bar" style="width:'+Math.round(c/maxFreq*100)+'%"></div></div><div class="freq-count">'+c+'</div>';
    fb.appendChild(item);
  });
  el.appendChild(fb);
}

/* ===== EXPORT CURRENT TEXT ===== */
function exportCurrentBook(){
  if(cur<0){ toast('لا يوجد مصدر مفتوح'); return; }
  const blob=new Blob([library[cur].title+'\n\n'+library[cur].content],{type:'text/plain;charset=utf-8'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob);
  a.download=library[cur].title.replace(/[^a-z\u0600-\u06FF\s]/gi,'_').trim()+'.txt';
  a.click(); toast('✓ تم تصدير النص');
}

/* ===== AI ANALYSIS ===== */
function openAI(){ closeAllPanels(); document.getElementById('aip').classList.add('show'); renderAI(null); }
function analyzeSelection(){ if(!selText) return; hideSelPopup(); closeAllPanels(); document.getElementById('aip').classList.add('show'); renderAI(selText); }
function renderAI(selectedText){
  const el=document.getElementById('ai-body'); el.innerHTML='';
  if(cur<0 && !selectedText){ el.innerHTML='<div class="empty-panel">لا يوجد مصدر مفتوح</div>'; return; }
  const text=selectedText||(cur>=0?library[cur].content.slice(0,3000):'');
  const bTitle=cur>=0?library[cur].title:'';
  const entityRe=/\b([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]+)*)\b/g;
  const entityCounts={};
  const fullText=cur>=0?library[cur].content:'';
  let m; while((m=entityRe.exec(fullText))!==null){
    const e=m[1];
    if(!['The','And','But','Now','When','Then','After','Before','Upon','With','From','This','That','They','For','His','Her','Its','Our','Their','Was','Were'].includes(e))
    entityCounts[e]=(entityCounts[e]||0)+1;
  }
  const topEntities=Object.entries(entityCounts).sort((a,b)=>b[1]-a[1]).slice(0,12);
  if(selectedText){ const snip=document.createElement('div'); snip.className='ai-snippet'; snip.textContent='"'+selectedText.slice(0,200)+'…"'; el.appendChild(snip); }
  if(bTitle){ const h=document.createElement('div'); h.style.cssText='font-size:13px;color:var(--gold);font-family:sans-serif;margin-bottom:12px;font-weight:bold'; h.textContent=bTitle; el.appendChild(h); }
  if(topEntities.length){
    const sec=document.createElement('div'); sec.className='ai-section';
    sec.innerHTML='<h4>الأعلام والكيانات الرئيسية</h4><div id="ent-tags"></div>';
    el.appendChild(sec);
    topEntities.forEach(([e,c])=>{ const t=document.createElement('span'); t.className='ai-tag'; t.textContent=e+' ×'+c; sec.querySelector('#ent-tags').appendChild(t); });
  }
  const aiSec=document.createElement('div'); aiSec.className='ai-section';
  aiSec.innerHTML='<h4>تحليل متقدم بالذكاء الاصطناعي</h4>';
  const btn=document.createElement('button'); btn.className='tbtn ai-btn';
  btn.style.cssText='width:100%;padding:10px;font-size:13px;margin-bottom:6px';
  btn.textContent='📋 نسخ مقطع التحليل لـ Claude.ai';
  btn.onclick=()=>{
    const prompt='أريد تحليلاً عميقاً للمقطع التالي من "'+bTitle+'":\n\n'+text.slice(0,2000)+'\n\nأرجو:\n1. ملخص المحتوى الرئيسي\n2. الأفكار والمفاهيم الجوهرية\n3. الشخصيات والأماكن والأحداث المذكورة\n4. السياق التاريخي والفكري\n5. أي ملاحظات نقدية أو تحليلية';
    copyToClipboard(prompt, '✓ تم النسخ — الصقه في Claude.ai');
  };
  const note=document.createElement('div'); note.style.cssText='font-size:11px;color:var(--text2);font-family:sans-serif';
  note.textContent='يتطلب اتصالاً بالإنترنت';
  aiSec.appendChild(btn); aiSec.appendChild(note); el.appendChild(aiSec);
}

/* ===== ENTITY INDEX — فهرس الأعلام عبر كل المصادر ===== */
const ENTITY_STOPWORDS = new Set(['The','And','But','Now','When','Then','After','Before','Upon','With','From','This','That','They','For','His','Her','Its','Our','Their','Was','Were','Book','Chapter','Amen','Lord','God','So','As','We','He','She','It','You','I','In','On','At','By','Of','To','A','An','Because','Who','What','Where','How','Why']);
let entityIndexCache = null;
function buildEntityIndex(){
  const idx = {}; // name -> [{bookId, count}]
  library.forEach((b)=>{
    const re = /\b([A-Z][a-zʿʾḥḫṣṭẓṯḏšʻ']{2,}(?:\s+[A-Z][a-zʿʾḥḫṣṭẓṯḏšʻ']+){0,2})\b/g;
    const counts = {};
    let m;
    while((m=re.exec(b.content))!==null){
      const name = m[1];
      if(ENTITY_STOPWORDS.has(name)) continue;
      counts[name] = (counts[name]||0)+1;
    }
    Object.entries(counts).forEach(([name,c])=>{
      if(c < 2) return; // تجاهل الأسماء التي وردت مرة واحدة فقط لتقليل الضجيج
      (idx[name] = idx[name]||[]).push({bookId:b.id, count:c});
    });
  });
  return idx;
}
function openEntities(){
  closeAllPanels(); document.getElementById('entp').classList.add('show');
  if(!entityIndexCache) entityIndexCache = buildEntityIndex();
  renderEntityList();
}
function renderEntityList(){
  const el = document.getElementById('ent-index-list');
  document.getElementById('ent-index-detail').innerHTML='';
  if(!library.length){ el.innerHTML='<div class="empty-panel">لا مصادر مدمجة بعد</div>'; return; }
  const entries = Object.entries(entityIndexCache)
    .map(([name,refs])=>[name, refs.reduce((s,r)=>s+r.count,0), refs.length])
    .sort((a,b)=>b[1]-a[1]).slice(0,60);
  if(!entries.length){ el.innerHTML='<div class="empty-panel">لا أعلام كافية بعد — أضف مزيداً من المصادر</div>'; return; }
  el.innerHTML = entries.map(([name,total,nBooks])=>
    `<span class="ai-tag ent-tag" onclick="showEntityDetail('${name.replace(/'/g,"\\'")}')">${escapeHtml(name)} ×${total}${nBooks>1?' <b>('+nBooks+' مصادر)</b>':''}</span>`
  ).join('');
}
function showEntityDetail(name){
  const refs = entityIndexCache[name]; if(!refs) return;
  const el = document.getElementById('ent-index-detail');
  el.innerHTML = '<div class="cat-header">مواضع ذكر "'+escapeHtml(name)+'"</div>' +
    refs.filter(r=>getBookById(r.bookId)).sort((a,b)=>b.count-a.count).map(r=>{
      const b = getBookById(r.bookId);
      return `<div class="missing-item" style="cursor:pointer" onclick="showBookById('${r.bookId}');closePanel('entp')">
        <div class="mi-title">${escapeHtml(b.title)}</div>
        <div class="mi-meta">${escapeHtml(b.category)} — ذُكر ${r.count} مرة</div>
      </div>`;
    }).join('');
}

/* ===== SELECTION POPUP ===== */
function handleSelectionUpdate(){
  { const _ov = document.getElementById('bmnote-ov'); if(_ov && _ov.classList.contains('show')) return; } // لا نافذة تظليل أثناء الكتابة في ملاحظة إشارة
  const sel=window.getSelection(), txt=sel?sel.toString().trim():'';
  if(txt.length>10){
    selText=txt; selBookId=(cur>=0&&library[cur])?library[cur].id:null;
    const range=sel.getRangeAt(0), rect=range.getBoundingClientRect();
    selPid = getParagraphIdForNode(document.getElementById('bookText'), range.startContainer);
    try{ selRangeSaved = range.cloneRange(); }catch(_e){ selRangeSaved = null; }
    const popup=document.getElementById('sel-popup');
    popup.classList.add('show'); // نظهرها أولاً حتى نقيس عرضها الفعلي (عدد الأزرار متغيّر وليس ثابتاً)
    const pw=popup.offsetWidth, m=8;
    popup.style.left=Math.max(m,Math.min(rect.left,window.innerWidth-pw-m))+'px';
    // الموضع الرأسي: تحت التحديد إن اتسع المكان، وإلا فوقه، وإلا (تحديد يملأ الشاشة) تُثبَّت أسفل الشاشة — فلا يُقصّ جزء منها خارج الشاشة
    const ph=popup.offsetHeight, vh=(window.visualViewport&&window.visualViewport.height)||window.innerHeight;
    const vTop=Math.max(rect.top,0), vBot=Math.min(rect.bottom,vh);
    let top=vBot+8;
    if(top+ph>vh-m) top=vTop-ph-8;
    if(top<m || top+ph>vh-m) top=Math.max(m,vh-ph-m);
    popup.style.top=top+'px';
  } else hideSelPopup();
}
document.addEventListener('mouseup', e => { setTimeout(handleSelectionUpdate,10); });
/* الجوال (أندرويد/آيفون) لا يُصدر mouseup بشكل موثوق عند التظليل باللمس
   عبر مقابض التحديد، لذا نضيف selectionchange مع تأخير بسيط (300ms) حتى
   يستقر التحديد قبل إظهار النافذة — يعمل مع اللمس والفأرة ولوحة المفاتيح معاً. */
let selChangeTimer=null;
document.addEventListener('selectionchange', () => {
  clearTimeout(selChangeTimer);
  selChangeTimer=setTimeout(handleSelectionUpdate,300);
});
function hideSelPopup(){ document.getElementById('sel-popup').classList.remove('show'); }
/* ===== كواشف متقاطعة (cross-reference) =====
   تُشغّل البحث الموضوعي (doThemeSearch) بالنص المحدَّد نفسه بدل كتابة استعلام
   يدوياً — فتستفيد تلقائياً من كل ما فيه أصلاً: التجميع حسب الكتاب، زر
   "قارن أول مصدرين"، وتطبيع الأحرف — بلا أي منطق مطابقة جديد منفصل. */
function crossRefSelection(){
  const q = (selText||'').trim();
  if(!q){ toast('حدّد نصاً أولاً'); return; }
  hideSelPopup();
  openSearch2();
  document.getElementById('theme-inp').value = q;
  doThemeSearch();
}
function copyQuote(){
  if(!selText||cur<0){toast('لم يتم تحديد نص');return;}
  copyToClipboard('"'+selText.trim()+'"\n\n— '+library[cur].title, '✓ تم نسخ الاقتباس');
  hideSelPopup();
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideSelPopup();});

/* ===== IMMERSIVE READING (إخفاء شريط عنوان المتصفح) =====
   نقرة على النص تُفعّل وضع ملء الشاشة فيختفي شريط عنوان كروم تلقائياً،
   ونقرة أخرى تُلغي وضع ملء الشاشة فيعود شريط العنوان. لا تتفعّل النقرة
   إن كانت لتحديد نص (حتى لا تتعارض مع الاقتباس/التحليل). */
function toggleImmersive(){
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if(fsEl){
    if(document.exitFullscreen) document.exitFullscreen().catch(()=>{});
    else if(document.webkitExitFullscreen) document.webkitExitFullscreen();
  } else {
    const el = document.documentElement;
    if(el.requestFullscreen) el.requestFullscreen().catch(()=>{});
    else if(el.webkitRequestFullscreen) el.webkitRequestFullscreen();
  }
}
function setupImmersiveTap(cwId){
  const cw = document.getElementById(cwId);
  if(!cw) return;
  cw.addEventListener('click', (e)=>{
    // لمسة على زر/قائمة/حقل داخل منطقة القراءة (أزرار شريط الأجزاء، صفوف فهرس الصفحات، خانة رقم الصفحة...) ليست «لمسة على النص»:
    // لا تُبدّل ملء الشاشة، وإلا أُغلقت قائمة الاختيار فور فتحها وتحرّك العرض مع كل ضغطة على «التالي/السابق».
    const t = e && e.target;
    if(t && t.closest && t.closest('.chunk-bar, .toc-box, [onclick], button, select, input, textarea, a, label')) return;
    const sel = window.getSelection().toString().trim();
    if(sel) return;
    toggleImmersive();
  });
}

/* ===== FUZZY SEARCH ===== */
const FUZZY_MIN_SIMILARITY = 0.44;
/* الحدّ الأدنى للتشابه في البحث الضبابي.
   • 44% هو الحدّ الأساسي، ويُطبَّق على الكلمات من FUZZY_LONG_LEN (= 9) أحرف فأكثر: فهو أقل حدّ يكفي
     لاعتبار Heraclius ≈ Herikalio (5 تعديلات من 9 أحرف = 44.4%). ولا يُسمح بأكثر من FUZZY_MAX_EDITS (= 5)
     تعديلات مهما طالت الكلمة، فيرتفع الحدّ تدريجياً للكلمات الأطول (10 أحرف 50%، 12 حرفاً 58%، 14 حرفاً 64%).
   • في الوضع «التلقائي» (الافتراضي) ترتفع عتبة الكلمات الأقصر (+8 نقاط لكل حرف ناقص عن 9)، لأن تعديلين في كلمة
     من 4–7 أحرف يصنعان غالباً كلمة أخرى (the ≈ when، emperor ≈ empire، philo ≈ shiloh): 8 أحرف ≥ 52%،
     7 ≥ 60%، 6 ≥ 68%، 5 ≥ 76%، و4 أحرف فأقل تطابق تام.
   • «واسع» (fuzzyWide): 44% لكل الأطوال — سلوك الإصدار السابق، لمن يريد التقاط أكبر قدر ولو مع مطابقات خاطئة.
   • fuzzyUserLevel: مستوى أعلى يختاره المستخدم من لوحة «بحث متقدم» (55/65/75/85%)، يرفع الحدّ لكل أنواع البحث
     الضبابي معاً؛ لا يُنزل الحدّ تحت القاعدة التلقائية. */
const FUZZY_LONG_LEN = 9, FUZZY_SHORT_STEP = 0.08, FUZZY_MAX_EDITS = 5, FUZZY_MAX_HITS = 200, FUZZY_COOC_CAP = 20000;
const FUZZY_LEVELS = [0.44, 0.55, 0.65, 0.75, 0.85];
const FUZZY_LCS_BELOW = 0.60, FUZZY_LCS_MIN = 0.60;
let fuzzyUserLevel = FUZZY_MIN_SIMILARITY, fuzzyWide = false;
/* تُرفَع إلى true كلما اقتُطعت نتائج fuzzyMatchesForText عند السقف (200 مطابقة للكتاب)؛ يصفّرها المستدعي قبل
   النداء ثم يقرؤها بعده ليُظهر إشعار «بلغ الحدّ الأقصى». */
let fuzzyCapHit = false;
/* «ابحث هنا» بالبحث الضبابي: true حين اقتُطعت مطابقات الكتاب المفتوح عند السقف (يضيف العدّاد علامة «+»). */
let findTruncated = false;
function findCountLabel(n){
  const st=document.getElementById('find-stat');
  if(st) st.title = findTruncated ? 'بلغ البحث الحدّ الأقصى ('+FUZZY_MAX_HITS+' مطابقة) — قد توجد مطابقات أخرى لم تُظلَّل؛ ارفع حدّ التشابه أو اكتب كلمة أدق' : '';
  return n + (findTruncated ? '+' : '');
}
function fuzzyMinFor(len){
  if(fuzzyWide) return FUZZY_MIN_SIMILARITY;
  let floor = FUZZY_MIN_SIMILARITY;
  if(len < FUZZY_LONG_LEN) floor += (FUZZY_LONG_LEN - len) * FUZZY_SHORT_STEP;
  else if(len > FUZZY_LONG_LEN){ const cap = 1 - FUZZY_MAX_EDITS / len - 1e-9; if(cap > floor) floor = cap; } // سقف التعديلات للكلمات الطويلة
  const t = fuzzyUserLevel > floor ? fuzzyUserLevel : floor;
  return t > 1 ? 1 : t;
}
function fuzzyLevenshtein(a,b){
  a=String(a||''); b=String(b||'');
  if(a===b)return 0; if(!a)return b.length; if(!b)return a.length;
  let prev=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    const row=[i];
    for(let j=1;j<=b.length;j++) row[j]=Math.min(row[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
    prev=row;
  }
  return prev[b.length];
}
function fuzzySimilarity(a,b){
  a=String(a||''); b=String(b||'');
  if(a===b)return 1;
  if(Math.min(a.length,b.length)<3)return 0;
  return 1-fuzzyLevenshtein(a,b)/Math.max(a.length,b.length);
}
/* نسخة سريعة من fuzzySimilarity للاستعمال الداخلي في المطابقة: تُرجع القيمة نفسها تماماً
   حين يبلغ التشابه الحدَّ المطلوب لطول الكلمة fuzzyMinFor(الأطول)، وتُرجع -1 (بلا حساب كامل) حين يقلّ عنه —
   فالقرار والدرجة المعروضة لا يتغيران، لكن نتجنّب أغلب عمليات المسافة: نقارن الطولين أولاً،
   ثم نقطع الحساب مبكراً متى تجاوز أقل عدد تعديلات ممكن الحدَّ المسموح. */
let _fzRowA = new Int32Array(96), _fzRowB = new Int32Array(96);
function fuzzySimilarityFast(a,b){
  if(a===b) return 1;
  const la=a.length, lb=b.length;
  if((la<lb?la:lb)<3) return -1;
  const mx = la>lb?la:lb;
  const thr = fuzzyMinFor(mx);
  let maxD = Math.floor((1-thr)*mx);
  while(1-(maxD+1)/mx >= thr) maxD++;
  while(maxD>0 && 1-maxD/mx < thr) maxD--;
  const dl = la>lb?la-lb:lb-la;
  if(dl>maxD) return -1;
  if(lb+1 > _fzRowA.length){ _fzRowA = new Int32Array(lb+65); _fzRowB = new Int32Array(lb+65); }
  let prev=_fzRowA, row=_fzRowB;
  for(let j=0;j<=lb;j++) prev[j]=j;
  for(let i=1;i<=la;i++){
    row[0]=i; let rowMin=i; const ca=a.charCodeAt(i-1);
    for(let j=1;j<=lb;j++){
      let v=prev[j-1]+(ca===b.charCodeAt(j-1)?0:1);
      const d=prev[j]+1; if(d<v) v=d;
      const n=row[j-1]+1; if(n<v) v=n;
      row[j]=v; if(v<rowMin) rowMin=v;
    }
    if(rowMin>maxD) return -1;
    const t=prev; prev=row; row=t;
  }
  const dist=prev[lb];
  if(dist>maxD) return -1;
  const s=1-dist/mx;
  if(s<thr) return -1;
  // بوابة ثانية في النطاق المنخفض (<60%) خارج الوضع «الواسع»: يجب أن تتوافق ≥60% من الحروف بالترتيب نفسه (أطول متتالية مشتركة).
  // تُسقط مطابقات كـ Heraclius ≈ hearing/reality/practice (تعديلات بالاستبدال بلا ترتيب مشترك) وتُبقي Herikalio/Herakleios/Eraclio.
  if(!fuzzyWide && s<FUZZY_LCS_BELOW && fuzzyLcs(a,b)/mx < FUZZY_LCS_MIN) return -1;
  return s;
}
function fuzzyLcs(a,b){
  const la=a.length, lb=b.length; let prev=new Int32Array(lb+1), row=new Int32Array(lb+1);
  for(let i=1;i<=la;i++){ const ca=a.charCodeAt(i-1); row[0]=0;
    for(let j=1;j<=lb;j++) row[j] = ca===b.charCodeAt(j-1) ? prev[j-1]+1 : (prev[j]>row[j-1]?prev[j]:row[j-1]);
    const t=prev; prev=row; row=t; }
  return prev[lb];
}
function fuzzyTokenList(text,normalize,ignoreCase){
  const out=[], re=/[\p{L}\p{N}]+/gu, cache=new Map(); let m;
  while((m=re.exec(text))!==null){
    const raw=m[0]; let value=cache.get(raw);
    if(value===undefined){ value=normalize?arNormalize(raw):(ignoreCase?raw.toLowerCase():raw); cache.set(raw,value); }
    out.push({raw,start:m.index,end:m.index+raw.length,value});
  }
  return out;
}
/* mode: 'phrase' عبارة كاملة (كلمات متتالية)، 'any' أي كلمة، 'all' كل الكلمات (يُشترط وجود شبيه لكل كلمة في النص،
   ثم تُعاد كل مواضع الكلمات الشبيهة بأي منها). cap اختياري: الحد الأقصى للمواضع المُعادة (الافتراضي FUZZY_MAX_HITS)؛
   إن زادت المطابقات عنه رُفع fuzzyCapHit وأُعيد أول cap موضع بحسب ترتيبها في النص. */
function fuzzyMatchesForText(text,query,mode,normalize,ignoreCase,cap){
  cap = cap || FUZZY_MAX_HITS;
  const terms=query.trim().split(/\s+/).filter(Boolean).map(x=>normalize?arNormalize(x):(ignoreCase?x.toLowerCase():x));
  if(!terms.length)return [];
  const tokens=fuzzyTokenList(text,normalize,ignoreCase), hits=[];
  // ذاكرة مؤقتة لكل مصطلح: الكلمات تتكرر كثيراً في أي نص، فنحسب تشابه كل شكل مرة واحدة فقط
  const memo=terms.map(()=>new Map());
  const simAt=(value,k)=>{
    const term=terms[k]; let s=memo[k].get(value);
    if(s===undefined){ s=fuzzySimilarityFast(value, term); memo[k].set(value,s); }
    return s;
  };
  const add=(start,end,score)=>hits.push({pos:start,len:end-start,score});
  if(mode==='phrase'){
    for(let i=0;i<=tokens.length-terms.length;i++){
      let ok=true,score=0;
      for(let k=0;k<terms.length;k++){const s=simAt(tokens[i+k].value,k);if(s<0){ok=false;break;}score+=s;}
      if(ok)add(tokens[i].start,tokens[i+terms.length-1].end,score/terms.length);
      if(hits.length>cap)break; // نجمع cap+1 لنعرف هل اقتُطعت نتائج فعلاً
    }
  }else if(mode==='all'){
    const found=terms.map(()=>false);
    for(const token of tokens){
      let best=-1;
      for(let k=0;k<terms.length;k++){const s=simAt(token.value,k);if(s>=0){found[k]=true;if(s>best)best=s;}}
      if(best>=0)add(token.start,token.end,best);
    }
    if(!found.every(Boolean))return [];
  }else{
    for(const token of tokens){
      for(let k=0;k<terms.length;k++){const score=simAt(token.value,k);if(score>=0){add(token.start,token.end,score);break;}}
      if(hits.length>cap)break;
    }
  }
  const seen=new Set();
  const out=hits.filter(h=>{const key=h.pos+'|'+h.len;if(seen.has(key))return false;seen.add(key);return true;}).sort((a,b)=>a.pos-b.pos);
  if(out.length>cap){ fuzzyCapHit=true; out.length=cap; }
  return out;
}
/* ===== مستوى التشابه الذي يختاره المستخدم (لوحة «بحث متقدم») ===== */
function fuzzyLevelValue(){ return fuzzyWide ? 'wide' : String(fuzzyUserLevel); }
function fuzzyApplyLevel(v){
  if(v==='wide'){ fuzzyWide=true; fuzzyUserLevel=FUZZY_MIN_SIMILARITY; return; }
  let x=parseFloat(v); if(!isFinite(x)) x=FUZZY_MIN_SIMILARITY;
  // نأخذ أقرب مستوى معرَّف (يمنع قيماً شاذة قادمة من تخزين قديم أو معدَّل يدوياً)
  fuzzyUserLevel=FUZZY_LEVELS.reduce((best,l)=>Math.abs(l-x)<Math.abs(best-x)?l:best, FUZZY_LEVELS[0]);
  fuzzyWide=false;
}
function setFuzzyLevel(v){
  fuzzyApplyLevel(v);
  lastFindQuery=''; // مفتاح «ابحث هنا» لا يتضمن المستوى، فنُبطله ليُعاد بناء التظليل بالحد الجديد
  try{ localStorage.setItem(LOCAL_STORAGE_KEY+'_fuzzylevel', fuzzyLevelValue()); }catch(e){}
  const sel=document.getElementById('fuzzy-level'); if(sel && sel.value!==fuzzyLevelValue()) sel.value=fuzzyLevelValue();
}
function loadFuzzyLevel(){
  try{ const raw=localStorage.getItem(LOCAL_STORAGE_KEY+'_fuzzylevel'); if(raw!==null) fuzzyApplyLevel(raw); }catch(e){}
  const sel=document.getElementById('fuzzy-level'); if(sel) sel.value=fuzzyLevelValue();
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', loadFuzzyLevel); else loadFuzzyLevel();
/* إشعار موحّد «بلغ البحث الحدّ الأقصى» لنتائج البحث (العام/الموضوعي/المتقدم): titles = عناوين الكتب التي اقتُطعت نتائجها. */
function truncNoteHtml(titles, fuzzy){
  const uniq=Array.from(new Set((titles||[]).filter(Boolean)));
  if(!uniq.length) return '';
  const shown=uniq.slice(0,3).map(t=>'«'+escapeHtml(t)+'»').join('، ');
  const rest=uniq.length-3;
  const more=rest>0 ? (rest===1 ? ' وكتاب آخر' : ' و'+rest+' من الكتب الأخرى') : '';
  const where=uniq.length===1 ? 'كتاب' : uniq.length+' من الكتب';
  return '<div class="trunc-note">⚠ بلغ البحث الحدّ الأقصى ('+FUZZY_MAX_HITS+' نتيجة لكل كتاب) في '+where+': '+shown+more+'. قد توجد نتائج أخرى لم تُعرض — '+(fuzzy ? 'ارفع «حدّ التشابه» من «بحث متقدم» أو اكتب كلمة أدق.' : 'اكتب كلمة أو عبارة أدق.')+'</div>';
}
function fuzzyEnabled(id){const el=document.getElementById(id);return !!(el&&el.checked);}

/* ===== ADVANCED SEARCH ===== */
let advancedSearchSource = 'all';
function openAdvancedSearch(source){
  advancedSearchSource = source || 'all';
  closeAllPanels();
  const panel=document.getElementById('adv-search-panel'); if(panel) panel.classList.add('show');
  const scope=document.getElementById('adv-scope');
  if(scope) scope.value = (source==='current'||source==='compare') ? source : 'all';
  const seed = source==='current' ? (document.getElementById('find-inp')||{}).value : source==='theme' ? (document.getElementById('theme-inp')||{}).value : source==='global' ? (document.getElementById('sp-inp')||{}).value : '';
  const inp=document.getElementById('adv-inp'); if(inp){inp.value=seed||'';inp.focus();}
  const advFuzzy=document.getElementById('adv-fuzzy'); if(advFuzzy) advFuzzy.checked = source==='current'?fuzzyEnabled('find-fuzzy'):source==='theme'?fuzzyEnabled('theme-fuzzy'):source==='global'?fuzzyEnabled('sp-fuzzy'):false;
}
function advNormMap(text, normalize, ignoreCase){
  if(normalize){ const x=arNormalizeMap(text); if(ignoreCase){x.norm=x.norm.toLowerCase();} return x; }
  const norm=ignoreCase?String(text).toLowerCase():String(text), map=new Int32Array(text.length+1);
  for(let i=0;i<=text.length;i++) map[i]=i; return {norm,map};
}
function advEsc(s){return String(s||'').replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}
function advancedBooks(scope){
  if(scope==='current') return cur>=0&&library[cur]?[{book:library[cur],index:cur}]:[];
  if(scope==='compare'){
    const a=parseInt((document.getElementById('cmp-book1')||{}).value),b=parseInt((document.getElementById('cmp-book2')||{}).value);
    return [a,b].filter((x,i,ar)=>Number.isFinite(x)&&library[x]&&ar.indexOf(x)===i).map(index=>({book:library[index],index}));
  }
  return library.map((book,index)=>({book,index}));
}
/* advCapHit: تُرفع إلى true حين اقتُطعت نتائج advancedMatchesForBook عند السقف (200 مطابقة للكتاب)؛ يصفّرها runAdvancedSearch قبل كل كتاب. */
let advCapHit = false;
function advancedMatchesForBook(entry,q,mode,normalize,ignoreCase){
  const content=entry.book.content||''; const {norm,map}=advNormMap(content,normalize,ignoreCase);
  // نطبّع الاستعلام بنفس طريقة النص تماماً: arNormalize تخفّض الأحرف دوماً، فلو أُلغي «تجاهل حالة الأحرف»
  // مع بقاء التطبيع كان الاستعلام وحده يُخفَّض والنص لا، فلا يُعثر على «Rome» إطلاقاً.
  const nrm=s=>normalize?(ignoreCase?arNormalize(s):arNormalizeMap(String(s)).norm):(ignoreCase?String(s).toLowerCase():String(s));
  const terms=q.trim().split(/\s+/).filter(Boolean).map(nrm);
  if(!terms.length) return [];
  const CAP=FUZZY_MAX_HITS; // نجمع CAP+1 لنعرف هل اقتُطعت نتائج فعلاً
  const hits=[]; const add=(pos,len)=>{if(pos<0)return; const orig=map[pos]??pos; const end=map[Math.min(map.length-1,pos+len)]??content.length; hits.push({pos:orig,len:Math.max(1,end-orig)});};
  if(mode==='phrase'){
    const needle=nrm(q.trim().replace(/\s+/g,' ')); if(!needle) return [];
    const re=new RegExp(advEsc(needle),'g'); let m;
    while((m=re.exec(norm))!==null){add(m.index,needle.length);if(hits.length>CAP)break;}
  }else{
    const active=terms.filter(Boolean);
    if(!active.length) return [];
    // مواضع كل كلمة على حدة (أول CAP+1 موضعاً لكل كلمة تكفي لمعرفة أول CAP موضعاً مرتَّبة في الكتاب كله)
    const lists=active.map(term=>{
      const re=new RegExp(advEsc(term),'g'); const arr=[]; let m;
      while((m=re.exec(norm))!==null){arr.push(m.index);if(arr.length>CAP)break;}
      return arr;
    });
    // «كل الكلمات»: يُشترط أن يحوي الكتاب كل كلمة، ثم تُعاد كل مواضع الكلمات (لا الموضع الأول فقط)؛
    // «أي كلمة»: كل مواضع أي كلمة. في الحالتين تُرتَّب النتائج بحسب موضعها في النص.
    if(mode==='all' && lists.some(l=>!l.length)) return [];
    active.forEach((term,i)=>lists[i].forEach(p=>add(p,term.length)));
    hits.sort((a,b)=>a.pos-b.pos);
  }
  const seen=new Set(); const out=hits.filter(h=>{const k=h.pos+'|'+h.len;if(seen.has(k))return false;seen.add(k);return true;});
  if(out.length>CAP){ advCapHit=true; out.length=CAP; }
  return out;
}
function advMarkSnippet(text,terms,normalize,ignoreCase){
  let html=escapeHtml(text); terms.filter(Boolean).forEach(term=>{const raw=escapeHtml(term);try{html=html.replace(new RegExp(advEsc(raw),ignoreCase?'gi':'g'),'<mark>$&</mark>');}catch(e){}}); return html;
}
/* يظلّل في مقطع [start,end) من نص الكتاب كل مطابقات hits الواقعة فيه (مواضع وأطوال حقيقية من البحث نفسه،
   فيُظلَّل «الأرض» حين يكون البحث عن «الارض»، وتُظلَّل الكلمة الفعلية في البحث الضبابي). */
function advMarkHits(content,start,end,hits){
  let html='',cur=start;
  hits.filter(h=>h.pos>=start&&h.pos<end).sort((a,b)=>a.pos-b.pos).forEach(h=>{
    if(h.pos<cur) return;
    const e=Math.min(end,h.pos+h.len);
    html+=escapeHtml(content.slice(cur,h.pos))+'<mark>'+escapeHtml(content.slice(h.pos,e))+'</mark>';
    cur=e;
  });
  return html+escapeHtml(content.slice(cur,end));
}
/* نقر نتيجة في البحث المتقدم ينتقل إلى موضع المطابقة نفسه ويظلّله (لا يفتح بداية الكتاب فقط). */
function jumpToAdvancedHit(index,pos,len){
  const book=library[index]; if(!book) return;
  closePanel('adv-search-panel');
  jumpToGlobalHit({bookId:book.id,pos:pos,len:len}, book.content.substr(pos,len), false);
}

function runAdvancedSearch(){
  const q=(((document.getElementById('adv-inp')||{}).value)||'').trim(); const stat=document.getElementById('adv-stat'),out=document.getElementById('adv-results');
  const mode=(document.getElementById('adv-mode')||{}).value||'phrase', scope=(document.getElementById('adv-scope')||{}).value||'all';
  const normalize=!!(document.getElementById('adv-normalize')||{}).checked, ignoreCase=!!(document.getElementById('adv-ignore-case')||{}).checked, fuzzy=!!(document.getElementById('adv-fuzzy')||{}).checked;
  if(advancedSearchSource==='current'&&document.getElementById('find-fuzzy')) document.getElementById('find-fuzzy').checked=fuzzy;
  if(advancedSearchSource==='global'&&document.getElementById('sp-fuzzy')) document.getElementById('sp-fuzzy').checked=fuzzy;
  if(advancedSearchSource==='theme'&&document.getElementById('theme-fuzzy')) document.getElementById('theme-fuzzy').checked=fuzzy;
  if(!q){if(stat)stat.textContent='اكتب كلمة أو عبارة أولاً.';if(out)out.innerHTML='';return;}
  const SHOWN_PER_BOOK=30;
  let total=0,html='',booksWithHits=0,limited=false; const truncTitles=[];
  advancedBooks(scope).forEach(entry=>{
    const content=entry.book.content||''; const title=entry.book.title||('كتاب '+(entry.index+1));
    fuzzyCapHit=false; advCapHit=false;
    const hits=fuzzy ? fuzzyMatchesForText(content,q,mode,normalize,ignoreCase) : advancedMatchesForBook(entry,q,mode,normalize,ignoreCase);
    if(fuzzy ? fuzzyCapHit : advCapHit) truncTitles.push(title); // بلغ السقف: توجد مطابقات أخرى لم تُجمع
    if(!hits.length)return;
    booksWithHits++; total+=hits.length; const limit=Math.min(hits.length,SHOWN_PER_BOOK); if(hits.length>limit) limited=true;
    for(let i=0;i<limit;i++){
      const h=hits[i],start=Math.max(0,h.pos-70),end=Math.min(content.length,h.pos+h.len+110);
      const marked=advMarkHits(content,start,end,hits);
      html+='<div class="adv-hit" onclick="jumpToAdvancedHit('+entry.index+','+h.pos+','+h.len+')"><div class="adv-hit-title">'+escapeHtml(title)+' — موضع '+(i+1)+'</div><div class="adv-hit-snippet">…'+marked+'…</div></div>';
    }
  });
  if(stat)stat.textContent=total?'تم العثور على '+total+(truncTitles.length?'+':'')+' نتيجة'+(booksWithHits>1?' في '+booksWithHits+' كتب':'')+(limited?' — عُرض أول '+SHOWN_PER_BOOK+' موضعاً من كل كتاب':'')+'.':'لا توجد نتائج بهذه الخيارات.';
  if(out)out.innerHTML=truncNoteHtml(truncTitles,fuzzy)+(html||'<div class="cmp-empty">لا توجد نتائج.</div>');
}

/* ===== PANEL MANAGEMENT ===== */
function closePanel(id){ const p=document.getElementById(id); if(p) p.classList.remove('show'); }
function closeAllPanels(){ ['sp','bmp','s2p','cmp-panel','adv-search-panel','stp','aip','entp','tlp','abp','btocp','pp','ctp','chp'].forEach(id=>closePanel(id)); }

/* ===== TOAST ===== */
function toast(msg){ const t=document.getElementById('toast'); t.textContent=msg; t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),2500); }

/* ===== INIT ===== */
function init(){
  restoreSavedContrast();
  tagUIChromeNoTranslate();
  let restored = loadUserDataLocal();
  if(applyUserDataSeed()) restored = restored || { lastBookId: preferredLastBookId };
  // معالجا التمرير يعملان الآن مرة واحدة كحدّ أقصى لكل إطار رسم (rAF) بدل كل حدث تمرير خام —
  // كل استدعاء يقرأ scrollHeight/يكتب العرض فيُجبر إعادة حساب التخطيط، وعلى كتب ضخمة كان هذا يُثقل التمرير.
  const _rafThrottle = fn => { let q = 0; return function(){ if(q) return; q = requestAnimationFrame(()=>{ q = 0; fn(); }); }; };
  const _onScrollT = _rafThrottle(onScroll), _onScroll2T = _rafThrottle(onScroll2);
  window.addEventListener('scroll', _onScrollT, {passive:true});
  const _cw1s = document.getElementById('cw1'); if(_cw1s) _cw1s.addEventListener('scroll', _onScrollT, {passive:true});
  const _cw2s = document.getElementById('cw2'); if(_cw2s) _cw2s.addEventListener('scroll', _onScroll2T, {passive:true});
  buildSB();
  updateChunkBtn();
  buildP2Sel(); // بناء قائمة العرض المقسّم من عناوين المكتبة الحالية دائماً عند التحميل
  populateCompareSelects();
  let startIdx = 0;
  if(restored && restored.lastBookId){
    const i = indexOfBookId(restored.lastBookId);
    if(i>=0) startIdx = i; // نفتح آخر كتاب كنتَ تقرئينه، لا الكتاب الأول في المكتبة دائماً
  }
  // يُطوى على الهاتف حتى لو كانت المكتبة فارغة الآن: الكتب تصل من السحابة بعد الفتح، وكان الشريط الجانبي المفتوح يقصّ أزرار اللوحة العلوية
  collapseSBIfNarrow(false);
  if(library.length > 0) showBook(startIdx);
  renderBM(); renderSavedThemes();
  setupImmersiveTap('cw1'); setupImmersiveTap('cw2');
  if(restored && (bookmarks.length || notes.length || Object.keys(readingPosition).length)){
    toast('✓ تم استرجاع موضع قراءتك وإشاراتك تلقائياً من هذا المتصفح');
  }
  // تصحيح إضافي بعد استقرار الصفحة تماماً: إن كانت ترجمة كروم التلقائية (أو
  // أي إعادة رسم متأخرة أخرى) قد غيّرت الارتفاع الكلي للصفحة بعد استعادتنا
  // الأولى للموضع أعلاه، هذه المحاولة الثانية تصحّحه على الارتفاع النهائي.
  /* ===== المزامنة السحابية (Supabase) — طبقة فوق الحفظ المحلي، لا تستبدله =====
     الدمج يتحد بين جهازك والسحابة (لا يفقد إشارة ولا تظليلاً)، والحذف ينتقل عبر شواهد حذف.
     لا تعيد بناء النص الحالي: تُطبَّق التظليلات الجديدة فقط، وتُتجاوز أثناء ترجمة كروم حتى لا تنهار. */
  try{
    if(window.ReaderCloud) ReaderCloud.attach({
      readerKey: LOCAL_STORAGE_KEY,
      getPayload: function(){ return { bookmarks:bookmarks, notes:notes, savedThemes:savedThemes, readStatus:readStatus, readingPosition:readingPosition, lastBookId: READER.keepLastBook ? preferredLastBookId : undefined }; },
      setPayload: function(d){ bookmarks = d.bookmarks; notes = d.notes; savedThemes = d.savedThemes; readStatus = d.readStatus; readingPosition = d.readingPosition; if(READER.keepLastBook && d.lastBookId) preferredLastBookId = d.lastBookId; },
      toast: toast,
      afterMerge: function(info){
        ReaderCloud.quiet(function(){ saveUserDataLocal(); });
        if(READER.keepLastBook && preferredLastBookId){ var _lastIdx = indexOfBookId(preferredLastBookId); if(_lastIdx >= 0 && (!library[cur] || library[cur].id !== preferredLastBookId)){ ReaderCloud.quiet(function(){ showBook(_lastIdx); }); } }
        if(info.readStatus) buildSB();
        try{ refreshBmNoteChips(); }catch(_e){}
        renderBM(); renderSavedThemes();
        var hasBook = cur>=0 && library[cur];
        if(info.bookmarks && hasBook){
          applyPersistentHighlights(document.getElementById('bookText'), library[cur]);
        }
        var c1 = document.getElementById('cw1');
        var atTop = (window.scrollY||0) < 80 && ((c1 && c1.scrollTop)||0) < 80;
        if(info.first && info.positionFor && hasBook && info.positionFor.indexOf(library[cur].id) >= 0 && atTop && !isChromeTranslated()){
          restoreScrollForCurrentBook();
        }
        if(info.first || info.bookmarks || info.notes) toast('☁ تمت مزامنة إشاراتك وتظليلك مع السحابة');
      }
    });
  }catch(_e){ console.warn('cloud attach', _e); }
  setTimeout(function(){ if(!isChromeTranslated()) restoreScrollForCurrentBook(); }, 800);
}
function tagUIChromeNoTranslate(){
  // نمنع كروم من محاولة "ترجمة" واجهة القارئ العربية نفسها عند ترجمة كتاب
  // أجنبي — يبقى محتوى الكتاب فقط (#cw1/#cw2) قابلاً للترجمة. القائمة هنا
  // صريحة وشاملة لكل عنصر واجهة عائم (fixed) يقع خارج #sb/.tb/.rpanel —
  // نسخة سابقة من هذا الملف تركت بعض هذه العناصر (شارة التنقل بين نتائج
  // البحث، نافذة التظليل، الخ) بلا حماية فتُرجمت وتلف نصها بشكل دائم عند
  // الحفظ حينها؛ التغطية الكاملة هنا تمنع تكرار ذلك.
  document.querySelectorAll('#sb, .tb, .rpanel, #sticky-tb-wrap, #tb-hider, #tb-fab, #find-bar, #find-nav-pill, #sel-popup, #toast, #page-pill, #pp')
    .forEach(el=>el.setAttribute('translate','no'));
}
function detectAndSetLang(content){
  // يساعد كروم على اكتشاف لغة الكتاب المفتوح فعلياً (لا واجهة القارئ العربية)
  // فيعرض اقتراح "ترجمة؟" تلقائياً في شريط العنوان دون الحاجة للقائمة اليدوية.
  const sample = content.slice(0, 3000);
  let ar=0, gr=0, lat=0;
  for(const ch of sample){
    const c = ch.codePointAt(0);
    if(c>=0x0600 && c<=0x06FF) ar++;
    else if(c>=0x0370 && c<=0x03FF) gr++;
    else if((c>=0x0041&&c<=0x005A)||(c>=0x0061&&c<=0x007A)) lat++;
  }
  let lang = 'ar';
  if(gr>ar && gr>lat) lang = 'el';
  else if(lat>ar) lang = 'en';
  // تغيير سمة lang على <html> بعد بدء ترجمة كروم يُفسَّر كتغيّر في لغة الصفحة فيُلغى التفعيل ويعود النص الأصلي.
  // لذا: لا نلمسها أبداً أثناء الترجمة، ولا نعيد كتابتها بنفس القيمة.
  const root = document.documentElement;
  if(/\btranslated-(ltr|rtl)\b/.test(root.className)) return;
  if(root.lang !== lang) root.lang = lang;
}
window.addEventListener('DOMContentLoaded', init);
window.addEventListener('beforeunload', function(e){
  // بيانات القراءة (إشارات/ملاحظات/موضع القراءة) تُحفَظ تلقائياً محلياً الآن
  // عبر saveUserDataLocal، فلم تعد معرَّضة للفقد عند الإغلاق. التحذير هنا
  // خاص فقط بتعديلات المكتبة (إضافة/حذف كتب) التي تتطلّب "📚 حفظ" يدوياً.
  if(libraryDirty){
    e.preventDefault();
    e.returnValue = 'أضفتَ أو حذفتَ كتباً ولم تحفظ نسخة القارئ بعد — اضغط "📚 حفظ" أولاً وإلا سيُفقد التعديل.';
    return e.returnValue;
  }
});

let preferredLastBookId = null; // آخر كتاب محدد؛ يُحفظ محلياً وسحابياً مستقلاً عن ترتيب المكتبة

/* ===== مواضيع مقترحة وخط زمني: تظهر فقط في القارئ الذي يعرّف بياناتها ===== */

function buildThemePresetChips(){
  const el = document.getElementById('theme-presets'); if(!el || typeof THEME_PRESETS === 'undefined') return;
  el.innerHTML = THEME_PRESETS.map((t,i)=>
    '<div class="chip" onclick="searchPresetTheme('+i+')">'+t.icon+' '+escapeHtml(t.name)+'</div>'
  ).join('');
}

function searchPresetTheme(i){
  const t = THEME_PRESETS[i]; if(!t) return;
  document.getElementById('theme-inp').value = t.name;
  // نطبّع كل كلمة مفتاحية على حدة قبل تجميعها في بديل واحد، ونطابق ضد النسخة
  // المطبَّعة من كل كتاب (getNormalizedBook) بدل content الخام — بلا هذا كانت
  // الشرائح الجاهزة ستفوت أي كلمة مفتاحية مكتوبة بشكل مغاير لشكلها في الكتاب،
  // رغم أن هذا بالضبط ما أصلحناه في doThemeSearch. نفس نمط map[] لاسترجاع
  // الموضع/الطول الحقيقيَّين من النص الخام.
  const escaped = t.keys.map(k=>arNormalize(k).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  const regexSrc = '('+escaped.join('|')+')'; // كلمات مفتاحية متعددة مُجمَّعة ببديل واحد؛ أطوال المطابقات تتفاوت (priest≠high priest) فتُحفَظ لكل موضع طوله الفعلي كما في وضع الجذر
  const res = document.getElementById('theme-res'); res.innerHTML='';
  function collectHits(b){
    const content = b.content;
    const {norm, map} = getNormalizedBook(b);
    const re = new RegExp(regexSrc,'gi');
    let m, raw=[];
    while((m=re.exec(norm))!==null){
      raw.push({pos:map[m.index], len:map[m.index+m[0].length]-map[m.index]});
      if(raw.length>=SP_MAX_HITS_PER_BOOK) break;
    }
    return raw.map(h=>{
      const start = Math.max(0, h.pos-THEME_SNIP_PAD);
      return {pos:h.pos, len:h.len, snip:content.slice(start, h.pos+h.len+THEME_SNIP_PAD), relPos:h.pos-start};
    });
  }
  const byBook = [];
  library.forEach((b)=>{
    const hits = collectHits(b);
    if(!hits.length) return;
    hits.forEach(h=>h.bookId=b.id);
    byBook.push({book:b, hits, truncated: hits.length>=SP_MAX_HITS_PER_BOOK});
  });
  if(!byBook.length){ res.innerHTML='<div class="empty-panel">لا نتائج لهذا الموضوع</div>'; return; }
  const frag = document.createDocumentFragment();
  const truncBooks = byBook.filter(x=>x.truncated).map(x=>x.book.title);
  if(truncBooks.length){ const tn=document.createElement('div'); tn.innerHTML=truncNoteHtml(truncBooks, false); if(tn.firstChild) frag.appendChild(tn.firstChild); }
  byBook.forEach(({book, hits, truncated})=>{
    const groupWrap = document.createElement('div'); groupWrap.className='bm-group';
    const head = document.createElement('button'); head.className='bm-group-head'; head.type='button';
    head.innerHTML = '<span class="bm-group-count">'+hits.length+(truncated?'+':'')+'</span><span class="bm-group-title"><span class="bm-group-arrow">▸</span> '+escapeHtml(book.title)+'</span>';
    const body = document.createElement('div'); body.className='bm-group-body';
    const buildBody = () => {
      body.innerHTML = '';
      hits.slice(0, THEME_SNIPPET_DISPLAY_CAP).forEach(h=>{
        const d=document.createElement('div'); d.className='sr';
        const before = escapeHtml(h.snip.slice(0,h.relPos));
        const mid = escapeHtml(h.snip.slice(h.relPos, h.relPos+h.len));
        const after = escapeHtml(h.snip.slice(h.relPos+h.len));
        d.innerHTML='<div class="sr-snip">…'+before+'<mark>'+mid+'</mark>'+after+'…</div>';
        d.onclick=()=>{ jumpToGlobalHit(h, t.name, false, regexSrc); closePanel('s2p'); };
        body.appendChild(d);
      });
      if(hits.length > THEME_SNIPPET_DISPLAY_CAP){
        const more=document.createElement('div'); more.style.cssText='padding:3px 10px 8px;font-size:11px;color:var(--text2)';
        more.textContent='+ '+(hits.length-THEME_SNIPPET_DISPLAY_CAP)+' نتيجة أخرى في هذا الكتاب';
        body.appendChild(more);
      }
    };
    head.onclick = () => {
      const open = groupWrap.classList.toggle('open');
      head.querySelector('.bm-group-arrow').textContent = open ? '▾' : '▸';
      if(open) buildBody();
    };
    groupWrap.appendChild(head); groupWrap.appendChild(body);
    frag.appendChild(groupWrap);
  });
  res.appendChild(frag);
  if(byBook.length>=2){
    const hitBooks = byBook.map(x=>x.book.id);
    const cmp=document.createElement('button'); cmp.className='tbtn on';
    cmp.style.cssText='width:100%;margin-top:8px;padding:8px';
    cmp.textContent='⚡ قارن أول مصدرين يذكران هذا الموضوع';
    cmp.onclick=()=>{
      closePanel('s2p'); startSplitWithBooks(indexOfBookId(hitBooks[0]), indexOfBookId(hitBooks[1]));
    };
    res.appendChild(cmp);
  }
  const aiBtn=document.createElement('button'); aiBtn.className='tbtn';
  aiBtn.style.cssText='width:100%;margin-top:8px;padding:8px';
  aiBtn.textContent='🧠 جهّز سؤالاً للذكاء الاصطناعي عن هذا الموضوع';
  aiBtn.onclick=()=>{
    const groups = byBook.map(({book,hits})=>({title:book.title, snippets:hits.map(h=>h.snip)}));
    renderAIQuestionBox('theme-ai-box', t.name, groups);
  };
  res.appendChild(aiBtn);
  const aiBox=document.createElement('div'); aiBox.id='theme-ai-box';
  res.appendChild(aiBox);
}

function parseApproxYear(period){
  if(!period) return null;
  const m = period.match(/(\d{3,4})/);
  return m ? parseInt(m[1]) : null;
}

function openTimeline(){ if(!document.getElementById('tlp')) return; closeAllPanels(); document.getElementById('tlp').classList.add('show'); renderTimeline(); }

function fmtYear(y){ return y<0 ? (Math.abs(y)+' ق.م') : (y+' م'); }

function renderTimeline(){
  const el = document.getElementById('tl-body'); el.innerHTML='';
  const sourceMarks = library.map((b)=>({y:parseApproxYear(b.period), bookId:b.id, title:b.title})).filter(x=>x.y);
  const allMarks = [
    ...(typeof timelineEvents === 'undefined' ? [] : timelineEvents).map(e=>({...e, type:'event'})),
    ...sourceMarks.map(s=>({year:s.y, label:s.title, type:'source', bookId:s.bookId}))
  ].sort((a,b)=>a.year-b.year);
  if(!allMarks.length){ el.innerHTML='<div class="empty-panel">لا بيانات زمنية بعد</div>'; return; }
  const wrap = document.createElement('div'); wrap.className='tl-wrap';
  allMarks.forEach(m=>{
    const row = document.createElement('div'); row.className='tl-row'+(m.type==='source'?' tl-source':'');
    const subHtml = m.sub ? '<div style="font-size:11px;color:var(--text2);opacity:.8;margin-top:2px">'+escapeHtml(m.sub)+'</div>' : '';
    row.innerHTML = `<div class="tl-year">${fmtYear(m.year)}</div><div class="tl-dot ${m.type}"></div><div class="tl-label">${escapeHtml(m.label)}${m.type==='source'?' <span class="tl-src-badge">مصدر</span>':''}${subHtml}</div>`;
    if(m.type==='source') row.onclick = ()=>{ showBookById(m.bookId); closePanel('tlp'); };
    wrap.appendChild(row);
  });
  el.appendChild(wrap);
}

function detectFootnoteParagraphs(content, paraOffsets){
  const n = paraOffsets.length;
  const texts = [];
  for(let i=0;i<n;i++){
    const s = paraOffsets[i], e = (i+1<n) ? paraOffsets[i+1] : content.length;
    texts.push(content.slice(s,e));
  }
  const FN_START_RE = /^\s*(\d{1,3})[.\s](?![\d\-])/;
  const candidates = [];
  texts.forEach((t,i)=>{
    const m = t.match(FN_START_RE);
    if(m) candidates.push({idx:i, num: parseInt(m[1],10)});
  });
  if(candidates.length < 4) return new Set();
  const runs = [];
  let curRun = [candidates[0]];
  for(let k=1;k<candidates.length;k++){
    if(candidates[k].num > curRun[curRun.length-1].num){
      curRun.push(candidates[k]);
    } else {
      if(curRun.length >= 4) runs.push(curRun);
      curRun = [candidates[k]];
    }
  }
  if(curRun.length >= 4) runs.push(curRun);
  if(!runs.length) return new Set();
  const REF_RE = /[^\s\d](\d{1,3})(?!\d)/g;
  const refNums = new Set();
  let rm;
  while((rm = REF_RE.exec(content))) refNums.add(parseInt(rm[1],10));
  const footnoteParas = new Set();
  runs.forEach(run=>{
    const hits = run.filter(c=>refNums.has(c.num)).length;
    const ratio = hits/run.length;
    const deltas = new Set();
    for(let k=1;k<run.length;k++) deltas.add(run[k].num - run[k-1].num);
    const isUniformMechanicalStep = deltas.size === 1 && [...deltas][0] >= 3;
    if(ratio >= 0.3 && !isUniformMechanicalStep){
      run.forEach(c=> footnoteParas.add(c.idx+1));
    }
  });
  return footnoteParas;
}

function migrateBookIdAliases(data){
  if(typeof BOOK_ID_ALIASES === 'undefined') return;
  Object.keys(BOOK_ID_ALIASES).forEach(oldId => {
    const newId = BOOK_ID_ALIASES[oldId];
    const nb = library.find(x => x.id === newId);
    if(!nb) return; // الكتاب الباقي غير موجود في هذه المكتبة: لا نمسّ شيئاً
    bookmarks.forEach(b => { if(b && b.bookId === oldId){ b.bookId = newId; b.title = nb.title; } });
    notes.forEach(n => { if(n && n.bookId === oldId){ n.bookId = newId; n.book = nb.title; } });
    if(readStatus){ if(readStatus[oldId]) readStatus[newId] = true; delete readStatus[oldId]; }
    const po = readingPosition && readingPosition[oldId];
    if(po){
      const pn = readingPosition[newId];
      const tsOf = p => Math.max((p && p.ts) || 0, (p && p.pidTs) || 0);
      if(!pn || tsOf(po) > tsOf(pn)) readingPosition[newId] = po; // عند وجود موضعين نُبقي الأحدث
      delete readingPosition[oldId];
    }
    if(data && data.lastBookId === oldId) data.lastBookId = newId;
  });
}

function restoreBySavedParagraphRobust(pid){
  if(!pid) return false;
  ensureParaChunk(pid);
  const root=document.getElementById('bookText') || document.querySelector('[id="bookText"]');
  if(!root) return false;
  let el=root.querySelector('#para'+CSS.escape(String(pid)));
  if(!el) el=root.querySelector('[data-pid="'+String(pid)+'"]');
  if(!el) {
    const all=root.querySelectorAll('[id^="para"]');
    for(const x of all){ if(String(x.id).slice(4)===String(pid)){ el=x; break; } }
  }
  if(!el) return false;
  const sc=getMainScroller();
  const y=sc.scrollTop + (paraVisualTarget(el).getBoundingClientRect().top - sc.getBoundingClientRect().top) - 12;
  scrollMainTo(y);
  return true;
}

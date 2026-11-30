/* reader-fontsize.js v1 — تثبيت حجم الخط + شريط تدريج رقمي (مشترك بين القارئات العشر)
   1) الحجم المختار يُحفظ في localStorage بمفتاح واحد (readers_fontsize_v1) مشترك بين القارئات على هذا الجهاز،
      ويُطبَّق في DOMContentLoaded قبل init() الخاص بالقارئ، فلا يتغيّر الحجم بعد رسم الكتاب.
   2) أزرار A−/A+ (دالة chFS) يظهر معها شريط عائم: منزلق + تدريج 12..28 + الرقم الحالي، ويختفي بعد ثوانٍ من آخر لمس.
   لا يعيد بناء #bookText ولا يمسّ <html lang>؛ يغيّر المتغيّر --fs فقط، كما كانت تفعل chFS الأصلية. */
(function () {
  'use strict';
  if (window.__readerFontSizeLoaded) return;
  window.__readerFontSizeLoaded = true;

  var KEY = 'readers_fontsize_v1', MIN = 12, MAX = 28, DEF = 17, HIDE_MS = 10000;
  var cur = DEF, bar = null, rng = null, val = null, timer = 0, down = false;

  function clamp(n) {
    n = Math.round(Number(n));
    if (!isFinite(n)) return DEF;
    return Math.max(MIN, Math.min(MAX, n));
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw !== null) { var n = parseInt(raw, 10); if (n >= MIN && n <= MAX) return n; }
    } catch (e) {}
    return null;
  }
  function save(n) { try { localStorage.setItem(KEY, String(n)); } catch (e) {} }

  function apply(n) {
    cur = clamp(n);
    document.documentElement.style.setProperty('--fs', cur + 'px');
    try { fs = cur; } catch (e) {}   // يزامن المتغيّر الداخلي للقارئ كي تبدأ A+/A− من القيمة المحفوظة
  }

  // يثبّت أول فقرة ظاهرة (.para-num) في مكانها أثناء تغيير الحجم، كي لا يضيع موضع القراءة عند القفزات الكبيرة
  function anchored(change) {
    var cw = document.querySelector('.cw'), a = null, off = 0;
    try {
      if (cw) {
        var top = cw.getBoundingClientRect().top, nums = document.querySelectorAll('#bookText .para-num');
        for (var i = 0; i < nums.length; i++) {
          var r = nums[i].getBoundingClientRect();
          if (r.top >= top) { a = nums[i]; off = r.top - top; break; }
        }
      }
    } catch (e) { a = null; }
    change();
    try {
      if (a && a.isConnected && cw) cw.scrollTop += (a.getBoundingClientRect().top - cw.getBoundingClientRect().top) - off;
    } catch (e) {}
  }

  function mark() {
    if (!bar) return;
    rng.value = cur;
    val.textContent = cur;
    var els = bar.querySelectorAll('[data-v]');
    for (var i = 0; i < els.length; i++) {
      els[i].classList.toggle('cur', Number(els[i].getAttribute('data-v')) === cur);
    }
  }

  function hide() { clearTimeout(timer); if (bar) bar.classList.remove('on'); }
  function rearm() { clearTimeout(timer); if (!down) timer = setTimeout(hide, HIDE_MS); }
  function show() { build(); mark(); bar.classList.add('on'); rearm(); }
  function set(n) { anchored(function () { apply(n); }); save(cur); mark(); rearm(); }

  function build() {
    if (bar) return;
    var st = document.createElement('style');
    st.id = 'fsb-style';
    st.textContent =
      '#fsb{position:fixed;left:50%;bottom:calc(64px + env(safe-area-inset-bottom,0px));transform:translate(-50%,16px);' +
      'width:min(94vw,560px);box-sizing:border-box;z-index:1000;direction:ltr;font-family:sans-serif;' +
      'background:var(--bg2,#1b2433);color:var(--text,#e6e6e6);border:1px solid var(--gold,#c8a45a);border-radius:12px;' +
      'padding:8px 12px 4px;box-shadow:0 8px 28px rgba(0,0,0,.55);' +
      'opacity:0;visibility:hidden;pointer-events:none;transition:opacity .18s,transform .18s,visibility .18s}' +
      '#fsb.on{opacity:1;visibility:visible;pointer-events:auto;transform:translate(-50%,0)}' +
      '#fsb-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:2px}' +
      '#fsb-title{flex:1;font-size:12px;color:var(--text2,#9aa5b5);text-align:left}' +
      '#fsb-val{font-size:26px;line-height:1;color:var(--gold,#c8a45a);min-width:2ch;text-align:center}' +
      '#fsb-x{flex:1;text-align:right;background:none;border:0;color:var(--text2,#9aa5b5);font-size:20px;line-height:1;padding:4px 0;cursor:pointer}' +
      '#fsb-row{display:flex;align-items:flex-start;gap:8px}' +
      '.fsb-b{flex:0 0 44px;height:44px;border-radius:8px;border:1px solid var(--border,#445);background:var(--bg3,#222c3d);' +
      'color:var(--text,#eee);font-weight:bold;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
      '#fsb-m{font-size:15px}#fsb-p{font-size:21px}' +
      '#fsb-wrap{flex:1;min-width:0}' +
      '#fsb-rng{-webkit-appearance:none;appearance:none;display:block;width:100%;height:44px;margin:0;background:transparent;' +
      'outline:none;-webkit-tap-highlight-color:transparent}' +
      '#fsb-rng::-webkit-slider-runnable-track{height:6px;border-radius:3px;background:var(--border,#445)}' +
      '#fsb-rng::-moz-range-track{height:6px;border-radius:3px;background:var(--border,#445)}' +
      '#fsb-rng::-webkit-slider-thumb{-webkit-appearance:none;width:28px;height:28px;margin-top:-11px;border-radius:50%;' +
      'background:var(--gold,#c8a45a);border:2px solid var(--bg,#111)}' +
      '#fsb-rng::-moz-range-thumb{width:24px;height:24px;border-radius:50%;background:var(--gold,#c8a45a);border:2px solid var(--bg,#111)}' +
      '#fsb-ticks{position:relative;height:30px;margin-top:-8px}' +
      '.fsb-t{position:absolute;top:0;width:1px;height:6px;background:var(--text2,#9aa5b5);transform:translateX(-50%)}' +
      '.fsb-t.e{height:10px}' +
      '.fsb-t.cur{width:2px;height:13px;background:var(--gold,#c8a45a)}' +
      '.fsb-l{position:absolute;top:13px;transform:translateX(-50%);font-size:11px;color:var(--text2,#9aa5b5)}' +
      '.fsb-l.cur{color:var(--gold,#c8a45a);font-weight:bold}';
    document.head.appendChild(st);

    bar = document.createElement('div');
    bar.id = 'fsb';
    bar.setAttribute('dir', 'ltr');
    bar.setAttribute('translate', 'no');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'حجم الخط');

    var ticks = '';
    for (var v = MIN; v <= MAX; v++) {
      var left = 'calc(14px + (100% - 28px) * ' + ((v - MIN) / (MAX - MIN)).toFixed(5) + ')';
      ticks += '<i class="fsb-t' + (v % 2 === 0 ? ' e' : '') + '" data-v="' + v + '" style="left:' + left + '"></i>';
      if (v % 2 === 0) ticks += '<span class="fsb-l" data-v="' + v + '" style="left:' + left + '">' + v + '</span>';
    }
    bar.innerHTML =
      '<div id="fsb-top"><span id="fsb-title">حجم الخط</span><b id="fsb-val">' + cur + '</b>' +
      '<button type="button" id="fsb-x" aria-label="إغلاق">✕</button></div>' +
      '<div id="fsb-row"><button type="button" class="fsb-b" id="fsb-m" aria-label="تصغير الخط">A−</button>' +
      '<div id="fsb-wrap"><input type="range" id="fsb-rng" min="' + MIN + '" max="' + MAX + '" step="1" value="' + cur +
      '" aria-label="حجم الخط"><div id="fsb-ticks">' + ticks + '</div></div>' +
      '<button type="button" class="fsb-b" id="fsb-p" aria-label="تكبير الخط">A+</button></div>';
    document.body.appendChild(bar);

    rng = bar.querySelector('#fsb-rng');
    val = bar.querySelector('#fsb-val');
    rng.addEventListener('input', function () { set(rng.value); });
    bar.querySelector('#fsb-m').addEventListener('click', function () { set(cur - 1); });
    bar.querySelector('#fsb-p').addEventListener('click', function () { set(cur + 1); });
    bar.querySelector('#fsb-x').addEventListener('click', hide);
    // أثناء السحب لا يختفي الشريط، ويبدأ العدّ التنازلي عند رفع الإصبع
    bar.addEventListener('pointerdown', function () { down = true; clearTimeout(timer); });
    bar.addEventListener('pointerup', function () { down = false; rearm(); });
    bar.addEventListener('pointercancel', function () { down = false; rearm(); });
  }

  function chFS(d) { build(); anchored(function () { apply(cur + (Number(d) || 0)); }); save(cur); show(); }

  function init() {
    var s = load();
    if (s !== null) apply(s);
    else { try { cur = clamp(fs); } catch (e) { cur = DEF; } }
    // إعادة كتابة الحجم عند إخفاء الصفحة أو إغلاقها (احتياط ضد ضياع آخر كتابة عند قتل التبويب في الجوال)
    var resave = function () { save(cur); };
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') resave(); });
    window.addEventListener('pagehide', resave);
    window.chFS = chFS;                       // يحلّ محلّ chFS المعرَّفة داخل كل قارئ (تُنادى من onclick في الأزرار)
    window.openFontSizeBar = show;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

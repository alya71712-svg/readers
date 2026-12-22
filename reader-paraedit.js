/* reader-paraedit.js v3 — وصل الفقرات وفصلها يدوياً (للنص بلغته الأصلية فقط).
   • علامة ⊕ في نهاية كل فقرة ← «وصل مع ما بعدها» أو إلغاء الوصل.
   • تحديد كلمة (ضغطة مطوّلة) ← زر «✂ فصل الفقرة هنا»، وعلامة ✂ لإلغاء الفصل.
   التعديل على العرض فقط: نص الكتاب وأرقام الفقرات المحفوظة لا تتغير (بعد الوصل يختفي رقم الفقرة الملحقة).
   يُحفظ في المتصفح ويُزامَن في صف مستقل بنفس رمز المزامنة. */
(function(){
'use strict';
if(typeof library === 'undefined' || typeof applyPersistentHighlights !== 'function' || typeof LOCAL_STORAGE_KEY === 'undefined') return;

var LS = LOCAL_STORAGE_KEY + '_paraedits';
var ROW = 'pe:' + LOCAL_STORAGE_KEY;
var SNIP = 24;

/* ---------- التخزين: {books:{id:{j:{pid:{on,t}}, s:{id:{pid,ofs,snip,on,t}}}}} ---------- */
function read(){ try{ var d = JSON.parse(localStorage.getItem(LS)); if(d && d.books) return d; }catch(e){} return {books:{}}; }
var data = read();
function save(){ try{ localStorage.setItem(LS, JSON.stringify(data)); }catch(e){ say('⚠ تعذّر الحفظ في هذا المتصفح'); } }
function bookData(id){ return data.books[id] || (data.books[id] = {j:{}, s:{}}); }
function joined(id, pid){ var b = data.books[id]; return !!(b && b.j[pid] && b.j[pid].on); }
function merge(a, b){
  var out = {books:{}};
  [a, b].forEach(function(src){
    Object.keys((src && src.books) || {}).forEach(function(id){
      var o = out.books[id] || (out.books[id] = {j:{}, s:{}});
      ['j', 's'].forEach(function(g){
        var from = src.books[id][g] || {};
        Object.keys(from).forEach(function(k){ if(!o[g][k] || from[k].t > o[g][k].t) o[g][k] = from[k]; });
      });
    });
  });
  return out;
}
function say(m){ try{ toast(m); }catch(e){ console.log(m); } }

function translated(){
  var bt = document.getElementById('bookText');
  return /\btranslated-(ltr|rtl)\b/.test(document.documentElement.className) || !!(bt && bt.querySelector('font'));
}
function curBook(){ return (typeof cur !== 'undefined' && cur >= 0) ? library[cur] : null; }

/* ---------- أدوات DOM ---------- */
function isEmptyHelper(n){
  return n && n.nodeType === 1 && !n.firstChild && (/^pg\d+$/.test(n.id) || n.classList.contains('pj-mark'));
}
function anchorOf(c, pid){ return c.querySelector('#para' + pid); }
function badgeOf(c, pid){ return c.querySelector('.para-num[data-pid="' + pid + '"]'); }
function skipText(node){
  var p = node.parentNode;
  return !!(p && p.closest && p.closest('.para-num,.pk-box'));
}
/* النص بعد مرساة معيّنة حتى نهاية الحاوية، بلا مسافات، مع خريطة (عقدة، إزاحة) لكل حرف */
function charsFrom(c, startEl){
  var w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT), n, str = '', map = [];
  w.currentNode = startEl;
  while((n = w.nextNode())){
    if(skipText(n)) continue;
    var v = n.nodeValue;
    for(var i = 0; i < v.length; i++){
      if(/\s/.test(v[i])) continue;
      str += v[i]; map.push([n, i]);
    }
  }
  return {str:str, map:map};
}

/* ---------- الوصل ---------- */
function lastBefore(el){
  var n = el.previousSibling;
  while(n && (isEmptyHelper(n) || (n.nodeType === 3 && !n.nodeValue.trim()))) n = n.previousSibling;
  return n;
}
function headingBetween(anchor){
  var n = lastBefore(anchor);
  if(!n) return false;
  if(n.nodeType === 1 && /^sec\d+$/.test(n.id)) return true;
  return /={4,}\s*$/.test(n.textContent);
}
function joinInto(c, pid){
  var a = anchorOf(c, pid), badge = badgeOf(c, pid);
  if(!a || !badge || headingBetween(a)) return;
  var heads = c.querySelectorAll('.para-num'), head = null;
  for(var i = 0; i < heads.length; i++){ if(heads[i] === badge) break; head = heads[i]; }
  if(!head) return;
  var parent = a.parentNode, after = badge.nextSibling, before = a.previousSibling, moved = [];
  // مسافات وعلامات فارغة بين نهاية الفقرة السابقة وبداية هذه
  while(before && (isEmptyHelper(before) || (before.nodeType === 3 && !before.nodeValue.trim()))){
    var prev = before.previousSibling;
    if(before.nodeType === 1) moved.unshift(before); else parent.removeChild(before);
    before = prev;
  }
  parent.removeChild(badge);
  a.className = 'pj-anchor';
  var ref = head.nextSibling;
  moved.concat([a]).forEach(function(n){ head.parentNode.insertBefore(n, ref); });
  while(after && after.nodeType === 3 && !after.nodeValue.trim()){ var nx = after.nextSibling; after.parentNode.removeChild(after); after = nx; }
  if(!before || !after) return;
  // وصل النصّين في عقدة واحدة كي تراهما الترجمة جملة واحدة
  if(before.nodeType === 3 && after.nodeType === 3){
    before.nodeValue = before.nodeValue.replace(/\s+$/, '') + ' ' + after.nodeValue.replace(/^\s+/, '');
    after.parentNode.removeChild(after);
  } else if(before.nodeType === 1 && after.nodeType === 1 && before.className === after.className){
    before.textContent = before.textContent.replace(/\s+$/, '') + ' ' + after.textContent.replace(/^\s+/, '');
    after.parentNode.removeChild(after);
  } else {
    var b = before.nodeType === 3 ? before : before.lastChild;
    if(b && b.nodeType === 3) b.nodeValue = b.nodeValue.replace(/\s+$/, '') + ' ';
  }
}

/* ---------- الفصل ---------- */
function locateSplit(c, s){
  var a = anchorOf(c, s.pid);
  if(!a) return null;
  // مرساة فقرة موصولة تقع أول المجموعة، فنبدأ البحث منها
  var t = charsFrom(c, a), i = t.str.indexOf(s.snip), best = -1;
  while(i >= 0){
    if(best < 0 || Math.abs(i - s.ofs) < Math.abs(best - s.ofs)) best = i;
    i = t.str.indexOf(s.snip, i + 1);
  }
  return best < 0 ? null : t.map[best];
}
function insertSplit(c, id, s){
  var at = locateSplit(c, s);
  if(!at) return;
  var node = at[0], rest = at[1] > 0 ? node.splitText(at[1]) : node;
  var br = document.createElement('span');
  br.className = 'pj-br'; br.setAttribute('translate', 'no'); br.dataset.split = id;
  rest.parentNode.insertBefore(br, rest);
}
/* الجزء المفصول يأخذ شارته الحمراء (مثل 4.2) ومربّع تحديده (يضيفه reader-pick.js)، فيُشارَك كفقرة مستقلة */
function labelSplits(c){
  var base = null, cnt = {}, list = c.querySelectorAll('.para-num:not(.pj-sub), .pj-br');
  for(var i = 0; i < list.length; i++){
    var e = list[i];
    if(!e.classList.contains('pj-br')){ base = e.getAttribute('data-pid'); continue; }
    if(base == null) continue;
    var label = base + '.' + (cnt[base] = (cnt[base] || 1) + 1);
    var b = document.createElement('span');
    b.className = 'para-num pj-sub'; b.setAttribute('translate', 'no');
    b.setAttribute('data-pid', label); b.textContent = label;
    e.parentNode.insertBefore(b, e.nextSibling);
  }
}
/* نص الجزء الظاهر (من شارته حتى الشارة التالية): الفقرات الموصولة والمفصولة لا تطابق نص الفقرة الأصلي */
function partText(badge){
  var out = '', n = badge.nextSibling;
  while(n){
    if(n.nodeType === 1){
      var c = n.classList;
      if(c.contains('para-num') || c.contains('chunk-bar') || c.contains('toc-box')) break;
      if(!c.contains('pk-box') && !c.contains('pj-mark') && !c.contains('sec-anchor') && !c.contains('pj-anchor')) out += n.textContent;
    } else if(n.nodeType === 3) out += n.nodeValue;
    n = n.nextSibling;
  }
  return out.replace(/[ \t]+\n/g, '\n').trim();
}
if(window.ReaderLocate && typeof window.ReaderLocate.para === 'function'){
  var rawPara = window.ReaderLocate.para;
  window.ReaderLocate.para = function(book, pid){
    var bt = document.getElementById('bookText'), d = book && data.books[book.id];
    if(bt && d && bt.dataset.bookId === book.id){
      var b = bt.querySelector('.para-num[data-pid="' + pid + '"]');
      if(b) return partText(b);
    }
    return rawPara.apply(this, arguments);
  };
}

/* ---------- علامات نهاية الفقرات ---------- */
function makeMark(next){
  var m = document.createElement('span');
  m.className = 'pj-mark'; m.setAttribute('translate', 'no'); m.dataset.next = next;
  m.setAttribute('role', 'button'); m.setAttribute('aria-label', 'وصل الفقرة مع ما بعدها');
  return m;
}
function addMarks(c){
  var badges = c.querySelectorAll('.para-num:not(.pj-sub)'); // شارات الأجزاء المفصولة (4.2) بلا مرساة
  for(var i = 1; i < badges.length; i++){
    var pid = Number(badges[i].dataset.pid), a = anchorOf(c, pid);
    if(!a || headingBetween(a)) continue;
    var n = a.previousSibling;
    while(n && (isEmptyHelper(n) || (n.nodeType === 3 && !n.nodeValue.trim()))) n = n.previousSibling;
    if(!n) continue;
    if(n.nodeType === 3){
      var len = n.nodeValue.replace(/\s+$/, '').length;
      if(len < n.nodeValue.length) n.splitText(len);
    }
    n.parentNode.insertBefore(makeMark(pid), n.nextSibling);
  }
  // آخر فقرة في الجزء المعروض: علامتها تصل أول فقرة من الجزء التالي
  if(typeof chunkActive === 'function' && chunkActive() && chunkState.k < chunkState.plan.chunks.length - 1){
    c.appendChild(makeMark(chunkState.plan.chunks[chunkState.k + 1].p0));
  }
}

function applyEdits(c, book){
  var first = c.querySelector('[id^="para"]');
  if(!first || c._pjNode === first || c.querySelector('font')) return; // مطبَّق سلفاً أو تُرجم النص
  c._pjNode = first;
  var d = data.books[book.id];
  if(d){
    Object.keys(d.j).map(Number).sort(function(x, y){ return x - y; }).forEach(function(pid){
      if(d.j[pid].on) joinInto(c, pid);
    });
    Object.keys(d.s).forEach(function(id){ if(d.s[id].on) insertSplit(c, id, d.s[id]); });
  }
  labelSplits(c);
  addMarks(c);
}

/* ---------- ربط القارئ ---------- */
var rawHl = window.applyPersistentHighlights;
window.applyPersistentHighlights = function(container, book){
  if(container && book && container.id === 'bookText'){
    try{ applyEdits(container, book); }catch(e){ console.error('paraedit', e); }
  }
  return rawHl.apply(this, arguments);
};
function group(id, pid){
  var h = pid, t = pid;
  while(h > 1 && joined(id, h)) h--;
  while(joined(id, t + 1)) t++;
  return [h, t];
}
if(typeof window.getParagraphTextRange === 'function'){
  var rawRange = window.getParagraphTextRange;
  window.getParagraphTextRange = function(container, pid){
    var b = curBook(), g = b ? group(b.id, Number(pid)) : null;
    if(!g || g[0] === g[1]) return rawRange.apply(this, arguments);
    var h = rawRange(container, g[0]), n = rawRange(container, g[1] + 1);
    return h ? {start:h.start, end:n ? n.start : container.textContent.length} : rawRange.apply(this, arguments);
  };
}
if(typeof window.paragraphOffsetsFor === 'function'){
  var rawOffs = window.paragraphOffsetsFor;
  window.paragraphOffsetsFor = function(container, wanted){
    var b = curBook();
    if(!b) return rawOffs.apply(this, arguments);
    var all = new Set(wanted), ends = [];
    wanted.forEach(function(k){
      if(!joined(b.id, k)) return;
      var e = group(b.id, k)[1] + 1; all.add(e); ends.push([k, e]);
    });
    var res = rawOffs(container, all);
    ends.forEach(function(p){ res.set(p[0], res.has(p[1]) ? res.get(p[1]) : container.textContent.length); });
    return res;
  };
}
/* حدود الأجزاء (chunks) لا تفصل بين فقرتين موصولتين */
function fixPlan(id, plan){
  var ch = plan.chunks;
  for(var k = 0; k + 1 < ch.length; k++){
    var a = ch[k], z = ch[k + 1];
    while(z && joined(id, z.p0)){
      a.p1 = z.p0;
      if(z.p0 >= z.p1){                       // نفد الجزء التالي: يُضم ما بقي منه
        a.z = z.z; if(plan.kind === 'lines'){ a.lz = z.lz; a.s1 = z.s1; }
        ch.splice(k + 1, 1); z = ch[k + 1];
        continue;
      }
      z.p0++;
      if(plan.kind === 'lines'){
        var line = plan.paraStarts[z.p0 - 1];
        a.lz = z.la = line; a.z = z.a = plan.lines.slice(0, line).join('\n').length + 1;
        var s = 0; while(s < plan.sections.length && plan.sections[s].lineIdx < line) s++;
        a.s1 = z.s0 = s; z.cont = s > 0;
      } else {
        a.z = z.a = plan.paraOffs[z.p0 - 1];
      }
    }
  }
}
if(typeof window.buildChunkPlan === 'function'){
  var rawPlan = window.buildChunkPlan;
  window.buildChunkPlan = function(book){
    var plan = rawPlan.apply(this, arguments);
    if(plan && !plan._pj){ plan._pj = true; fixPlan(book.id, plan); }
    return plan;
  };
}

/* إعادة رسم الكتاب مع إبقاء القارئ في موضعه */
function rerender(pid){
  var book = curBook(); if(!book) return;
  var bt = document.getElementById('bookText'), sc = getMainScroller();
  var head = group(book.id, pid)[0];
  var a = bt && anchorOf(bt, pid);
  var gap = a ? paraVisualTarget(a).getBoundingClientRect().top - sc.getBoundingClientRect().top : 12;
  try{ Object.keys(chunkPlanCache).forEach(function(k){ if(k.indexOf(book.id + '|') === 0) delete chunkPlanCache[k]; }); }catch(e){}
  userNavSerial++;
  showBook(cur, true);
  userNavSerial++; pendingNavTarget = null;
  function place(){
    ensureParaChunk(head);
    var el = anchorOf(document.getElementById('bookText'), head);
    if(el) sc.scrollTop += paraVisualTarget(el).getBoundingClientRect().top - sc.getBoundingClientRect().top - gap;
  }
  place(); requestAnimationFrame(place);
}

/* ---------- الواجهة ---------- */
var css = document.createElement('style');
css.textContent = [
  '.pj-mark{display:inline-block;vertical-align:middle;margin-inline-start:4px;padding:2px 8px;cursor:pointer;user-select:none;font:700 17px/1.2 sans-serif;color:var(--gold,#b8860b);opacity:.65;-webkit-tap-highlight-color:transparent}',
  '.pj-mark::after{content:"⊕"}',
  '.pj-anchor{position:relative}',
  '.pj-sub{background:#c0392b}',
  '.pj-br{display:block;height:1.1em;user-select:none;cursor:pointer;text-align:center;font:14px/1.1em sans-serif;color:var(--gold,#b8860b);opacity:.6}',
  '.pj-br::after{content:"✂"}',
  'html.translated-ltr .pj-mark,html.translated-rtl .pj-mark{display:none}',
  'html.translated-ltr .pj-br,html.translated-rtl .pj-br{cursor:default}',
  'html.translated-ltr .pj-br::after,html.translated-rtl .pj-br::after{content:""}',
  '#pj-split{position:fixed;left:12px;bottom:calc(130px + env(safe-area-inset-bottom));z-index:600;display:none;min-height:48px;padding:10px 18px;border:2px solid #fff;border-radius:24px;background:#7c4a2d;color:#fff;font:700 16px sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.45)}',
  '#pj-sheet{position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center}',
  '#pj-sheet div{direction:rtl;width:100%;max-width:460px;max-height:80vh;overflow:auto;background:var(--bg2,#fff);color:var(--text,#222);border-radius:14px 14px 0 0;padding:14px 14px calc(16px + env(safe-area-inset-bottom));font-family:sans-serif;box-sizing:border-box}',
  '#pj-sheet p{margin:0 0 10px;font-size:15px;line-height:1.7;text-align:center}',
  '#pj-sheet button{display:block;width:100%;min-height:50px;margin-top:8px;border:1px solid var(--border,#999);border-radius:10px;background:var(--bg3,#f2f2f2);color:var(--text,#222);font-size:16px;cursor:pointer}'
].join('\n');
document.head.appendChild(css);

function closeSheet(){ var s = document.getElementById('pj-sheet'); if(s) s.remove(); }
function sheet(title, actions){
  closeSheet();
  var ov = document.createElement('div'); ov.id = 'pj-sheet';
  var box = document.createElement('div'), p = document.createElement('p');
  p.textContent = title; box.appendChild(p);
  actions.concat([['إلغاء', null]]).forEach(function(a){
    var b = document.createElement('button'); b.type = 'button'; b.textContent = a[0];
    b.onclick = function(){ closeSheet(); if(a[1]) a[1](); };
    box.appendChild(b);
  });
  ov.appendChild(box);
  ov.addEventListener('click', function(e){ if(e.target === ov) closeSheet(); });
  document.body.appendChild(ov);
}
function blockedByTranslation(){
  if(!translated()) return false;
  say('⚠ أوقف الترجمة أولاً (اعرض النص الأصلي) ثم صِل أو افصل');
  return true;
}
function setJoin(book, pid, on){
  bookData(book.id).j[pid] = {on:on ? 1 : 0, t:Date.now()};
  save(); push(); rerender(pid);
}
function onMark(next){
  var book = curBook(), bt = document.getElementById('bookText');
  if(!book || blockedByTranslation()) return;
  var before = next - 1, head = group(book.id, before)[0], acts = [];
  acts.push(['⊕ وصل الفقرة ' + head + ' مع ما بعدها', function(){ setJoin(book, next, true); }]);
  if(head < before) acts.push(['↩ إلغاء آخر وصل (إعادة الفقرة ' + before + ')', function(){ setJoin(book, before, false); }]);
  sheet('الفقرة ' + head, acts);
}
function onBreak(el){
  var book = curBook();
  if(!book || blockedByTranslation()) return;
  var id = el.dataset.split, s = bookData(book.id).s[id];
  if(!s) return;
  sheet('فصل يدوي', [['↩ إلغاء هذا الفصل', function(){
    bookData(book.id).s[id] = Object.assign({}, s, {on:0, t:Date.now()});
    save(); push(); rerender(s.pid);
  }]]);
}
window.addEventListener('click', function(e){
  var t = e.target;
  if(!t || !t.classList) return;
  if(t.classList.contains('pj-mark')){ e.preventDefault(); e.stopPropagation(); onMark(Number(t.dataset.next)); }
  else if(t.classList.contains('pj-br') && !translated()){ e.preventDefault(); e.stopPropagation(); onBreak(t); }
}, true);

/* موضع الفصل = بداية الكلمة المحددة */
var pending = null;
var btn = document.createElement('button');
btn.id = 'pj-split'; btn.type = 'button'; btn.setAttribute('translate', 'no'); btn.textContent = '✂ فصل الفقرة هنا';
document.body.appendChild(btn);
function splitPoint(){
  var bt = document.getElementById('bookText'), sel = window.getSelection();
  if(!bt || !sel || !sel.rangeCount || sel.isCollapsed || !sel.toString().trim() || translated()) return null;
  var r = sel.getRangeAt(0), node = r.startContainer, off = r.startOffset;
  if(!bt.contains(node) || node.nodeType !== 3 || skipText(node)) return null;
  var v = node.nodeValue;
  while(off < v.length && /\s/.test(v[off])) off++;
  while(off > 0 && !/\s/.test(v[off - 1])) off--;
  if(off >= v.length) return null;
  var pid = getParagraphIdForNode(bt, node), a = pid && anchorOf(bt, pid);
  if(!a) return null;
  var t = charsFrom(bt, a);
  for(var i = 0; i < t.map.length; i++){
    if(t.map[i][0] === node && t.map[i][1] >= off){
      if(i === 0) return null; // أول كلمة في الفقرة
      return {pid:pid, ofs:i, snip:t.str.slice(i, i + SNIP), word:v.slice(off).split(/\s/)[0]};
    }
  }
  return null;
}
var selTimer = null;
document.addEventListener('selectionchange', function(){
  clearTimeout(selTimer);
  selTimer = setTimeout(function(){
    var p = splitPoint();
    var b = curBook();
    pending = p && b ? Object.assign(p, {bookId:b.id}) : null;
    btn.style.display = pending ? 'block' : 'none';
  }, 250);
});
btn.addEventListener('pointerdown', function(e){ e.preventDefault(); e.stopPropagation(); });
['mouseup', 'touchend'].forEach(function(n){ btn.addEventListener(n, function(e){ e.stopPropagation(); }); });
btn.addEventListener('click', function(e){
  e.preventDefault(); e.stopPropagation();
  var book = curBook(), p = pending;
  btn.style.display = 'none';
  if(!book || !p || p.bookId !== book.id || blockedByTranslation()) return;
  window.getSelection().removeAllRanges();
  try{ hideSelPopup(); }catch(_e){}
  bookData(book.id).s['s' + Date.now().toString(36)] = {pid:p.pid, ofs:p.ofs, snip:p.snip, on:1, t:Date.now()};
  save(); push(); rerender(p.pid);
  say('✓ فُصلت الفقرة قبل «' + p.word.slice(0, 30) + '»');
});

/* ---------- المزامنة ---------- */
var queue = Promise.resolve();
function sync(tries){
  var C = window.ReaderCloud;
  return C._hash().then(function(hash){
    return C._rpc('rs_get', {p_hash:hash, p_reader:ROW}).then(function(r){
      var remote = (r && r.payload) || {books:{}};
      var before = JSON.stringify(data);
      data = merge(data, remote); save();
      var changed = JSON.stringify(data) !== before;
      var b = curBook();
      if(changed && b && !translated()){
        var pid = getFirstVisibleParagraphPid();
        if(pid) rerender(pid);
      }
      if(!Object.keys(data.books).length || JSON.stringify(merge(remote, {})) === JSON.stringify(merge(data, {}))) return;
      return C._rpc('rs_put', {p_hash:hash, p_reader:ROW, p_payload:data, p_expected:r ? r.updated_at : null}).then(function(res){
        if(res && res.ok) return;
        if(res && res.error === 'conflict' && tries < 4) return sync(tries + 1);
        throw new Error((res && res.error) || 'put');
      });
    });
  });
}
function push(){
  var C = window.ReaderCloud;
  if(!C || !C.configured || !C.configured() || !C.getCode()) return;
  queue = queue.then(function(){ return sync(1); }).catch(function(){ say('⚠ تعذّرت مزامنة الوصل والفصل، ستُعاد لاحقاً'); });
}
window.addEventListener('online', push);
window.addEventListener('load', function(){ setTimeout(push, 1500); });
document.addEventListener('visibilitychange', function(){ if(!document.hidden) push(); });

/* إن كان كتاب مرسوماً قبل تحميل هذا السكربت */
var bt0 = document.getElementById('bookText'), b0 = curBook();
if(bt0 && b0) applyEdits(bt0, b0);
window.ReaderParaEdit = {merge:merge, data:function(){ return data; }};
})();

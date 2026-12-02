/* app.js — 반곡점 카페·식당 납품 주문 화면 로직
   업종 선택(추천 순서만) · 전체 통합 검색 · 업종 추천 · 업종 특가 · 자주 주문 · 분류 메뉴 · 장바구니 하나 ·
   최소주문 5만 원 · 지난 주문 다시 담기 · 정기 납품 요청 · 주문서 · 주문 완료
   ※ 업종은 '보여 주는 순서'만 바꿉니다. 어떤 업종이든 모든 상품을 검색·담기·주문할 수 있습니다. */

var CART_KEY = "hoonie_bulk_cart_v1";
var CUST_KEY = "hoonie_bulk_customer_v1";
var COND_KEY = "hoonie_bulk_item_conditions_v1";
var LAST_KEY = "hoonie_cafe_last_order_v1";   /* 이 기기에서 마지막으로 보낸 주문 품목 — '지난 주문 그대로 담기' */
/* 배달 쉬는 요일 (0=일요일) — 사장님 확인 전 기본값: 일요일 쉼 */
var NO_DELIVERY_DAYS = [0];

var IND_KEY = "hoonie_cafe_industry_v1";      /* 이 기기에서 고른 업종 (추천 순서만 바꿈) */
var FREQ_KEY = "hoonie_cafe_freq_v1";         /* 이 기기에서 주문한 품목 횟수 — '자주 주문하는 상품' */
var RECO_SHOW = 8;                             /* 추천 처음에 보여 주는 개수 (더 보기로 전부) */

var state = { group: "all", q: "", cart: {}, view: "shop", order: null, biz: null, ind: "", recoAll: false, conditions: {} };

/* ────────────────────────────────────────────────
   1. 장바구니 저장 · 계산
   ──────────────────────────────────────────────── */
function loadCart(){
  var raw = null;
  try { raw = JSON.parse(localStorage.getItem(CART_KEY) || "{}"); } catch (e) { raw = {}; }
  var cart = {};
  if (raw && typeof raw === "object"){
    for (var id in raw){
      var p = byId(id), n = Math.floor(Number(raw[id]));
      if (p && !p.soldout && n > 0) cart[id] = Math.min(n, stockCap(p));
    }
  }
  state.cart = cart;
}
function saveCart(){
  try { localStorage.setItem(CART_KEY, JSON.stringify(state.cart)); } catch (e) {}
}
function cartLines(){
  var out = [];
  for (var id in state.cart){
    var p = byId(id);
    if (p && !p.soldout && state.cart[id] > 0){
      if (state.cart[id] > stockCap(p)) state.cart[id] = stockCap(p);   /* 남은 재고보다 많이 담겨 있으면 맞춰 줄임 */
      var condition = itemCondition(p), fullSum = p.price * state.cart[id];
      var excluded = !condition.anyPrice && condition.maxPrice != null && p.price > condition.maxPrice;
      out.push({ p: p, qty: state.cart[id], price: p.price, fullSum: fullSum, sum: excluded ? 0 : fullSum,
        condition: condition, excluded: excluded });
    }
  }
  return out;
}
function conditionStorageKey(){
  var biz = state.biz && String(state.biz.bizNo || "").replace(/[^0-9]/g, "");
  return COND_KEY + (biz ? "_" + biz : "");
}
function loadItemConditions(){
  try {
    var d = JSON.parse(localStorage.getItem(conditionStorageKey()) || "{}");
    state.conditions = d && typeof d === "object" ? d : {};
  } catch(e){ state.conditions = {}; }
}
function itemCondition(p){
  var saved = state.conditions && state.conditions[p.id];
  if (saved && typeof saved === "object"){
    var n = Number(saved.maxPrice);
    return { maxPrice: saved.maxPrice != null && String(saved.maxPrice).trim() !== "" && isFinite(n) && n > 0 ? Math.round(n) : null,
      anyPrice: saved.anyPrice === true };
  }
  return { maxPrice: p.maxPrice == null ? null : p.maxPrice, anyPrice: p.anyPrice === true };
}
function saveItemCondition(id, maxPrice, anyPrice){
  var n = Number(maxPrice);
  state.conditions[id] = { maxPrice: String(maxPrice || "").trim() && isFinite(n) && n > 0 ? Math.round(n) : null,
    anyPrice: !!anyPrice };
  try { localStorage.setItem(conditionStorageKey(), JSON.stringify(state.conditions)); } catch(e) {}
}
function cartCount(){
  var n = 0;
  for (var id in state.cart) n += state.cart[id];
  return n;
}
function subtotal(){
  var s = 0;
  var lines = cartLines();
  for (var i = 0; i < lines.length; i++) s += lines[i].sum;
  return s;
}
/* 배송 지역 (2026-11-30 사장님)
   원주 시내권: 품목 합쳐서 5만 원(MIN_ORDER) 이상 무료배달
   원주 시내권 밖(시외): 10만 원 이상 주문 가능 · 퀵으로 배송 */
var MIN_ORDER_OUT = 100000;
var AREA_KEY = "hoonie_bulk_area_v1";
state.area = (function(){ try { return localStorage.getItem(AREA_KEY) === "out" ? "out" : "city"; } catch (e) { return "city"; } })();
function isOutArea(){ return state.area === "out"; }
function minOrder(){ return isOutArea() ? MIN_ORDER_OUT : MIN_ORDER; }
function areaLabel(){ return isOutArea() ? "원주 시내권 밖 · 퀵 배송" : "원주 시내 · 무료배달"; }
function feeText(){ return isOutArea() ? "퀵 배송 (원주 시내권 밖)" : "무료 (원주 시내권)"; }
function setArea(a){
  state.area = a === "out" ? "out" : "city";
  try { localStorage.setItem(AREA_KEY, state.area); } catch (e) {}
  if (state.view === "cart") renderCart();
  if (state.view === "checkout") renderCheckout();
  updateCartbar();
}
function areaChipsHtml(){
  return '<div class="areachips" role="group" aria-label="배송 지역">'
    + '<button type="button" data-area="city" class="' + (isOutArea() ? '' : 'on') + '" aria-pressed="' + !isOutArea() + '">🛵 원주 시내<i>5만 원 이상 · 무료배달</i></button>'
    + '<button type="button" data-area="out" class="' + (isOutArea() ? 'on' : '') + '" aria-pressed="' + isOutArea() + '">🚚 원주 시내권 밖<i>10만 원 이상 · 퀵 배송</i></button>'
    + '</div>';
}
/* 최소주문 — 품목 구분 없이 합쳐서 지역별 최소금액 이상이면 주문 가능 */
function catRequirements(){
  var t = subtotal(), m = minOrder();
  return t > 0 ? [{ min: m, total: t, gap: Math.max(0, m - t) }] : [];
}
function canOrder(){ return cartLines().length > 0 && subtotal() >= minOrder(); }
function shortGapText(){
  var t = subtotal(), g = minOrder() - t;
  return (t > 0 && g > 0) ? money(g) + "원 더 담으면 주문할 수 있어요" : "";
}
function addToCart(id, delta){
  var p = byId(id);
  if (!p) return;
  if (p.soldout && (delta == null || delta > 0)){ toast("지금은 품절이에요 · 전화로 물어봐 주세요"); return; }
  var n = (state.cart[id] || 0) + (delta == null ? 1 : delta);
  if (n <= 0) delete state.cart[id];
  else {
    var cap = stockCap(p);
    if (n > cap && p.stockLeft != null) toast("남은 수량은 " + cap + "개예요");
    state.cart[id] = Math.min(n, cap);
  }
  saveCart();
  renderList();
  if (state.view === "cart") renderCart();
  else if (state.view === "checkout") renderCheckout();
  updateCartbar();
}

/* ────────────────────────────────────────────────
   2. 상품 목록
   ──────────────────────────────────────────────── */
function norm(s){ return String(s == null ? "" : s).toLowerCase().replace(/\s+/g, ""); }
function matches(p, q){
  if (!q) return true;
  var g = groupDef(groupOfProduct(p));
  var hay = norm(p.name) + "|" + norm(p.unit) + "|" + norm(p.desc || "") + "|" + norm(p.id) + "|" + norm(g ? g.label : "");
  return hay.indexOf(q) > -1;
}
/* 사진이 없는 품목의 타일 색 — 품목 성격(잎 · 열매 · 뿌리 · 버섯)에 맞는 색으로 정합니다
   (같은 품목은 늘 같은 색) */
function toneOf(p){
  var e = String((p && p.emoji) || ""), group;
  if (/🥬|🍃|🌿|🌱|🥦|🥑/.test(e)) group = [0, 7, 4];          /* 잎 · 샐러드 — 초록 */
  else if (/🍅|🌶|🍓|🎃|🍉|🫑/.test(e)) group = [2, 6, 1];      /* 열매 · 고추 — 붉은 · 주황 */
  else if (/🥕|🧄|🧅|🍠|🪷/.test(e)) group = [5, 3];            /* 뿌리 · 뿌리채소 — 갈색 · 보라 */
  else if (/🍇|🫐/.test(e)) group = [3, 6];                    /* 포도 · 베리 — 보라 */
  else if (/🍋|🍈|🍐|🍊/.test(e)) group = [1, 7];               /* 시트러스 · 멜론 — 노랑 */
  else if (/🍄|⬜/.test(e)) group = [5, 4];                     /* 버섯 · 두부 — 베이지 */
  else group = [0, 1, 2, 3, 4, 5, 6, 7];
  var s = String((p && p.id) || ""), h = 0;
  for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973;
  return group[h % group.length];
}
function thumbHtml(p, cls){
  var inner, tone = "";
  if (p.img && IMG[p.img]){
    inner = '<img src="' + IMG[p.img] + '" alt="' + esc(p.name) + '" loading="lazy" decoding="async" width="96" height="96">';
  } else {
    /* 품목별 색 타일 + 이모지 — 사진이 없어도 깨지지 않고 단정하게 보입니다 */
    tone = " tone t" + toneOf(p);
    inner = '<span class="pemo" aria-hidden="true">' + (p.emoji || (CATS[p.cat] && CATS[p.cat].emoji) || "🥬") + '</span>';
  }
  var badge = "";
  if (!cls && p.mwfAfternoonOnly){
    badge = '<span class="pbadge mwf">오후배송</span>';
  } else if (!cls && p.badge){
    badge = '<span class="pbadge ' + (p.badge === "인기" ? "hot" : "pick") + '">' + esc(p.badge) + '</span>';
  }
  return '<div class="' + (cls || "pthumb") + tone + '">' + inner + badge + '</div>';
}
/* 받침에 따라 조사를 고릅니다 (예: 식자재 과일 + 을 / 식자재 채소 + 를) */
function josa(word, pair){
  var s = String(word || "");
  var code = s.charCodeAt(s.length - 1);
  var hasJong = (code >= 0xAC00 && code <= 0xD7A3) ? ((code - 0xAC00) % 28) !== 0 : true;
  var parts = pair.split("/");
  return parts[hasJong ? 0 : 1];
}
function stepperHtml(id, qty, cls){
  return '<div class="stp ' + (cls || "") + '" data-pid="' + esc(id) + '">'
    + '<button type="button" data-dec aria-label="수량 빼기">−</button>'
    + '<b>' + qty + '</b>'
    + '<button type="button" data-inc aria-label="수량 더하기">+</button>'
    + '</div>';
}
function prodRowHtml(p){
  var qty = p.soldout ? 0 : (state.cart[p.id] || 0);
  return '<article class="prow' + (p.soldout ? ' sold' : '') + '" data-pid="' + esc(p.id) + '">'
    + thumbHtml(p)
    + '<div class="pleft">'
    +   '<p class="punit">' + esc(p.unit) + '</p>'
    +   '<h3 class="pname">' + esc(p.name) + ' <span class="price-kind ' + (p.priceType === "estimate" ? 'estimate' : 'fixed') + '">' + (p.priceType === "estimate" ? '예상' : '확정') + '</span></h3>'
    +   (p.priceType === "estimate" ? '<p class="price-note">예상 단가, 확정 후 안내</p>' : (p.validUntil ? '<p class="price-note">' + esc(p.validUntil) + ' 납품분까지 유효</p>' : ''))
    +   (p.mwfAfternoonOnly ? '<p class="pmwf">🗓 월·수·금 오후배송 · 오전불가</p>' : '')
    +   (isPreorder(p) ? '<p class="pdesc">🕙 전날 오후 10시 이전 발주 상품</p>' : '')
    +   (p.desc ? '<p class="pdesc">' + esc(p.desc) + '</p>' : '')
    +   (p.stockLeft != null && !p.soldout ? '<p class="price-note pstock">남은 수량 ' + p.stockLeft + '개</p>' : '')
    +   '<div class="pbottom">'
    +     '<div class="pprice">' + money(p.price) + '<span>원</span></div>'
    +     (p.soldout
        ? '<span class="psold">품절</span>'
        : qty
        ? stepperHtml(p.id, qty)
        : '<button type="button" class="padd" data-add>담기</button>')
    +   '</div>'
    + '</div>'
    + '</article>';
}
function groupDef(key){ for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i].key === key) return GROUPS[i]; return null; }
/* 품절은 같은 순서 안에서 뒤로 (순서 자체는 그대로) */
function availFirst(list){
  return list.map(function(p, i){ return { p: p, i: i }; })
    .sort(function(a, b){ return ((a.p.soldout ? 1 : 0) - (b.p.soldout ? 1 : 0)) || (a.i - b.i); })
    .map(function(x){ return x.p; });
}
/* 6. 전체 식자재 목록 — 검색어가 있으면 업종·분류와 관계없이 전체 상품에서 찾습니다 */
function renderList(){
  var q = norm(state.q), all, title, g = groupDef(state.group) || GROUPS[0];
  var prods = shopProducts();          /* 숨긴 상품은 손님 화면에서 뺀다 */
  if (q){
    all = prods;
    title = "전체 상품 검색 결과";
  } else if (g.key === "all"){
    all = prods;
    title = "전체";
  } else {
    all = prods.filter(function(p){ return groupOfProduct(p) === g.key; });
    title = g.emoji + " " + g.label;
  }
  var shown = availFirst(all.filter(function(p){ return matches(p, q); }));

  $("#listTitle").textContent = title;
  $("#listCount").textContent = shown.length + "개 품목" + (state.q ? " · ‘" + state.q + "’" : "");
  renderTabs();
  renderRecoSections();

  var box = $("#list"), empty = $("#empty");
  if (!shown.length){
    box.innerHTML = "";
    empty.hidden = false;
    renderEmpty();
    return;
  }
  empty.hidden = true;
  var h = "";
  for (var i = 0; i < shown.length; i++) h += prodRowHtml(shown[i]);
  box.innerHTML = h;
}
function renderEmpty(){
  var h = '<span class="em">🧺</span>'
    + '<b>찾는 품목이 없어요</b>'
    + (state.q ? '‘' + esc(state.q) + '’에 맞는 품목이 없습니다.' : '')
    + '<br><span class="em-sub">다른 이름으로 찾거나 가게(' + esc(STORE.tel) + ')로 물어봐 주세요. 없는 품목도 구해 드려요.</span>'
    + '<div class="em-act"><button type="button" data-clear-q>검색어 지우고 전체 보기</button></div>';
  $("#empty").innerHTML = h;
}
/* 상품 분류 메뉴 (업종과 별개) — 품목 수는 목록에서 직접 셉니다 */
function renderTabs(){
  var box = $("#tabs");
  if (!box) return;
  var searching = !!norm(state.q), h = "", prods = shopProducts();
  GROUPS.forEach(function(g){
    var n = g.key === "all" ? prods.length : prods.filter(function(p){ return groupOfProduct(p) === g.key; }).length;
    if (!n) return;
    var on = !searching && state.group === g.key;
    h += '<button type="button" role="tab" data-group="' + g.key + '" class="' + (on ? "on" : "") + '" aria-selected="' + on + '">'
      + '<span aria-hidden="true">' + g.emoji + '</span>' + esc(g.label) + ' <em>' + n + '</em></button>';
  });
  box.innerHTML = h;
}
function switchGroup(key){
  if (!groupDef(key)) return;
  state.group = key;
  if (state.q){ state.q = ""; $("#q").value = ""; $("#qClear").hidden = true; }
  renderList();
  var on = $("#tabs .on");
  if (on && on.scrollIntoView){ try { on.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" }); } catch (e) {} }
}

/* ────────────────────────────────────────────────
   2-1. 업종 — 추천·노출 순서만 바꿉니다 (구매 제한 없음 · 장바구니 그대로)
   ──────────────────────────────────────────────── */
function loadIndustry(){
  var k = "";
  try { k = localStorage.getItem(IND_KEY) || ""; } catch (e) {}
  state.ind = industryOf(k) ? k : "";
}
function setIndustry(key){
  var before = state.ind;
  state.ind = industryOf(key) ? key : "";
  state.recoAll = false;
  try { if (state.ind) localStorage.setItem(IND_KEY, state.ind); else localStorage.removeItem(IND_KEY); } catch (e) {}
  closeIndustrySheet();
  renderIndustryBar();
  renderList();             /* 장바구니(state.cart)는 건드리지 않습니다 */
  updateCartbar();
  if (before !== state.ind){
    var ind = industryOf(state.ind);
    toast((ind ? ind.short + " 추천으로 바꿨어요" : "업종 선택을 풀었어요") + " · 장바구니는 그대로예요");
    var rs = $("#recSec");
    if (ind && rs && rs.scrollIntoView) rs.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}
function renderIndustryBar(){
  var box = $("#indBar");
  if (!box) return;
  var ind = industryOf(state.ind);
  box.innerHTML = ind
    ? '<span class="ib-t"><span class="ib-emo" aria-hidden="true">' + ind.emoji + '</span><b>' + esc(ind.label) + '</b> 추천 중</span>'
      + '<button type="button" class="ib-btn" data-ind-open>업종 변경</button>'
    : '<span class="ib-t"><span class="ib-emo" aria-hidden="true">🏪</span>업종을 고르면 <b>맞춤 추천</b>이 먼저 보여요</span>'
      + '<button type="button" class="ib-btn on" data-ind-open>업종 고르기</button>';
}
function openIndustrySheet(){
  var sh = $("#indSheet");
  if (!sh) return;
  var h = "";
  INDUSTRIES.forEach(function(ind){
    var on = state.ind === ind.key;
    h += '<button type="button" data-ind="' + ind.key + '" class="' + (on ? "on" : "") + '" aria-pressed="' + on + '">'
      + '<span class="is-emo" aria-hidden="true">' + ind.emoji + '</span><b>' + esc(ind.label) + '</b>'
      + (on ? '<i>선택됨</i>' : '') + '</button>';
  });
  h += '<button type="button" data-ind="" class="none' + (state.ind ? '' : ' on') + '"><span class="is-emo" aria-hidden="true">🧺</span><b>선택 안 함</b><i>전체 상품만 보기</i></button>';
  $("#indList").innerHTML = h;
  sh.hidden = false;
  document.body.classList.add("noscroll");
}
function closeIndustrySheet(){
  var sh = $("#indSheet");
  if (sh) sh.hidden = true;
  document.body.classList.remove("noscroll");
}

/* 3·4·5. 업종 추천 · 업종 특가 · 자주 주문 — 검색 중에는 숨기고 검색 결과에 집중합니다 */
function renderRecoSections(){
  var searching = !!norm(state.q);
  renderRecoSec(searching);
  renderDealSec(searching);
  renderFreqSec(searching);
}
function renderRecoSec(searching){
  var box = $("#recSec");
  if (!box) return;
  if (searching){ box.hidden = true; return; }
  box.hidden = false;
  var ind = industryOf(state.ind);
  if (!ind){
    box.innerHTML = '<div class="rec-pick"><b>🏪 어떤 가게인지 고르시면</b><span>그 업종에서 많이 쓰는 식자재를 먼저 보여 드려요. 고르지 않아도 아래에서 모든 상품을 주문할 수 있어요.</span>'
      + '<div class="rp-chips">' + INDUSTRIES.map(function(x){ return '<button type="button" data-ind="' + x.key + '"><span aria-hidden="true">' + x.emoji + '</span>' + esc(x.short) + '</button>'; }).join("") + '</div></div>';
    return;
  }
  var list = availFirst(recoOrder(ind.key).map(byId).filter(function(p){ return p && !p.hidden; }));
  var more = list.length - RECO_SHOW;
  var shown = state.recoAll ? list : list.slice(0, RECO_SHOW);
  var h = '<div class="rec-head"><h2>' + ind.emoji + ' ' + esc(ind.short) + ' 추천 식자재</h2><span>' + list.length + '개</span></div>'
    + '<p class="rec-sub">추천은 순서만 바꿔 보여 드려요 · 다른 상품도 아래 전체 목록·검색에서 모두 주문할 수 있어요</p>';
  shown.forEach(function(p){ h += prodRowHtml(p); });
  if (more > 0) h += '<button type="button" class="rec-more" data-reco-more>' + (state.recoAll ? '추천 접기' : '추천 ' + more + '개 더 보기') + '</button>';
  box.innerHTML = h;
}
function renderDealSec(searching){
  var box = $("#dealSec");
  if (!box) return;
  var ind = industryOf(state.ind);
  var list = (!searching && ind) ? availFirst(recoDeals(ind.key).map(byId).filter(function(p){ return p && !p.hidden; })) : [];
  box.hidden = !list.length;
  if (!list.length){ box.innerHTML = ""; return; }
  var h = '<div class="rec-head"><h2>🔥 ' + esc(ind.short) + ' 특가</h2><span>' + list.length + '개</span></div>';
  list.forEach(function(p){ h += prodRowHtml(p); });
  box.innerHTML = h;
}

/* 자주 주문하는 상품 — 이 기기에서 보낸 주문을 셉니다 (처음엔 지난 주문으로 채움) */
function readFreq(){
  var d = null;
  try { d = JSON.parse(localStorage.getItem(FREQ_KEY) || "null"); } catch (e) { d = null; }
  if (d && typeof d === "object" && !Array.isArray(d)) return d;
  var out = {};
  var last = null;
  try { last = JSON.parse(localStorage.getItem(LAST_KEY) || "null"); } catch (e) { last = null; }
  if (last && Array.isArray(last.items)){
    last.items.forEach(function(it){ if (it && it.pid) out[it.pid] = { n: 1, q: Number(it.qty) || 0, at: Number(last.at) || 0 }; });
  }
  return out;
}
function bumpFreq(items, at){
  var d = readFreq();
  (items || []).forEach(function(it){
    if (!it || !it.pid) return;
    var x = d[it.pid] || { n: 0, q: 0, at: 0 };
    x.n += 1; x.q += Number(it.qty) || 0; x.at = at || Date.now();
    d[it.pid] = x;
  });
  var keys = Object.keys(d);
  if (keys.length > 80){
    keys.sort(function(a, b){ return (d[b].n - d[a].n) || (d[b].at - d[a].at); });
    keys.slice(80).forEach(function(k){ delete d[k]; });
  }
  try { localStorage.setItem(FREQ_KEY, JSON.stringify(d)); } catch (e) {}
}
function freqProducts(){
  var d = readFreq();
  return Object.keys(d).filter(function(id){ var p = byId(id); return p && !p.hidden; })
    .sort(function(a, b){ return (d[b].n - d[a].n) || (d[b].at - d[a].at); })
    .slice(0, 8).map(byId);
}
function renderFreqSec(searching){
  var box = $("#freqSec");
  if (!box) return;
  var list = searching ? [] : availFirst(freqProducts());
  var items = lastOrderItems();
  box.hidden = !list.length && !items.length;
  if (box.hidden){ box.innerHTML = ""; return; }
  var h = '<div class="rec-head"><h2>🔁 자주 주문하는 상품</h2><span>' + list.length + '개</span></div>';
  if (items.length) h += '<div class="reobox in" id="reorderBox"></div>';
  list.forEach(function(p){ h += prodRowHtml(p); });
  box.innerHTML = h;
  renderReorder();
}

/* ── 지난 주문 그대로 담기 (거래처는 매번 비슷하게 시킨다) ── */
function lastOrderItems(){
  var d = null;
  try { d = JSON.parse(localStorage.getItem(LAST_KEY) || "null"); } catch (e) { d = null; }
  if (!d || !Array.isArray(d.items)) return [];
  return d.items.filter(function(it){ return it && byId(it.pid) && !byId(it.pid).soldout && Number(it.qty) > 0; });
}
function renderReorder(){
  var box = $("#reorderBox");
  if (!box) return;
  var items = lastOrderItems();
  box.hidden = !items.length;
  if (!items.length){ box.innerHTML = ""; return; }
  var names = items.slice(0, 2).map(function(it){ return byId(it.pid).name; }).join(" · ") + (items.length > 2 ? " 외 " + (items.length - 2) + "종" : "");
  box.innerHTML = '<button type="button" class="reorder" data-reorder><span class="ro-ico" aria-hidden="true">🔁</span>'
    + '<span class="ro-t"><b>지난 주문 그대로 담기</b><small>' + esc(names) + '</small></span><span class="ro-go" aria-hidden="true">담기 ›</span></button>';
}
function reorderLast(){
  var items = lastOrderItems();
  if (!items.length){ toast("지난 주문이 없어요"); return; }
  items.forEach(function(it){ state.cart[it.pid] = Math.min(stockCap(byId(it.pid)), (state.cart[it.pid] || 0) + Math.floor(Number(it.qty))); });
  saveCart();
  renderList(); renderCart(); updateCartbar();
  toast("지난 주문 " + items.length + "종을 담았어요 · 지금 가격으로 계산돼요");
  setView("cart");
}

/* ────────────────────────────────────────────────
   3. 장바구니 화면
   ──────────────────────────────────────────────── */
function minBoxHtml(withBar){
  var req = catRequirements();
  if (!req.length) return "";
  var r = req[0], ok = r.gap === 0, pct = Math.min(100, Math.round(r.total / r.min * 100));
  return '<section class="minsec"><h2 class="sec-t">배송 지역 · 최소주문</h2>'
    + areaChipsHtml()
    + '<div class="minbox' + (ok ? " ok" : "") + '">'
    +   '<div class="minhead"><b>' + (isOutArea() ? '🚚 원주 시내권 밖 · 퀵 배송' : '🛵 원주 시내 무료배달') + '</b><span>' + money(r.total) + ' / ' + money(r.min) + '원</span></div>'
    +   (withBar ? '<div class="bar"><i style="width:' + pct + '%"></i></div>' : "")
    +   '<p class="minnote">' + (ok ? (isOutArea() ? "최소주문금액을 채웠어요 · 퀵으로 보내 드려요" : "최소주문금액을 채웠어요 · 무료배달로 받아요") : money(r.gap) + "원 더 담으면 주문할 수 있어요 (품목 구분 없이 합산)") + '</p>'
    + '</div></section>';
}
function renderCart(){
  var lines = cartLines();
  var body = $("#cartBody");
  var btn = $("#toCheckout");
  if (!lines.length){
    body.innerHTML = '<div class="empty cart-empty"><span class="em">🛒</span><b>장바구니가 비어 있어요</b>'
      + '딸기·과일·야채를 담아 보세요.<br><span class="em-sub">원주 시내는 5만 원 이상 무료배달 · 시내권 밖은 10만 원 이상 퀵 배송이에요.</span>'
      + '<div class="em-act"><button type="button" data-go-shop>상품 보러 가기</button>'
      + (lastOrderItems().length ? '<button type="button" data-reorder>🔁 지난 주문 그대로 담기</button>' : '') + '</div></div>';
    btn.disabled = true;
    btn.textContent = "품목을 담아 주세요";
    return;
  }
  var h = mwfBannerHtml() + '<section class="clines">';
  lines.forEach(function(l){
    h += '<article class="cline" data-pid="' + esc(l.p.id) + '">'
      +   thumbHtml(l.p, "cth")
      +   '<div class="cinfo">'
      +     '<h3>' + esc(l.p.name) + '</h3>'
      +     '<p class="cunit">' + esc(l.p.unit) + '</p>'
      +     (l.p.mwfAfternoonOnly ? '<p class="pmwf sm">월·수·금 오후배송 · 오전불가</p>' : '')
      +     (l.p.priceType === "estimate" ? '<p class="price-note">예상 단가, 확정 후 안내</p>' : '')
      +     '<div class="cbot">'
      +       stepperHtml(l.p.id, l.qty, "sm")
      +       '<b class="csum">' + (l.excluded ? '<span class="excluded-note">가격 초과로 제외</span>' : money(l.sum) + '원') + '</b>'
      +     '</div>'
      +   '</div>'
      +   '<button type="button" class="cdel" data-del aria-label="' + esc(l.p.name) + ' 빼기">✕</button>'
      + '</article>';
  });
  h += '</section>';
  h += '<section class="csum-box"><div class="srow"><span>상품 합계</span><b>' + money(subtotal()) + '원</b></div>'
    + '<div class="srow"><span>배달비</span><b>' + feeText() + '</b></div>'
    + '<div class="srow tot"><span>결제 금액</span><b>' + money(subtotal()) + '원</b></div></section>';
  h += minBoxHtml(true);
  h += '<p class="payhint">🏦 결제는 <b>무통장입금</b>만 받아요. 입금이 확인되면 준비를 시작합니다.</p>';
  body.innerHTML = h;

  var ok = canOrder();
  btn.disabled = !ok;
  btn.textContent = ok ? money(subtotal()) + '원 주문서 작성' : shortGapText() || "최소주문금액을 확인해 주세요";
}

/* ────────────────────────────────────────────────
   4. 받는 날짜 · 시간
   ──────────────────────────────────────────────── */
function kstDate(offsetDays){
  var d = new Date(Date.now() + 9 * 3600000 + (offsetDays || 0) * 86400000);
  return d.toISOString().slice(0, 10);
}
function kstHour(){
  return new Date(Date.now() + 9 * 3600000).getUTCHours();
}
/* 2026-11-29 밤 사장님: 주문은 언제든 받습니다.
   과일·확정 단가 품목은 아무 때나 주문해도 다음날 배달,
   확정 아닌 야채(전날 발주 품목 · isPreorder)만 밤 10시(KST)까지 주문해야 다음날 배달이고
   10시가 지나 담으면 모레부터 받을 수 있어요. 자정이 지나면 다시 '오늘 주문 → 내일 배달'입니다. */
var CUTOFF_HOUR = 22;
var CLOSE_MSG = "확정 아닌 야채는 밤 10시까지 주문해야 다음날 배달돼요";
var DONE_BY_MSG = "웬만하면 오후 3시 이전에 배송이 모두 완료됩니다";
function preorderLate(){ return kstHour() >= CUTOFF_HOUR; }
function cartHasPreorder(){
  for (var id in state.cart){ var p = byId(id); if (p && !p.soldout && state.cart[id] > 0 && isPreorder(p)) return true; }
  return false;
}
/* 장바구니에 확정 아닌 야채가 있고 밤 10시가 지났으면 하루 더 뒤부터 받습니다 */
function cutoffPassed(){ return preorderLate() && cartHasPreorder(); }
function weekdayOf(ymd){ var p = String(ymd || "").split("-"); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay(); }
function isNoDeliveryDay(ymd){ return NO_DELIVERY_DAYS.indexOf(weekdayOf(ymd)) > -1; }
function earliestFrom(off){
  while (isNoDeliveryDay(kstDate(off)) && off < 9) off++;
  return kstDate(off);
}
function earliestDate(){ return earliestFrom(cutoffPassed() ? 2 : 1); }

/* ── 태금유통 등 월·수·금 오후배송 전용 상품 (2026-11-30 사장님) ──
   mwfAfternoonOnly 인 품목이 장바구니에 1개라도 있으면
   받는 날짜는 월·수·금만, 배송 시간대는 오후만 고를 수 있습니다 (오전 배송 불가).
   그런 품목이 없으면 지금까지처럼 아무 요일·오전 시간대도 그대로 고를 수 있습니다. */
var MWF_DAYS = [1, 3, 5];                 /* 월·수·금 */
var MWF_SLOTS = ["13-15", "15-17"];       /* 오후 1~3시 · 오후 3~5시 */
function cartHasMwf(){
  for (var id in state.cart){ var p = byId(id); if (p && !p.soldout && state.cart[id] > 0 && p.mwfAfternoonOnly) return true; }
  return false;
}
function isMwfDay(ymd){ return MWF_DAYS.indexOf(weekdayOf(ymd)) > -1; }
function mwfEarliestDate(){
  var off = cutoffPassed() ? 2 : 1;
  while (off < 15 && (isNoDeliveryDay(kstDate(off)) || !isMwfDay(kstDate(off)))) off++;
  return kstDate(off);
}
/* 받는 날짜의 가장 빠른 날 — 월·수·금 상품이 있으면 월·수·금 중에서 고릅니다 */
function earliestPick(){ return cartHasMwf() ? mwfEarliestDate() : earliestDate(); }
/* 희망 수령 시간에 오전이 적혀 있는지 (월·수·금 오후배송과 어긋나는지 확인용) */
function wishIsMorning(s){
  var t = String(s || "").replace(/\s+/g, "");
  if (!t) return false;
  if (/오전|아침|새벽/.test(t)) return true;
  if (/오후|낮|점심|저녁|밤|아무/.test(t)) return false;
  var m = t.match(/([0-9]{1,2})시/);
  if (m){ var h = Number(m[1]); return h >= 1 && h <= 11; }
  return false;
}
function mwfBannerHtml(){
  if (!cartHasMwf()) return "";
  return '<div class="mwfnote" role="note">'
    + '<b>🗓 이 주문은 월·수·금 오후에만 배달돼요</b>'
    + '<span>오전 배송이 안 되는 상품(<b>태금유통 수입과일</b>)이 담겨 있어 <b>월·수·금 오후 1~5시</b>에만 받을 수 있어요. 다른 날이나 오전에 받으시려면 그 상품을 빼 주세요.</span>'
    + '</div>';
}
function chipDateLabel(ymd){
  var p = String(ymd || "").split("-");
  if (p.length !== 3) return "";
  var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  return (d.getMonth() + 1) + "/" + d.getDate() + "(" + ["일", "월", "화", "수", "목", "금", "토"][d.getDay()] + ")";
}
/* 받는 날짜 빠른 선택 — 월·수·금 상품이 담겼을 때만 보이고, 화·목·토·일은 누를 수 없게 둡니다 */
function renderDateChips(){
  var box = $("#fDateChips");
  if (!box) return;
  if (!cartHasMwf()){ box.innerHTML = ""; box.hidden = true; return; }
  var cur = fieldVal("#fDate"), base = cutoffPassed() ? 2 : 1, h = "", shown = 0, mwfShown = 0;
  for (var off = base; off < base + 14; off++){
    var ymd = kstDate(off), ok = isMwfDay(ymd) && !isNoDeliveryDay(ymd);
    /* 앞 일주일은 비활성 날짜까지 보여 주고, 그 뒤로는 월·수·금이 3개 모일 때까지만 */
    if (shown >= 6 && (!ok || mwfShown >= 3)) break;
    h += '<button type="button" data-date="' + ymd + '"' + (ok ? "" : ' disabled') + ' class="' + (cur === ymd ? "on" : (ok ? "" : "off")) + '">'
      + chipDateLabel(ymd) + '</button>';
    shown++;
    if (ok) mwfShown++;
  }
  box.innerHTML = h;
  box.hidden = false;
}
function dateLabel(ymd){
  var p = String(ymd || "").split("-");
  if (p.length !== 3) return "";
  var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  var w = ["일", "월", "화", "수", "목", "금", "토"][d.getDay()];
  return (d.getMonth() + 1) + "월 " + d.getDate() + "일(" + w + ")";
}
function cutoffLabel(){
  var next = dateLabel(earliestFrom(1));
  var late = dateLabel(earliestFrom(2));
  if (preorderLate() && late !== next) return "지금 주문하면 과일·확정 품목 " + next + " 배달 · 확정 아닌 야채는 " + late + " 배달";
  if (preorderLate()) return "지금 주문하면 " + next + " 배달";
  return "지금 주문하면 " + next + " 배달 · 확정 아닌 야채는 밤 10시 마감";
}
/* 상단 배너 · 히어로 마감 문구 · 주문 버튼을 지금 시각(KST)에 맞춥니다 */
var lastClosed = null;
function renderCloseState(force){
  var closed = preorderLate();
  if (!force && closed === lastClosed) return;
  lastClosed = closed;
  var bar = $("#closeBar");
  if (bar) bar.classList.toggle("late", closed);
  var sub = $("#closeBarSub");
  if (sub) sub.textContent = closed ? "밤 10시가 지나 확정 아닌 야채는 모레 배달 · 과일·확정 품목은 지금 주문해도 내일 배달돼요" : DONE_BY_MSG;
  var cn = $("#cutoffNote");
  if (cn){ cn.textContent = cutoffLabel(); cn.classList.toggle("late", closed); }
  if (state.biz){
    if (state.view === "cart") renderCart();
    if (state.view === "checkout") renderCheckout();
  }
}
var TIMES = [
  { v: "07-09", label: "오전 7~9시 (오픈 전)" },
  { v: "09-11", label: "오전 9~11시" },
  { v: "11-13", label: "오전 11시~오후 1시" },
  { v: "13-15", label: "오후 1~3시" },
  { v: "15-17", label: "오후 3~5시" },
  { v: "call",  label: "시간 협의 (전화로)" }
];
/* 희망 수령 시간 — 손님이 '몇 시쯤' 받고 싶은지 고르거나 직접 적습니다 (h: 받는 시간대 맞추기용) */
var WISH_CHIPS = [
  { t: "오전 7시", h: 7 }, { t: "오전 8시", h: 8 }, { t: "오전 9시", h: 9 }, { t: "오전 10시", h: 10 },
  { t: "오전 11시", h: 11 }, { t: "낮 12시", h: 12 }, { t: "오후 1시", h: 13 }, { t: "오후 2시", h: 14 },
  { t: "오후 3시", h: 15 }, { t: "아무 때나", h: -1 }
];
function slotForHour(h){
  if (h < 0) return "";
  if (h < 9) return "07-09";
  if (h < 11) return "09-11";
  if (h < 13) return "11-13";
  if (h < 15) return "13-15";
  return "15-17";
}
function renderWishChips(){
  var box = $("#wishChips");
  if (!box) return;
  var cur = fieldVal("#fWish");
  /* 월·수·금 오후배송이면 오후 시간대 칩만 보여 줍니다 */
  var chips = cartHasMwf() ? WISH_CHIPS.filter(function(c){ return c.h < 0 || c.h >= 13; }) : WISH_CHIPS;
  /* 월·수·금 오후배송이면 직접 적기 예시도 오후로 */
  var inp = $("#fWish");
  if (inp) inp.placeholder = cartHasMwf() ? "직접 적기 · 예) 오후 2시쯤" : "직접 적기 · 예) 오전 8시 30분쯤";
  box.innerHTML = chips.map(function(c){
    var on = cur === c.t;
    return '<button type="button" data-wish="' + esc(c.t) + '" data-wish-h="' + c.h + '" class="' + (on ? "on" : "") + '" aria-pressed="' + on + '">' + esc(c.t) + '</button>';
  }).join("");
}
function timeLabel(v){
  for (var i = 0; i < TIMES.length; i++) if (TIMES[i].v === v) return TIMES[i].label;
  return "";
}

/* ────────────────────────────────────────────────
   5. 주문서 화면
   ──────────────────────────────────────────────── */
function renderCheckout(){
  var lines = cartLines();
  var sum = subtotal();

  var h = "";
  lines.forEach(function(l){
    var cond = l.condition;
    h += '<div class="ckline ' + (l.excluded ? 'ck-excluded' : '') + '"><span class="n">' + esc(l.p.name) + ' <i>' + esc(l.p.unit) + '</i> × ' + l.qty + '</span>'
      + '<b>' + (l.excluded ? '가격 초과로 제외' : money(l.sum) + '원') + '</b></div>'
      + (l.p.priceType === "estimate" ? '<p class="price-note ck-price-note">예상 단가, 확정 후 안내 · 현재 ' + money(l.price) + '원</p>' : '')
      + '<div class="item-condition" data-condition="' + esc(l.p.id) + '">'
      +   '<label class="condition-max">최고 단가 제한 (선택)'
      +     '<input type="number" inputmode="numeric" min="1" step="100" data-max-price="' + esc(l.p.id) + '" value="' + (cond.maxPrice == null ? '' : esc(cond.maxPrice)) + '" placeholder="제한 없음">'
      +   '</label>'
      +   '<label class="condition-any"><input type="checkbox" data-any-price="' + esc(l.p.id) + '"' + (cond.anyPrice ? ' checked' : '') + '> 단가와 관계없이 수령</label>'
      + '</div>';
  });
  $("#ckLines").innerHTML = h;
  $("#ckSub").textContent = money(sum) + "원";
  if ($("#ckFee")) $("#ckFee").textContent = feeText();
  $("#ckTotal").textContent = money(sum) + "원";
  $("#ckBank").innerHTML = bankBoxHtml(sum);
  $("#ckMin").innerHTML = minBoxHtml(true);
  $("#ckMin").hidden = !catRequirements().length;

  /* 월·수·금 오후배송 상품이 담겨 있으면 장바구니와 주문서 위에 안내를 띄웁니다 */
  var mwf = cartHasMwf();
  if ($("#ckMwf")) $("#ckMwf").innerHTML = mwfBannerHtml();

  var dIn = $("#fDate");
  var min = earliestPick();
  dIn.min = min;
  /* 월·수·금 상품이 있으면 월·수·금이 아닌 날(화·목·토·일)은 가장 빠른 월·수·금으로 맞춥니다 */
  if (!dIn.value || dIn.value < min || isNoDeliveryDay(dIn.value) || (mwf && !isMwfDay(dIn.value))) dIn.value = min;
  $("#fDateHint").textContent = mwf
    ? "월·수·금 오후배송 상품이 담겨 있어 받는 날은 월·수·금만 고를 수 있어요 · 가장 빠른 날 " + dateLabel(min) + " 오후"
    : (cutoffPassed()
      ? "밤 10시가 지나 확정 아닌 야채가 있어 " + dateLabel(min) + "부터 받을 수 있어요 · 그 야채를 빼면 " + dateLabel(earliestFrom(1)) + "에 받을 수 있어요"
      : "지금 주문하면 " + dateLabel(min) + "에 받을 수 있어요 (확정 아닌 야채는 밤 10시 마감 · 일요일은 배달 쉼)");
  renderDateChips();
  renderTimeOptions();

  var ok = canOrder();
  var btn = $("#payBtn");
  btn.disabled = !ok;
  btn.textContent = ok ? money(sum) + "원 주문하기" : (shortGapText() || "품목을 담아 주세요");
  $("#payWarn").hidden = ok;
  $("#payWarn").textContent = ok ? "" : ("최소주문금액을 채워야 주문할 수 있어요 · " + shortGapText());
}
function renderTimeOptions(){
  var sel = $("#fTime");
  if (!sel) return;
  var prev = String(sel.value || ""), mwf = cartHasMwf();
  var h = '<option value="">받는 시간을 골라 주세요</option>';
  TIMES.forEach(function(t){
    var off = mwf && MWF_SLOTS.indexOf(t.v) < 0;   /* 월·수·금 오후배송은 오전 시간대를 고를 수 없습니다 */
    h += '<option value="' + t.v + '"' + (off ? ' disabled' : '') + '>' + t.label + (off ? ' · 월·수·금 오후배송은 오후만' : '') + '</option>';
  });
  sel.innerHTML = h;
  if (mwf) sel.value = MWF_SLOTS.indexOf(prev) > -1 ? prev : MWF_SLOTS[0];
  else sel.value = (prev && timeLabel(prev)) ? prev : "07-09";
  renderWishChips();
}
function fieldVal(id){ var el = $(id); return el ? String(el.value || "").trim() : ""; }
function bad(el, on){ if (el) el.classList.toggle("bad", !!on); }

function readForm(){
  return {
    shop: fieldVal("#fShop"),
    manager: fieldVal("#fManager"),
    phone: fieldVal("#fPhone"),
    addr: fieldVal("#fAddr"),
    date: fieldVal("#fDate"),
    time: fieldVal("#fTime"),
    wish: fieldVal("#fWish"),
    memo: fieldVal("#fMemo"),
    receiptType: fieldVal("#fReceipt") || "none",
    taxEmail: fieldVal("#fTaxEmail"),
    receiptNo: fieldVal("#fReceiptNo"),
    depositor: fieldVal("#fDepositor"),
    regular: !!( $("#fRegular") && $("#fRegular").checked ),
    regularDays: $$("#regDays button.on").map(function(b){ return b.getAttribute("data-rday"); }),
    agree: !!( $("#fAgree") && $("#fAgree").checked ),
    payAgree: !!( $("#fPayAgree") && $("#fPayAgree").checked )
  };
}
function receiptLabel(t){
  if (t === "invoice") return "계산서(면세)";
  if (t === "expense") return "현금영수증 지출증빙(사업자번호)";
  if (t === "income") return "소득공제(휴대폰번호)";
  return "";
}
function validate(f){
  var firstBad = null;
  function mark(id, cond){
    var el = $(id);
    bad(el, !cond);
    if (!cond && !firstBad) firstBad = el;
    return cond;
  }
  var ok = true;
  ok = mark("#fShop", f.shop.length > 0) && ok;
  ok = mark("#fManager", f.manager.length > 0) && ok;
  ok = mark("#fPhone", f.phone.replace(/[^0-9]/g, "").length >= 9) && ok;
  ok = mark("#fAddr", f.addr.length >= 5) && ok;
  var mwf = cartHasMwf();
  ok = mark("#fDate", !!f.date && f.date >= earliestPick() && !isNoDeliveryDay(f.date) && !(mwf && !isMwfDay(f.date))) && ok;
  ok = mark("#fTime", !!f.time && !(mwf && MWF_SLOTS.indexOf(f.time) < 0)) && ok;
  ok = mark("#fWish", f.wish.length > 0 && !(mwf && wishIsMorning(f.wish))) && ok;
  if (f.receiptType !== "none"){
    var digits = String(f.receiptNo || "").replace(/[^0-9]/g, "");
    ok = mark("#fReceiptNo", digits.length >= 10) && ok;
  } else {
    bad($("#fReceiptNo"), false);
  }
  if (!f.agree){ $("#agreeBox").classList.add("bad"); ok = false; }
  else $("#agreeBox").classList.remove("bad");
  /* 미수금 불가 · 당일 결제 원칙 — 동의해야 주문됩니다 */
  if (!f.payAgree){ $("#payAgreeBox").classList.add("bad"); ok = false; }
  else $("#payAgreeBox").classList.remove("bad");

  if (!ok && !firstBad){
    var ab = !f.agree ? $("#agreeBox") : $("#payAgreeBox");
    if (ab && ab.scrollIntoView) ab.scrollIntoView({ behavior: "smooth", block: "center" });
    toast(!f.agree ? "주문 조건 확인에 체크해 주세요" : "미수금 불가 · 당일 결제 원칙에 동의해 주세요");
  }
  if (!ok && firstBad){
    var msg = "주문 정보를 확인해 주세요";
    if (firstBad === $("#fWish")) msg = (mwf && wishIsMorning(f.wish)) ? "월·수·금 오후배송 상품이 있어 오전 수령은 어려워요 · 오후로 적어 주세요" : "희망 수령 시간을 골라 주시거나 직접 적어 주세요";
    else if (firstBad === $("#fDate")) msg = (f.date && isNoDeliveryDay(f.date)) ? "일요일은 배달이 쉬어요 · 다른 날을 골라 주세요" : ((mwf && f.date && !isMwfDay(f.date)) ? "월·수·금 오후배송 상품이 있어 월·수·금만 받을 수 있어요" : "받는 날짜를 확인해 주세요");
    else if (firstBad === $("#fTime")) msg = mwf ? "월·수·금 오후배송 상품은 오후 1~5시 시간대만 고를 수 있어요" : "받는 시간을 골라 주세요";
    else if (firstBad === $("#fReceiptNo")) msg = (f.receiptType === "income" ? "현금영수증 휴대폰번호를 확인해 주세요" : "사업자번호 10자리를 확인해 주세요");
    firstBad.focus();
    toast(msg);
  }
  return ok;
}
function saveCustomer(f){
  try {
    localStorage.setItem(CUST_KEY, JSON.stringify({
      shop: f.shop, manager: f.manager, phone: f.phone, addr: f.addr,
      receiptType: f.receiptType, receiptNo: f.receiptNo, taxEmail: f.taxEmail, depositor: f.depositor
    }));
  } catch (e) {}
}
function loadCustomer(){
  var d = null;
  try { d = JSON.parse(localStorage.getItem(CUST_KEY) || "null"); } catch (e) { d = null; }
  if (!d || typeof d !== "object") return;
  if (d.shop) $("#fShop").value = d.shop;
  if (d.manager) $("#fManager").value = d.manager;
  if (d.phone) $("#fPhone").value = d.phone;
  if (d.addr) $("#fAddr").value = d.addr;
  if (d.receiptType) $("#fReceipt").value = d.receiptType;
  if (d.receiptNo) $("#fReceiptNo").value = d.receiptNo;
  if (d.taxEmail && $("#fTaxEmail")) $("#fTaxEmail").value = d.taxEmail;
  if (d.depositor) $("#fDepositor").value = d.depositor;
  toggleReceipt();
}
function toggleReceipt(){
  var t = fieldVal("#fReceipt") || "none";
  var box = $("#receiptNoBox");
  box.hidden = (t === "none");
  var lb = $("#fReceiptNoLabel");
  if (lb) lb.textContent = (t === "income") ? "휴대폰번호" : "사업자번호";
  var em = $("#taxEmailBox");
  if (em) em.hidden = (t !== "invoice");
  if (t === "invoice" || t === "expense"){
    $("#fReceiptNo").placeholder = "사업자번호 10자리";
    $("#fReceiptNo").inputMode = "numeric";
    /* 확인한 사업자번호를 그대로 채워 둡니다 */
    var rn = $("#fReceiptNo");
    if (rn && state.biz && !String(rn.value || "").trim()) rn.value = bizDigits(state.biz.bizNo);
  } else if (t === "income"){
    $("#fReceiptNo").placeholder = "휴대폰번호 (숫자만)";
    $("#fReceiptNo").inputMode = "numeric";
  }
}
function two(n){ return (n < 10 ? "0" : "") + n; }

function submitOrder(){
  /* 입장 확인이 없거나 이용 제한 사업자가 되었으면 주문을 받지 않습니다 */
  if (!state.biz || bizBlocked(state.biz.bizNo)){
    logoutBiz();
    showGate(null, BLOCKED_MSG);
    return;
  }
  /* 사장님 허락 명단에 없는 사업자는 주문도 받지 않습니다 */
  if (!bizApproved(state.biz.bizNo)){
    var pend = state.biz;
    showGate(pend, false);
    gatePending(pend);
    return;
  }
  /* 화면을 열어 둔 채 밤 10시가 지났으면 받는 날짜를 다시 맞춘 뒤 확인합니다 (validate 가 날짜를 봅니다) */
  renderCloseState(false);
  if (!canOrder()){ toast(shortGapText() || "최소주문금액을 확인해 주세요"); return; }
  var f = readForm();
  if (!validate(f)) return;

  /* 사장님이 등록한 차단 명단까지 한 번 더 확인 — 걸리면 주문을 받지 않습니다 */
  var payBtn = $("#payBtn");
  if (payBtn){ payBtn.disabled = true; payBtn.textContent = "확인 중…"; }
  checkBizBlocked(state.biz.bizNo).then(function(blocked){
    if (blocked){
      logoutBiz();
      showGate(null, BLOCKED_MSG);
      return;
    }
    if (f.date < earliestPick()){ toast("받는 날짜를 다시 확인해 주세요 · " + dateLabel(earliestPick()) + "부터 받을 수 있어요"); renderCheckout(); return; }
    placeOrder(f);
  });
}

function placeOrder(f){
  var now = new Date();
  var ymd = String(now.getFullYear()) + two(now.getMonth() + 1) + two(now.getDate());
  var no = ORDER_PREFIX + ymd + "-" + String(Math.floor(Math.random() * 900000) + 100000);
  var slotLabel = dateLabel(f.date) + " " + timeLabel(f.time);
  var lines = cartLines();
  var sum = subtotal();
  var items = lines.map(function(l){
    return {
      pid: l.p.id, oi: 0, qty: l.qty,
      name: l.p.name, unit: l.p.unit, opt: "",
      price: l.price, sum: l.sum, priceType: l.p.priceType === "estimate" ? "estimate" : "fixed", preorder: isPreorder(l.p),
      mwf: !!l.p.mwfAfternoonOnly,
      validUntil: l.p.validUntil || "", maxPrice: l.condition.maxPrice, anyPrice: l.condition.anyPrice,
      excluded: l.excluded, excludeReason: l.excluded ? "가격 초과로 제외" : ""
    };
  });

  var ord = {
    no: no, at: now.getTime(),
    time: two(now.getHours()) + ":" + two(now.getMinutes()),
    channel: CHANNEL, channelLabel: "반곡점 카페·식당 납품", branch: BRANCH,
    mode: "delivery", zone: isOutArea() ? "out" : "city", zoneLabel: areaLabel(),
    slot: (f.date === kstDate(1) ? "tomorrow_am" : "bulk_" + String(f.date).replace(/-/g, "")),
    slotLabel: slotLabel, eta: slotLabel,
    deliverDate: f.date, deliverTime: f.time,
    /* 월·수·금 오후배송 전용 상품이 포함된 주문인지 (사장님 화면·기록용) */
    mwfAfternoon: cartHasMwf(),
    wishTime: f.wish,             /* 희망 수령 시간 (손님이 고르거나 직접 적은 값) */
    sub: sum, disc: 0, pay: "무통장입금", total: sum,
    name: f.shop + " (" + f.manager + ")",
    shopName: f.shop, manager: f.manager, phone: f.phone,
    addr: f.addr,
    memo: (f.regular ? "[정기 납품 희망" + (f.regularDays.length ? " · 매주 " + f.regularDays.join("·") : "") + "] " : "") + f.memo,
    regular: f.regular ? { days: f.regularDays } : null,
    depositor: f.depositor,
    receiptType: f.receiptType,
    receiptNo: (f.receiptType !== "none" ? String(f.receiptNo || "").replace(/[^0-9]/g, "") : ""),
    receiptLabel: receiptLabel(f.receiptType),
    taxEmail: (f.receiptType === "invoice" ? String(f.taxEmail || "").trim() : ""),
    /* 사업자 확인 정보 — 가벼운 값만 넣습니다 (사진 데이터는 보내지 않음) */
    bizNo: state.biz.bizNo,
    bizCertName: state.biz.bizCertName,
    bizCertAttached: !!state.biz.bizCertAttached,
    /* 업종 — 추천·집계용 기록일 뿐 주문 가능 상품과는 관계없음 */
    industry: state.ind || "",
    industryLabel: (industryOf(state.ind) || {}).label || "",
    items: items,
    /* 미수금 불가 · 무조건 당일 결제 원칙 동의 · 결제 상태(관리자에서 입금 확인) */
    payRuleAgreed: true, payRuleAt: now.getTime(),
    paid: false, paidAt: null,
    status: "received", statusAt: now.getTime()
  };

  var btn = $("#payBtn");
  btn.disabled = true;
  btn.textContent = "주문 접수 중…";

  state.order = ord;
  var settled = false;
  var guard = setTimeout(function(){ finish(null); }, 12000);
  function finish(saved){
    if (settled) return;
    settled = true;
    clearTimeout(guard);
    renderDone(ord, saved);
    setView("done");
    pushNewOrderAlert(ord);
    saveCustomer(f);
    try { localStorage.setItem(LAST_KEY, JSON.stringify({ at: ord.at, items: items.map(function(it){ return { pid: it.pid, qty: it.qty }; }) })); } catch (e) {}
    bumpFreq(items, ord.at);
    state.cart = {};
    saveCart();
    renderList();
    updateCartbar();
  }
  pushOrder(ord).then(function(saved){ finish(saved); });
}

/* ────────────────────────────────────────────────
   6. 주문 완료 화면
   ──────────────────────────────────────────────── */
function renderDone(ord, saved){
  var h = '<div class="dchk">✓</div>'
    + '<h1>주문이 접수됐어요</h1>'
    + '<p class="sub">가게에서 내용을 확인한 뒤 준비합니다.<br><span>입금이 확인되면 배달을 시작해요.</span></p>';
  if (saved === false){
    h += '<div class="dsave">⚠️ 주문이 가게 화면에 바로 저장되지 않았어요. 가게(' + esc(STORE.tel) + ')로 전화 주시면 바로 확인해 드립니다.</div>';
  } else if (saved === null){
    h += '<div class="dsave">주문 저장을 확인하지 못했어요. 잠시 뒤에도 가게 화면에 주문이 보이지 않으면 가게(' + esc(STORE.tel) + ')로 전화 주세요.</div>';
  }
  h += '<div class="dcard">'
    + '<div class="drow"><span>주문번호</span><b class="dno">' + esc(ord.no) + '</b>'
    +   '<button type="button" class="dcopy" data-copy-order="' + esc(ord.no) + '">복사</button></div>'
    + '<div class="drow"><span>받는 날</span><b>' + esc(ord.slotLabel) + '</b></div>'
    + (ord.mwfAfternoon ? '<div class="drow"><span>배송 안내</span><b>월·수·금 오후배송 상품 포함</b></div>' : '')
    + (ord.wishTime ? '<div class="drow"><span>희망 수령</span><b>' + esc(ord.wishTime) + '</b></div>' : '')
    + '<div class="drow"><span>상호</span><b>' + esc(ord.shopName) + ' · ' + esc(ord.manager) + '</b></div>'
    + (ord.bizNo ? '<div class="drow"><span>사업자번호</span><b>' + esc(ord.bizNo) + '</b></div>' : '')
    + '<div class="drow"><span>연락처</span><b>' + esc(ord.phone) + '</b></div>'
    + '<div class="drow"><span>배달 주소</span><b>' + esc(ord.addr) + '</b></div>'
    + (ord.memo ? '<div class="drow"><span>요청사항</span><b>' + esc(ord.memo) + '</b></div>' : '')
    + (ord.receiptNo ? '<div class="drow"><span>증빙</span><b>' + esc(ord.receiptLabel) + ' ' + esc(ord.receiptNo) + (ord.taxEmail ? ' · ' + esc(ord.taxEmail) : '') + '</b></div>' : '')
    + '<div class="ditems">';
  ord.items.forEach(function(it){
    h += '<div class="dit' + (it.excluded ? ' excluded' : '') + '"><span>' + esc(it.name) + ' <i>' + esc(it.unit) + '</i> × ' + it.qty
      + (it.excluded ? '<small>가격 초과로 제외</small>' : '') + '</span>'
      + '<b>' + (it.excluded ? '제외' : money(it.sum) + '원') + '</b></div>';
  });
  h += '</div>'
    + '<div class="dtotal"><span>입금할 금액</span><b>' + money(ord.total) + '원</b></div>'
    + '</div>';
  h += '<div class="payrule done-rule"><b>⚠️ 미수금 불가 · 무조건 당일 결제</b><p>오늘 안에 입금해 주세요. <strong>미수금이 남아 있으면 다음 배달은 나가지 않습니다.</strong></p></div>';
  h += bankBoxHtml(ord.total);
  h += '<div class="dacts">'
    + '<button type="button" class="cta" data-new-order>새 주문 시작</button>'
    + '<a class="ghost" href="tel:' + esc(STORE.tel.replace(/[^0-9]/g, '')) + '">가게에 전화하기 (' + esc(STORE.tel) + ')</a>'
    + '</div>'
    + '<p class="dfoot">입금자명을 상호(가게 이름)와 같게 적어 주세요.<br>'
    + '과일·확정 품목은 언제든 주문 → 다음날 배달 · 확정 아닌 야채는 밤 10시 마감 · 웬만하면 오후 3시 이전 배송 완료 · 원주 시내 5만 원 이상 무료배달 · 시내권 밖 10만 원 이상 퀵 배송 · 문의 ' + esc(STORE.cs) + '</p>';
  $("#doneBody").innerHTML = h;
}

/* ────────────────────────────────────────────────
   7. 약관 · 정책
   ──────────────────────────────────────────────── */
var POLICIES = {
  terms: {
    title: "이용약관",
    body: '<p class="polmeta">시행일 2026년 11월 26일 · 훈이네과일야채 반곡점 카페·식당 납품</p>'
      + '<h4>제1조 (목적)</h4><p>이 약관은 훈이네과일야채 반곡점(이하 “가게”)이 운영하는 식자재 주문 화면(이하 “사이트”)에서 카페·식당 등 사업자가 딸기·과일·채소를 납품받기 위해 주문하고 받는 데 필요한 조건과 절차를 정합니다.</p>'
      + '<h4>제2조 (상품과 가격)</h4><ul><li>표시 가격은 원화이며 부가세를 포함합니다.</li><li>신선식품은 입고 시세에 따라 가격이 바뀔 수 있고, 주문한 시점의 가격이 적용됩니다.</li><li>품목·규격·수량은 입고 사정에 따라 달라질 수 있으며, 이때는 고객센터로 먼저 연락드리고 금액을 조정하거나 환불해 드립니다.</li></ul>'
      + '<h4>제3조 (주문과 계약 성립)</h4><ul><li>주문서를 보내면 가게가 내용을 확인한 뒤 접수하며, 그때 계약이 성립합니다.</li><li>원주 시내권은 직접 배달하고, 원주 시내권 밖(시외)은 퀵으로 배송합니다. 주문은 언제든 받으며 다음날 배달을 원칙으로 하되, 확정 단가가 아닌 야채는 <b>한국 시간 밤 10시까지</b> 주문해야 다음날 받을 수 있습니다. 웬만하면 오후 3시 이전에 배송이 모두 완료됩니다. 일요일에 받는 날이 걸리면 월요일 오전으로 접수됩니다.</li><li>주문 내용과 다르거나 연락이 닿지 않으면 가게가 주문을 취소할 수 있습니다.</li></ul>'
      + '<h4>제4조 (최소주문금액)</h4><p>품목 구분 없이 합쳐서 원주 시내권은 50,000원 이상(배달비 무료), 원주 시내권 밖은 100,000원 이상(퀵 배송)부터 주문할 수 있습니다.</p>'
      + '<h4>제5조 (결제 · 미수금 불가)</h4><p class="polrule"><b>미수금 불가 · 무조건 당일 결제 원칙입니다. 미수금이 남아 있으면 다음 배달은 나가지 않습니다.</b></p><ul><li>현재는 무통장입금(계좌입금)만 이용할 수 있습니다. 입금이 확인된 뒤 상품 준비와 배달이 시작됩니다.</li><li>주문 대금은 주문한 날(늦어도 받는 날) 안에 입금해야 하며, 외상·후불(미수)은 받지 않습니다.</li><li>이전 주문의 미수금이 남아 있으면 새 주문은 미수금이 정리될 때까지 배달하지 않습니다.</li><li>가게는 카드번호 등 결제 정보를 저장하지 않습니다.</li></ul>'
      + '<h4>제6조 (배달과 수령)</h4><p>배달 권역·최소주문금액·배달 시간은 <b>배송 및 교환·환불 정책</b>에 따릅니다. 주문서에 적어 주신 담당자 연락처로 배달 전에 연락드릴 수 있습니다.</p>'
      + '<h4>제7조 (취소·교환·환불)</h4><p>주문 취소, 교환, 환불은 <b>배송 및 교환·환불 정책</b>에서 정한 기준과 절차에 따릅니다.</p>'
      + '<h4>제8조 (신선식품의 특성)</h4><p>과일·채소는 자연 상태 그대로라 크기·색·당도에 차이가 있을 수 있습니다. 규격은 박스·망 단위의 대용량 기준이며, 사진은 상품 이해를 돕기 위한 예시입니다.</p>'
      + '<h4>제9조 (이용자의 의무)</h4><p>주문자는 상호·담당자 이름·연락처·배달 주소를 정확히 적어 주시고, 받으실 수 있는 날짜와 시간을 골라 주세요. 잘못된 정보로 배달이 되지 않아 생긴 문제는 가게가 책임지지 않습니다.</p>'
      + '<h4>제10조 (가게의 책임)</h4><p>천재지변, 도로·기상 상황, 주문 폭주 등 가게가 통제하기 어려운 사유로 배달이 늦어지거나 어려울 때는 먼저 연락드리고 일정을 다시 잡거나 결제 금액을 환불해 드립니다.</p>'
      + '<h4>제11조 (개인정보)</h4><p>주문 과정에서 받은 개인정보는 <b>개인정보처리방침</b>에 따라 처리합니다.</p>'
      + '<h4>제12조 (분쟁 해결)</h4><p>이 약관은 대한민국 법률에 따르며, 분쟁이 생기면 가게 소재지(강원특별자치도 원주시)를 관할하는 법원에 제기할 수 있습니다.</p>'
      + '<p class="pv">문의: 반곡점 010-7778-1573</p>'
  },
  privacy: {
    title: "개인정보처리방침",
    body: '<p class="polmeta">시행일 2026년 11월 26일 · 훈이네과일야채 반곡점 카페·식당 납품</p>'
      + '<p>훈이네과일야채 반곡점(이하 “가게”)은 식자재 주문·배달과 문의 응대에 꼭 필요한 정보만 받고 아래와 같이 처리합니다.</p>'
      + '<h4>1. 받는 정보</h4><ul><li><b>주문 시(필수)</b> 상호(가게 이름), 담당자 이름, 휴대폰번호, 배달 주소, 받는 날짜·시간·희망 수령 시간, 주문 품목·수량·금액, 요청사항</li><li><b>선택</b> 입금자명, 현금영수증 발급용 사업자번호 또는 휴대폰번호</li><li>광고·추적을 위한 쿠키나 위치정보는 받지 않습니다. 로그인 없이 주문할 수 있습니다.</li></ul>'
      + '<h4>2. 쓰는 목적</h4><ul><li>주문 접수·준비·배달 안내</li><li>주문 상태 안내와 문의 응대</li><li>계산서·현금영수증 발급과 거래 기록 보관(법령이 요구하는 범위)</li></ul><p>받은 정보를 위 목적 밖으로 쓰거나 광고 발송에 이용하지 않습니다.</p>'
      + '<h4>3. 보관과 파기</h4><ul><li>목적을 다한 정보는 지체 없이 파기합니다.</li><li>다만 전자상거래법에 따라 계약·청약철회 기록 5년, 대금결제·공급 기록 5년, 소비자 불만·분쟁 처리 기록 3년은 보관합니다.</li><li>전자 파일은 복구할 수 없게 삭제하고, 종이 문서는 분쇄합니다.</li></ul>'
      + '<h4>4. 다른 사람에게 주는 경우</h4><ul><li>원칙적으로 본인 동의 없이 제3자에게 제공하지 않습니다.</li><li>배달 담당 기사에게 상호·연락처·주소를 배달에 필요한 만큼만 알려 드립니다.</li><li>법령에 따라 수사기관 등이 적법하게 요청하는 경우에는 제공할 수 있습니다.</li></ul>'
      + '<h4>5. 처리를 맡기는 곳(위탁)</h4><p>주문 기록 보관을 클라우드 서버(Supabase Inc., 미국)에 위탁합니다. 정보는 암호화된 통신(HTTPS)으로 전송되어 저장되며, 보관 기간은 위 3항과 같습니다.</p>'
      + '<h4>6. 정보주체의 권리</h4><p>본인 정보의 열람·정정·삭제·처리정지를 언제든 요청하실 수 있습니다. 고객센터로 말씀해 주시면 본인 확인 후 지체 없이 처리합니다.</p>'
      + '<h4>7. 안전하게 관리하는 방법</h4><p>주문 정보는 암호화된 통신(HTTPS)으로 주고받고, 가게 관계자만 확인할 수 있도록 접근을 제한합니다.</p>'
      + '<h4>8. 아이의 정보</h4><p>만 14세 미만 아이의 개인정보는 받지 않습니다.</p>'
      + '<h4>9. 바뀔 때</h4><p>이 방침이 바뀌면 시행 7일 전에 이 화면에서 알려 드립니다.</p>'
      + '<p class="pv">개인정보 보호책임자: 김영헌 (대표)<br>문의: 반곡점 010-7778-1573</p>'
  },
  shipping: {
    title: "배송 및 교환·환불 정책",
    body: '<p class="polmeta">시행일 2026년 11월 26일 · 훈이네과일야채 반곡점 카페·식당 납품</p>'
      + '<h4>1. 배달 권역</h4><ul><li><b>원주 시내권</b>은 가게가 직접 배달하며 배달비는 무료입니다.</li><li><b>원주 시내권 밖(시외)</b>은 <b>퀵으로 배송</b>합니다. 궁금한 점은 전화(010-7778-1573)로 문의해 주세요.</li></ul>'
      + '<h4>2. 최소주문금액</h4><ul><li>품목 구분 없이 합쳐서 원주 시내 <b>50,000원 이상</b>(무료배달), 원주 시내권 밖 <b>100,000원 이상</b>(퀵 배송)</li><li>최소주문금액에 못 미치면 주문 버튼이 잠깁니다.</li></ul>'
      + '<h4>3. 마감과 배달 시간</h4><ul><li>주문은 언제든 받으며, 오늘 주문하면 다음날 배달을 원칙으로 합니다. <b>확정 단가가 아닌 야채는 밤 10시(한국 시간)까지</b> 주문해야 다음날 받을 수 있고, 지나면 모레 배달입니다.</li><li><b>웬만하면 오후 3시 이전에 배송이 모두 완료됩니다.</b> 주문서에 희망 수령 시간을 적어 주시면 최대한 맞춰 드립니다.</li><li><b>일요일은 배달하지 않습니다.</b> 일요일에 받는 날짜는 고를 수 없습니다.</li><li>주문서에서 받는 날짜·시간대와 희망 수령 시간을 고를 수 있으며, 가게 사정에 따라 전화로 조정할 수 있습니다.</li><li>비·눈이나 도로 사정으로 늦어지면 먼저 연락드립니다.</li></ul>'
      + '<h4>3-1. 결제</h4><p class="polrule"><b>미수금 불가 · 무조건 당일 결제 원칙입니다. 미수금이 남아 있으면 다음 배달은 나가지 않습니다.</b></p><h4>4. 신선식품 교환·환불</h4><p>과일·채소는 신선식품이라 받으신 날 상태를 확인해 주세요. 아래 경우에는 받은 날 고객센터로 알려 주시면 확인 후 <b>교환 또는 부분환불</b>로 보상해 드립니다.</p><ul><li>받은 날 상한·무른·곰팡이·파손 등 이상이 있는 경우</li><li>주문한 품목과 다르거나 수량이 모자란 경우</li><li>표시된 규격과 현저히 다른 경우</li></ul>'
      + '<h4>5. 교환·환불이 어려운 경우</h4><ul><li>수령한 다음 날 이후에 알려 주신 경우(다만 보관 중 이상이 생긴 것이 확인되면 상담해 드립니다)</li><li>이미 조리하셨거나 손질·보관을 잘못하신 경우</li><li>단순 변심으로 받으신 날 이후에 요청하신 경우</li></ul>'
      + '<h4>6. 환불 방법과 기한</h4><ul><li>무통장입금: 환불 계좌를 받아 3영업일 안에 보내 드립니다.</li><li>부분 환불은 실제 입금하신 금액을 기준으로 계산합니다.</li></ul>'
      + '<h4>7. 주문 취소</h4><p>준비를 시작하기 전(접수 단계)까지는 전화로 취소하실 수 있습니다. 준비가 시작된 신선식품은 취소가 어려울 수 있으니 빠르게 연락 주세요.</p>'
      + '<p class="pv">문의: 반곡점 010-7778-1573</p>'
  }
};
function openPolicy(key){
  var p = POLICIES[key];
  if (!p) return;
  $("#polTitle").textContent = p.title;
  $("#polBody").innerHTML = p.body;
  var el = $("#sheetPolicy");
  el.classList.add("open");
  el.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}
function closePolicy(){
  var el = $("#sheetPolicy");
  if (!el) return;
  el.classList.remove("open");
  el.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
}

/* ────────────────────────────────────────────────
   8. 화면 전환 · 공용
   ──────────────────────────────────────────────── */
var VIEWS = { shop: "#viewShop", cart: "#viewCart", checkout: "#viewCheckout", done: "#viewDone" };
function setView(v){
  if (!state.biz){ showGate(loadBiz(), false); return; }
  state.view = v;
  for (var k in VIEWS) $(VIEWS[k]).hidden = (k !== v);
  if (v === "cart") renderCart();
  else if (v === "checkout") renderCheckout();
  updateCartbar();
  window.scrollTo(0, 0);
}
function updateCartbar(){
  var n = cartCount(), sum = subtotal();
  var bar = $("#cartbar");
  bar.hidden = !(state.biz && state.view === "shop" && n > 0);
  document.body.classList.toggle("hasbar", !!(state.biz && state.view === "shop" && n > 0));
  $("#cbBadge").textContent = n;
  $("#cbAmt").textContent = money(sum) + "원";
  var lab = $("#cbLabel");
  var mo = minOrder();
  if (lab) lab.textContent = sum >= mo ? (isOutArea() ? "장바구니 보기 · 퀵 배송" : "장바구니 보기 · 무료배달") : (isOutArea() ? "퀵 배송 최소주문까지 " : "무료배달까지 ") + money(mo - sum) + "원";
}
function setQuery(v){
  state.q = v;
  $("#qClear").hidden = !v;
  renderList();
}

/* ────────────────────────────────────────────────
   9. 시작 — 사업자 확인을 통과해야만 상품·가격을 그립니다
   (확인 전에는 목록·가격·검색·장바구니 바를 DOM에 만들지 않습니다)
   ──────────────────────────────────────────────── */
function applyBizToForm(biz){
  if (!biz) return;
  var shop = $("#fShop");
  if (shop && biz.bizName) shop.value = biz.bizName;
  var bno = $("#fBizNo");
  if (bno) bno.value = biz.bizNo || "";
  if (fieldVal("#fReceipt") === "invoice" || fieldVal("#fReceipt") === "expense"){
    var rn = $("#fReceiptNo");
    if (rn && !String(rn.value || "").trim()) rn.value = bizDigits(biz.bizNo);
  }
}

function enterShop(biz, fresh){
  state.biz = biz || null;
  loadItemConditions();
  $("#viewGate").hidden = true;
  loadCustomer();
  renderTimeOptions();
  loadIndustry();
  renderIndustryBar();
  recoReadCache();
  renderList();
  /* 사장님이 정한 업종별 추천 순서를 받아 오면 다시 그립니다 (못 받으면 기본 순서 그대로) */
  recoPull().then(function(changed){ if (changed && state.view === "shop") renderList(); });
  renderCart();
  renderCheckout();
  renderCloseState(true);
  $("#hdBizName").textContent = (biz && biz.bizName) ? biz.bizName : "사업자";
  applyBizToForm(biz);
  setView("shop");
  updateCartbar();
  if (fresh) toast("사업자 확인 완료 · 납품 가격이 열렸어요");
}

function init(){
  document.addEventListener("click", function(e){
    var b = e.target.closest ? e.target.closest("[data-area]") : null;
    if (b) setArea(b.getAttribute("data-area"));
  });
  initGate();
  wireShop();
  loadCart();
  /* 사장님이 관리자에서 고친 이름·용량·가격·판매 여부를 받아 옵니다 (catalog.js) */
  if (typeof catalogRefresh === "function") catalogRefresh();

  var biz = loadBiz();
  if (biz && biz.bizNo && bizBlocked(biz.bizNo)){
    /* 저장된 사업자가 이용 제한 명단에 있으면 즉시 로그아웃하고 게이트로 보냅니다 */
    logoutBiz();
    showGate(null, BLOCKED_MSG);
  } else if (bizRecordOk(biz)){
    enterShop(biz, false);
    /* 사장님이 나중에 등록한 차단 명단까지 확인 — 걸리면 곧바로 게이트로 돌려보냅니다 */
    checkBizBlocked(biz.bizNo).then(function(blocked){
      if (!blocked) return;
      logoutBiz();
      showGate(null, BLOCKED_MSG);
    });
  } else {
    showGate(biz, false);
    /* 승인 대기 중이던 기기면 안내를 다시 보여 줍니다 */
    if (biz && biz.pending && bizChecksumOk(biz.bizNo)) gatePending(biz);
  }
}

function wireShop(){
  /* 상품 탭 */
  $("#tabs").addEventListener("click", function(e){
    var b = e.target.closest ? e.target.closest("[data-group]") : null;
    if (b) switchGroup(b.getAttribute("data-group"));
  });

  /* 검색 */
  var q = $("#q");
  var qTimer = null;
  q.addEventListener("input", function(){
    state.q = q.value;
    $("#qClear").hidden = !q.value;
    clearTimeout(qTimer);
    qTimer = setTimeout(renderList, 120);   /* 글자마다 전체 목록을 다시 그리지 않게 잠깐 모아서 */
  });
  $("#qClear").addEventListener("click", function(){
    q.value = "";
    setQuery("");
    q.focus();
  });

  /* 화면 이동 */
  $("#cartbar").addEventListener("click", function(){ setView("cart"); });
  $("#bizChange").addEventListener("click", function(){
    var biz = state.biz || loadBiz();
    gateSetFile(null);
    var cert = $("#gCert");
    if (cert) cert.value = "";
    showGate(biz, false);
  });
  $("#cartBack").addEventListener("click", function(){ setView("shop"); });
  $("#toCheckout").addEventListener("click", function(){
    if (!canOrder()){ toast(shortGapText() || "최소주문금액을 확인해 주세요"); return; }
    renderCheckout();
    setView("checkout");
  });
  $("#ckBack").addEventListener("click", function(){ renderCart(); setView("cart"); });
  $("#ckLines").addEventListener("change", function(e){
    var id = e.target.getAttribute("data-max-price") || e.target.getAttribute("data-any-price");
    if (!id) return;
    var maxEl = document.querySelector('[data-max-price="' + id + '"]');
    var anyEl = document.querySelector('[data-any-price="' + id + '"]');
    saveItemCondition(id, maxEl ? maxEl.value : "", anyEl ? anyEl.checked : false);
    renderCart(); renderCheckout(); updateCartbar();
  });
  $("#payBtn").addEventListener("click", submitOrder);

  /* 주문서 입력 */
  $("#fReceipt").addEventListener("change", toggleReceipt);
  ["#fShop", "#fManager", "#fPhone", "#fAddr"].forEach(function(id){
    var el = $(id);
    el.addEventListener("input", function(){ el.classList.remove("bad"); });
  });
  $("#fDate").addEventListener("change", function(){ $("#fDate").classList.remove("bad"); if (typeof renderDateChips === "function") renderDateChips(); });
  $("#fTime").addEventListener("change", function(){ $("#fTime").classList.remove("bad"); });
  $("#fAgree").addEventListener("change", function(){ $("#agreeBox").classList.remove("bad"); });
  $("#fPayAgree").addEventListener("change", function(){ $("#payAgreeBox").classList.remove("bad"); });
  /* 희망 수령 시간 — 칩을 누르면 칸에 채우고 받는 시간대도 맞춰 줍니다 · 직접 적어도 됩니다 */
  $("#fWish").addEventListener("input", function(){ $("#fWish").classList.remove("bad"); renderWishChips(); });
  /* 월·수·금 오후배송일 때 받는 날짜 빠른 선택칩 — 월·수·금만 눌립니다 */
  if ($("#fDateChips")) $("#fDateChips").addEventListener("click", function(e){
    var b = e.target.closest ? e.target.closest("[data-date]") : null;
    if (!b || b.disabled) return;
    $("#fDate").value = b.getAttribute("data-date");
    $("#fDate").classList.remove("bad");
    renderDateChips();
  });
  $("#wishChips").addEventListener("click", function(e){
    var b = e.target.closest ? e.target.closest("[data-wish]") : null;
    if (!b) return;
    $("#fWish").value = b.getAttribute("data-wish");
    $("#fWish").classList.remove("bad");
    var slot = slotForHour(Number(b.getAttribute("data-wish-h")));
    if (slot && (!cartHasMwf() || MWF_SLOTS.indexOf(slot) > -1)){ $("#fTime").value = slot; $("#fTime").classList.remove("bad"); }
    renderWishChips();
  });
  /* 밤 10시(확정 아닌 야채 마감) · 자정 재개를 열어 둔 화면에도 반영합니다 */
  setInterval(function(){ renderCloseState(false); }, 30000);
  /* 사장님이 바꾼 가격·품절·재고를 열어 둔 화면에도 반영 — 보고 있을 때 1분마다, 다시 돌아오면 바로 (바뀐 게 없으면 가벼운 확인만) */
  if (typeof catalogRefresh === "function"){
    setInterval(function(){ if (!document.hidden) catalogRefresh(); }, 60000);
    document.addEventListener("visibilitychange", function(){ if (!document.hidden){ catalogRefresh(); renderCloseState(false); } });
  }
  var rg = $("#fRegular");
  if (rg) rg.addEventListener("change", function(){ $("#regDays").hidden = !rg.checked; if (!rg.checked) $$("#regDays button").forEach(function(b){ b.classList.remove("on"); b.setAttribute("aria-pressed", "false"); }); });

  /* 문서 전체에서 위임 처리 — 목록·장바구니가 다시 그려져도 그대로 동작 */
  document.addEventListener("click", function(e){
    var t = e.target;
    var hit = t.closest ? t.closest("[data-add],[data-inc],[data-dec],[data-del],[data-switch],[data-clear-q],[data-go-shop],[data-new-order],[data-copy-account],[data-copy-order],[data-policy],[data-close-policy],[data-reorder],[data-rday],[data-cat-go],[data-ind],[data-ind-open],[data-ind-close],[data-reco-more]") : null;
    if (!hit) return;

    if (hit.hasAttribute("data-ind-open")){ openIndustrySheet(); return; }
    if (hit.hasAttribute("data-ind-close")){ closeIndustrySheet(); return; }
    if (hit.hasAttribute("data-ind")){ setIndustry(hit.getAttribute("data-ind")); return; }
    if (hit.hasAttribute("data-reco-more")){ state.recoAll = !state.recoAll; renderRecoSections(); return; }
    if (hit.hasAttribute("data-reorder")){ reorderLast(); return; }
    if (hit.hasAttribute("data-cat-go")){ switchGroup(hit.getAttribute("data-cat-go")); var ls = $(".listsec"); if (ls && ls.scrollIntoView) ls.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (hit.hasAttribute("data-rday")){ hit.classList.toggle("on"); hit.setAttribute("aria-pressed", hit.classList.contains("on")); var rg = $("#fRegular"); if (rg && hit.classList.contains("on")) rg.checked = true; return; }

    if (hit.hasAttribute("data-policy")){ openPolicy(hit.getAttribute("data-policy")); return; }
    if (hit.hasAttribute("data-close-policy")){ closePolicy(); return; }
    if (hit.hasAttribute("data-copy-account")){ copyText(BANK.no, "계좌번호 " + BANK.no + " 복사했어요"); return; }
    if (hit.hasAttribute("data-copy-order")){ copyText(hit.getAttribute("data-copy-order"), "주문번호를 복사했어요"); return; }
    if (hit.hasAttribute("data-go-shop")){ setView("shop"); return; }
    if (hit.hasAttribute("data-new-order")){
      state.order = null;
      renderList(); renderCart(); renderCheckout(); loadCustomer(); applyBizToForm(state.biz);
      setView("shop");
      return;
    }
    if (hit.hasAttribute("data-switch")){ switchGroup(hit.getAttribute("data-switch")); return; }
    if (hit.hasAttribute("data-clear-q")){ $("#q").value = ""; setQuery(""); return; }

    var row = hit.closest("[data-pid]");
    var pid = row ? row.getAttribute("data-pid") : "";
    if (!pid) return;
    if (hit.hasAttribute("data-add")) addToCart(pid, 1);
    else if (hit.hasAttribute("data-inc")) addToCart(pid, 1);
    else if (hit.hasAttribute("data-dec")) addToCart(pid, -1);
    else if (hit.hasAttribute("data-del")) addToCart(pid, -99);
  });

  /* 정책 시트 배경 누르면 닫기 */
  var sheet = $("#sheetPolicy");
  if (sheet){
    sheet.addEventListener("click", function(e){
      if (e.target === sheet || (e.target.classList && e.target.classList.contains("dim"))) closePolicy();
    });
  }
  document.addEventListener("keydown", function(e){
    if (e.key === "Escape"){ closePolicy(); closeIndustrySheet(); }
  });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();

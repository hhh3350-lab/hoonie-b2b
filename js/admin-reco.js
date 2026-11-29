/* admin-reco.js — 반곡점 사장님 페이지 · '업종별 추천' 탭 (2026-11-29)
   - 업종마다 추천 순서를 위·아래로 바꾸고, 빼고, 더할 수 있습니다.
   - ⭐ 를 누른 상품은 그 업종 손님 화면의 '특가' 칸에 나옵니다 (가격은 상품 가격 그대로 — 여기서 바꾸지 않음).
   - 저장하면 공용 DB(app_state · key = RECO_DB_KEY)에 올라가 손님 화면에 반영됩니다.
   - 업종이 기록된 주문이 RECO_POPULAR_MIN 건 이상 쌓이면 업종별 인기 품목을 보여 줍니다.
   - 신규 취급 후보는 검토용 목록입니다 (가격·규격·재고 미정 · 손님 화면에 안 나옴).
   업종은 추천 순서만 바꿉니다 — 손님은 업종과 관계없이 모든 상품을 주문할 수 있습니다. */

function recoNorm(s){ return String(s == null ? "" : s).toLowerCase().replace(/\s+/g, ""); }
var recoAdmin = { ind: "cafe", draft: null, dirty: false, q: "", loaded: false, saving: false };

function recoDraftFrom(remote){
  var d = { v: 1, ind: {} };
  INDUSTRIES.forEach(function(x){
    var r = remote && remote.ind && remote.ind[x.key];
    d.ind[x.key] = {
      order: (r && Array.isArray(r.order) && r.order.length) ? uniqIds(r.order) : recoDefaultOrder(x.key),
      deals: (r && Array.isArray(r.deals)) ? uniqIds(r.deals) : []
    };
  });
  return d;
}
function recoAdminLoad(){
  recoReadCache();
  return recoPull().then(function(){
    if (!recoAdmin.dirty) recoAdmin.draft = recoDraftFrom(recoRemote);
    recoAdmin.loaded = true;
  });
}
function recoCur(){ return recoAdmin.draft.ind[recoAdmin.ind]; }
function recoMark(){ recoAdmin.dirty = true; renderRecoAdmin(); }

function recoAdminRowHtml(id, i, n){
  var p = byId(id), cur = recoCur(), deal = cur.deals.indexOf(id) > -1;
  var must = recoIsMust(recoAdmin.ind, id), note = recoNote(recoAdmin.ind, id);
  return '<div class="rr' + (p.soldout ? ' sold' : '') + '" data-rid="' + esc(id) + '">'
    + '<span class="rr-no">' + (i + 1) + '</span>'
    + '<div class="rr-t"><b>' + esc(p.name) + '</b><small>' + esc(p.unit) + ' · ' + money(p.price) + '원'
    +   (p.soldout ? ' · <em class="rr-sold">품절</em>' : '') + '</small>'
    +   (must ? '<span class="rr-tag must">사장님 지정</span>' : '<span class="rr-tag">추가 추천</span>')
    +   (note ? '<span class="rr-note">↳ ' + esc(note) + '</span>' : '')
    + '</div>'
    + '<div class="rr-act">'
    +   '<button type="button" data-rr="deal" class="' + (deal ? 'on' : '') + '" aria-pressed="' + deal + '" title="이 업종 특가 칸에 올리기">' + (deal ? '⭐' : '☆') + '</button>'
    +   '<button type="button" data-rr="up"' + (i === 0 ? ' disabled' : '') + ' aria-label="위로">▲</button>'
    +   '<button type="button" data-rr="down"' + (i === n - 1 ? ' disabled' : '') + ' aria-label="아래로">▼</button>'
    +   '<button type="button" data-rr="del" aria-label="추천에서 빼기">✕</button>'
    + '</div></div>';
}
function renderRecoAdmin(){
  var box = $("#recoAdmin");
  if (!box) return;
  if (!recoAdmin.draft){ box.innerHTML = '<p class="rr-empty">불러오는 중…</p>'; return; }
  var ind = industryOf(recoAdmin.ind), cur = recoCur();
  var h = '<p class="rr-lead">업종은 손님 화면의 <b>추천 순서만</b> 바꿔요. 어떤 업종을 고른 손님도 모든 상품을 검색·주문할 수 있어요.</p>';
  h += '<div class="rr-inds">' + INDUSTRIES.map(function(x){
    var on = x.key === recoAdmin.ind;
    return '<button type="button" data-rind="' + x.key + '" class="' + (on ? 'on' : '') + '">' + x.emoji + ' ' + esc(x.short)
      + ' <em>' + recoAdmin.draft.ind[x.key].order.length + '</em></button>';
  }).join("") + '</div>';

  h += '<div class="rr-bar">'
    + '<button type="button" class="rr-save" data-rsave' + (recoAdmin.dirty && !recoAdmin.saving ? '' : ' disabled') + '>' + (recoAdmin.saving ? '저장 중…' : (recoAdmin.dirty ? '💾 저장 (손님 화면 반영)' : '저장됨')) + '</button>'
    + '<button type="button" class="rr-reset" data-rreset>이 업종 기본 순서로</button></div>';

  /* 추가 */
  var q = recoNorm(recoAdmin.q), hits = [];
  if (q){
    hits = PRODUCTS.filter(function(p){ return cur.order.indexOf(p.id) < 0 && (recoNorm(p.name) + recoNorm(p.unit) + recoNorm(p.id)).indexOf(q) > -1; }).slice(0, 12);
  }
  h += '<div class="rr-add"><input id="rrQ" type="search" placeholder="추천에 더할 상품 찾기 (예: 양파)" value="' + esc(recoAdmin.q) + '" autocomplete="off">'
    + (q ? '<div class="rr-hits">' + (hits.length ? hits.map(function(p){
        return '<button type="button" data-radd="' + esc(p.id) + '"><b>' + esc(p.name) + '</b> <small>' + esc(p.unit) + ' · ' + money(p.price) + '원' + (p.soldout ? ' · 품절' : '') + '</small><i>+ 추가</i></button>';
      }).join("") : '<p class="rr-empty">더할 상품이 없어요 (이미 추천에 있거나 이름이 달라요)</p>') + '</div>' : '')
    + '</div>';

  /* 순서 */
  h += '<h3 class="rr-h">' + ind.emoji + ' ' + esc(ind.label) + ' 추천 순서 <span>' + cur.order.length + '개 · ⭐ 특가 ' + cur.deals.length + '개</span></h3>';
  h += '<div class="rr-list">' + (cur.order.length ? cur.order.map(function(id, i){ return recoAdminRowHtml(id, i, cur.order.length); }).join("")
       : '<p class="rr-empty">추천 상품이 없어요. 위에서 찾아 더해 주세요.</p>') + '</div>';
  h += '<p class="rr-hint">품절 상품은 손님 화면에서 같은 순서 안에서 뒤로 보여요. ⭐ 특가는 가격을 바꾸지 않고 칸만 따로 보여 줍니다.</p>';

  /* 업종별 인기 (주문이 쌓이면) */
  var pop = recoPopular(state.orders || [])[recoAdmin.ind];
  h += '<h3 class="rr-h">📊 ' + esc(ind.short) + ' 주문 많은 품목 <span>업종이 기록된 주문 ' + pop.orders + '건</span></h3>';
  if (pop.orders < RECO_POPULAR_MIN){
    h += '<p class="rr-empty">주문이 ' + RECO_POPULAR_MIN + '건 이상 쌓이면 여기에 보여 드려요. (2026-11-29 이후 주문부터 업종이 함께 저장됩니다)</p>';
  } else {
    h += '<ol class="rr-pop">' + pop.items.slice(0, 10).map(function(x){
      var p = byId(x.pid);
      return '<li><b>' + esc(p ? p.name : x.pid) + '</b> <small>' + (p ? esc(p.unit) + ' · ' : '') + x.orders + '건 · ' + x.qty + '개</small></li>';
    }).join("") + '</ol><button type="button" class="rr-reset" data-rpop>위 10개를 추천 맨 앞으로 (저장 전 확인)</button>';
  }

  /* 신규 취급 후보 */
  var cands = NEW_CANDIDATES.filter(function(c){ return c.ind.indexOf(recoAdmin.ind) > -1; });
  h += '<h3 class="rr-h">🆕 신규 취급 검토 <span>' + esc(ind.short) + ' ' + cands.length + '개 · 전체 ' + NEW_CANDIDATES.length + '개</span></h3>'
    + '<p class="rr-hint">지금 반곡점 상품에 없는 품목이에요. 가격·규격·재고를 정하지 않아 손님 화면에는 안 나와요. 취급하시려면 가격·규격을 알려 주세요.</p>'
    + '<div class="rr-cands">' + cands.map(function(c){
        return '<div class="rc"><b>' + esc(c.name) + '</b>' + (c.req ? '<span class="rr-tag must">사장님 지정</span>' : '<span class="rr-tag">추가 추천</span>')
          + '<small>' + esc(c.why) + ' · 제철 ' + esc(c.season) + '</small>'
          + '<small class="rc-ind">' + c.ind.map(function(k){ var x = industryOf(k); return x ? x.short : k; }).join(" · ") + '</small></div>';
      }).join("") + '</div>';

  box.innerHTML = h;
  var qi = $("#rrQ");
  if (qi && recoAdmin.q){ qi.focus(); try { qi.setSelectionRange(qi.value.length, qi.value.length); } catch (e) {} }
}

function recoSave(){
  if (recoAdmin.saving) return;
  recoAdmin.saving = true; renderRecoAdmin();
  var value = { v: 1, updatedAt: Date.now(), ind: recoAdmin.draft.ind };
  sbCall("app_state", {
    method: "POST",
    headers: { "Prefer": "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ key: RECO_DB_KEY, value: value, updated_at: isoAt() }])
  }).then(function(){
    recoWriteCache(value);
    recoAdmin.saving = false; recoAdmin.dirty = false;
    renderRecoAdmin();
    toast("업종별 추천을 저장했어요 · 손님 화면에 반영돼요");
  }).catch(function(e){
    recoAdmin.saving = false;
    renderRecoAdmin();
    var why = (e && (e.status === 401 || e.status === 403)) ? "공용 DB 쓰기 권한이 없어요 (설정 필요)" : "인터넷 연결을 확인해 주세요";
    alert("⚠️ 업종별 추천을 저장하지 못했어요.\n" + why + "\n고친 내용은 이 화면에 그대로 남아 있어요.");
  });
}

function bindRecoAdmin(){
  var box = $("#recoAdmin");
  if (!box) return;
  box.addEventListener("click", function(e){
    var t = e.target.closest ? e.target.closest("button") : null;
    if (!t || t.disabled || !recoAdmin.draft) return;
    var cur = recoCur();
    if (t.hasAttribute("data-rind")){ recoAdmin.ind = t.getAttribute("data-rind"); recoAdmin.q = ""; renderRecoAdmin(); return; }
    if (t.hasAttribute("data-rsave")){ recoSave(); return; }
    if (t.hasAttribute("data-rreset")){
      if (!confirm(industryOf(recoAdmin.ind).label + " 추천을 기본 순서로 되돌릴까요? (⭐ 특가도 비워져요 · 저장해야 반영)")) return;
      cur.order = recoDefaultOrder(recoAdmin.ind); cur.deals = []; recoMark(); return;
    }
    if (t.hasAttribute("data-rpop")){
      var top = recoPopular(state.orders || [])[recoAdmin.ind].items.slice(0, 10).map(function(x){ return x.pid; }).filter(function(id){ return byId(id); });
      if (!confirm("주문 많은 품목 " + top.length + "개를 추천 맨 앞으로 옮길까요? (저장해야 반영)")) return;
      cur.order = uniqIds(top.concat(cur.order)); recoMark(); return;
    }
    if (t.hasAttribute("data-radd")){
      var id0 = t.getAttribute("data-radd");
      if (cur.order.indexOf(id0) < 0) cur.order.push(id0);
      recoAdmin.q = ""; recoMark();
      toast((byId(id0) || {}).name + " 을(를) 맨 아래에 더했어요");
      return;
    }
    var row = t.closest(".rr"), id = row && row.getAttribute("data-rid"), act = t.getAttribute("data-rr");
    if (!id || !act) return;
    var i = cur.order.indexOf(id);
    if (act === "up" && i > 0){ cur.order.splice(i, 1); cur.order.splice(i - 1, 0, id); }
    else if (act === "down" && i > -1 && i < cur.order.length - 1){ cur.order.splice(i, 1); cur.order.splice(i + 1, 0, id); }
    else if (act === "del"){ cur.order.splice(i, 1); var di = cur.deals.indexOf(id); if (di > -1) cur.deals.splice(di, 1); }
    else if (act === "deal"){ var k = cur.deals.indexOf(id); if (k > -1) cur.deals.splice(k, 1); else cur.deals.push(id); }
    recoMark();
  });
  var timer = null;
  box.addEventListener("input", function(e){
    if (e.target.id !== "rrQ") return;
    var v = e.target.value;
    clearTimeout(timer);
    timer = setTimeout(function(){ recoAdmin.q = v; renderRecoAdmin(); }, 150);
  });
  window.addEventListener("beforeunload", function(e){
    if (recoAdmin.dirty){ e.preventDefault(); e.returnValue = ""; }
  });
}
function showRecoAdmin(){
  if (!recoAdmin.loaded){
    renderRecoAdmin();
    recoAdminLoad().then(renderRecoAdmin);
  } else renderRecoAdmin();
}

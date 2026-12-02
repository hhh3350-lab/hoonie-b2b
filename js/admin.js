/* admin.js — 식자재몰(식당·카페 대용량) 사장님 페이지
   - 로그인(Supabase Auth) 전에는 주문·차단 명단을 하나도 불러오지 않습니다.
   - 테이블은 식자재 전용 bulk_orders · bulk_blocked_biz 만 씁니다(소매몰 retail_* 는 건드리지 않음). */

var ORDERS_PULL_LIMIT = 200;
var POLL_MS = 15000;

var state = {
  orders: [], blocked: [],
  filter: "all", tab: "orders",
  confirm: {}, busy: {},
  slotEdit: null, slotDraft: null,  /* 받는 날 바꾸기 — 열려 있는 주문 id · 고르던 값 */
  prodQ: "", prodEdit: null, prodSaving: false   /* 품목·가격 — 찾는 말 · 고치는 품목 id · 저장 중 */
};

var pollTimer = null, clockTimer = null, syncAt = 0;

/* ── 시간 도우미 (한국 시간 기준) ───────────── */
function pad2(n){ return (n < 10 ? "0" : "") + n; }
function kstParts(iso){
  var d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return null;
  var k = new Date(d.getTime() + 9 * 3600000);
  return { ymd: k.getUTCFullYear() + "-" + pad2(k.getUTCMonth() + 1) + "-" + pad2(k.getUTCDate()),
           hm: pad2(k.getUTCHours()) + ":" + pad2(k.getUTCMinutes()) };
}
function todayYmd(){ return kstParts(null).ymd; }
function orderYmd(o){ var p = kstParts(o && o._created); return p ? p.ymd : ""; }
function orderHm(o){ var p = kstParts(o && o._created); return p ? p.hm : ""; }

/* ── 상태 ───────────────────────────────────── */
function normStatus(st){
  if (st === "preparing") return "delivering";
  if (st === "accepted") return "delivering";
  if (st === "done" || st === "canceled" || st === "delivering") return st;
  return "received";
}
function statusLabel(st){
  if (st === "delivering") return "배달중";
  if (st === "done") return "완료";
  if (st === "canceled") return "취소";
  return "새 주문";
}
function statusOf(o){ return normStatus(o && (o._status || o.status)); }

/* ── 불러오기 ───────────────────────────────── */
var ordersSig = "";
function pullOrders(){
  return sbCall(SB_ORDERS + "?select=id,status,data,created_at&order=created_at.desc&limit=" + ORDERS_PULL_LIMIT)
    .then(function(rows){
      /* 지난번과 똑같으면 목록을 다시 그리지 않습니다 (시각 표시만 갱신) */
      var sig = "";
      try { sig = JSON.stringify(rows || []); } catch (e) { sig = String(Date.now()); }
      if (sig === ordersSig && state.orders){ syncAt = Date.now(); renderSyncTime(); return; }
      ordersSig = sig;
      var list = [];
      (rows || []).forEach(function(r){
        var d = r.data || {};
        d.no = d.no || r.id;
        d._id = r.id;
        d._created = r.created_at;
        d._status = normStatus(r.status || d.status);
        list.push(d);
      });
      state.orders = list;
      stockSync();
      renderOrders();
      renderNums();
      syncAt = Date.now();
      renderSyncTime();
    }).catch(function(){});
}
function pullBlocked(){
  return sbCall(SB_BLOCKED + "?select=biz_no,shop_name,reason,created_at&order=created_at.desc&limit=300")
    .then(function(rows){
      state.blocked = rows || [];
      renderBlocked();
      renderNums();
    }).catch(function(){});
}
function pullAll(){ return isStaff() ? pullOrders() : Promise.all([pullOrders(), pullBlocked()]); }

function renderSyncTime(){
  var el = $("#syncTime");
  if (!el) return;
  if (!syncAt){ el.textContent = "—"; return; }
  var p = kstParts(new Date(syncAt).toISOString());
  el.textContent = "마지막 확인 " + (p ? p.hm : "—") + " · 15초마다 자동";
}

/* ── 주문 목록 ──────────────────────────────── */
function filterList(){
  var f = state.filter, today = todayYmd();
  return state.orders.filter(function(o){
    if (f === "today") return orderYmd(o) === today;
    if (f === "received" || f === "delivering" || f === "done" || f === "canceled") return statusOf(o) === f;
    if (f === "unpaid") return isUnpaid(o);
    return true;
  });
}
/* ── 결제 · 미수 (미수금 불가 · 무조건 당일 결제 원칙) ──
   paid:true 면 입금 확인(결제 완료). 취소된 주문은 미수로 세지 않습니다. */
function isPaid(o){ return !!(o && o.paid === true); }
function isUnpaid(o){
  if (!o || isPaid(o) || statusOf(o) === "canceled") return false;
  /* 이 기능 전(2026-11-29) 주문은 paid 값이 없습니다 — 이미 완료된 옛 주문은 정리된 것으로 봅니다 */
  if (o.paid == null && statusOf(o) === "done") return false;
  return true;
}
/* 같은 사업자(없으면 연락처)의 '다른' 미수 주문 — 있으면 다음 배달 보류 경고를 띄웁니다 */
function custKey(o){
  var b = bizDigits(o && o.bizNo);
  if (b) return "b" + b;
  var p = String((o && o.phone) || "").replace(/[^0-9]/g, "");
  return p ? "p" + p : "";
}
function otherUnpaid(o){
  var k = custKey(o);
  if (!k) return [];
  return state.orders.filter(function(x){
    return x._id !== o._id && custKey(x) === k && isUnpaid(x) && (x._created || "") < (o._created || "");
  });
}
function countBy(st){
  return state.orders.filter(function(o){ return statusOf(o) === st; }).length;
}
function countToday(){
  var today = todayYmd();
  return state.orders.filter(function(o){ return orderYmd(o) === today; }).length;
}

function renderSums(){
  var today = todayYmd(), n = 0, sum = 0;
  state.orders.forEach(function(o){
    if (orderYmd(o) !== today) return;
    n++;
    if (statusOf(o) !== "canceled") sum += Number(o.total || 0);
  });
  if ($("#sumToday")) $("#sumToday").textContent = n;
  if ($("#sumSales")) $("#sumSales").textContent = money(sum) + "원";
  if ($("#sumNew")) $("#sumNew").textContent = countBy("received");
}

function renderFilters(){
  var box = $("#filters");
  if (!box) return;
  $$("button", box).forEach(function(b){
    var f = b.getAttribute("data-f");
    var n = f === "all" ? state.orders.length : (f === "today" ? countToday() : (f === "unpaid" ? state.orders.filter(isUnpaid).length : countBy(f)));
    var em = b.querySelector("em");
    if (em) em.textContent = n;
    b.classList.toggle("on", f === state.filter);
  });
}

function renderNums(){
  if ($("#tabOrderNum")) $("#tabOrderNum").textContent = countBy("received");
  if ($("#tabBlockNum")) $("#tabBlockNum").textContent = state.blocked.length;
  renderSums();
  renderFilters();
}

function rowHtml(k, v, copyLabel, copyValue){
  return '<div class="orow"><span class="k">' + esc(k) + '</span>'
    + '<span class="v">' + v + '</span>'
    + (copyValue ? '<button class="cbtn" type="button" data-copy="' + esc(copyValue) + '" aria-label="' + esc(k) + ' 복사">복사</button>' : '')
    + '</div>';
}

function actsHtml(o){
  if (isStaff()) return "";   /* 직원 — 보기 전용: 상태 변경·취소·입금·차단·삭제 버튼을 만들지 않습니다 */
  var st = statusOf(o), h = "";
  if (st === "received"){
    h += '<button class="pri" type="button" data-act="delivering" data-id="' + esc(o._id) + '">🛵 배달 시작</button>';
    h += '<button class="ok" type="button" data-act="done" data-id="' + esc(o._id) + '">✅ 완료</button>';
  } else if (st === "delivering"){
    h += '<button class="ok" type="button" data-act="done" data-id="' + esc(o._id) + '">✅ 배달 완료</button>';
    h += '<button class="ghost" type="button" data-act="received" data-id="' + esc(o._id) + '">↩ 새 주문으로</button>';
  } else if (st === "done"){
    h += '<button class="ghost" type="button" data-act="delivering" data-id="' + esc(o._id) + '">↩ 배달중으로</button>';
  } else if (st === "canceled"){
    h += '<button class="ghost" type="button" data-act="received" data-id="' + esc(o._id) + '">↩ 새 주문으로</button>';
  }
  if (st !== "canceled" && st !== "done"){
    h += '<button class="warn" type="button" data-act="canceled" data-id="' + esc(o._id) + '">✕ 취소</button>';
  }
  if (st !== "canceled" && st !== "done" && state.slotEdit !== o._id){
    h += '<button class="ghost" type="button" data-act="slot" data-id="' + esc(o._id) + '">📅 받는 날 바꾸기</button>';
  }
  h += isPaid(o)
    ? '<button class="ghost" type="button" data-act="unpaid" data-id="' + esc(o._id) + '">↩ 미수로 되돌리기</button>'
    : '<button class="paid" type="button" data-act="paid" data-id="' + esc(o._id) + '">💰 입금 확인</button>';
  if (o.bizNo) h += '<button class="dang" type="button" data-act="block" data-id="' + esc(o._id) + '">🚫 사업자 차단</button>';
  h += '<button class="dang" type="button" data-act="delete" data-id="' + esc(o._id) + '">🗑 삭제</button>';
  return h;
}

function orderCardHtml(o){
  var st = statusOf(o);
  var h = '<article class="ocard' + (st === "received" ? " new" : "") + '" data-id="' + esc(o._id) + '">';
  h += '<div class="ohead"><span class="badge ' + st + '">' + statusLabel(st) + '</span>'
    + '<span class="onum">' + esc(o.no || "") + '</span>'
    + (isPaid(o) ? '<span class="paybadge ok">💰 결제 완료</span>' : (isUnpaid(o) ? '<span class="paybadge due">💸 미수</span>' : ''))
    + '<span class="otime">' + esc(orderHm(o)) + ' 접수</span></div>';
  var prevDue = st !== "canceled" ? otherUnpaid(o) : [];
  if (prevDue.length){
    var dueSum = prevDue.reduce(function(a, x){ return a + Number(x.total || 0); }, 0);
    h += '<div class="duewarn">⛔ 이 거래처 <b>이전 미수 ' + prevDue.length + '건 · ' + money(dueSum) + '원</b> — 미수금이 정리될 때까지 <b>다음 배달 보류</b> (당일 결제 원칙)</div>';
  }
  h += '<div class="otop"><b class="oshop">' + esc(o.shopName || o.name || "상호 없음") + '</b>'
    + (o.manager ? '<p class="oman">담당 ' + esc(o.manager) + '</p>' : '') + '</div>';

  h += '<div class="orows">';
  if (o.phone){
    var tel = String(o.phone).replace(/[^0-9+]/g, "");
    h += rowHtml("연락처", '<a class="v" href="tel:' + esc(tel) + '">' + esc(o.phone) + '</a>', o.phone, o.phone);
  }
  if (o.addr) h += rowHtml("배달주소", esc(o.addr), "", o.addr);
  if (o.zone === "out") h += rowHtml("배송", "🚚 원주 시내권 밖 · 퀵 배송", "", "");
  h += rowHtml("받는 날", esc(o.slotLabel || o.eta || "—")
    + (o.slotPrev && o.slotPrev !== o.slotLabel ? ' <i class="oprev">(바꿈 · 원래 ' + esc(o.slotPrev) + ')</i>' : ''), "", "");
  if (o.wishTime) h += rowHtml("희망 수령", '<b class="owish">⏰ ' + esc(o.wishTime) + '</b>', "", "");
  if (o.bizNo) h += rowHtml("사업자", esc(o.bizNo), "", o.bizNo);
  var indLb = o.industryLabel || ((typeof industryOf === "function" && industryOf(o.industry)) || {}).label;
  if (indLb) h += rowHtml("업종", esc(indLb), "", "");
  if (o.receiptNo){
    h += rowHtml("증빙", esc((o.receiptLabel || o.receiptType || "") + " " + o.receiptNo + (o.taxEmail ? " · " + o.taxEmail : "")), "", o.receiptNo);
  }
  if (o.depositor) h += rowHtml("입금자명", esc(o.depositor), "", "");
  h += '</div>';

  if (o.items && o.items.length){
    h += '<div class="oitems">';
    o.items.forEach(function(it){
      h += '<div class="oitem' + (it.excluded ? ' excluded' : '') + '"><span>' + esc(it.name || "") + ' <i>' + esc(it.unit || "") + '</i> × ' + Number(it.qty || 0)
        + (it.priceType === "estimate" ? ' <em>예상 단가</em>' : '')
        + (it.excluded ? '<small>가격 초과로 제외' + (it.maxPrice ? ' · 최고 ' + money(it.maxPrice) + '원' : '') + '</small>' : '')
        + '</span><b>' + (it.excluded ? '제외' : money(it.sum || 0) + '원') + '</b></div>';
    });
    h += '</div>';
  }
  h += '<div class="ototal"><span>결제 금액 (무통장입금)</span><b>' + money(o.total || 0) + '원</b></div>';
  if (isPaid(o) || isUnpaid(o)){
    var pa = isPaid(o) && o.paidAt ? kstParts(new Date(o.paidAt).toISOString()) : null;
    h += '<p class="opay ' + (isPaid(o) ? 'ok' : 'due') + '">' + (isPaid(o)
      ? '✅ 입금 확인됨' + (pa ? ' · ' + esc(pa.ymd.slice(5)) + ' ' + esc(pa.hm) : '')
      : '💸 미수 (입금 전) · 당일 결제 원칙' + (o.payRuleAgreed ? ' — 손님 동의함' : '')) + '</p>';
  }
  if (o.memo) h += '<p class="omemo">📝 ' + esc(o.memo) + '</p>';
  if (state.slotEdit === o._id && !isStaff()) h += slotEditorHtml(o);
  var acts = actsHtml(o);
  if (acts) h += '<div class="oacts">' + acts + '</div>';
  h += '</article>';
  return h;
}

function renderOrders(){
  var box = $("#orderList");
  if (!box) return;
  var list = filterList();
  var priceIssues = state.orders.filter(function(o){
    return o.items && o.items.some(function(it){ return it && it.excluded && it.excludeReason === "가격 초과로 제외"; });
  });
  var alertHtml = priceIssues.length ? '<section class="price-alert"><b>⚠️ 가격 확인 필요 ' + priceIssues.length + '건</b><p>확정 단가가 거래처의 최고가를 넘어 해당 품목을 주문 금액에서 제외했습니다.</p>'
    + priceIssues.map(function(o){
        var names = o.items.filter(function(it){ return it && it.excluded && it.excludeReason === "가격 초과로 제외"; }).map(function(it){ return esc(it.name || "품목"); }).join(" · ");
        return '<div><strong>' + esc(o.shopName || o.name || "상호 없음") + '</strong> · ' + esc(o.no || "") + ' — ' + names + '</div>';
      }).join("") + '</section>' : '';
  if (!list.length){
    box.innerHTML = alertHtml + '<div class="oempty"><span>🧺</span><b>주문이 없습니다</b>'
      + '<p>' + (state.filter === "all"
          ? "손님이 식자재 주문 화면에서 주문하면 여기로 들어옵니다."
          : "이 조건에 맞는 주문이 없습니다. 위의 <b>전체</b>를 눌러 보세요.") + '</p></div>';
  } else {
    var h = alertHtml;
    list.forEach(function(o){ h += orderCardHtml(o); });
    box.innerHTML = h;
  }
  renderSums();
  renderFilters();
}

/* ── 차단 사업자 목록 ───────────────────────── */
function blockedCardHtml(b){
  var p = kstParts(b.created_at);
  var h = '<article class="bcard" data-biz="' + esc(b.biz_no) + '">'
    + '<div class="binfo"><div class="bno">' + esc(bizFormat(b.biz_no)) + '</div>'
    + '<p class="bmeta">' + (b.shop_name ? '<b>' + esc(b.shop_name) + '</b>' : "상호 없음")
    + (b.reason ? ' · ' + esc(b.reason) : '')
    + (p ? ' · ' + esc(p.ymd) + ' 등록' : '') + '</p></div>'
    + '<button class="bunblock" type="button" data-unblock="' + esc(b.biz_no) + '">해제</button>'
    + '</article>';
  return h;
}
function renderBlocked(){
  var box = $("#blockList");
  if (!box) return;
  if (!state.blocked.length){
    box.innerHTML = '<div class="oempty"><span>🚫</span><b>차단한 사업자가 없습니다</b>'
      + '<p>주문 카드의 <b>🚫 사업자 차단</b>을 누르거나, 위에서 번호를 적어 추가하면<br>그 사업자는 입장 게이트에서 바로 막힙니다.</p></div>';
    return;
  }
  var h = "";
  state.blocked.forEach(function(b){ h += blockedCardHtml(b); });
  box.innerHTML = h;
}

/* ── 받는 날 바꾸기 (2026-11-27 사장님 요청) ──
   손님과 전화로 날짜를 다시 맞췄을 때 주문의 받는 날·시간을 고칩니다. 원래 날짜는 slotPrev 로 남겨 둡니다. */
var A_TIMES = [
  { v: "07-09", label: "오전 7~9시 (오픈 전)" },
  { v: "09-11", label: "오전 9~11시" },
  { v: "11-13", label: "오전 11시~오후 1시" },
  { v: "13-15", label: "오후 1~3시" },
  { v: "15-17", label: "오후 3~5시" },
  { v: "call",  label: "시간 협의 (전화로)" }
];
function aTimeLabel(v){ for (var i = 0; i < A_TIMES.length; i++) if (A_TIMES[i].v === v) return A_TIMES[i].label; return ""; }
function aDateLabel(ymd){
  var p = String(ymd || "").split("-");
  if (p.length !== 3) return "";
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  return (d.getUTCMonth() + 1) + "월 " + d.getUTCDate() + "일(" + ["일", "월", "화", "수", "목", "금", "토"][d.getUTCDay()] + ")";
}
function addDaysYmd(ymd, n){
  var p = String(ymd).split("-");
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + n));
  return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
}
function slotGuessTime(o){
  if (o.deliverTime) return o.deliverTime;
  var lb = String(o.slotLabel || "");
  for (var i = 0; i < A_TIMES.length; i++) if (lb.indexOf(A_TIMES[i].label) > -1) return A_TIMES[i].v;
  return "07-09";
}
function slotEditorHtml(o){
  var dr = state.slotDraft || {};
  var tomorrow = addDaysYmd(todayYmd(), 1);
  var dv = dr.date || tomorrow, tv = dr.time || slotGuessTime(o);
  var opts = A_TIMES.map(function(t){
    return '<option value="' + t.v + '"' + (t.v === tv ? " selected" : "") + '>' + esc(t.label) + '</option>';
  }).join("");
  return '<div class="slotedit">'
    + '<b>📅 받는 날 바꾸기</b>'
    + '<div class="se-quick">'
    +   '<button type="button" data-act="slotday" data-day="' + todayYmd() + '" data-id="' + esc(o._id) + '">오늘</button>'
    +   '<button type="button" data-act="slotday" data-day="' + tomorrow + '" data-id="' + esc(o._id) + '">내일 ' + esc(aDateLabel(tomorrow)) + '</button>'
    + '</div>'
    + '<div class="se-row"><input type="date" class="se-date" value="' + esc(dv) + '">'
    + '<select class="se-time">' + opts + '</select></div>'
    + '<div class="se-acts"><button type="button" class="ok" data-act="slotsave" data-id="' + esc(o._id) + '">저장</button>'
    + '<button type="button" class="ghost" data-act="slotcancel" data-id="' + esc(o._id) + '">닫기</button></div>'
    + '</div>';
}
function saveSlot(o, ymd, tv){
  if (isStaff()) return;
  if (!o || state.busy[o._id]) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ""))){ toast("날짜를 골라 주세요"); return; }
  var label = aDateLabel(ymd) + " " + aTimeLabel(tv);
  var extra = {
    slotLabel: label, eta: label,
    deliverDate: ymd, deliverTime: tv,
    slot: "bulk_" + String(ymd).replace(/-/g, ""),
    slotPrev: o.slotPrev || o.slotLabel || "",
    slotChangedAt: Date.now()
  };
  markBusy(o._id, true);
  ordersSig = "";   /* 주문을 고쳤으니 다음 불러오기는 꼭 다시 그립니다 */
  sbCall(SB_ORDERS + "?id=eq." + encodeURIComponent(o._id), {
    method: "PATCH",
    headers: { "Prefer": "return=minimal" },
    body: JSON.stringify({ data: orderPayload(o, extra), updated_at: new Date().toISOString() })
  }).then(function(){
    for (var k in extra) o[k] = extra[k];
    markBusy(o._id, false);
    state.slotEdit = null; state.slotDraft = null;
    renderOrders();
    toast((o.shopName || o.no) + " · 받는 날을 " + label + "로 바꿨어요");
  }).catch(function(){
    markBusy(o._id, false);
    toast("날짜를 바꾸지 못했어요. 잠시 뒤 다시 눌러 주세요");
  });
}

/* ── 상태 변경 · 삭제 ───────────────────────── */
function orderPayload(o, extra){
  var d = {};
  for (var k in o){ if (k.charAt(0) !== "_") d[k] = o[k]; }
  for (var j in (extra || {})) d[j] = extra[j];
  return d;
}
function markBusy(id, on){
  if (on) state.busy[id] = true; else delete state.busy[id];
  $$('.oacts button[data-id="' + String(id).replace(/["\\]/g, "") + '"]').forEach(function(b){ b.disabled = !!on; });
}
function setStatus(o, next){
  if (isStaff()) return;
  if (!o || state.busy[o._id]) return;
  markBusy(o._id, true);
  var data = orderPayload(o, { status: next, statusAt: Date.now() });
  ordersSig = "";   /* 주문을 고쳤으니 다음 불러오기는 꼭 다시 그립니다 */
  sbCall(SB_ORDERS + "?id=eq." + encodeURIComponent(o._id), {
    method: "PATCH",
    headers: { "Prefer": "return=minimal" },
    body: JSON.stringify({ status: next, data: data, updated_at: new Date().toISOString() })
  }).then(function(){
    o._status = next; o.status = next;
    markBusy(o._id, false);
    renderOrders(); renderNums();
    toast(o.no + " · " + statusLabel(next) + "으로 바꿨어요");
  }).catch(function(){
    markBusy(o._id, false);
    toast("상태를 바꾸지 못했어요. 잠시 뒤 다시 눌러 주세요");
  });
}
/* 입금 확인 / 미수로 되돌리기 — 주문 data 의 paid 만 바꿉니다 (상태·금액은 그대로) */
function setPaid(o, paid){
  if (isStaff()) return;
  if (!o || state.busy[o._id]) return;
  markBusy(o._id, true);
  var extra = { paid: !!paid, paidAt: paid ? Date.now() : null };
  ordersSig = "";   /* 주문을 고쳤으니 다음 불러오기는 꼭 다시 그립니다 */
  sbCall(SB_ORDERS + "?id=eq." + encodeURIComponent(o._id), {
    method: "PATCH",
    headers: { "Prefer": "return=minimal" },
    body: JSON.stringify({ data: orderPayload(o, extra), updated_at: new Date().toISOString() })
  }).then(function(){
    for (var k in extra) o[k] = extra[k];
    markBusy(o._id, false);
    renderOrders(); renderNums();
    toast((o.shopName || o.no) + (paid ? " · 입금 확인(결제 완료)으로 표시했어요" : " · 미수로 되돌렸어요"));
  }).catch(function(){
    markBusy(o._id, false);
    toast("결제 표시를 바꾸지 못했어요. 잠시 뒤 다시 눌러 주세요");
  });
}
function deleteOrder(o){
  if (isStaff()) return;
  if (!o || state.busy[o._id]) return;
  if (!confirmTwice("del:" + o._id)){ toast("한 번 더 누르면 목록에서 지웁니다"); return; }
  markBusy(o._id, true);
  ordersSig = "";   /* 주문을 고쳤으니 다음 불러오기는 꼭 다시 그립니다 */
  sbCall(SB_ORDERS + "?id=eq." + encodeURIComponent(o._id), { method: "DELETE" })
    .then(function(){
      state.orders = state.orders.filter(function(x){ return x._id !== o._id; });
      renderOrders(); renderNums();
      toast("주문을 지웠어요");
    }).catch(function(){
      markBusy(o._id, false);
      toast("지우지 못했어요. 잠시 뒤 다시 눌러 주세요");
    });
}

/* 두 번 눌러 확인 — 브라우저 확인창(confirm)보다 폰에서 누르기 쉽습니다 */
function confirmTwice(key){
  var now = Date.now();
  if (state.confirm[key] && state.confirm[key] > now) { delete state.confirm[key]; return true; }
  state.confirm[key] = now + 4000;
  return false;
}

/* ── 사업자 차단 / 해제 ─────────────────────── */
function bizDigits(v){ return String(v == null ? "" : v).replace(/[^0-9]/g, ""); }
function bizFormat(v){
  var d = bizDigits(v).slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 5) return d.slice(0, 3) + "-" + d.slice(3);
  return d.slice(0, 3) + "-" + d.slice(3, 5) + "-" + d.slice(5);
}
function addBlocked(bizNo, shopName, reason){
  if (isStaff()) return Promise.reject(new Error("보기 전용 계정이라 차단을 바꿀 수 없어요"));
  var d = bizDigits(bizNo);
  if (d.length !== 10) return Promise.reject(new Error("사업자등록번호 10자리를 적어 주세요"));
  return sbCall(SB_BLOCKED, {
    method: "POST",
    headers: { "Prefer": "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ biz_no: d, shop_name: shopName || null, reason: reason || null }])
  }).then(function(){ return pullBlocked(); });
}
function blockFromOrder(o){
  if (isStaff()) return;
  if (!o) return;
  var d = bizDigits(o.bizNo);
  if (d.length !== 10){ toast("이 주문에는 사업자등록번호가 없어 차단할 수 없어요"); return; }
  if (!confirmTwice("blk:" + d)){ toast("한 번 더 누르면 " + bizFormat(d) + " 사업자를 차단합니다"); return; }
  addBlocked(d, o.shopName || o.name || "", "주문 " + (o.no || "") + "에서 차단")
    .then(function(){ toast(bizFormat(d) + " 사업자를 차단했어요"); })
    .catch(function(err){ toast((err && err.message) || "차단하지 못했어요"); });
}
function unblock(bizNo){
  if (isStaff()) return;
  var d = bizDigits(bizNo);
  if (!confirmTwice("unblk:" + d)){ toast("한 번 더 누르면 차단을 풀어 줍니다"); return; }
  sbCall(SB_BLOCKED + "?biz_no=eq." + encodeURIComponent(bizNo), { method: "DELETE" })
    .then(function(){ return pullBlocked(); })
    .then(function(){ toast(bizFormat(d) + " 차단을 풀었어요"); })
    .catch(function(){ toast("차단을 풀지 못했어요"); });
}

/* ── 품목·가격 (2026-11-29 사장님 요청) ──────
   기존 품목의 이름 · 용량(단위) · 가격 · 판매 여부를 이 화면에서 고칩니다.
   저장하면 공용 DB(app_state · key = CATALOG_DB_KEY)에 올라가 손님 화면에 바로 반영됩니다.
   등급은 따로 칸이 없어 용량·단위 칸에 함께 적습니다 (예: "15kg · 국내산 A급"). */
var PROD_UNITS = ["1kg", "3kg", "5kg", "10kg", "15kg", "20kg", "1개", "1단", "1망", "1봉", "1관", "1박스",
  "100개입 1박스", "30구 1판", "500g 1팩", "5kg 1박스", "2kg", "4kg", "30개입", "50개입"];

function prodNorm(s){ return String(s == null ? "" : s).toLowerCase().replace(/\s+/g, ""); }
function prodCatLabel(p){
  var c = CATS[p.cat];
  return c ? (c.emoji + " " + c.label) : "";
}
function prodHit(p, q){
  if (!q) return true;
  var c = CATS[p.cat];
  return (prodNorm(p.name) + prodNorm(p.unit) + prodNorm(p.id) + prodNorm(c ? c.label : "")).indexOf(q) > -1;
}
function prodEdited(id){
  var o = catalogOverrides[id];
  return !!(o && (o.name != null || o.unit != null || o.price != null || o.soldout != null || o.priceType != null || o.validUntil != null || o.maxPrice != null || o.anyPrice != null || o.stock != null || o.hidden != null));
}
function prodFormHtml(p){
  return '<div class="pm-form" data-form="' + esc(p.id) + '">'
    + '<label class="pm-f"><span>이름</span>'
    +   '<input type="text" data-pmf="name" value="' + esc(p.name) + '" maxlength="40" autocomplete="off"></label>'
    + '<label class="pm-f"><span>용량·단위 <i>등급도 여기에 함께</i></span>'
    +   '<input type="text" data-pmf="unit" value="' + esc(p.unit) + '" maxlength="60" list="pmUnits" autocomplete="off" placeholder="예) 5kg · 국내산 A급"></label>'
    + '<label class="pm-f"><span>가격 (원)</span>'
    +   '<input type="number" data-pmf="price" inputmode="numeric" min="0" step="100" value="' + esc(p.price) + '"></label>'
    + '<label class="pm-f"><span>단가 종류</span><select data-pmf="priceType"><option value="fixed"' + (p.priceType !== "estimate" ? ' selected' : '') + '>확정</option><option value="estimate"' + (p.priceType === "estimate" ? ' selected' : '') + '>예상</option></select></label>'
    + '<label class="pm-f"><span>유효 날짜 <i>확정 단가일 때 선택</i></span><input type="date" data-pmf="validUntil" value="' + esc(p.validUntil || '') + '"></label>'
    + '<label class="pm-f"><span>최고 단가 기본값 (원) <i>비우면 제한 없음</i></span><input type="number" data-pmf="maxPrice" inputmode="numeric" min="1" step="100" value="' + (p.maxPrice == null ? '' : esc(p.maxPrice)) + '" placeholder="제한 없음"></label>'
    + '<label class="pm-sale"><input type="checkbox" data-pmf="anyPrice"' + (p.anyPrice ? ' checked' : '') + '><span>무조건 수령 기본값 <i>단가와 관계없이 접수</i></span></label>'
    + '<label class="pm-f"><span>재고 수량 <i>비우면 제한 없음 · 저장한 뒤 들어온 주문만큼 자동으로 줄어요' + (p.stock != null ? ' · 지금 남은 ' + p.stockLeft + '개' : '') + '</i></span><input type="number" data-pmf="stock" inputmode="numeric" min="0" step="1" value="' + (p.stock == null ? '' : esc(p.stockLeft)) + '" placeholder="제한 없음"></label>'
    + '<label class="pm-sale"><input type="checkbox" data-pmf="onsale"' + (p.soldout ? "" : " checked") + '><span>판매 중 <i>체크를 풀면 품절</i></span></label>'
    + '<div class="pm-acts">'
    +   '<button class="ok" type="button" data-pm="save" data-pid="' + esc(p.id) + '">저장</button>'
    +   '<button class="ghost" type="button" data-pm="cancel" data-pid="' + esc(p.id) + '">취소</button>'
    +   (p._custom ? '' : '<button class="reset" type="button" data-pm="default" data-pid="' + esc(p.id) + '">기본값</button>')
    + '</div></div>';
}
function prodRowHtml(p){
  var h = '<div class="pmitem' + (state.prodEdit === p.id ? " open" : "") + (p.hidden ? " hid" : "") + '" data-pid="' + esc(p.id) + '">'
    + '<div class="pm' + (p.soldout ? " sold" : "") + '">'
    +   '<div class="pm-main">'
    +     '<div class="pm-t"><b>' + esc(p.name) + '</b><em class="pm-unit">' + esc(p.unit) + '</em></div>'
    +     '<div class="pm-meta"><span class="pm-price">' + money(p.price) + '원</span>'
    +       (p.soldout ? '<span class="pm-off">품절</span>' : '<span class="pm-on">판매중</span>')
    +       '<span class="pm-kind ' + (p.priceType === "estimate" ? 'estimate' : 'fixed') + '">' + (p.priceType === "estimate" ? '예상' : '확정') + '</span>'
    +       (p.validUntil ? '<span class="pm-date">~ ' + esc(p.validUntil) + '</span>' : '')
    +       (p.stock != null ? '<span class="pm-date">재고 ' + p.stockLeft + '개</span>' : '')
    +       (p.mwfAfternoonOnly ? '<span class="pm-chg">🗓 월·수·금 오후배송</span>' : '')
    +       (p.hidden ? '<span class="pm-hid">숨김 · 손님 화면에 안 보임</span>' : '')
    +       (p._custom ? '<span class="pm-new">새 상품</span>' : (prodEdited(p.id) ? '<span class="pm-chg">수정됨</span>' : ''))
    +       '<span class="pm-cat">' + esc(prodCatLabel(p)) + '</span></div>'
    +   '</div>'
    +   (isStaff() ? "" : '<div class="pm-btns"><button class="pm-btn" type="button" data-pm="edit" data-pid="' + esc(p.id) + '">수정</button>'
    +     (p.hidden ? '<button class="pm-btn show" type="button" data-pm="show" data-pid="' + esc(p.id) + '">다시 보이기</button>'
                    : '<button class="pm-btn hide" type="button" data-pm="hide" data-pid="' + esc(p.id) + '">숨기기</button>') + '</div>')
    + '</div>'
    + (state.prodEdit === p.id ? prodFormHtml(p) : '')
    + '</div>';
  return h;
}
function renderProdRows(){
  var box = $("#prodRows");
  if (!box) return;
  var q = prodNorm(state.prodQ);
  var list = PRODUCTS.filter(function(p){ return prodHit(p, q); });
  var onSale = PRODUCTS.filter(function(p){ return !p.soldout; }).length;
  var hidN = PRODUCTS.filter(function(p){ return p.hidden; }).length;
  var h = '<p class="pm-count">' + list.length + '개 품목 · 판매중 <b>' + onSale + '</b>개' + (hidN ? ' · 숨김 ' + hidN + '개' : '')
    + (q ? ' · ‘' + esc(state.prodQ) + '’ 찾은 결과' : '') + '</p>';
  if (!list.length){
    h += '<p class="pm-empty">찾는 품목이 없어요. 다른 이름으로 찾아 보세요.</p>';
  } else {
    h += list.map(prodRowHtml).join("");
  }
  box.innerHTML = h;
}
/* ── 새 상품 등록 · 숨김 · 다시 보이기 (2026-12-02 사장님 요청) ──
   새 상품은 공용 DB 품목 목록(CATALOG_DB_KEY)에 custom:true 로 들어가고, 손님 화면 같은 분류 맨 앞에 바로 보입니다.
   숨기기는 상품을 지우지 않고 손님 화면에서만 뺍니다(주문 기록·가격은 그대로). '다시 보이기'로 되돌립니다. */
var PROD_NEW_CATS = ["berry", "fruit", "veg", "daily"];
function prodNewFormHtml(){
  var cats = PROD_NEW_CATS.filter(function(c){ return CATS[c]; }).map(function(c){
    return '<option value="' + c + '">' + esc(CATS[c].emoji + " " + CATS[c].label) + '</option>';
  }).join("");
  return '<div class="pm-form pm-newform" data-form="new">'
    + '<h3>＋ 새 상품 등록</h3>'
    + '<label class="pm-f"><span>이름 <i>필수</i></span><input type="text" data-pmn="name" maxlength="40" autocomplete="off" placeholder="예) 스치딸기 2번 [정품]"></label>'
    + '<label class="pm-f"><span>용량·단위 <i>등급도 여기에 함께</i></span><input type="text" data-pmn="unit" maxlength="60" list="pmUnits" autocomplete="off" placeholder="예) 1kg"></label>'
    + '<label class="pm-f"><span>가격 (원) <i>필수</i></span><input type="number" data-pmn="price" inputmode="numeric" min="0" step="100" placeholder="예) 18800"></label>'
    + '<label class="pm-f"><span>분류</span><select data-pmn="cat">' + cats + '</select></label>'
    + '<label class="pm-f"><span>재고 수량 <i>비우면 제한 없음</i></span><input type="number" data-pmn="stock" inputmode="numeric" min="0" step="1" placeholder="제한 없음"></label>'
    + '<label class="pm-sale"><input type="checkbox" data-pmn="onsale" checked><span>바로 판매 <i>체크를 풀면 품절로 등록</i></span></label>'
    + '<p class="pm-note">사진은 이름을 보고 자동으로 골라요(딸기·블루베리·망고 등). 맞는 사진이 없으면 색 타일로 보여요.</p>'
    + '<div class="pm-acts"><button class="ok" type="button" data-pm="newsave" data-pid="new">등록</button>'
    + '<button class="ghost" type="button" data-pm="newcancel" data-pid="new">취소</button></div></div>';
}
function prodNewSave(){
  if (isStaff() || state.prodSaving) return;
  var f = document.querySelector('.pm-form[data-form="new"]');
  if (!f) return;
  function v(k){ var el = f.querySelector('[data-pmn="' + k + '"]'); return el ? el : {}; }
  var name = String(v("name").value || "").trim(), unit = String(v("unit").value || "").trim();
  var price = Number(String(v("price").value || "").replace(/[^0-9]/g, ""));
  var cat = PROD_NEW_CATS.indexOf(v("cat").value) > -1 ? v("cat").value : "fruit";
  var stockRaw = String(v("stock").value || "").trim(), stock = stockRaw === "" ? null : Number(stockRaw);
  var onsale = !!v("onsale").checked;
  if (!name){ toast("이름을 적어 주세요"); return; }
  if (!(price > 0)){ toast("가격을 숫자로 적어 주세요"); return; }
  if (stock != null && (!isFinite(stock) || stock < 0 || Math.floor(stock) !== stock)){ toast("재고 수량은 0 이상 숫자로 적어 주세요"); return; }
  var same = PRODUCTS.filter(function(p){ return prodNorm(p.name) === prodNorm(name) && prodNorm(p.unit) === prodNorm(unit || "1개"); })[0];
  if (same && !confirmTwice("pmnewdup:" + prodNorm(name))){ toast("‘" + same.name + "’이(가) 이미 있어요. 한 번 더 누르면 그래도 등록합니다"); return; }
  var id = cat + "-new-" + Date.now().toString(36);
  var items = {};
  for (var k in catalogOverrides) items[k] = catalogOverrides[k];
  items[id] = { custom: true, cat: cat, name: name, unit: unit || "1개", price: Math.round(price), soldout: !onsale,
                priceType: "fixed", validUntil: "", maxPrice: null, anyPrice: false, createdAt: Date.now() };
  if (stock != null){ items[id].stock = stock; items[id].stockAt = Date.now(); items[id].stockLeft = stock; if (stock === 0) items[id].soldout = true; }
  state.prodQ = "";
  prodPush(items, "‘" + name + "’ 새 상품을 등록했어요");
}
function prodSetHidden(id, hide){
  if (isStaff() || state.prodSaving) return;
  var p = byId(id);
  if (!p) return;
  if (hide && !confirmTwice("pmhide:" + id)){ toast("한 번 더 누르면 ‘" + p.name + "’을(를) 손님 화면에서 숨겨요"); return; }
  var items = {};
  for (var k in catalogOverrides) items[k] = catalogOverrides[k];
  var n = {}, o = items[id] || {};
  for (var f in o) n[f] = o[f];
  if (hide) n.hidden = true; else delete n.hidden;
  if (Object.keys(n).length) items[id] = n; else delete items[id];
  prodPush(items, hide ? "‘" + p.name + "’ 숨겼어요 · 손님 화면에 안 보여요" : "‘" + p.name + "’ 다시 보여요");
}
function renderProdAdmin(){
  var box = $("#prodAdmin");
  if (!box) return;
  var units = PROD_UNITS.map(function(u){ return '<option value="' + esc(u) + '"></option>'; }).join("");
  box.innerHTML = '<datalist id="pmUnits">' + units + '</datalist>'
    + '<p class="pm-lead">' + (isStaff()
        ? '품목 이름·용량·단가·판매 여부를 볼 수 있어요. <b>보기 전용</b>이라 고치실 수는 없습니다.'
        : '단가를 <b>확정</b> 또는 <b>예상</b>으로 표시하고, 최고 단가·무조건 수령 기본값을 정할 수 있어요. 손님은 주문서에서 품목별 조건을 바꿀 수 있습니다.') + '</p>'
    + (isStaff() ? '' : (state.prodNew ? prodNewFormHtml() : '<button class="pm-add" type="button" data-pm="new" data-pid="new">＋ 새 상품 등록</button>'))
    + '<input id="prodQ" class="pm-q" type="search" placeholder="품목 찾기 (예: 양파, 오이, 딸기)" value="' + esc(state.prodQ) + '" autocomplete="off">'
    + '<div id="prodRows"></div>';
  renderProdRows();
}
function repriceOpenOrders(ids){
  if (isStaff()) return Promise.resolve({ updated: 0, issues: 0, failed: 0 });
  var wanted = {};
  ids.forEach(function(id){ wanted[id] = true; });
  var result = { updated: 0, issues: 0, failed: 0 }, chain = Promise.resolve();
  state.orders.slice().forEach(function(order){
    var st = statusOf(order);
    if (st !== "received" && st !== "delivering") return;
    var next = JSON.parse(JSON.stringify(order)), changed = false, issueCount = 0, total = 0;
    (next.items || []).forEach(function(it){
      if (!it) return;
      if (wanted[it.pid] && it.priceType === "estimate"){
        var p = byId(it.pid);
        if (p){
          changed = true;
          it.price = p.price;
          it.priceType = "fixed";
          it.validUntil = p.validUntil || "";
          it.excluded = !it.anyPrice && Number(it.maxPrice) > 0 && p.price > Number(it.maxPrice);
          it.excludeReason = it.excluded ? "가격 초과로 제외" : "";
          it.sum = it.excluded ? 0 : p.price * Number(it.qty || 0);
        }
      }
      if (it.excluded && it.excludeReason === "가격 초과로 제외") issueCount++;
      if (!it.excluded) total += Number(it.sum != null ? it.sum : Number(it.price || 0) * Number(it.qty || 0));
    });
    if (!changed) return;
    next.sub = total; next.total = total;
    var payload = orderPayload(next, {});
    chain = chain.then(function(){
      ordersSig = "";   /* 주문을 고쳤으니 다음 불러오기는 꼭 다시 그립니다 */
      return sbCall(SB_ORDERS + "?id=eq." + encodeURIComponent(order._id), {
        method: "PATCH", headers: { "Prefer": "return=minimal" },
        body: JSON.stringify({ data: payload, updated_at: new Date().toISOString() })
      }).then(function(){
        for (var i = 0; i < state.orders.length; i++) if (state.orders[i]._id === order._id){ state.orders[i] = next; break; }
        result.updated++; result.issues += issueCount;
      }).catch(function(){ result.failed++; });
    });
  });
  return chain.then(function(){ return result; });
}
/* ── 재고 자동 차감 ──
   재고를 저장한 시각(stockAt) 뒤에 들어온 주문(취소 빼고)의 수량을 합쳐 남은 수량을 계산하고,
   바뀌었을 때만 공용 DB에 조용히 저장합니다. 사장님 화면이 열려 있을 때 주문을 불러올 때마다 돕니다. */
var stockSyncing = false;
function stockSync(){
  if (isStaff()) return;   /* 직원은 재고 자동 차감(DB 쓰기)도 하지 않습니다 */
  if (stockSyncing || state.prodSaving || typeof sbOn === "function" && !sbOn()) return;
  var changed = false, items = {};
  for (var k in catalogOverrides) items[k] = catalogOverrides[k];
  Object.keys(items).forEach(function(id){
    var o = items[id] || {};
    var base = stockInt(o.stock);
    if (base == null || !o.stockAt) return;
    var used = 0;
    (state.orders || []).forEach(function(d){
      if (statusOf(d) === "canceled") return;
      var at = Date.parse(d._created || "") || Number(d.at || 0);
      if (!(at > Number(o.stockAt))) return;
      (d.items || []).forEach(function(it){ if (it && it.pid === id) used += Math.max(0, Math.floor(Number(it.qty) || 0)); });
    });
    var left = Math.max(0, base - used);
    if (left !== stockInt(o.stockLeft)){
      var n = {}; for (var f in o) n[f] = o[f];
      n.stockLeft = left;
      items[id] = n; changed = true;
    }
  });
  if (!changed) return;
  stockSyncing = true;
  var updatedAt = Date.now();
  sbCall("app_state", {
    method: "POST",
    headers: { "Prefer": "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ key: CATALOG_DB_KEY, value: { v: 1, updatedAt: updatedAt, items: items }, updated_at: isoAt() }])
  }).then(function(){
    catalogApply(items, updatedAt);
    catalogWriteCache(items, updatedAt);
    if (!state.prodEdit) renderProdAdmin();
  }).catch(function(){}).then(function(){ stockSyncing = false; });
}
function prodPush(items, okMsg){
  if (isStaff()) return;
  if (state.prodSaving) return;
  state.prodSaving = true;
  var updatedAt = Date.now();
  var value = { v: 1, updatedAt: updatedAt, items: items };
  var becameFixed = [];
  PRODUCTS.forEach(function(p){
    var next = items[p.id] || {};
    /* 수정값이 없으면 코드 기본값을 따른다 — 기본이 '예상'인 품목을 다른 품목 저장 때마다 '확정'으로 오해해
       열린 주문 단가를 바꾸던 문제 수정 (2026-12-02). 실제로 예상→확정으로 바뀐 품목만 재계산한다. */
    var nextType = (next.priceType === "estimate" || next.priceType === "fixed") ? next.priceType : p._defPriceType;
    if (p.priceType === "estimate" && nextType === "fixed") becameFixed.push(p.id);
  });
  var btn = document.querySelector('.pm-form [data-pm="save"]');
  if (btn){ btn.disabled = true; btn.textContent = "저장 중…"; }
  sbCall("app_state", {
    method: "POST",
    headers: { "Prefer": "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ key: CATALOG_DB_KEY, value: value, updated_at: isoAt() }])
  }).then(function(){
    catalogApply(items, updatedAt);
    catalogWriteCache(items, updatedAt);
    state.prodSaving = false;
    state.prodEdit = null;
    state.prodNew = false;            /* 새 상품 등록 폼은 저장이 끝난 뒤에만 닫는다 (실패하면 입력값 그대로) */
    renderProdAdmin();
    if (becameFixed.length){
      toast(okMsg + " · 단가 반영 후 주문을 확인합니다");
      return pullOrders().then(function(){ return repriceOpenOrders(becameFixed); }).then(function(result){
        renderOrders(); renderNums();
        toast(okMsg + " · 손님 화면 반영 · 재계산 " + result.updated + "건"
          + (result.issues ? " · 가격 초과 " + result.issues + "건 확인" : "")
          + (result.failed ? " · 저장 실패 " + result.failed + "건" : ""));
      });
    }
    toast(okMsg + " · 손님 화면에 바로 반영돼요");
  }).catch(function(e){
    state.prodSaving = false;
    if (btn){ btn.disabled = false; btn.textContent = "저장"; }
    var why = (e && (e.status === 401 || e.status === 403)) ? "공용 DB 쓰기 권한이 없어요" : "인터넷 연결을 확인해 주세요";
    alert("⚠️ 저장하지 못했어요.\n" + why + "\n고친 내용은 이 화면에 그대로 남아 있어요.");
  });
}
function prodSave(id){
  if (isStaff()) return;
  var f = document.querySelector('.pm-form[data-form="' + String(id).replace(/["\\]/g, "") + '"]');
  if (!f || state.prodSaving) return;
  var name = String((f.querySelector('[data-pmf="name"]') || {}).value || "").trim();
  var unit = String((f.querySelector('[data-pmf="unit"]') || {}).value || "").trim();
  var price = Number(String((f.querySelector('[data-pmf="price"]') || {}).value || "").replace(/[^0-9]/g, ""));
  var onsaleEl = f.querySelector('[data-pmf="onsale"]');
  var onsale = onsaleEl ? !!onsaleEl.checked : true;
  var priceTypeEl = f.querySelector('[data-pmf="priceType"]');
  var validUntilEl = f.querySelector('[data-pmf="validUntil"]');
  var maxPriceEl = f.querySelector('[data-pmf="maxPrice"]');
  var anyPriceEl = f.querySelector('[data-pmf="anyPrice"]');
  var maxPrice = Number(maxPriceEl ? maxPriceEl.value : "");
  if (!name){ toast("이름을 적어 주세요"); return; }
  if (!(price > 0)){ toast("가격을 숫자로 적어 주세요"); return; }
  if (maxPriceEl && maxPriceEl.value && (!(maxPrice > 0) || !isFinite(maxPrice))){ toast("최고 단가를 확인해 주세요"); return; }
  var stockEl = f.querySelector('[data-pmf="stock"]');
  var stockRaw = stockEl ? String(stockEl.value || "").trim() : "";
  var stock = stockRaw === "" ? null : Number(stockRaw);
  if (stock != null && (!isFinite(stock) || stock < 0 || Math.floor(stock) !== stock)){ toast("재고 수량은 0 이상 숫자로 적어 주세요"); return; }
  var prevO = catalogOverrides[id] || {};
  var cur = byId(id);
  var stockFields = {};
  if (stock != null){
    if (cur && cur.stock != null && cur.stockLeft === stock && prevO.stockAt){
      stockFields = { stock: prevO.stock, stockAt: prevO.stockAt, stockLeft: prevO.stockLeft };   /* 안 바꿨으면 차감 기록 그대로 */
    } else {
      stockFields = { stock: stock, stockAt: Date.now(), stockLeft: stock };                     /* 새로 넣은 수량부터 다시 셉니다 */
    }
  }
  var items = {};
  for (var k in catalogOverrides) items[k] = catalogOverrides[k];
  items[id] = { name: name, unit: unit, price: price, soldout: !onsale,
    priceType: priceTypeEl && priceTypeEl.value === "estimate" ? "estimate" : "fixed",
    validUntil: validUntilEl ? validUntilEl.value : "",
    maxPrice: maxPriceEl && maxPriceEl.value ? Math.round(maxPrice) : null,
    anyPrice: !!(anyPriceEl && anyPriceEl.checked) };
  for (var sk in stockFields) items[id][sk] = stockFields[sk];
  if (stock === 0) items[id].soldout = true;
  /* 새 상품 정보(custom·분류·사진 등)와 숨김 표시는 고쳐도 그대로 둔다 */
  ["custom", "cat", "img", "use", "desc", "badge", "hidden", "createdAt"].forEach(function(kf){ if (prevO[kf] != null) items[id][kf] = prevO[kf]; });
  prodPush(items, "저장했어요");
}
function prodResetDefault(id){
  if (isStaff()) return;
  if (!catalogOverrides[id]){ toast("이미 기본값이에요"); return; }
  if (!confirmTwice("pmdef:" + id)){ toast("한 번 더 누르면 기본값으로 되돌립니다"); return; }
  var items = {};
  for (var k in catalogOverrides) if (k !== id) items[k] = catalogOverrides[k];
  prodPush(items, "기본값으로 되돌렸어요");
}

/* ── 탭 ─────────────────────────────────────── */
function setTab(tab){
  if (isStaff() && (tab === "blocked" || tab === "reco")) return;   /* 직원은 주문·품목·단가만 봅니다 */
  state.tab = tab;
  $$("#tabs button").forEach(function(b){ b.classList.toggle("on", b.getAttribute("data-tab") === tab); });
  $("#tabOrders").hidden = tab !== "orders";
  $("#tabBlocked").hidden = tab !== "blocked";
  var tr = $("#tabReco");
  if (tr){ tr.hidden = tab !== "reco"; if (tab === "reco") showRecoAdmin(); }
  var tp = $("#tabProducts");
  if (tp){ tp.hidden = tab !== "products"; if (tab === "products"){ renderProdAdmin(); catalogRefresh(); } }
  window.scrollTo(0, 0);
}

/* ── 화면 연결 ──────────────────────────────── */
function bindApp(){
  $$("#tabs button").forEach(function(b){
    b.addEventListener("click", function(){ setTab(b.getAttribute("data-tab")); });
  });

  $("#filters").addEventListener("click", function(e){
    var b = e.target.closest ? e.target.closest("button[data-f]") : null;
    if (!b) return;
    state.filter = b.getAttribute("data-f");
    renderOrders();
  });

  $("#orderList").addEventListener("click", function(e){
    var t = e.target.closest ? e.target.closest("button") : null;
    if (!t) return;
    var copy = t.getAttribute("data-copy");
    if (copy){ copyText(copy, "복사했어요"); return; }
    var act = t.getAttribute("data-act"), id = t.getAttribute("data-id");
    if (!act || !id) return;
    var o = null;
    for (var i = 0; i < state.orders.length; i++) if (state.orders[i]._id === id){ o = state.orders[i]; break; }
    if (!o) return;
    if (act === "slot"){ state.slotEdit = o._id; state.slotDraft = null; renderOrders(); return; }
    if (act === "slotcancel"){ state.slotEdit = null; state.slotDraft = null; renderOrders(); return; }
    if (act === "slotday"){
      var card0 = t.closest(".ocard"), di = card0 && card0.querySelector(".se-date");
      if (di) di.value = t.getAttribute("data-day");
      state.slotDraft = { date: di ? di.value : t.getAttribute("data-day"), time: card0 && card0.querySelector(".se-time") ? card0.querySelector(".se-time").value : "" };
      return;
    }
    if (act === "slotsave"){
      var card = t.closest(".ocard");
      saveSlot(o, card && card.querySelector(".se-date") ? card.querySelector(".se-date").value : "", card && card.querySelector(".se-time") ? card.querySelector(".se-time").value : "07-09");
      return;
    }
    if (act === "block"){ blockFromOrder(o); return; }
    if (act === "paid"){ setPaid(o, true); return; }
    if (act === "unpaid"){ setPaid(o, false); return; }
    if (act === "delete"){ deleteOrder(o); return; }
    setStatus(o, act);
  });

  /* 받는 날 고르던 값 — 15초 새로고침에도 지워지지 않게 */
  $("#orderList").addEventListener("change", function(e){
    var card = e.target.closest ? e.target.closest(".slotedit") : null;
    if (!card) return;
    state.slotDraft = { date: card.querySelector(".se-date").value, time: card.querySelector(".se-time").value };
  });

  $("#blockList").addEventListener("click", function(e){
    var t = e.target.closest ? e.target.closest("button[data-unblock]") : null;
    if (!t) return;
    unblock(t.getAttribute("data-unblock"));
  });

  $("#blkAdd").addEventListener("click", function(){
    var noEl = $("#blkNo"), err = $("#blkErr"), btn = $("#blkAdd");
    var d = bizDigits(noEl.value);
    if (d.length !== 10){
      noEl.classList.add("bad");
      err.textContent = "사업자등록번호 10자리를 적어 주세요.";
      err.hidden = false;
      noEl.focus();
      return;
    }
    noEl.classList.remove("bad"); err.hidden = true;
    btn.disabled = true; btn.textContent = "추가 중…";
    addBlocked(d, $("#blkName").value.trim(), $("#blkReason").value.trim())
      .then(function(){
        btn.disabled = false; btn.textContent = "차단 목록에 추가";
        noEl.value = ""; $("#blkName").value = ""; $("#blkReason").value = "";
        toast(bizFormat(d) + " 사업자를 차단했어요");
      }).catch(function(err2){
        btn.disabled = false; btn.textContent = "차단 목록에 추가";
        err.textContent = (err2 && err2.message) || "추가하지 못했어요";
        err.hidden = false;
      });
  });
  $("#blkNo").addEventListener("input", function(){
    this.classList.remove("bad");
    $("#blkErr").hidden = true;
  });

  $("#ntfyCopy").addEventListener("click", function(){
    copyText(NTFY_TOPIC, "알림 주제를 복사했어요 · ntfy 앱에 붙여 넣으세요");
  });

  $("#refreshBtn").addEventListener("click", function(){
    var b = $("#refreshBtn");
    b.disabled = true; b.textContent = "불러오는 중…";
    pullAll().then(function(){
      b.disabled = false; b.textContent = "🔄 새로고침";
      toast("최신 주문을 받아 왔어요");
    });
  });

  var logout = $("#logoutBtn");
  if (logout) logout.addEventListener("click", function(){ endAuth("로그아웃했어요."); });
  bindRecoAdmin();

  /* 품목·가격 탭 */
  var pb = $("#prodAdmin");
  if (pb){
    pb.addEventListener("click", function(e){
      var b = e.target.closest ? e.target.closest("button[data-pm]") : null;
      if (!b) return;
      var act = b.getAttribute("data-pm"), id = b.getAttribute("data-pid");
      if (!id) return;
      if (act === "new"){ state.prodNew = true; state.prodEdit = null; renderProdAdmin(); var nf = document.querySelector('[data-pmn="name"]'); if (nf) nf.focus(); return; }
      if (act === "newcancel"){ state.prodNew = false; renderProdAdmin(); return; }
      if (act === "newsave"){ prodNewSave(); return; }
      if (act === "hide"){ prodSetHidden(id, true); return; }
      if (act === "show"){ prodSetHidden(id, false); return; }
      if (act === "edit"){
        state.prodEdit = id;
        renderProdRows();
        var f = document.querySelector('.pm-form[data-form="' + String(id).replace(/["\\]/g, "") + '"]');
        if (f && f.scrollIntoView) f.scrollIntoView({ block: "center" });
        return;
      }
      if (act === "cancel"){ state.prodEdit = null; renderProdRows(); return; }
      if (act === "save"){ prodSave(id); return; }
      if (act === "default"){ prodResetDefault(id); return; }
    });
    pb.addEventListener("input", function(e){
      if (e.target && e.target.id === "prodQ"){ state.prodQ = e.target.value; renderProdRows(); }
    });
  }
}

/* ── 시계 ───────────────────────────────────── */
function tickClock(){
  var p = kstParts(null);
  if (!p) return;
  var parts = p.ymd.split("-");
  /* 요일은 그 날짜의 달력 요일 — UTC 로 만들어 뽑아야 시간대에 흔들리지 않습니다 */
  var wd = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))).getUTCDay();
  var w = ["일", "월", "화", "수", "목", "금", "토"][wd];
  if ($("#today")) $("#today").textContent = Number(parts[1]) + "월 " + Number(parts[2]) + "일(" + w + ")";
  if ($("#clock")) $("#clock").textContent = p.hm;
}

/* ── 로그인 게이트 ────────────────────────────
   로그인 전에는 아무 데이터도 부르지 않습니다. */
var booted = false, authTimer = null, authBusy = false;

function setLoginMsg(msg, info){
  var el = $("#loginMsg");
  if (!el) return;
  el.textContent = msg || "";
  el.hidden = !msg;
  el.classList.toggle("info", !!info);
}
function lockLogin(msg, info){
  document.body.classList.add("locked");
  var g = $("#loginGate");
  if (g) g.hidden = false;
  setLoginMsg(msg || "", info);
  var em = $("#loginEmail");
  if (em) setTimeout(function(){ try { em.focus(); } catch(e){} }, 150);
}
function unlockApp(){
  document.body.classList.remove("locked");
  var g = $("#loginGate");
  if (g) g.hidden = true;
}
function startAuthTimer(){
  if (authTimer) clearInterval(authTimer);
  authTimer = setInterval(function(){
    var s = authReadSession();
    if (s && authExpired(s)) renewAuth().catch(function(){});
  }, 60000);
}
function renewAuth(){
  var s = authReadSession();
  if (!s || !s.refresh_token) return Promise.reject(new Error("no session"));
  return authRefresh(s.refresh_token).then(function(d){
    var ns = authPack(d);
    if (!ns.email) ns.email = s.email;
    authSaveSession(ns, authIsKept());
    sbSetToken(ns.access_token);
    return ns;
  });
}
function onAuthFail(){
  if (authBusy) return;
  authBusy = true;
  renewAuth().then(function(){
    authBusy = false;
    if (booted) pullAll();
  }).catch(function(){
    authBusy = false;
    endAuth("로그인이 만료됐어요. 다시 로그인해 주세요.");
  });
}
function endAuth(msg){
  var s = authReadSession();
  var tok = s && s.access_token;
  roleCache = null;
  if (authTimer){ clearInterval(authTimer); authTimer = null; }
  if (pollTimer){ clearInterval(pollTimer); pollTimer = null; }
  authClearSession();
  sbSetToken(null); sbAuthFail = null;
  try { if (msg) sessionStorage.setItem(AUTH_MSG_KEY, msg); } catch(e){}
  var done = tok ? authLogoutCall(tok).catch(function(){}) : Promise.resolve();
  Promise.race([done, new Promise(function(r){ setTimeout(r, 1200); })]).then(function(){ location.reload(); });
}
function doLogin(){
  var em = $("#loginEmail"), pw = $("#loginPassword"), keep = $("#loginKeep"), btn = $("#loginBtn");
  var email = ((em && em.value) || "").trim();
  var pass = (pw && pw.value) || "";
  if (!email || !pass){ setLoginMsg("아이디(이메일)와 비밀번호를 넣어 주세요"); return; }
  setLoginMsg("");
  if (btn){ btn.disabled = true; btn.textContent = "로그인 중…"; }
  authLogin(email, pass).then(function(d){
    var s = authPack(d);
    authSaveSession(s, !!(keep && keep.checked));
    sbSetToken(s.access_token);
    sbAuthFail = onAuthFail;
    if (pw) pw.value = "";
    if (btn){ btn.disabled = false; btn.textContent = "로그인"; }
    startAuthTimer();
    bootAdmin();
    toast("로그인했어요");
  }).catch(function(err){
    if (btn){ btn.disabled = false; btn.textContent = "로그인"; }
    setLoginMsg((err && err.message) ? err.message : "로그인하지 못했어요");
  });
}

/* ── 관리자·직원 명단 (2026-11-30 직원 보기 전용 추가) ──
   사장님(admin): 명단에 있는 이메일 또는 Supabase app_metadata.role = "admin" — 모든 기능.
   직원(staff): 명단에 있는 이메일 또는 app_metadata.role = "staff" — 주문·품목·단가 조회만.
   명단에 없는 계정은 주문을 하나도 불러오지 않고 바로 로그아웃시킵니다.
   DB 도 같은 기준(app_role())으로 bulk_orders 는 직원 SELECT 만, app_state 는 직원 SELECT 만 허용합니다. */
var ADMIN_EMAILS = ["admin@huns-fruit.kr", "hhh3350@naver.com"];
var STAFF_EMAILS = ["daon1531@naver.com", "daon1531@huns-fruit.kr"];
function jwtClaims(tok){
  try {
    var p = String(tok || "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    while (p.length % 4) p += "=";
    return JSON.parse(decodeURIComponent(escape(atob(p))));
  } catch(e){ return {}; }
}
var roleCache = null;   /* 로그인 세션에서 한 번만 계산 */
function authRole(){
  if (roleCache !== null) return roleCache;
  var s = authReadSession();
  var c = jwtClaims(s && s.access_token);
  var email = String(c.email || (s && s.email) || "").toLowerCase();
  var app = c.app_metadata || {};
  var r = "";
  if (ADMIN_EMAILS.indexOf(email) > -1 || app.role === "admin") r = "admin";
  else if (STAFF_EMAILS.indexOf(email) > -1 || app.role === "staff") r = "staff";
  roleCache = r;
  return r;
}
function isAdmin(){ return authRole() === "admin"; }
function isStaff(){ return authRole() === "staff"; }

/* 직원 보기 전용 화면 — 상단 배지·안내를 켜고, 관리 탭(차단·업종별 추천)과 알림 안내를 숨깁니다.
   수정·삭제·상태 변경 버튼은 actsHtml · prodRowHtml 에서 아예 그리지 않고,
   쓰기 함수 입구에서도 isStaff() 로 한 번 더 막습니다. */
function applyStaffMode(){
  document.body.classList.add("staff");
  var bar = $("#staffBar");
  if (bar) bar.hidden = false;
  var ntfy = $(".ntfy");
  if (ntfy) ntfy.hidden = true;
  ["blocked", "reco"].forEach(function(t){
    var b = document.querySelector('#tabs button[data-tab="' + t + '"]');
    if (b) b.hidden = true;
  });
  if (state.tab === "blocked" || state.tab === "reco") state.tab = "orders";
}

function bootAdmin(){
  if (booted) return;
  var role = authRole();
  if (!role){ endAuth("이 계정은 사장님 페이지 권한이 없어요. 사장님께 문의해 주세요."); return; }
  booted = true;
  unlockApp();
  if (role === "staff") applyStaffMode();
  bindApp();
  tickClock();
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = setInterval(tickClock, 20000);
  pullAll();
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(function(){
    if (document.hidden) return;
    pullOrders();
  }, POLL_MS);
  /* 다른 앱을 보다 돌아오면 기다리지 않고 바로 새 주문을 불러옵니다 */
  document.addEventListener("visibilitychange", function(){ if (!document.hidden && booted) pullOrders(); });
}

function authStart(){
  var f = $("#loginForm");
  if (f) f.addEventListener("submit", function(e){ e.preventDefault(); doLogin(); });

  var notice = "";
  try { notice = sessionStorage.getItem(AUTH_MSG_KEY) || ""; sessionStorage.removeItem(AUTH_MSG_KEY); } catch(e){}
  var s = authReadSession();
  if (!s){ lockLogin(notice, !/만료|맞지|못/.test(notice)); return; }
  sbSetToken(s.access_token);
  sbAuthFail = onAuthFail;
  if (!authExpired(s)){ bootAdmin(); startAuthTimer(); return; }
  renewAuth().then(function(){
    bootAdmin(); startAuthTimer();
  }).catch(function(){
    authClearSession(); sbSetToken(null); sbAuthFail = null;
    lockLogin("로그인 시간이 만료됐어요. 다시 로그인해 주세요.");
  });
}

authStart();

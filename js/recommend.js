/* recommend.js — 반곡점 납품몰 · 업종별 추천 (손님 화면 · 사장님 화면 공용)
   2026-11-29 사장님 요청

   ■ 원칙
   - 업종은 '추천·노출 순서'만 바꿉니다. 어떤 업종을 골라도 모든 상품을 검색·주문할 수 있습니다(구매 제한 없음).
   - 장바구니는 하나입니다. 업종을 바꿔도 담은 상품은 그대로입니다.
   - 상품 데이터·가격·재고(품절)는 catalog.js 의 PRODUCTS 한 벌만 씁니다. 여기에는 상품 id 순서만 둡니다.
   - 신규 취급 후보(NEW_CANDIDATES)는 사장님 검토용입니다. 가격·규격·재고를 정하지 않았으므로 손님 화면에 나오지 않습니다.

   ■ 순서
   - must : 사장님이 직접 적어 주신 목록(필수 우선 노출) — 적어 주신 순서 그대로
   - more : 반곡점 전체 상품을 보고 업종별로 많이 쓰는 품목을 더한 것
   - 사장님 페이지 '업종별 추천' 탭에서 순서를 바꾸면 공용 DB(app_state · key = RECO_DB_KEY)에 저장되고,
     손님 화면은 그 순서를 먼저 씁니다. 저장된 값이 없거나 못 읽으면 아래 기본 순서를 씁니다.

   ■ 나중에 (주문이 쌓이면)
   - 주문 data 에 industry(업종 key)가 함께 저장됩니다. recoPopular() 가 업종별로 많이 주문된 품목을 셉니다.
     사장님 페이지에서 그 결과를 보고 '추천 순서에 반영'을 누를 수 있습니다(자동으로 바꾸지는 않음). */

var RECO_DB_KEY = "bangok_recommend_v1";        /* 공용 DB app_state 의 key — 소매몰(retail_catalog)과 겹치지 않는 이름 */
var RECO_CACHE_KEY = "hoonie_cafe_reco_v1";      /* 손님 기기에 받아 둔 사본 */
var RECO_POPULAR_MIN = 20;                       /* 업종별 인기 집계를 보여 주는 최소 주문 수 */

var INDUSTRIES = [
  { key: "cafe",     label: "카페·디저트·케이크", short: "카페·디저트", emoji: "🍰" },
  { key: "chinese",  label: "중식",               short: "중식",        emoji: "🥟" },
  { key: "korean",   label: "한식·고깃집",         short: "한식·고깃집", emoji: "🥩" },
  { key: "japanese", label: "일식·이자카야",       short: "일식·이자카야", emoji: "🍣" },
  { key: "pub",      label: "술집·호프·포차",      short: "술집·호프",   emoji: "🍺" }
];
function industryOf(key){
  for (var i = 0; i < INDUSTRIES.length; i++) if (INDUSTRIES[i].key === key) return INDUSTRIES[i];
  return null;
}

/* 상품 분류 메뉴 (업종 선택과 별개) — catalog.js 의 각 상품에 p.group 으로 붙습니다 */
var GROUPS = [
  { key: "all",      label: "전체",            emoji: "🧺" },
  { key: "fruit",    label: "과일",            emoji: "🍓" },
  { key: "leafy",    label: "잎채소·쌈채소",   emoji: "🥬" },
  { key: "root",     label: "뿌리채소",        emoji: "🥕" },
  { key: "allium",   label: "양파·마늘·파",    emoji: "🧅" },
  { key: "mushroom", label: "버섯류",          emoji: "🍄" },
  { key: "pepper",   label: "고추·향신채소",   emoji: "🌶️" },
  { key: "tofu",     label: "두부·콩나물·숙주", emoji: "🫘" },
  { key: "egg",      label: "계란",            emoji: "🥚" },
  { key: "etc",      label: "기타 식자재",      emoji: "📦" }
];
var GROUP_OF = {
  /* 잎채소·쌈채소 */
  "veg-cabbage-green": "leafy", "veg-lettuce": "leafy", "veg-leaf-lettuce": "leafy", "veg-leaf-lettuce-2": "leafy",
  "veg-cabbage": "leafy", "veg-baby-cabbage": "leafy", "veg-chicory": "leafy", "veg-perilla": "leafy",
  "veg-chive-500": "leafy", "veg-chive-box": "leafy", "veg-spinach-bunch": "leafy", "veg-spinach-box": "leafy",
  "veg-garland": "leafy", "veg-water-dropwort": "leafy", "veg-eolgari": "leafy", "veg-yeolmu": "leafy",
  "veg-bokchoy": "leafy", "veg-romaine": "leafy", "veg-kale": "leafy", "veg-vitamin": "leafy",
  "veg-red-cabbage": "leafy", "veg-musun": "leafy", "veg-broccoli": "leafy", "veg-cauliflower": "leafy",
  "veg-celery": "leafy",
  /* 뿌리채소 */
  "veg-carrot": "root", "veg-potato-l": "root", "veg-potato-xl": "root", "veg-potato-xxl": "root",
  "veg-sweet-potato": "root", "veg-radish": "root", "veg-lotus-root": "root", "veg-burdock": "root", "veg-beet": "root",
  /* 양파·마늘·파 */
  "veg-onion": "allium", "veg-onion-peeled": "allium", "veg-red-onion": "allium", "veg-garlic": "allium",
  "veg-garlic-whole-1": "allium", "veg-garlic-whole-5": "allium", "veg-ground-garlic": "allium",
  "veg-scallion": "allium", "veg-chives": "allium", "veg-garlic-stem": "allium",
  /* 버섯류 */
  "veg-enoki": "mushroom", "veg-oyster-mushroom": "mushroom", "veg-king-oyster": "mushroom", "veg-shiitake": "mushroom",
  "veg-button-mushroom": "mushroom", "veg-wood-ear": "mushroom", "veg-buna-shimeji": "mushroom",
  /* 고추·향신채소 */
  "veg-hot-pepper": "pepper", "veg-crunch-pepper": "pepper", "veg-red-pepper": "pepper", "veg-ggari-pepper": "pepper",
  "veg-bell-pepper": "pepper", "veg-paprika-red": "pepper", "veg-paprika-yellow": "pepper",
  "veg-ground-ginger": "pepper", "veg-parsley": "pepper",
  /* 두부·콩나물·숙주 */
  "veg-tofu": "tofu", "veg-tofu-pan": "tofu", "veg-soy-sprouts": "tofu", "veg-curly-sprouts": "tofu", "veg-mung-sprouts": "tofu",
  /* 과일 (토마토는 과일 쪽에 둡니다) */
  "fruit-tomato-1": "fruit", "veg-cherry-tomato": "fruit",
  /* 11/29 추가 품목 */
  "veg-chapchapi-big": "leafy", "veg-musun-m": "leafy", "veg-broccoli-kr": "leafy", "veg-celery-bunch": "leafy",
  "veg-danggwi": "leafy", "veg-red-chard": "leafy", "veg-mixed-rose": "leafy", "veg-radicchio": "leafy", "veg-yuchae": "leafy",
  "veg-chapchapi": "leafy", "veg-parsley-it": "pepper", "veg-chives-peeled": "allium", "veg-ggari-4kg": "pepper",
  "veg-burdock-shred": "root", "veg-doraji": "root", "veg-shiitake-b": "mushroom"
  /* 그 밖: berry·fruit 구분 → 과일, 계란 → 계란, 나머지 야채(오이·호박·가지·단호박·찹찹이·고사리) → 기타 식자재 */
};
function groupOfProduct(p){
  if (GROUP_OF[p.id]) return GROUP_OF[p.id];
  if (p.cat === "berry" || p.cat === "fruit") return "fruit";
  if (/^daily-egg/.test(p.id)) return "egg";
  return "etc";
}

/* ── 업종별 기본 추천 순서 ──
   note: 같은 이름의 상품이 없어 가까운 상품으로 연결한 것 (사장님 확인용 · 사장님 화면에만 보임) */
var RECO_DEFAULT = {
  cafe: {
    must: ["fruit-avocado", "fruit-lime", "fruit-green-grape", "fruit-grape-red", "fruit-shine-muscat", "fruit-melon",
           "veg-cherry-tomato", "fruit-tomato-1", "veg-lettuce", "veg-romaine", "veg-onion", "veg-potato-l", "veg-sweet-potato",
           "veg-paprika-red", "veg-paprika-yellow", "veg-button-mushroom",
           /* 샌드위치·브런치·샐러드용 채소 */
           "veg-kale", "veg-vitamin", "veg-red-cabbage", "veg-red-onion", "veg-chicory", "veg-leaf-lettuce-2", "veg-broccoli",
           "veg-celery", "veg-parsley", "veg-cucumber"],
    more: ["berry-3x4", "berry-schi-1kg", "berry-3x5", "berry-4x5", "berry-box-2kg", "berry-blueberry-fresh", "berry-blueberry-frozen",
           "fruit-lemon", "fruit-grapefruit", "fruit-orange", "fruit-banana", "fruit-mango", "fruit-mango-apple", "fruit-kiwi-gold-nz",
           "fruit-pineapple", "fruit-apple-3", "fruit-cheongjamong", "fruit-dragonfruit", "fruit-pomegranate", "fruit-hwanggeum-5",
           "fruit-mandarin", "fruit-pear", "daily-egg-king", "daily-egg-king-5", "veg-sweet-pumpkin", "veg-carrot", "veg-beet"],
    note: { "veg-potato-l": "감자 3가지 중 '대'를 대표로", "veg-cucumber": "샌드위치용 오이" }
  },
  chinese: {
    must: ["veg-baby-cabbage", "veg-cabbage", "veg-carrot", "veg-potato-l", "veg-squash", "veg-zucchini", "veg-cucumber",
           "veg-button-mushroom", "veg-wood-ear", "veg-shiitake", "veg-enoki", "veg-broccoli", "veg-garlic", "veg-red-pepper",
           "veg-chives", "daily-egg-king", "veg-tofu-pan", "veg-tofu"],
    more: ["veg-onion", "veg-onion-peeled", "veg-scallion", "veg-cabbage-green", "veg-bokchoy", "veg-bell-pepper",
           "veg-paprika-red", "veg-paprika-yellow", "veg-king-oyster", "veg-oyster-mushroom", "veg-buna-shimeji",
           "veg-mung-sprouts", "veg-chive-box", "veg-ground-ginger", "veg-ground-garlic", "veg-garlic-stem", "veg-celery",
           "veg-hot-pepper", "veg-sweet-potato", "veg-sweet-pumpkin", "veg-eggplant", "daily-egg-king-5"],
    note: { "veg-tofu-pan": "두부 → 판두부", "veg-tofu": "순두부 → 강릉심해순두부" }
  },
  korean: {
    must: ["veg-leaf-lettuce-2", "veg-leaf-lettuce", "veg-romaine", "veg-chicory", "veg-water-dropwort",
           "veg-spinach-bunch", "veg-spinach-box", "veg-eolgari", "veg-yeolmu", "veg-scallion", "veg-chives",
           "veg-radish", "veg-cabbage", "veg-cabbage-green", "veg-potato-l", "veg-sweet-potato", "veg-carrot",
           "veg-cucumber", "veg-cucumber-chwi", "veg-squash", "veg-eggplant",
           "veg-garlic", "veg-garlic-whole-1", "veg-garlic-whole-5", "veg-ground-garlic",
           "veg-hot-pepper", "veg-crunch-pepper", "veg-red-pepper",
           "veg-king-oyster", "veg-oyster-mushroom", "veg-enoki", "veg-shiitake", "veg-button-mushroom", "veg-buna-shimeji",
           "veg-tofu-pan", "veg-tofu", "veg-soy-sprouts", "veg-curly-sprouts", "veg-mung-sprouts", "daily-egg-king"],
    more: ["veg-perilla", "veg-garlic-stem", "veg-ggari-pepper", "veg-chive-500", "veg-chive-box", "veg-onion", "veg-onion-peeled",
           "veg-kale", "veg-vitamin", "veg-bokchoy", "veg-gosari", "veg-lotus-root", "veg-burdock", "veg-sweet-pumpkin",
           "veg-baby-cabbage", "veg-garland", "veg-ground-ginger", "fruit-pear", "fruit-apple-3", "daily-egg-king-5"],
    note: { "veg-leaf-lettuce-2": "적·청·꽃상추 구분 없이 '상추'로 연결", "veg-leaf-lettuce": "적·청·꽃상추 구분 없이 '상추'로 연결",
            "veg-crunch-pepper": "오이고추 → 아삭이고추로 연결 (같은 품목으로 볼지 확인)" }
  },
  japanese: {
    must: ["veg-musun", "veg-perilla", "veg-chives", "fruit-lemon", "fruit-lemon-box", "fruit-lime",
           "veg-radish", "veg-cabbage-green", "veg-lettuce", "veg-cucumber", "fruit-avocado", "veg-ground-ginger", "veg-garlic",
           "veg-hot-pepper", "veg-ggari-pepper", "veg-onion", "veg-scallion", "veg-shiitake", "veg-enoki", "veg-king-oyster",
           "veg-mung-sprouts", "veg-tofu-pan", "daily-egg-king", "veg-cherry-tomato", "veg-broccoli"],
    more: ["veg-buna-shimeji", "veg-oyster-mushroom", "veg-lotus-root", "veg-sweet-pumpkin", "veg-sweet-potato", "veg-eggplant",
           "veg-burdock", "veg-spinach-bunch", "veg-carrot", "veg-cucumber-chwi", "veg-tofu", "veg-red-pepper",
           "fruit-grapefruit", "veg-water-dropwort", "veg-zucchini"],
    note: { "veg-ground-ginger": "생강 → 간생강 (통생강은 신규 후보)", "veg-tofu-pan": "두부 → 판두부" }
  },
  pub: {
    must: ["fruit-lemon", "fruit-lime", "fruit-grapefruit", "fruit-orange", "fruit-pineapple", "fruit-melon",
           "fruit-green-grape", "fruit-grape-red", "fruit-kiwi-gold-nz", "fruit-kiwi-green", "veg-cherry-tomato",
           "veg-potato-l", "veg-sweet-potato", "veg-onion", "veg-scallion", "veg-cabbage-green", "veg-lettuce",
           "veg-cucumber", "veg-carrot", "veg-hot-pepper", "veg-garlic", "veg-chive-500", "veg-chive-box",
           "veg-water-dropwort", "veg-garland", "veg-soy-sprouts", "veg-mung-sprouts",
           "veg-enoki", "veg-king-oyster", "veg-oyster-mushroom", "veg-shiitake", "veg-button-mushroom",
           "veg-tofu-pan", "veg-tofu", "daily-egg-king"],
    more: ["fruit-lemon-box", "fruit-grapefruit-box", "fruit-cheongjamong", "fruit-shine-muscat", "fruit-mango", "fruit-dragonfruit",
           "fruit-banana", "fruit-mandarin", "fruit-apple-3", "fruit-pear", "berry-3x4", "veg-squash", "veg-perilla", "veg-chives",
           "veg-crunch-pepper", "veg-red-pepper", "veg-paprika-red", "veg-paprika-yellow", "veg-celery", "veg-sweet-pumpkin",
           "veg-radish", "veg-onion-peeled", "veg-ground-garlic", "veg-curly-sprouts", "daily-egg-king-5"],
    note: { "veg-tofu-pan": "두부 → 판두부", "veg-tofu": "순두부 → 강릉심해순두부" }
  }
};

/* ── 신규 취급 후보 (사장님 검토용 · 손님 화면에 나오지 않음) ──
   가격·규격·재고는 정하지 않았습니다. 취급을 정하시면 catalog.js 에 상품으로 넣고 추천 목록에 id 를 더하면 됩니다.
   req: 사장님이 직접 적어 주신 품목 / 아니면 업종 분석으로 더한 품목 · season: 제철 참고 */
var NEW_CANDIDATES = [
  { name: "자두",            ind: ["cafe"],                         req: true,  season: "여름(6~8월)",       why: "타르트·에이드·청" },
  { name: "복숭아",          ind: ["cafe"],                         req: true,  season: "여름(7~9월)",       why: "케이크·빙수·에이드" },
  { name: "수박",            ind: ["cafe", "pub"],                  req: true,  season: "여름(5~8월)",       why: "주스·화채·과일안주" },
  { name: "체리",            ind: ["cafe", "pub"],                  req: true,  season: "수입 연중 · 국산 6월", why: "케이크 토핑·과일안주" },
  { name: "무화과",          ind: ["cafe"],                         req: true,  season: "8~10월",            why: "타르트·브런치 플레이트" },
  { name: "루꼴라",          ind: ["cafe"],                         req: true,  season: "연중",              why: "샐러드·피자·샌드위치" },
  { name: "건고추",          ind: ["chinese"],                      req: true,  season: "연중",              why: "마라·깐풍·볶음 요리" },
  { name: "적상추 · 청상추 · 꽃상추 (따로)", ind: ["korean"],        req: true,  season: "연중",              why: "지금은 '상추' 한 가지 — 종류별로 나눌지 검토" },
  { name: "쌈채소 모둠",      ind: ["korean"],                       req: true,  season: "연중",              why: "고깃집 쌈 바구니" },
  { name: "적근대",          ind: ["korean"],                       req: true,  season: "봄~가을",           why: "쌈·국거리" },
  { name: "돌나물",          ind: ["korean"],                       req: true,  season: "봄(3~5월)",         why: "무침·물김치" },
  { name: "참나물",          ind: ["korean"],                       req: true,  season: "봄~초여름",         why: "무침·쌈" },
  { name: "실파",            ind: ["korean", "japanese"],           req: true,  season: "연중",              why: "고명·양념장" },
  { name: "오이고추",        ind: ["korean"],                       req: true,  season: "연중",              why: "지금은 '아삭이고추'로 연결 — 같은 품목인지 확인" },
  { name: "적무순",          ind: ["japanese"],                     req: true,  season: "연중",              why: "회·롤 장식" },
  { name: "새싹채소 · 어린잎", ind: ["japanese", "cafe"],            req: true,  season: "연중",              why: "회 장식·샐러드·브런치" },
  { name: "유자",            ind: ["japanese"],                     req: true,  season: "11~12월",           why: "유자 폰즈·하이볼·유자청" },
  { name: "통생강",          ind: ["japanese", "chinese"],          req: true,  season: "연중",              why: "초생강·볶음 · 지금은 간생강만 있음" },
  { name: "바질",            ind: ["cafe"],                         req: false, season: "연중(하우스)",       why: "샌드위치·파스타·카프레제" },
  { name: "애플민트",        ind: ["cafe", "pub"],                  req: false, season: "연중(하우스)",       why: "음료·칵테일 장식" },
  { name: "시소 (차조기)",    ind: ["japanese"],                     req: false, season: "여름~가을",         why: "회·튀김 · 깻잎으로 대신 쓰는 곳도 있음" },
  { name: "생와사비",        ind: ["japanese"],                     req: false, season: "연중",              why: "회·소바" },
  { name: "고구마순",        ind: ["korean"],                       req: false, season: "여름(6~8월)",       why: "나물·볶음" },
  { name: "냉이 · 달래",     ind: ["korean"],                       req: false, season: "봄(2~4월)",         why: "된장찌개·무침" }
];

/* ── 저장된 순서 (공용 DB에서 받은 것 · 없으면 기본값) ── */
var recoRemote = null;     /* { v:1, updatedAt, ind: { cafe: { order:[id], deals:[id] }, … } } */
function recoReadCache(){
  try {
    var d = JSON.parse(localStorage.getItem(RECO_CACHE_KEY) || "null");
    if (d && d.ind && typeof d.ind === "object") recoRemote = d;
  } catch (e) {}
}
function recoWriteCache(d){
  recoRemote = d;
  try { localStorage.setItem(RECO_CACHE_KEY, JSON.stringify(d)); } catch (e) {}
}
function recoValid(v){ return !!(v && v.ind && typeof v.ind === "object"); }
/* 공용 DB에서 받아 오기 — 실패해도 기본 순서로 화면은 그대로 동작합니다 */
function recoPull(){
  if (typeof sbOn === "function" && !sbOn()) return Promise.resolve(false);
  return sbCall("app_state?key=eq." + RECO_DB_KEY + "&select=value").then(function(rows){
    var v = rows && rows[0] && rows[0].value;
    if (!recoValid(v)) return false;
    if (recoRemote && Number(recoRemote.updatedAt || 0) >= Number(v.updatedAt || 0)) return false;
    recoWriteCache(v);
    return true;
  }).catch(function(){ return false; });
}
function recoDefaultOrder(key){
  var d = RECO_DEFAULT[key];
  if (!d) return [];
  return uniqIds(d.must.concat(d.more));
}
function uniqIds(list){
  var seen = {}, out = [];
  (list || []).forEach(function(id){ if (id && !seen[id] && byId(id)){ seen[id] = 1; out.push(id); } });
  return out;
}
/* 업종 추천 순서 — 사장님이 저장한 순서가 있으면 그것, 없으면 기본 */
function recoOrder(key){
  var r = recoRemote && recoRemote.ind && recoRemote.ind[key];
  if (r && Array.isArray(r.order) && r.order.length) return uniqIds(r.order);
  return recoDefaultOrder(key);
}
/* 업종별 특가 — 사장님이 고른 상품 id (기본은 비어 있음 · 가격은 상품 가격 그대로) */
function recoDeals(key){
  var r = recoRemote && recoRemote.ind && recoRemote.ind[key];
  return r && Array.isArray(r.deals) ? uniqIds(r.deals) : [];
}
function recoIsMust(key, id){
  var d = RECO_DEFAULT[key];
  return !!(d && d.must.indexOf(id) > -1);
}
function recoNote(key, id){
  var d = RECO_DEFAULT[key];
  return (d && d.note && d.note[id]) || "";
}

/* ── 업종별 인기 품목 집계 (주문이 쌓이면) ──
   orders: 주문 data 배열 (industry, items[{pid, qty}], status). 취소 주문은 세지 않습니다.
   → { cafe: { orders: 12, items: [{pid, qty, orders}] }, … } */
function recoPopular(orders){
  var out = {};
  INDUSTRIES.forEach(function(ind){ out[ind.key] = { orders: 0, items: [] }; });
  var tally = {};
  (orders || []).forEach(function(o){
    if (!o || !o.industry || !out[o.industry]) return;
    var st = String(o._status || o.status || "");
    if (st === "canceled" || st === "cancelled") return;
    if (typeof BRANCH !== "undefined" && o.branch && o.branch !== BRANCH) return;
    out[o.industry].orders++;
    var t = tally[o.industry] = tally[o.industry] || {};
    var seen = {};
    (o.items || []).forEach(function(it){
      if (!it || !it.pid) return;
      var x = t[it.pid] = t[it.pid] || { pid: it.pid, qty: 0, orders: 0 };
      x.qty += Number(it.qty) || 0;
      if (!seen[it.pid]){ x.orders++; seen[it.pid] = 1; }
    });
  });
  for (var k in tally){
    out[k].items = Object.keys(tally[k]).map(function(id){ return tally[k][id]; })
      .sort(function(a, b){ return (b.orders - a.orders) || (b.qty - a.qty); });
  }
  return out;
}

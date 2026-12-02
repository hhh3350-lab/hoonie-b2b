/* catalog.js — 훈이네과일야채 반곡점 · 카페·식당 납품 상품 목록
   2026-11-27 단구점 식자재몰(huns-fruit/food)을 바탕으로 반곡점 카페(케이크·디저트) 납품용으로 다시 꾸렸습니다.
   주력: 딸기 → 디저트·음료 과일 / 서브: 야채 · 계란·두부·콩나물
   ※ 계란 가격은 사장님 확정 전 임시 값입니다. 딸기 도매가는 2026-11-29 확정. 과일·야채는 식자재몰 단가 그대로.
   사진: 이 저장소 img/fruit/ · 식자재몰·소매몰 사진(절대 주소). 사진이 없으면 색 타일 + 이모지로 보입니다. */

var IMG = {
  /* 이 저장소 사진 */
  strawberry: "img/fruit/strawberry.webp", blueberry: "img/fruit/blueberry.webp", mango: "img/fruit/mango.webp",
  shine: "img/fruit/shine.webp", orange: "img/fruit/orange.webp", pear: "img/fruit/pear.webp",
  goldenhwang: "img/fruit/goldenhwang.webp", tangerine: "img/fruit/tangerine.webp", kiwi: "img/fruit/kiwi.webp",
  apple: "img/fruit/apple.webp", persimmon: "img/fruit/persimmon.webp",
  /* 소매몰 사진 */
  egg: "https://huns-fruit.github.io/assets/img/egg.webp", pomegranate: "https://huns-fruit.github.io/assets/img/pomegranate.webp",
  /* 식자재몰 사진 */
  onion: "https://huns-fruit.github.io/food/assets/img/onion.webp",
  cabbage_green: "https://huns-fruit.github.io/food/assets/img/cabbage_green.webp",
  garlic_peeled: "https://huns-fruit.github.io/food/assets/img/garlic_peeled.webp",
  carrot: "https://huns-fruit.github.io/food/assets/img/carrot.webp",
  daepa: "https://huns-fruit.github.io/food/assets/img/daepa.webp",
  lettuce: "https://huns-fruit.github.io/food/assets/img/lettuce.webp",
  sangchu: "https://huns-fruit.github.io/food/assets/img/sangchu.webp",
  cabbage: "https://huns-fruit.github.io/food/assets/img/cabbage.webp",
  bell_pepper: "https://huns-fruit.github.io/food/assets/img/bell_pepper.webp",
  cheongyang: "https://huns-fruit.github.io/food/assets/img/cheongyang.webp",
  crunch_pepper: "https://huns-fruit.github.io/food/assets/img/crunch_pepper.webp",
  enoki: "https://huns-fruit.github.io/food/assets/img/enoki.webp",
  potato: "https://huns-fruit.github.io/food/assets/img/potato.webp",
  cucumber: "https://huns-fruit.github.io/food/assets/img/cucumber.webp",
  chapchapi: "https://huns-fruit.github.io/food/assets/img/chapchapi.webp",
  sweet_potato: "https://huns-fruit.github.io/food/assets/img/sweet_potato.webp",
  eggplant: "https://huns-fruit.github.io/food/assets/img/eggplant.webp",
  aehobak: "https://huns-fruit.github.io/food/assets/img/aehobak.webp",
  oyster_mushroom: "https://huns-fruit.github.io/food/assets/img/oyster_mushroom.webp",
  baby_cabbage: "https://huns-fruit.github.io/food/assets/img/baby_cabbage.webp",
  chicory: "https://huns-fruit.github.io/food/assets/img/chicory.webp",
  garlic_stem: "https://huns-fruit.github.io/food/assets/img/garlic_stem.webp",
  ground_garlic: "https://huns-fruit.github.io/food/assets/img/ground_garlic.webp",
  ground_ginger: "https://huns-fruit.github.io/food/assets/img/ground_ginger.webp",
  curly_sprouts: "https://huns-fruit.github.io/food/assets/img/curly_sprouts.webp",
  soy_sprouts: "https://huns-fruit.github.io/food/assets/img/soy_sprouts.webp",
  mung_sprouts: "https://huns-fruit.github.io/food/assets/img/mung_sprouts.webp",
  tofu: "https://huns-fruit.github.io/food/assets/img/tofu.webp",
  lemon: "https://huns-fruit.github.io/food/assets/img/lemon.webp",
  grapefruit: "https://huns-fruit.github.io/food/assets/img/grapefruit.webp",
  banana: "https://huns-fruit.github.io/food/assets/img/banana.webp",
  pineapple: "https://huns-fruit.github.io/food/assets/img/pineapple.webp",
  tomato: "https://huns-fruit.github.io/food/assets/img/tomato.webp"
};

/* ── 2026-11-29 가락시장 경매시세 반영 (사장님 지시: "가락시장 경매시세 대비 박스기준 2,000원 붙여서") ──
   기준: 2026-11-28 서울가락 경매(수입과일은 정가·수의매매) 낙찰가를 수량으로 가중평균한 값 + 2,000원, 100원 단위 반올림.
   출처: 도매시장 통합홈페이지(aT) 실시간 경매현황. 박스 규격이 가락시장 거래 단위와 같은 상품만 바꿨습니다.
   (팩·단·kg 단위 상품, 규격이 다른 상품, 거래가 거의 없던 아보카도는 그대로) */

/* 최소주문 — 품목 구분 없이 합쳐서 50,000원 이상이면 원주 시내 무료배달 */
var MIN_ORDER = 50000;

/* 상품 구분 (탭 순서대로) */
var CATS = {
  berry: { key: "berry", label: "딸기·베리", short: "딸기", emoji: "🍓" },
  fruit: { key: "fruit", label: "디저트·음료 과일", short: "과일", emoji: "🍊" },
  veg:   { key: "veg",   label: "야채", short: "야채", emoji: "🥬" },
  daily: { key: "daily", label: "계란·두부·콩나물", short: "계란·두부", emoji: "🥚" }
};
var CAT_ORDER = ["berry", "fruit", "veg", "daily"];

/* 용도 — 카페 사장님이 쓰임새로 바로 찾게 (여러 구분에 걸쳐 모아 보여 줌) */
var USES = [
  { key: "cake",  label: "케이크·디저트", emoji: "🎂" },
  { key: "drink", label: "음료·에이드", emoji: "🥤" },
  { key: "brunch", label: "브런치·샐러드", emoji: "🥗" },
  { key: "kitchen", label: "식당 주방", emoji: "🍲" }
];

/* 🍓 딸기·베리 — 반곡점 주력. 2026-11-29 사장님 확정 도매가표 (500g 1팩 · 스치 1kg)
   원형 3×3~4 12,800 · 원형 3×4~5 11,000 · 4×5 11,500 · 3×4 11,000 · 3×3 9,500 · 3×5 9,500 · 스치 4번 18,000 · 스치 2번 22,800 */
var BERRIES = [
  { id: "berry-won-3x3x4", name: "원형 딸기 3×3~4", unit: "500g 1팩", price: 12800, img: "strawberry", badge: "도매가", use: ["cake"], desc: "원형 트레이 3×3~4 · 가장 큰 사이즈 · 홀케이크 위 데코용" },
  { id: "berry-won-3x4x5", name: "원형 딸기 3×4~5", unit: "500g 1팩", price: 11000, img: "strawberry", badge: "도매가", use: ["cake"], desc: "원형 트레이 3×4~5 · 쇼트케이크·컵과일 데코에" },
  { id: "berry-4x5", name: "딸기 4×5", unit: "500g 1팩", price: 11500, img: "strawberry", badge: "도매가", use: ["drink", "cake"], desc: "4×5 · 라떼·청·케이크 속에 두루" },
  { id: "berry-3x4", name: "딸기 3×4", unit: "500g 1팩", price: 11000, img: "strawberry", badge: "도매가", use: ["cake"], desc: "3×4 · 모양이 고른 편 · 케이크 속·샌드에" },
  { id: "berry-3x3-2dan", name: "딸기 3×3", unit: "500g 1팩", price: 9500, img: "strawberry", use: ["cake", "drink"], desc: "3×3 · 타르트·컵과일 가성비" },
  { id: "berry-3x5", name: "딸기 3×5", unit: "500g 1팩", price: 9500, img: "strawberry", use: ["drink"], desc: "3×5 · 라떼·청·주스용 가성비" },
  { id: "berry-schi-4", name: "스치 4번", unit: "1kg", price: 18000, img: "strawberry", use: ["drink", "cake"], desc: "스치딸기 4번 · 1kg · 주스·청 대량용" },
  { id: "berry-schi-1kg", name: "스치 2번", unit: "1kg", price: 22800, img: "strawberry", badge: "업소추천", use: ["drink", "cake"], desc: "스치딸기 2번 · 1kg · 생과일·생크림 케이크에" },
  { id: "berry-box-2kg", name: "딸기 업소용", unit: "1박스 · 2kg", price: 46100, img: "strawberry", use: ["cake", "drink"], desc: "겨울 시즌 · 디저트·음료 대량 사용" },
  { id: "berry-blueberry-fresh", name: "생블루베리 (칠레)", unit: "125g×12팩 1박스", price: 43000, img: "blueberry", use: ["cake", "brunch"], desc: "타르트·요거트볼 토핑" },
  { id: "berry-blueberry-frozen", name: "냉동 블루베리", unit: "1kg", price: 9500, img: "blueberry", use: ["drink"], desc: "스무디·에이드·청 만들기" }
];

/* 🍊 디저트·음료 과일 — 식자재몰 박스 단가 그대로 */
var DESSERT_FRUITS = [
  /* 11/29 밤 사장님 도매가 (판매 중) */
  { id: "fruit-shine-3kg-6", name: "샤인머스캣", unit: "3kg · 6수", price: 9900, img: "shine", badge: "케이크 추천", use: ["cake"] },
  { id: "fruit-shine-3kg-4", name: "샤인머스캣", unit: "3kg · 4수", price: 13500, img: "shine", use: ["cake"] },
  { id: "fruit-pineapple", name: "파인애플 (B급)", unit: "7~8수 1박스", price: 13800, img: "pineapple", use: ["drink","cake"] },
  { id: "fruit-pineapple-1", name: "파인애플 (B급)", unit: "1개", price: 2500, img: "pineapple", use: ["drink","cake"] },
  { id: "fruit-banana-1-b", name: "바나나 (B급)", unit: "1송이 · 필리핀", price: 1000, img: "banana", use: ["drink","brunch"] },
  { id: "fruit-banana-1-a", name: "바나나 (A급)", unit: "1송이 · 필리핀/베트남", price: 3500, img: "banana", use: ["drink","brunch"] },
  { id: "fruit-banana", name: "바나나 (B급)", unit: "1박스 · 12~14수", price: 10000, img: "banana", badge: "인기", use: ["drink","brunch"], desc: "바나나라떼·스무디·브런치" },
  { id: "fruit-banana-box-a", name: "바나나 (A급)", unit: "1박스 · 5~7수", price: 24000, img: "banana", use: ["drink","brunch"] },
  { id: "fruit-pomegranate", name: "석류", unit: "1통", price: 4600, img: "pomegranate", use: ["drink"] },
  { id: "fruit-kiwi-gold-kr", name: "골드키위 (국내산)", unit: "10개", price: 6000, img: "kiwi", use: ["cake","drink"] },
  { id: "fruit-kiwi-green", name: "그린키위 (국내산)", unit: "20개", price: 7000, img: "kiwi", use: ["drink"] },
  { id: "fruit-tomato-23-b", name: "완숙 토마토 (B급)", unit: "5kg · 2~3번", price: 6500, img: "tomato", use: ["brunch","kitchen"] },
  { id: "fruit-tomato-black", name: "흑토마토", unit: "2kg 1박스", price: 4500, img: "tomato", use: ["brunch","kitchen"] },
  { id: "fruit-daebong-4", name: "대봉감", unit: "4kg", price: 12000, emoji: "🟠", use: ["drink"] },
  { id: "fruit-apple-10-special", name: "안동 부사사과", unit: "10kg · 특", price: 28000, img: "apple", use: ["cake","drink"] },
  { id: "fruit-apple-10-3", name: "안동 부사사과", unit: "10kg · 상 3번", price: 18000, img: "apple", use: ["cake","drink"] },
  { id: "fruit-bansi-s", name: "반시", unit: "5kg · S 사이즈", price: 7000, emoji: "🟠", use: ["drink"] },
  { id: "fruit-bansi-m", name: "반시", unit: "5kg · M 사이즈", price: 9900, emoji: "🟠", use: ["drink"] },
  { id: "fruit-dragonfruit", name: "화이트 용과", unit: "4개", price: 9900, emoji: "🐉", use: ["drink","brunch"] },
  { id: "fruit-tangerine-seogwipo-m", name: "서귀포 감귤 (B급)", unit: "5kg · M 사이즈", price: 12000, img: "tangerine", use: ["drink"] },
  { id: "fruit-tangerine-seogwipo-s", name: "서귀포 감귤 (B급)", unit: "5kg · S 사이즈", price: 14000, img: "tangerine", use: ["drink"] },
  { id: "fruit-tangerine-wimi-m", name: "위미 감귤", unit: "5kg · M 사이즈", price: 14500, img: "tangerine", use: ["drink"] },
  { id: "fruit-tangerine-event-2l", name: "행사용 귤", unit: "5kg · 2L", price: 7900, img: "tangerine", use: ["drink"] },
  /* 아래는 예전 박스 품목 (품절 · 관리자에서 연 것은 판매) */
  { id: "fruit-shine-muscat", name: "샤인머스캣", unit: "1박스 · 2kg", price: 8500, img: "shine", badge: "케이크 추천", use: ["cake"] },
  { id: "fruit-mango", name: "망고 (태국 남동마이)", unit: "5kg 1박스", price: 49600, img: "mango", use: ["cake", "drink"] },
  { id: "fruit-mango-apple", name: "애플망고 (페루)", unit: "5kg 1박스", price: 93000, img: "mango", use: ["cake"] },
  { id: "fruit-kiwi-gold-nz", name: "골드키위 (뉴질랜드)", unit: "5.8kg · 44과 1박스", price: 44000, img: "kiwi", use: ["cake", "drink"] },
  { id: "fruit-lemon", name: "레몬", unit: "50개입", price: 25000, img: "lemon", badge: "업소추천", use: ["drink"], desc: "레모네이드·에이드·청" },
  { id: "fruit-lemon-box", name: "레몬 (칠레)", unit: "17kg · 140과 1박스", price: 55200, img: "lemon", use: ["drink"] },
  { id: "fruit-lime", name: "라임", unit: "36개입", price: 18000, emoji: "🍋", use: ["drink"] },
  { id: "fruit-grapefruit", name: "자몽", unit: "25개입", price: 37500, img: "grapefruit", use: ["drink"], desc: "자몽에이드·자몽청" },
  { id: "fruit-grapefruit-box", name: "자몽 (남아공)", unit: "15kg · 35~45과 1박스", price: 61000, img: "grapefruit", use: ["drink"] },
  { id: "fruit-cheongjamong", name: "청자몽 (미국 메로골드)", unit: "15kg 1박스", price: 45000, emoji: "🍊", use: ["drink"] },
  { id: "fruit-orange", name: "오렌지", unit: "1박스 · 18kg", price: 58400, img: "orange", use: ["drink"], desc: "생오렌지주스" },
  { id: "fruit-avocado", name: "아보카도", unit: "5.5kg · 25과 1박스", price: 47000, emoji: "🥑", use: ["brunch"] },
  { id: "fruit-green-grape", name: "청포도 (미국 오텀킹)", unit: "8.6kg 1박스", price: 92000, emoji: "🍇", use: ["cake"] },
  { id: "fruit-grape-red", name: "적포도 (미국 크림슨)", unit: "8.6kg 1박스", price: 65000, emoji: "🍇", use: ["brunch", "cake"] },
  { id: "fruit-hwanggeum-5", name: "황금향 (제주)", unit: "5kg 1박스", price: 16200, img: "goldenhwang", use: ["drink"] },
  { id: "fruit-mandarin", name: "감귤 (조생)", unit: "1박스 · 10kg", price: 9700, img: "tangerine", use: ["drink"] },
  { id: "fruit-melon", name: "메론", unit: "4수 1박스", price: 28000, emoji: "🍈", use: ["cake", "drink"] },
  { id: "fruit-apple-3", name: "안동 사과", unit: "20kg · 상 3번", price: 40000, img: "apple", use: ["cake", "drink"], desc: "사과파이·애플시나몬·생과일주스" },
  { id: "fruit-pear", name: "신고배", unit: "15kg 1박스", price: 35000, img: "pear", use: ["drink", "kitchen"] },
  { id: "fruit-tomato-1", name: "완숙 토마토", unit: "5kg · 1번", price: 15100, img: "tomato", use: ["brunch", "kitchen"], desc: "시기상 A급이 아닙니다" }
];

/* 🚚 태금유통(수입도매사) 단가표 — 2026-11-30 사장님 단가표 기준 '상장가 + 1,000원'
   ※ 이 35종은 태금유통에서 월·수·금 오후에만 들어옵니다 → 월·수·금 오후배송 전용(오전 배송 불가).
      mwfAfternoonOnly: true 인 품목이 장바구니에 있으면 받는 날짜는 월·수·금, 시간대는 오후만 고를 수 있습니다 (app.js).
   ※ 상장가 칸이 비어 있던 3종 — (제주산) 골드키위10kg 혼합 · (호주) 72(18kg)(카라카라) · (호주) 72,(18kg) 직판 52,000 — 는 가격을 임의로 넣지 않고 넣지 않았습니다. */
var TAEGEUM_FRUITS = [
  { id: "tg-banana-ozbe",         name: "(베트남) 오즈베 바나나",              unit: "6H, 12P · 13kg",        price: 26000, img: "banana",       use: ["drink", "brunch"] },
  { id: "tg-pineapple-honey-6",   name: "(필리핀) 허니디럭스 파인애플 6수",     unit: "6수 1박스",              price: 41000, img: "pineapple",    use: ["drink", "cake"] },
  { id: "tg-pineapple-honey-57",  name: "(필리핀) 허니디럭스 파인애플 5·7수",  unit: "5·7수 1박스",            price: 39000, img: "pineapple",    use: ["drink", "cake"] },
  { id: "tg-grape-autumnking",    name: "(미국) 오텀킹 청포도",                unit: "8.6kg",                  price: 90000, emoji: "🍇",         use: ["cake"] },
  { id: "tg-grape-crimson",       name: "(미국) 엘리슨 크림슨 적포도",          unit: "8.6kg",                  price: 63000, emoji: "🍇",         use: ["cake", "brunch"] },
  { id: "tg-grape-adora",         name: "(미국) 아도라 블랙포도",              unit: "8.6kg",                  price: 72000, emoji: "🍇",         use: ["cake"] },
  { id: "tg-mango-namdongs",      name: "(태국) 남동마이 망고",                unit: "5kg · 12·14·16과",       price: 67000, img: "mango",        use: ["cake", "drink"] },
  { id: "tg-mango-apple-peru",    name: "(페루) 애플망고",                     unit: "5kg · 11H",              price: 91000, img: "mango",        use: ["cake"] },
  { id: "tg-cheongjamong",        name: "(미국) 메로골드 청자몽",              unit: "15kg · 27과",            price: 43000, emoji: "🍊",         use: ["drink"] },
  { id: "tg-grapefruit-35",       name: "(남아공) 자몽 35과",                  unit: "15kg · 35과",            price: 59000, img: "grapefruit",   use: ["drink"] },
  { id: "tg-grapefruit-45",       name: "(남아공) 자몽 45과",                  unit: "15kg · 45과",            price: 59000, img: "grapefruit",   use: ["drink"] },
  { id: "tg-lemon-chile",         name: "(칠레) 레몬",                         unit: "17kg · 140과",           price: 48000, img: "lemon",        use: ["drink"] },
  { id: "tg-dragonfruit-white",   name: "(베트남) 백용과",                     unit: "5kg · 9·10과",           price: 24000, emoji: "🐉",         use: ["drink", "brunch"] },
  { id: "tg-blueberry-chile",     name: "(칠레) 생블루베리",                   unit: "125g×12팩 · 16mm",       price: 41000, img: "blueberry",    use: ["cake", "brunch"] },
  { id: "tg-mandarin-s",          name: "(제주도) 고당도 밀감 S",              unit: "5kg",                    price: 34000, img: "tangerine",    use: ["drink"] },
  { id: "tg-mandarin-m",          name: "(제주도) 고당도 밀감 M",              unit: "5kg",                    price: 32000, img: "tangerine",    use: ["drink"] },
  { id: "tg-mandarin-l",          name: "(제주도) 고당도 밀감 L",              unit: "5kg",                    price: 27000, img: "tangerine",    use: ["drink"] },
  { id: "tg-mandarin-2l",         name: "(제주도) 고당도 밀감 2L",             unit: "5kg",                    price: 24000, img: "tangerine",    use: ["drink"] },
  { id: "tg-kiwi-pack-green",     name: "제스프리 뉴질랜드 그린키위 팩",       unit: "10×4알×2팩",             price: 50000, img: "kiwi",         use: ["cake", "drink"] },
  { id: "tg-kiwi-green-kr-65",    name: "(국내산) 참다래 65과",                unit: "10kg · 65과",            price: 52000, img: "kiwi",         use: ["cake", "drink"] },
  { id: "tg-kiwi-green-kr-85",    name: "(국내산) 참다래 85과",                unit: "10kg · 85과",            price: 48000, img: "kiwi",         use: ["drink"] },
  { id: "tg-kiwi-green-kr-95",    name: "(국내산) 참다래 95과",                unit: "10kg · 95과",            price: 45000, img: "kiwi",         use: ["drink"] },
  { id: "tg-kiwi-green-nz-85",    name: "(뉴질랜드) 그린키위 85과",            unit: "10kg · 85과",            price: 60000, img: "kiwi",         use: ["cake", "drink"] },
  { id: "tg-kiwi-gold-nz-44",     name: "(뉴질랜드) 골드키위 44과",            unit: "5.8kg · 44과",           price: 42000, img: "kiwi",         use: ["cake", "drink"] },
  { id: "tg-kiwi-gold-jeju-31",   name: "(제주도) 골드키위 31과",              unit: "5.8kg · 31과",           price: 68000, img: "kiwi",         use: ["cake"] },
  { id: "tg-kiwi-gold-jeju-44",   name: "(제주도) 골드키위 44과",              unit: "5.8kg · 44과",           price: 62000, img: "kiwi",         use: ["cake"] },
  { id: "tg-orange-navel-56",     name: "(호주) 네이블 오렌지 56과",           unit: "18kg · 56과",            price: 69000, img: "orange",       use: ["drink"] },
  { id: "tg-orange-navel-72",     name: "(호주) 네이블 오렌지 72과",           unit: "18kg · 72과",            price: 67000, img: "orange",       use: ["drink"] },
  { id: "tg-hwanggeum-68",        name: "(제주도) 황금향 6×8봉",               unit: "6×8봉",                  price: 35000, img: "goldenhwang",  use: ["drink"] },
  { id: "tg-hwanggeum-3",         name: "(제주도) 황금향 3kg",                 unit: "3kg · 9~13과",           price: 18000, img: "goldenhwang",  use: ["drink"] },
  { id: "tg-hwanggeum-5",         name: "(제주도) 황금향 5kg",                 unit: "5kg · 23~28과",          price: 23000, img: "goldenhwang",  use: ["drink"] },
  { id: "tg-avocado-chile",       name: "(칠레) 아보카도",                     unit: "5.5kg · 25과",           price: 45000, emoji: "🥑",         use: ["brunch"] },
  { id: "tg-coconut",             name: "(베트남) 코코넛",                     unit: "9개입",                  price: 27000, emoji: "🥥",         use: ["drink"] },
  { id: "tg-pomegranate-8",       name: "(미국) 석류 8수",                     unit: "5.5kg · 8수",            price: 47000, img: "pomegranate",  use: ["drink"] },
  { id: "tg-pomegranate-11",      name: "(미국) 석류 11수",                    unit: "5.5kg · 11수",           price: 52000, img: "pomegranate",  use: ["drink"] }
];

/* 🥚 계란 — 임시 가격 (사장님 확정 전) */
var EGGS = [
  { id: "daily-egg-king", name: "왕란", unit: "30구 1판", price: 6000, img: "egg", badge: "행사중", use: ["cake", "brunch", "kitchen"], desc: "베이킹·브런치 · 판 없이 알만" },
  { id: "daily-egg-special", name: "특란", unit: "30구 1판", price: 6000, emoji: "🥚", badge: "행사중" },
  { id: "daily-egg-king-5", name: "왕란", unit: "30구 × 5판", price: 28000, img: "egg", use: ["cake", "kitchen"], desc: "베이킹 대량 사용" }
];
/* 🥬 야채 — 식자재몰 채소 목록 그대로 (식당·브런치 서브) */
var BULK_VEGETABLES = [
  /* ── 기존 품목 (중량·개입만 보기 쉽게 덧붙임) ── */
  { id: "veg-onion",          name: "양파",             unit: "15kg · 국내산 A급",        price: 23800, img: "onion", badge: "인기" },
  { id: "veg-cabbage-green",  name: "양배추",           unit: "1망 · 3입 약 8kg",         price: 6800,  img: "cabbage_green" },
  { id: "veg-garlic",         name: "깐마늘",           unit: "1kg",                      price: 9900,  img: "garlic_peeled", badge: "업소추천" },
  { id: "veg-carrot",         name: "세척당근",         unit: "10kg 1박스 · 중국산",      price: 9900,  img: "carrot" },
  { id: "veg-scallion",       name: "대파",             unit: "1관 · 약 4kg",             price: 3900,  img: "daepa", badge: "특가행사" },
  { id: "veg-lettuce",        name: "양상추",           unit: "12수 1박스",      price: 36000, img: "lettuce", badge: "업소추천", priceType: "estimate" },
  { id: "veg-leaf-lettuce",   name: "상추",             unit: "4kg (1박스)",              price: 26000, img: "sangchu" },
  { id: "veg-leaf-lettuce-2", name: "상추",             unit: "2kg (1박스)",              price: 17000, img: "sangchu", badge: "인기", priceType: "estimate" },
  { id: "veg-cabbage",        name: "배추",             unit: "1망 · 3입 약 6kg", price: 4000, img: "cabbage", badge: "특가행사" },
  { id: "veg-bell-pepper",    name: "피망",             unit: "1kg",                      price: 9900,  img: "bell_pepper" },
  { id: "veg-hot-pepper",     name: "청양고추",         unit: "1kg",                      price: 7500,  img: "cheongyang" },
  { id: "veg-crunch-pepper",  name: "아삭이고추",       unit: "1kg",                      price: 7000,  img: "crunch_pepper" },
  { id: "veg-enoki",          name: "팽이버섯",         unit: "1박스 · 34봉지",    price: 9900,  img: "enoki" },
  { id: "veg-potato-l",       name: "감자",             unit: "20kg · 대",                price: 20000, img: "potato", badge: "인기" },
  { id: "veg-potato-xl",      name: "감자",             unit: "20kg · 왕특",              price: 33000, img: "potato" },
  { id: "veg-potato-xxl",     name: "감자",             unit: "20kg · 왕왕",              price: 35000, img: "potato" },
  { id: "veg-cucumber",       name: "백오이",           unit: "100개입 1박스",            price: 94000, img: "cucumber", badge: "업소추천" },
  { id: "veg-chapchapi",      name: "찹찹이 (잎 작은 것)",           unit: "1kg",                      price: 17000, img: "chapchapi", priceType: "estimate" },
  { id: "veg-chapchapi-big", name: "찹찹이 (잎 큰 것)", unit: "1kg", price: 14000, emoji: "🥬", priceType: "estimate" },
  { id: "veg-sweet-potato",   name: "고구마",           unit: "10kg · 튀김용",            price: 30000, img: "sweet_potato" },
  { id: "veg-eggplant",       name: "가지",             unit: "1박스 · 5kg",             price: 20000, img: "eggplant", priceType: "estimate" },
  { id: "veg-squash",         name: "애호박",           unit: "20개입 1박스 · 특", price: 27000, img: "aehobak" },
  { id: "veg-oyster-mushroom",name: "느타리버섯",       unit: "2kg",                      price: 8500,  img: "oyster_mushroom" },
  { id: "veg-baby-cabbage",   name: "알배기",           unit: "1박스 · 8kg · 상",         price: 28000, img: "baby_cabbage", priceType: "estimate" },
  { id: "veg-chicory",        name: "치커리",           unit: "1박스 · 2kg",              price: 9000,  img: "chicory", priceType: "estimate" },
  { id: "veg-garlic-stem",    name: "수입마늘쫑",       unit: "1단 · 약 1kg · 중국산",    price: 3500,  img: "garlic_stem" },
  { id: "veg-ground-garlic",  name: "간마늘",           unit: "1kg",                      price: 8500,  img: "ground_garlic" },
  { id: "veg-ground-ginger",  name: "간생강",           unit: "1kg",                      price: 11000, img: "ground_ginger" },
  { id: "veg-curly-sprouts",  name: "곱슬이콩나물",           unit: "1박스 · 4kg",           price: 3500,  img: "curly_sprouts" },
  { id: "veg-soy-sprouts",    name: "일자콩나물",       unit: "1박스 · 약 4.5kg",         price: 3500,  img: "soy_sprouts" },
  { id: "veg-mung-sprouts",   name: "숙주",             unit: "1박스 · 약 4kg",           price: 5500,  img: "mung_sprouts" },
  { id: "veg-tofu",           name: "강릉심해순두부",   unit: "1kg · 1박스",     price: 18000, img: "tofu" },

  /* ── 신규: 잎 · 쌈 · 샐러드 ── */
  { id: "veg-perilla",        name: "깻잎",             unit: "1kg",                      price: 13200, emoji: "🍃", badge: "인기" },
  { id: "veg-chive-500",      name: "부추",             unit: "1단",               price: 4000,  emoji: "🌿" },
  { id: "veg-chive-box",      name: "부추",             unit: "1박스 · 4kg",              price: 18000, emoji: "🌿" },
  { id: "veg-spinach-bunch",  name: "포항초",           unit: "1단",               price: 4500,  emoji: "🥬" },
  { id: "veg-spinach-box",    name: "시금치",           unit: "1박스 · 4kg",              price: 22000, emoji: "🥬" },
  { id: "veg-garland",        name: "쑥갓",             unit: "1kg",               price: 14000,  emoji: "🌿" },
  { id: "veg-water-dropwort", name: "미나리",           unit: "1단 · 500g",               price: 9900,  emoji: "🌿" },
  { id: "veg-eolgari",        name: "얼갈이배추",       unit: "1단 · 800g",               price: 5000,  emoji: "🥬" },
  { id: "veg-yeolmu",         name: "열무",             unit: "1단",                price: 5000,  emoji: "🥬" },
  { id: "veg-bokchoy",        name: "청경채",           unit: "1박스 · 4kg",              price: 20000,  emoji: "🥬" },
  { id: "veg-romaine",        name: "청로메인",           unit: "1박스 · 2kg",              price: 12800, emoji: "🥬", priceType: "estimate" },
  { id: "veg-kale",           name: "케일",             unit: "1kg",                      price: 17000,  emoji: "🥬", priceType: "estimate" },
  { id: "veg-vitamin",        name: "비타민",           unit: "1kg",                      price: 32000,  emoji: "🌱", priceType: "estimate" },
  { id: "veg-red-cabbage",    name: "적채",         unit: "1박스 · 8kg",             price: 9900, emoji: "🥬" },
  { id: "veg-musun",          name: "무순 (소)",             unit: "소",           price: 500,  emoji: "🌱" },
  { id: "veg-musun-m", name: "무순 (중)", unit: "중", price: 1100, emoji: "🌱" },
  { id: "veg-parsley",        name: "파슬리",           unit: "1kg",                     price: 12000,  emoji: "🌿", priceType: "estimate" },
  { id: "veg-parsley-it", name: "이태리 파슬리", unit: "1kg", price: 14000, emoji: "🌿", priceType: "estimate" },
  { id: "veg-broccoli",       name: "브로콜리 (수입)",         unit: "1박스 · 8kg",              price: 28000, emoji: "🥦", badge: "업소추천", priceType: "estimate" },
  { id: "veg-broccoli-kr", name: "브로콜리 (국산)", unit: "1박스 · 8kg", price: 34000, emoji: "🥦", priceType: "estimate" },
  { id: "veg-cauliflower",    name: "콜리플라워",       unit: "1박스 · 8kg",              price: 40000, emoji: "🥦", priceType: "estimate" },
  { id: "veg-celery",         name: "셀러리",           unit: "1박스 · 10kg",             price: 45000, emoji: "🌿", priceType: "estimate" },
  { id: "veg-celery-bunch", name: "셀러리", unit: "1단", price: 4000, emoji: "🌿", priceType: "estimate" },

  /* ── 신규: 뿌리 · 파 · 고추 · 향신 ── */
  { id: "veg-radish",         name: "제주 무",               unit: "1박스 · 20kg · 10~12수",             price: 18000, emoji: "🥕", badge: "인기", priceType: "estimate" },
  { id: "veg-garlic-whole-1", name: "통마늘",           unit: "1망 · 1kg",                price: 12000, emoji: "🧄" },
  { id: "veg-garlic-whole-5", name: "통마늘",           unit: "1망 · 5kg",                price: 56000, emoji: "🧄" },
  { id: "veg-chives",         name: "쪽파",             unit: "1단",             price: 5000,  emoji: "🌿", priceType: "estimate" },
  { id: "veg-chives-peeled", name: "깐쪽파", unit: "1단", price: 8500, emoji: "🧅", priceType: "estimate" },
  { id: "veg-red-pepper",     name: "홍고추",           unit: "1kg",                      price: 9900,  emoji: "🌶️", priceType: "estimate" },
  { id: "veg-ggari-pepper",   name: "꽈리고추",         unit: "1kg",                      price: 8500,  emoji: "🌶️" },
  { id: "veg-ggari-4kg", name: "꽈리고추", unit: "4kg", price: 30000, emoji: "🌶️" },
  { id: "veg-paprika-red",    name: "파프리카 (적)",    unit: "1박스 · 5kg",              price: 28000, emoji: "🫑" },
  { id: "veg-paprika-yellow", name: "파프리카 (황)",    unit: "1박스 · 5kg",              price: 28000, emoji: "🫑" },
  { id: "veg-red-onion",      name: "적양파",           unit: "1망 · 15kg",               price: 13600, emoji: "🧅" },
  { id: "veg-onion-peeled",   name: "깐양파",           unit: "1박스 · 10kg",             price: 21000, emoji: "🧅" },
  { id: "veg-lotus-root",     name: "자숙 연근",             unit: "1박스 · 1kg · 중국산",              price: 39000,  emoji: "🪷" },
  { id: "veg-burdock",        name: "통우엉",             unit: "1kg · 중국산",              price: 2000,  emoji: "🥕" },
  { id: "veg-burdock-shred", name: "채우엉", unit: "1kg · 중국산", price: 5000, emoji: "🥢" },
  { id: "veg-beet",           name: "비트",             unit: "1박스",              price: 30000,  emoji: "🍠", priceType: "estimate" },

  /* ── 신규: 버섯 · 열매 · 두부 · 나물 ── */
  { id: "veg-king-oyster",    name: "새송이버섯",       unit: "1박스 · 2kg",              price: 9900,  emoji: "🍄", badge: "업소추천" },
  { id: "veg-shiitake",       name: "표고버섯 (A급)",         unit: "1kg",                      price: 15000, emoji: "🍄" },
  { id: "veg-shiitake-b", name: "표고버섯 (B급)", unit: "1kg", price: 9900, emoji: "🍄" },
  { id: "veg-button-mushroom",name: "양송이버섯",       unit: "2kg",                      price: 40000,  emoji: "🍄", priceType: "estimate" },
  { id: "veg-wood-ear",       name: "목이버섯 (건)",    unit: "1kg",                      price: 16000, emoji: "🍄" },
  { id: "veg-buna-shimeji",   name: "만가닥버섯",       unit: "1박스 · 2kg",              price: 9900,  emoji: "🍄", priceType: "estimate" },
  { id: "veg-sweet-pumpkin",  name: "단호박",           unit: "1박스 · 8kg",             price: 38000, emoji: "🎃", priceType: "estimate" },
  { id: "veg-zucchini",       name: "쥬키니호박",       unit: "1박스 · 10kg · 상",             price: 38000, emoji: "🥒", priceType: "estimate" },
  { id: "veg-cucumber-chwi",  name: "취청오이",         unit: "50개입 1박스",             price: 55000, emoji: "🥒", badge: "업소추천", priceType: "estimate" },
  { id: "veg-cherry-tomato",  name: "대추방울토마토",   unit: "1박스 · 2kg",              price: 12000, emoji: "🍅", priceType: "estimate" },
  { id: "veg-tofu-pan",       name: "판두부",           unit: "1판 · 3kg",                price: 6500,  emoji: "⬜" },
  { id: "veg-gosari",         name: "고사리 (삶은)",    unit: "1kg · 중국산",                      price: 18000, emoji: "🌿" },
  { id: "veg-doraji", name: "도라지", unit: "1kg · 중국산", price: 4500, emoji: "🥢" },
  { id: "veg-danggwi", name: "당귀", unit: "2kg", price: 20000, emoji: "🌿", priceType: "estimate" },
  { id: "veg-red-chard", name: "적근대", unit: "2kg", price: 20000, emoji: "🥬", priceType: "estimate" },
  { id: "veg-mixed-rose", name: "복합로즈", unit: "2kg", price: 30000, emoji: "🥬", priceType: "estimate" },
  { id: "veg-radicchio", name: "라디치오", unit: "1개 · 수입산", price: 4000, emoji: "🥬" },
  { id: "veg-yuchae", name: "유채나물", unit: "4kg", price: 12000, emoji: "🥬" }
];

/* 식자재몰 채소 중 두부·콩나물·숙주는 '계란·두부·콩나물'로 옮깁니다 */
var DAILY_FROM_VEG = ["veg-tofu", "veg-tofu-pan", "veg-soy-sprouts", "veg-mung-sprouts"];
/* 야채 용도 — 브런치·샐러드에 쓰는 것만 표시, 나머지는 식당 주방 */
var BRUNCH_VEG = ["veg-lettuce", "veg-leaf-lettuce", "veg-leaf-lettuce-2", "veg-romaine", "veg-kale", "veg-baby-cabbage", "veg-red-cabbage",
  "veg-parsley", "veg-broccoli", "veg-cherry-tomato", "veg-paprika-red", "veg-paprika-yellow", "veg-red-onion", "veg-celery", "veg-vitamin", "veg-chicory"];

/* 화면에서 쓰는 한 벌 목록 (cat 키를 붙여 둡니다) */
var PRODUCTS = [];
BERRIES.forEach(function(p){ p.cat = "berry"; PRODUCTS.push(p); });
DESSERT_FRUITS.forEach(function(p){ p.cat = "fruit"; PRODUCTS.push(p); });
/* 🚚 태금유통 수입과일 35종 — 월·수·금 오후배송 전용 (오전 배송 불가) */
TAEGEUM_FRUITS.forEach(function(p){
  p.cat = "fruit"; p.supplier = "태금유통";
  p.mwfAfternoonOnly = true;
  p.badge = "월·수·금 오후배송";
  p.desc = "오전 배송 불가 · 월/수/금 오후 배송 상품";
  PRODUCTS.push(p);
});
EGGS.forEach(function(p){ p.cat = "daily"; PRODUCTS.push(p); });
BULK_VEGETABLES.forEach(function(p){
  if (DAILY_FROM_VEG.indexOf(p.id) > -1){ p.cat = "daily"; p.use = ["kitchen"]; }
  else { p.cat = "veg"; p.use = BRUNCH_VEG.indexOf(p.id) > -1 ? ["brunch", "kitchen"] : ["kitchen"]; }
  PRODUCTS.push(p);
});

/* ── 지금 파는 품목 (2026-11-29 밤 사장님 확정 도매가표 딸기 8종만 열고, 나머지 품목은 그대로 두고 품절) ──
   다시 열 품목은 이 목록에 id 를 넣거나, 사장님 페이지 '🛒 품목·가격'에서 판매중으로 바꾸면 됩니다. */
var ON_SALE = ["berry-won-3x3x4", "berry-won-3x4x5", "berry-4x5", "berry-3x4", "berry-3x3-2dan", "berry-3x5", "berry-schi-4", "berry-schi-1kg"];
/* 11/29 반곡점 야채·계란·두부·콩나물 단가표 기준 판매 중 */
ON_SALE = ON_SALE.concat(["daily-egg-king","daily-egg-special","veg-onion","veg-cabbage-green","veg-garlic","veg-carrot","veg-scallion","veg-lettuce","veg-leaf-lettuce","veg-leaf-lettuce-2","veg-cabbage","veg-bell-pepper","veg-hot-pepper","veg-crunch-pepper","veg-enoki","veg-potato-l","veg-potato-xl","veg-potato-xxl","veg-cucumber","veg-chapchapi","veg-chapchapi-big","veg-sweet-potato","veg-eggplant","veg-squash","veg-oyster-mushroom","veg-baby-cabbage","veg-chicory","veg-garlic-stem","veg-ground-garlic","veg-ground-ginger","veg-curly-sprouts","veg-soy-sprouts","veg-mung-sprouts","veg-tofu","veg-chive-500","veg-spinach-bunch","veg-spinach-box","veg-garland","veg-water-dropwort","veg-eolgari","veg-yeolmu","veg-bokchoy","veg-romaine","veg-kale","veg-vitamin","veg-red-cabbage","veg-musun","veg-musun-m","veg-parsley","veg-parsley-it","veg-broccoli","veg-broccoli-kr","veg-cauliflower","veg-celery","veg-celery-bunch","veg-radish","veg-chives","veg-chives-peeled","veg-red-pepper","veg-ggari-pepper","veg-ggari-4kg","veg-paprika-red","veg-paprika-yellow","veg-onion-peeled","veg-lotus-root","veg-burdock","veg-burdock-shred","veg-beet","veg-king-oyster","veg-shiitake","veg-shiitake-b","veg-button-mushroom","veg-buna-shimeji","veg-sweet-pumpkin","veg-zucchini","veg-cucumber-chwi","veg-cherry-tomato","veg-tofu-pan","veg-gosari","veg-doraji","veg-danggwi","veg-red-chard","veg-mixed-rose","veg-radicchio","veg-yuchae"]);
/* 11/29 밤 과일 도매가 */
ON_SALE = ON_SALE.concat(["fruit-shine-3kg-6","fruit-pineapple","fruit-banana","fruit-pomegranate","fruit-kiwi-green","fruit-dragonfruit","fruit-shine-3kg-4","fruit-pineapple-1","fruit-banana-box-a","fruit-banana-1-b","fruit-banana-1-a","fruit-kiwi-gold-kr","fruit-tomato-23-b","fruit-tomato-black","fruit-daebong-4","fruit-bansi-s","fruit-bansi-m","fruit-apple-10-special","fruit-apple-10-3","fruit-tangerine-seogwipo-m","fruit-tangerine-seogwipo-s","fruit-tangerine-wimi-m","fruit-tangerine-event-2l"]);
/* 11/30 태금유통 단가표 35종 — 상장가 + 1,000원 (바로 판매) */
ON_SALE = ON_SALE.concat(TAEGEUM_FRUITS.map(function(p){ return p.id; }));
PRODUCTS.forEach(function(p){ p.soldout = ON_SALE.indexOf(p.id) < 0; });
/* 파는 품목이 각 구분 맨 위에 오게 (같은 구분 안에서 순서만 바꿈) */
PRODUCTS = PRODUCTS.map(function(p, i){ return { p: p, i: i }; })
  .sort(function(a, b){ return (a.p.soldout - b.p.soldout) || (a.i - b.i); })
  .map(function(x){ return x.p; });

/* ── 사장님 품목 수정 (2026-11-29 사장님 요청) ──
   사장님 페이지 '🛒 품목·가격'에서 이름·용량(단위)·가격·판매 여부를 고치면
   공용 DB(app_state · key = CATALOG_DB_KEY)에 쌓이고, 손님 화면은 그 값을 기본 목록 위에 덮어 그립니다.
   저장 전에도 이 기기의 마지막 수정값(localStorage)을 먼저 씁니다. */
var CATALOG_DB_KEY = "bangok_catalog_v1";     /* 소매몰(retail_catalog)·업종추천(bangok_recommend_v1)과 겹치지 않는 이름 */
var CATALOG_CACHE_KEY = "hoonie_bulk_catalog_v1";
var catalogOverrides = {};                     /* id → 수정된 품목 값 */
var catalogUpdatedAt = 0;

/* 기본값 — '기본값으로' 되돌릴 때와 덮어쓰기를 걷어낼 때 씁니다 */
PRODUCTS.forEach(function(p){
  p._defName = p.name; p._defUnit = p.unit; p._defPrice = p.price; p._defSoldout = !!p.soldout;
  p.priceType = p.priceType === "estimate" ? "estimate" : "fixed"; p.validUntil = ""; p.maxPrice = null; p.anyPrice = false;
  p._defPriceType = p.priceType; p._defValidUntil = p.validUntil; p._defMaxPrice = p.maxPrice; p._defAnyPrice = p.anyPrice;
  p.stock = null; p.stockAt = 0; p.stockLeft = null;   /* 재고 수량: null = 제한 없음 */
});
/* 전날 발주 품목 = 과일·딸기가 아니고 단가가 '예상'(확정 아님)인 품목.
   사장님이 관리자에서 확정으로 바꾸면 바로 자유 주문 품목이 됩니다. */
function isPreorder(p){ return !!p && p.cat !== "berry" && p.cat !== "fruit" && p.priceType === "estimate"; }
function stockInt(v){ var n = Number(v); return (v != null && String(v).trim() !== "" && isFinite(n) && n >= 0) ? Math.floor(n) : null; }
/* 한 번에 담을 수 있는 최대 수량 (재고를 넣은 품목은 남은 수량까지) */
function stockCap(p){ return (p && p.stockLeft != null) ? Math.min(99, p.stockLeft) : 99; }

/* ── 이름 단수 제거 (2026-12-01 사장님: "그냥 단 없애버려") ──
   공용 DB 에 옛 이름(예: "딸기 4×5 1단 [특가]")이 남아 있어도 화면에는 단수를 쓰지 않는다.
   아래 품목은 DB 이름이든 기본 이름이든 "1단"·"2단"을 지우고 [특가] 같은 표기는 그대로 둔다. */
var NAME_FIX = {};
["berry-4x5", "berry-3x4", "berry-3x3-2dan", "berry-3x5"].forEach(function(id){
  NAME_FIX[id] = function(nm){
    if (!nm) return nm;
    return String(nm).replace(/\s*[12]단/g, "").replace(/\s{2,}/g, " ").trim();
  };
});
/* ── 새로 등록한 상품 · 숨김 (2026-12-02 사장님 요청) ──
   코드 목록(PRODUCTS)에 없는 id 가 공용 DB 에 이름·가격과 함께 있으면 '새 상품'으로 목록에 넣는다
   (예: 사장님 페이지 '＋ 새 상품 등록', 또는 DB 에 직접 넣은 berry-schi-1kg-premium).
   hidden:true 인 상품은 손님 화면 목록·검색·추천에서 빠지고(주문도 막힘), 사장님 화면에서는 '숨김'으로 보여 다시 보이게 할 수 있다. */
var CODE_IDS = {};
PRODUCTS.forEach(function(p){ CODE_IDS[p.id] = true; });
var CUSTOM_IMG_BY_NAME = [[/딸기/, "strawberry"], [/블루베리/, "blueberry"], [/망고/, "mango"], [/샤인|포도/, "shine"], [/오렌지/, "orange"],
  [/배$|신고배/, "pear"], [/황금향/, "goldenhwang"], [/귤|감귤|한라봉|천혜향|레드향/, "tangerine"], [/키위/, "kiwi"], [/사과/, "apple"],
  [/감$|홍시|대봉|반시|단감/, "persimmon"], [/계란|달걀/, "egg"], [/석류/, "pomegranate"], [/양파/, "onion"], [/당근/, "carrot"], [/대파/, "daepa"],
  [/양상추/, "lettuce"], [/상추/, "sangchu"], [/양배추/, "cabbage_green"], [/감자/, "potato"], [/오이/, "cucumber"], [/고구마/, "sweet_potato"]];
function customCat(id, o){
  if (o.cat && typeof CATS !== "undefined" && CATS[o.cat]) return o.cat;
  var m = /^(berry|fruit|veg|daily)-/.exec(id);
  return m ? m[1] : "fruit";
}
function customImg(o){
  if (o.img && IMG[o.img]) return o.img;
  var nm = String(o.name || "");
  for (var i = 0; i < CUSTOM_IMG_BY_NAME.length; i++) if (CUSTOM_IMG_BY_NAME[i][0].test(nm)) return CUSTOM_IMG_BY_NAME[i][1];
  return "";
}
function customValid(o){
  var pr = Number(o && o.price);
  return !!(o && typeof o === "object" && String(o.name || "").trim() && o.price != null && String(o.price).trim() !== "" && isFinite(pr) && pr > 0);
}
/* DB 의 새 상품을 PRODUCTS 에 넣거나 고치고, DB 에서 사라진 새 상품은 뺀다. 같은 분류의 맨 앞에 둔다(새 상품이 눈에 띄게). */
function syncCustomProducts(items){
  var keep = {};
  Object.keys(items).forEach(function(id){
    if (CODE_IDS[id] || !customValid(items[id])) return;
    keep[id] = true;
    var o = items[id], p = null;
    for (var i = 0; i < PRODUCTS.length; i++) if (PRODUCTS[i].id === id){ p = PRODUCTS[i]; break; }
    var cat = customCat(id, o);
    if (!p){
      p = { id: id, _custom: true };
      var at = -1;
      for (var j = 0; j < PRODUCTS.length; j++) if (PRODUCTS[j].cat === cat){ at = j; break; }
      if (at < 0) PRODUCTS.push(p); else PRODUCTS.splice(at, 0, p);
    }
    p.cat = cat;
    p.img = customImg(o);
    p.use = Array.isArray(o.use) ? o.use.slice(0, 8) : (cat === "veg" || cat === "daily" ? ["kitchen"] : ["drink", "cake"]);
    p.desc = String(o.desc || "");
    p.badge = String(o.badge || "");
    p._defName = String(o.name).trim(); p._defUnit = String(o.unit || "1개").trim() || "1개";
    p._defPrice = Math.round(Number(o.price)); p._defSoldout = false;
    p._defPriceType = "fixed"; p._defValidUntil = ""; p._defMaxPrice = null; p._defAnyPrice = false;
  });
  for (var k = PRODUCTS.length - 1; k >= 0; k--){
    if (PRODUCTS[k]._custom && !keep[PRODUCTS[k].id]) PRODUCTS.splice(k, 1);
  }
}
function catalogApply(items, updatedAt){
  catalogOverrides = (items && typeof items === "object") ? items : {};
  if (updatedAt != null) catalogUpdatedAt = Number(updatedAt || 0);
  syncCustomProducts(catalogOverrides);
  PRODUCTS.forEach(function(p){
    var o = catalogOverrides[p.id] || {};
    var nm = (o.name == null) ? "" : String(o.name).trim();
    var un = (o.unit == null) ? "" : String(o.unit).trim();
    var pr = Number(o.price);
    p.name = NAME_FIX[p.id] ? NAME_FIX[p.id](nm || p._defName) : (nm || p._defName);
    p.unit = un || p._defUnit;
    p.price = (o.price != null && String(o.price).trim() !== "" && isFinite(pr) && pr >= 0) ? Math.round(pr) : p._defPrice;
    p.soldout = (o.soldout === true || o.soldout === false) ? o.soldout : p._defSoldout;
    p.priceType = (o.priceType === "estimate" || o.priceType === "fixed") ? o.priceType : p._defPriceType;
    p.validUntil = /^\d{4}-\d{2}-\d{2}$/.test(String(o.validUntil || "")) ? String(o.validUntil) : "";
    var mp = Number(o.maxPrice);
    p.maxPrice = o.maxPrice != null && String(o.maxPrice).trim() !== "" && isFinite(mp) && mp > 0 ? Math.round(mp) : null;
    p.anyPrice = o.anyPrice === true;
    p.stock = stockInt(o.stock);
    p.stockAt = p.stock == null ? 0 : Number(o.stockAt || 0);
    var left = stockInt(o.stockLeft);
    p.stockLeft = p.stock == null ? null : (left == null ? p.stock : Math.min(left, p.stock));
    if (p.stockLeft === 0) p.soldout = true;           /* 재고가 다 나가면 자동 품절 */
    p.hidden = o.hidden === true;                       /* 숨긴 상품: 손님 화면에서 빠지고 주문도 안 됨 */
    if (p.hidden) p.soldout = true;
  });
}
/* 손님 화면에 보여 줄 상품 (숨긴 상품 빼고) */
function shopProducts(){ return PRODUCTS.filter(function(p){ return !p.hidden; }); }
function catalogReadCache(){
  try {
    var d = JSON.parse(localStorage.getItem(CATALOG_CACHE_KEY) || "null");
    if (d && d.items && typeof d.items === "object") catalogApply(d.items, d.updatedAt);
  } catch (e) {}
}
function catalogWriteCache(items, updatedAt){
  try { localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify({ items: items || {}, updatedAt: Number(updatedAt || Date.now()) })); } catch (e) {}
}
/* 공용 DB의 수정값을 받아 옵니다 — 손님·사장님 화면 같이 씁니다 */
function catalogStamp(){
  return sbCall("app_state?key=eq." + CATALOG_DB_KEY + "&select=u:value->updatedAt").then(function(rows){
    var u = rows && rows[0] && rows[0].u;
    return (u === null || u === undefined || !isFinite(Number(u))) ? null : Number(u);
  }).catch(function(){ return null; });
}
var catalogPulling = null;
function catalogPull(){
  if (typeof sbOn === "function" && !sbOn()) return Promise.resolve(false);
  if (catalogPulling) return catalogPulling;   /* 겹쳐 부르면 하나로 */
  catalogPulling = catalogStamp().then(function(u){
    if (u !== null && u <= catalogUpdatedAt) return false;   /* 바뀐 게 없으면 전체를 받지 않습니다 */
    return catalogPullFull();
  }).then(function(v){ catalogPulling = null; return v; }, function(){ catalogPulling = null; return false; });
  return catalogPulling;
}
function catalogPullFull(){
  return sbCall("app_state?key=eq." + CATALOG_DB_KEY + "&select=value").then(function(rows){
    var v = rows && rows[0] && rows[0].value;
    if (!v || !v.items) return false;
    if (Number(v.updatedAt || 0) <= catalogUpdatedAt) return false;
    catalogApply(v.items, v.updatedAt);
    catalogWriteCache(v.items, v.updatedAt);
    return true;
  }).catch(function(){ return false; });
}
/* 수정값이 새로 오면 보고 있는 화면을 새 값으로 다시 그립니다 */
function catalogRefresh(){
  return catalogPull().then(function(changed){
    if (!changed) return;
    if (typeof renderList === "function") renderList();
    if (typeof renderCart === "function") renderCart();
    if (typeof renderCheckout === "function") renderCheckout();
    if (typeof updateCartbar === "function") updateCartbar();
    if (typeof renderProdAdmin === "function") renderProdAdmin();
  }).catch(function(){});
}
catalogReadCache();

# 훈이네 소매몰 영수증 자동인쇄기

## 1. exe 만들기 (Windows PC에서 한 번만)
1. Python 3.10 이상 설치 (설치 화면에서 **Add python.exe to PATH** 체크)
2. 이 폴더를 통째로 복사한 뒤 `build.bat` 더블클릭
3. `dist\HunsReceiptPrinter.exe` 가 생성됨 → 이 파일 하나만 포스 PC로 옮기면 됩니다.

## 2. 포스 PC 적용
1. `C:\HunsReceiptPrinter\` 같은 **쓰기 가능한 폴더**에 exe 저장
   (Program Files는 피하세요. config.json / printed_orders.json / 로그가 exe 옆에 생성됩니다)
2. 실행 → Supabase 관리자 이메일/비밀번호 입력 (Windows DPAPI로 암호화되어 config.json에 저장)
3. 포트/속도 선택 후 **테스트 인쇄**
   - 포트 번호를 모르면 **자동 찾기** → 열 수 있는 포트마다 "COMx / 속도"가 찍히니 찍힌 번호를 선택
   - 글자가 깨져 나오면 속도(9600 ↔ 115200)를 바꿔보세요
   - 장치 관리자 > 포트(COM & LPT)에서도 확인 가능
4. 첫 실행 시 기존 주문은 인쇄하지 않고 기록만 합니다. 이후 들어오는 새 주문만 자동 인쇄됩니다.
5. 윈도우 시작 시 자동 실행: `Win+R` → `shell:startup` → exe **바로가기**를 넣기

## 3. 아임유 포스와 포트 충돌
- 인쇄할 때만 포트를 열고 바로 닫습니다.
- "액세스 거부"가 나면 2초 간격으로 3번 재시도하고, 그래도 실패하면 해당 주문을 기록하지 않고
  5초 뒤 다시 시도합니다(주문이 빠지지 않음).
- 포스가 포트를 **항상** 잡고 있다면 동시 사용이 불가능합니다. 이 경우 아임유 포스의 영수증 프린터 설정에서
  해당 포트 사용을 끄거나, 프린터를 USB/다른 COM으로 하나 더 연결하는 방법을 권장합니다.

## 4. 파일
| 파일 | 설명 |
|---|---|
| config.json | 계정(비밀번호 암호화), 포트, 속도, 토큰 |
| printed_orders.json | 출력 완료 주문 ID (삭제하면 "첫 실행"으로 돌아감) |
| receipt_printer.log | 동작 로그 |

## 5. 주문 data 필드
`data` 안의 키 이름이 달라도 대부분 자동 인식합니다
(예: orderNo, customerName, phone, address, addressDetail, doorPassword, memo, items[name/quantity/price], totalAmount, depositorName, paymentStatus).
특정 항목이 "-"로 나오면 `build_order_view()`의 후보 키 목록에 실제 키 이름을 추가하세요.

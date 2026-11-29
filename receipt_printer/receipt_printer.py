# -*- coding: utf-8 -*-
"""
훈이네 소매몰 영수증 자동인쇄기
- Supabase retail_orders 테이블을 5초마다 조회
- 새 주문을 세우테크(SEWOO) 80mm 감열 프린터(ESC/POS, CP949)로 자동 출력
- 아임유 포스와 COM 포트 충돌을 피하기 위해 인쇄할 때만 포트를 열고 바로 닫음
"""

import base64
import json
import os
import queue
import sys
import threading
import time
import traceback
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

try:
    import serial  # pyserial
    import serial.tools.list_ports
except ImportError:  # GUI에서 안내
    serial = None

APP_TITLE = "훈이네 소매몰 영수증 자동인쇄기"
SUPABASE_URL = "https://hiulxicbowkffoxjtvye.supabase.co"
SUPABASE_KEY = "sb_publishable_89p69vS6pSVQBJfImjKMrw__mvxKVg3"
ORDERS_PATH = "/rest/v1/retail_orders?select=id,status,data,created_at&order=created_at.desc&limit=20"
REPRINT_PATH = ("/rest/v1/retail_orders?select=id,status,data,created_at"
                "&data-%3E%3EprintReq=not.is.null&order=updated_at.desc.nullslast&limit=10")
REPRINT_MAX_AGE = 10 * 60  # 초: 관리자 화면에서 누른 지 10분 넘은 인쇄 요청은 무시
POLL_INTERVAL = 5          # 초
PORTS = [f"COM{i}" for i in range(1, 7)]
BAUDS = ["9600", "115200"]
LINE_WIDTH = 42            # 세우테크 80mm 실측 42칸 (가로 2배 글씨는 21칸)
BIG_WIDTH = LINE_WIDTH // 2
KST = timezone(timedelta(hours=9))
CANCEL_WORDS = ("cancel", "취소", "refund", "환불")


# ---------------------------------------------------------------- 경로
def app_dir():
    """exe로 실행 시 exe가 있는 폴더, 스크립트 실행 시 스크립트 폴더."""
    if getattr(sys, "frozen", False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))


CONFIG_FILE = os.path.join(app_dir(), "config.json")
PRINTED_FILE = os.path.join(app_dir(), "printed_orders.json")
LOG_FILE = os.path.join(app_dir(), "receipt_printer.log")


# ---------------------------------------------------------------- 비밀번호 보호 (Windows DPAPI)
def _dpapi(data: bytes, encrypt: bool) -> bytes:
    import ctypes
    from ctypes import wintypes

    class BLOB(ctypes.Structure):
        _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]

    buf = ctypes.create_string_buffer(data, len(data))
    blob_in = BLOB(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char)))
    blob_out = BLOB()
    crypt32 = ctypes.windll.crypt32
    fn = crypt32.CryptProtectData if encrypt else crypt32.CryptUnprotectData
    if not fn(ctypes.byref(blob_in), None, None, None, None, 0, ctypes.byref(blob_out)):
        raise OSError("DPAPI 처리 실패")
    try:
        return ctypes.string_at(blob_out.pbData, blob_out.cbData)
    finally:
        ctypes.windll.kernel32.LocalFree(blob_out.pbData)


def protect_secret(text: str) -> str:
    raw = text.encode("utf-8")
    if os.name == "nt":
        try:
            return "dpapi:" + base64.b64encode(_dpapi(raw, True)).decode()
        except Exception:
            pass
    return "b64:" + base64.b64encode(raw).decode()


def unprotect_secret(value: str) -> str:
    if not value:
        return ""
    try:
        if value.startswith("dpapi:"):
            return _dpapi(base64.b64decode(value[6:]), False).decode("utf-8")
        if value.startswith("b64:"):
            return base64.b64decode(value[4:]).decode("utf-8")
    except Exception:
        return ""
    return value


# ---------------------------------------------------------------- JSON 파일
def load_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def save_json(path, obj):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


# ---------------------------------------------------------------- Supabase
class SupabaseError(Exception):
    pass


class SupabaseClient:
    def __init__(self, email, password, refresh_token="", on_token=None):
        self.email = email
        self.password = password
        self.refresh_token = refresh_token
        self.access_token = ""
        self.expires_at = 0
        self.on_token = on_token  # refresh_token 저장 콜백

    def _request(self, method, path, body=None, auth=True):
        headers = {"apikey": SUPABASE_KEY, "Content-Type": "application/json"}
        if auth and self.access_token:
            headers["Authorization"] = "Bearer " + self.access_token
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(SUPABASE_URL + path, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                return json.loads(resp.read().decode("utf-8") or "null")
        except urllib.error.HTTPError as e:
            msg = e.read().decode("utf-8", "replace")
            raise SupabaseError(f"HTTP {e.code}: {msg[:300]}")
        except urllib.error.URLError as e:
            raise SupabaseError(f"네트워크 오류: {e.reason}")

    def _set_session(self, res):
        self.access_token = res["access_token"]
        self.refresh_token = res.get("refresh_token", self.refresh_token)
        self.expires_at = time.time() + int(res.get("expires_in", 3600))
        if self.on_token:
            self.on_token(self.refresh_token)

    def login(self):
        res = self._request("POST", "/auth/v1/token?grant_type=password",
                            {"email": self.email, "password": self.password}, auth=False)
        self._set_session(res)

    def refresh(self):
        res = self._request("POST", "/auth/v1/token?grant_type=refresh_token",
                            {"refresh_token": self.refresh_token}, auth=False)
        self._set_session(res)

    def ensure_token(self):
        if self.access_token and time.time() < self.expires_at - 120:
            return
        if self.refresh_token:
            try:
                self.refresh()
                return
            except SupabaseError:
                pass
        self.login()

    def _get(self, path):
        self.ensure_token()
        try:
            return self._request("GET", path) or []
        except SupabaseError as e:
            if "HTTP 401" in str(e) or "JWT" in str(e):
                self.access_token = ""
                self.ensure_token()
                return self._request("GET", path) or []
            raise

    def fetch_orders(self):
        return self._get(ORDERS_PATH)

    def fetch_print_requests(self):
        """관리자 화면 '🧾 가게 프린터로' 버튼으로 data.printReq 가 적힌 주문."""
        return self._get(REPRINT_PATH)


# ---------------------------------------------------------------- 주문 데이터 해석
def _norm(k):
    return str(k).lower().replace("_", "").replace("-", "").replace(" ", "")


def find_key(obj, *keys, depth=0):
    """dict 안에서 (중첩 포함) 후보 키 중 처음 발견되는 값 반환. 키는 대소문자/밑줄 무시."""
    if depth > 4 or obj is None:
        return None
    wanted = [_norm(k) for k in keys]
    if isinstance(obj, dict):
        normed = {_norm(k): v for k, v in obj.items()}
        for w in wanted:  # 우선순위대로
            v = normed.get(w)
            if v not in (None, "", [], {}):
                return v
        for v in obj.values():
            if isinstance(v, dict):
                r = find_key(v, *keys, depth=depth + 1)
                if r not in (None, "", [], {}):
                    return r
    return None


def to_text(v):
    if v is None:
        return ""
    if isinstance(v, bool):
        return "예" if v else "아니오"
    if isinstance(v, (dict, list)):
        return json.dumps(v, ensure_ascii=False)
    return str(v).strip()


def to_int(v):
    if v is None or v == "":
        return None
    try:
        return int(round(float(str(v).replace(",", "").replace("원", "").strip())))
    except ValueError:
        return None


def won(n):
    return "" if n is None else f"{n:,}원"


def parse_data(order):
    data = order.get("data")
    if isinstance(data, str):
        try:
            data = json.loads(data)
        except ValueError:
            data = {"memo": data}
    return data if isinstance(data, dict) else {}


def is_cancelled(order):
    data = parse_data(order)
    st = " ".join(to_text(x) for x in (order.get("status"),
                                       find_key(data, "status", "orderStatus")))
    st = st.lower()
    return any(w in st for w in CANCEL_WORDS)


STATUS_LABEL = {"received": "새 주문", "accepted": "접수 완료", "delivering": "배달 중",
                "ready": "픽업 대기", "done": "완료", "canceled": "취소됨", "preparing": "준비 중"}


def format_time(order, data):
    """소매몰 주문의 data.at(밀리초) 우선, 없으면 created_at."""
    at = data.get("at")
    if isinstance(at, (int, float)) and at > 0:
        return datetime.fromtimestamp(at / 1000, KST).strftime("%Y-%m-%d %H:%M")
    raw = to_text(order.get("created_at"))
    if not raw:
        return ""
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(KST).strftime("%Y-%m-%d %H:%M")
    except ValueError:
        return raw


def delivery_label(data):
    v = to_text(find_key(data, "mode", "deliveryType", "deliveryMethod", "receiveType", "orderType"))
    low = v.lower()
    if "pick" in low or "픽업" in v or "포장" in v or "매장" in v:
        return "매장픽업"
    if "deliver" in low or "배달" in v or "배송" in v:
        return "배달"
    return v or "-"


def extract_items(data):
    items = find_key(data, "items", "cart", "products", "orderItems")
    if isinstance(items, dict):
        items = list(items.values())
    out = []
    for it in items or []:
        if not isinstance(it, dict):
            out.append({"name": to_text(it), "qty": None, "amount": None})
            continue
        name = to_text(find_key(it, "name", "productName", "title"))
        opt = to_text(find_key(it, "opt", "option", "optionName")) or to_text(it.get("unit"))
        if opt and opt not in name:
            name = f"{name} ({opt})"
        qty = to_int(find_key(it, "qty", "quantity", "count"))
        amount = to_int(find_key(it, "sum", "subtotal", "lineTotal", "totalPrice"))
        unit = to_int(find_key(it, "price", "unitPrice"))
        if amount is None and unit is not None:
            amount = unit * (qty or 1)
        out.append({"name": name or "(품명없음)", "qty": qty, "amount": amount})
    return out


def build_order_view(order):
    """훈이네 소매몰(huns-fruit.github.io) shop.js 가 저장하는 주문 형식 기준.
    data = {no, at, mode(delivery|pickup), zone, slotLabel, eta, sub, total, pay, name, phone,
            depositor, receiptType, receiptNo, receiptLabel, addr, gate, memo,
            items:[{name, unit, opt, qty, price, sum}], status}"""
    d = parse_data(order)
    delivery = delivery_label(d)
    items = extract_items(d)
    total = to_int(find_key(d, "total", "totalAmount", "totalPrice"))
    sub = to_int(d.get("sub"))
    if total is None and items and all(i["amount"] is not None for i in items):
        total = sum(i["amount"] for i in items)
    fee = (total - sub) if (total is not None and sub is not None and total > sub) else None
    st = to_text(order.get("status") or d.get("status")) or "received"
    if st == "preparing":
        st = "ready" if delivery == "매장픽업" else "delivering"
    pay = to_text(d.get("pay")) or "무통장입금"
    slot = to_text(d.get("slotLabel"))
    eta = to_text(d.get("eta"))
    if slot and eta and eta not in slot:
        slot = f"{slot} ({eta})"
    receipt = ""
    if d.get("receiptType") and d.get("receiptType") != "none":
        receipt = " ".join(filter(None, [to_text(d.get("receiptLabel")) or "현금영수증",
                                         to_text(d.get("receiptNo"))]))
    return {
        "order_no": to_text(d.get("no")) or to_text(order.get("id")),
        "time": format_time(order, d),
        "delivery": delivery,
        "slot": slot,
        "name": to_text(find_key(d, "name", "customerName")),
        "phone": to_text(find_key(d, "phone", "tel")),
        "address": to_text(find_key(d, "addr", "address")) if delivery != "매장픽업" else "",
        "door": to_text(find_key(d, "gate", "doorPassword", "entrancePassword")),
        "request": to_text(find_key(d, "memo", "request", "note")),
        "items": items,
        "delivery_fee": fee,
        "discount": (sub - total) if (total is not None and sub is not None and sub > total) else None,
        "total": total,
        "depositor": to_text(find_key(d, "depositor", "depositorName")),
        "pay_status": f"{pay} · {STATUS_LABEL.get(st, st)}",
        "receipt": receipt,
    }


# ---------------------------------------------------------------- 영수증(ESC/POS)
ESC, GS, FS = b"\x1b", b"\x1d", b"\x1c"
INIT = ESC + b"@" + FS + b"&" + ESC + b"R\x0d"   # 초기화 + 한글(2바이트) 모드 + 한국 문자셋
ALIGN_L, ALIGN_C, ALIGN_R = ESC + b"a\x00", ESC + b"a\x01", ESC + b"a\x02"
BOLD_ON, BOLD_OFF = ESC + b"E\x01", ESC + b"E\x00"
BIG, BIG_H, NORMAL = GS + b"!\x11", GS + b"!\x01", GS + b"!\x00"   # BIG=가로·세로 2배(21칸), BIG_H=세로만 2배(42칸)
CUT = ESC + b"d\x05" + GS + b"V\x42\x00"          # 5줄 이송 후 부분 컷


def enc(s):
    return s.encode("cp949", errors="replace")


def dwidth(s):
    return len(enc(s))  # CP949: 한글 2칸, 영문 1칸


def wrap(s, width):
    """cp949 칸 수 기준 줄바꿈. 가능하면 띄어쓰기에서 끊고, 너무 긴 단어만 글자 단위로 자른다."""
    lines = []
    for para in s.replace("\r", "").split("\n"):
        cur = ""
        for word in para.split(" "):
            cand = word if not cur else cur + " " + word
            if dwidth(cand) <= width:
                cur = cand
                continue
            if cur:
                lines.append(cur)
            cur = ""
            while dwidth(word) > width:          # 한 단어가 한 줄보다 길 때
                head = ""
                for ch in word:
                    if dwidth(head + ch) > width:
                        break
                    head += ch
                lines.append(head)
                word = word[len(head):]
            cur = word
        lines.append(cur)
    return lines


def pad_r(s, w):
    return s + " " * max(0, w - dwidth(s))


def pad_l(s, w):
    return " " * max(0, w - dwidth(s)) + s


def lr(left, right, width=LINE_WIDTH):
    """항목명은 왼쪽, 값은 오른쪽 정렬로 한 줄 (cp949 바이트 수 기준)."""
    return pad_r(left, width - dwidth(right)) + right


def cut(s, width):
    """앞에서부터 width 칸까지 자르고 (잘린 앞부분, 남은 뒷부분)."""
    head = ""
    for i, ch in enumerate(s):
        if dwidth(head + ch) > width:
            return head, s[i:]
        head += ch
    return head, ""


def kv_lines(key, val, width=LINE_WIDTH):
    """'입금자명            홍길동' 처럼 한 줄 좌우 정렬.
    값이 길면 항목명 오른쪽 남는 칸 폭으로 줄바꿈하고 각 줄을 오른쪽 정렬."""
    val = (val or "-").replace("\n", " ")
    room = width - dwidth(key) - 1
    if dwidth(val) <= room:
        return [lr(key, val, width)]
    chunks = wrap(val, room)
    indent = " " * (dwidth(key) + 1)              # 둘째 줄부터는 값 시작 위치에 맞춤
    return [pad_r(key, dwidth(key) + 1) + chunks[0]] + [indent + c for c in chunks[1:]]


def item_lines(name, qty, amount, width=LINE_WIDTH):
    """품명은 남는 칸만큼 자르고 나머지는 다음 줄로, 수량·금액은 오른쪽 정렬."""
    QW, AW = 4, 11
    right = pad_l(qty, QW) + pad_l(" " + amount, AW)   # 수량·금액 사이 최소 1칸
    room = width - dwidth(right) - 1          # 품명과 수량 사이 최소 1칸
    first, rest = cut(name, room)
    lines = [pad_r(first, width - dwidth(right)) + right]
    if rest:
        lines += ["  " + x for x in wrap(rest, width - 2)]
    return lines


def build_receipt(v, test=False, reprint=False):
    out = bytearray(INIT)
    line = lambda s="": out.extend(enc(s) + b"\n")
    sep = lambda ch="-": line(ch * LINE_WIDTH)
    kv = lambda k, val: [line(x) for x in kv_lines(k, val)]

    out += ALIGN_C + BOLD_ON + BIG                  # 가로 2배: 21칸
    line("[훈이네과일야채")                        # 15칸
    line("소매몰 주문]")                           # 12칸
    out += NORMAL + BOLD_OFF
    if test:
        line("*** 테스트 인쇄 ***")
    if reprint:
        out += BOLD_ON
        line("*** 다시 인쇄 (관리자 요청) ***")
        out += BOLD_OFF
    out += ALIGN_L
    sep("=")
    out += BOLD_ON + BIG_H                          # 세로만 2배: 42칸 그대로
    kv("주문번호", v["order_no"])
    out += NORMAL + BOLD_OFF
    kv("주문시각", v["time"])
    out += BOLD_ON + BIG_H
    kv("수령방식", v["delivery"])
    out += NORMAL + BOLD_OFF
    if v.get("slot"):
        kv("희망시간", v["slot"])
    sep()
    kv("주문자", v["name"])
    out += BOLD_ON
    kv("연락처", v["phone"])
    out += BOLD_OFF
    if v["delivery"] != "매장픽업" or v["address"]:
        kv("주소", v["address"])
    if v["door"]:
        out += BOLD_ON
        kv("공동현관", v["door"])
        out += BOLD_OFF
    if v["request"]:
        kv("요청사항", v["request"])
    sep()

    line(lr("품명", pad_l("수량", 4) + pad_l("금액", 11)))
    sep()
    for it in v["items"]:
        qty = "" if it["qty"] is None else str(it["qty"])
        for x in item_lines(it["name"], qty, won(it["amount"])):
            line(x)
    if not v["items"]:
        line("(품목 정보 없음)")
    sep()
    if v["delivery_fee"]:
        kv("배달비", won(v["delivery_fee"]))
    if v.get("discount"):
        kv("할인", "-" + won(v["discount"]))
    total = won(v["total"]) or "-"
    if dwidth("총 결제금액") + 1 + dwidth(total) <= BIG_WIDTH:
        out += BOLD_ON + BIG                        # 가로 2배: 21칸 기준 좌우 정렬
        line(lr("총 결제금액", total, BIG_WIDTH))
    else:                                           # 21칸에 안 들어가면 세로 2배(42칸)
        out += BOLD_ON + BIG_H
        line(lr("총 결제금액", total))
    out += NORMAL + BOLD_OFF
    kv("입금자명", v["depositor"])
    kv("결제상태", v["pay_status"])
    if v.get("receipt"):
        kv("현금영수증", v["receipt"])
    sep("=")
    out += ALIGN_C
    line("출력: " + datetime.now(KST).strftime("%Y-%m-%d %H:%M:%S"))
    out += CUT
    return bytes(out)


def sample_view(port="", baud=""):
    return {
        "order_no": f"TEST-{datetime.now(KST):%H%M%S}", "time": datetime.now(KST).strftime("%Y-%m-%d %H:%M"),
        "delivery": "배달", "name": "홍길동", "phone": "010-1234-5678",
        "address": "서울시 어딘가로 123, 101동 1001호", "door": "#1234*",
        "request": f"테스트 출력입니다. 포트 {port} / {baud}bps",
        "items": [{"name": "제주 감귤 3kg", "qty": 1, "amount": 15900},
                  {"name": "친환경 대파 한단 (아주 긴 품명 줄바꿈 테스트)", "qty": 2, "amount": 6000}],
        "delivery_fee": 0, "total": 21900, "depositor": "홍길동", "pay_status": "무통장입금 · 새 주문",
        "slot": "오늘 오후 (3~5시)", "receipt": "",
    }


# ---------------------------------------------------------------- 시리얼 출력
class PortBusyError(Exception):
    pass


def is_busy_error(e):
    m = str(e)
    return "PermissionError" in m or "Access is denied" in m or "액세스" in m


def send_to_printer(port, baud, payload, retries=3, delay=2.0, log=None):
    """인쇄 순간에만 포트를 열고 바로 닫는다. 액세스 거부 시 재시도."""
    if serial is None:
        raise RuntimeError("pyserial 모듈이 없습니다.")
    last = None
    for attempt in range(1, retries + 1):
        try:
            with serial.Serial(port, int(baud), timeout=2, write_timeout=10) as ser:
                for i in range(0, len(payload), 256):  # 버퍼 넘침 방지
                    ser.write(payload[i:i + 256])
                ser.flush()
                time.sleep(0.3)
            return
        except serial.SerialException as e:
            last = e
            if log:
                log(f"{port} 열기 실패({attempt}/{retries}): "
                    f"{'액세스 거부 - 다른 프로그램(포스)이 사용 중' if is_busy_error(e) else e}")
            if attempt < retries:
                time.sleep(delay)
    if last is not None and is_busy_error(last):
        raise PortBusyError(f"{port} 액세스 거부 - 포스 등 다른 프로그램이 포트를 사용 중입니다.")
    raise RuntimeError(f"{port} 인쇄 실패: {last}")


def scan_ports():
    """COM1~6 각각 열 수 있는지 확인. 반환: [(port, 상태, 설명)]"""
    desc = {}
    try:
        for p in serial.tools.list_ports.comports():
            desc[p.device.upper()] = p.description
    except Exception:
        pass
    result = []
    for p in PORTS:
        try:
            s = serial.Serial(p, 9600, timeout=1)
            s.close()
            result.append((p, "사용 가능", desc.get(p, "")))
        except serial.SerialException as e:
            if is_busy_error(e):
                result.append((p, "사용 중(액세스 거부)", desc.get(p, "")))
            else:
                result.append((p, "없음", desc.get(p, "")))
    return result


# ---------------------------------------------------------------- 감시 작업
class Watcher(threading.Thread):
    def __init__(self, app):
        super().__init__(daemon=True)
        self.app = app
        self.stop_event = threading.Event()
        self.pending = {}  # 인쇄 실패해서 다시 시도할 주문 id -> order

    def run(self):
        app = self.app
        cfg = app.cfg
        client = SupabaseClient(cfg["email"], unprotect_secret(cfg.get("password", "")),
                                cfg.get("refresh_token", ""), on_token=app.save_refresh_token)
        app.post("status", "실행 중 (로그인 중...)")
        while not self.stop_event.is_set():
            try:
                orders = client.fetch_orders()
                self.process(orders)
                try:
                    self.process_reprints(client.fetch_print_requests())
                except SupabaseError as e:
                    app.log(f"다시 인쇄 요청 확인 실패: {e}")
                app.post("status", f"실행 중 · 대기 중 (마지막 확인 {datetime.now():%H:%M:%S})")
            except SupabaseError as e:
                app.post("status", "실행 중 · 서버 오류 (재시도 대기)")
                app.log(f"Supabase 오류: {e}")
                if "invalid" in str(e).lower() and "grant" in str(e).lower():
                    app.log("이메일/비밀번호가 올바르지 않습니다. [로그인 설정]에서 다시 입력하세요.")
            except Exception as e:
                app.log(f"예상치 못한 오류: {e}")
                app.log_file(traceback.format_exc())
            self.stop_event.wait(POLL_INTERVAL)
        app.post("status", "정지됨")

    def process_reprints(self, rows):
        app = self.app
        done = app.printed.setdefault("reprints", {})
        for o in sorted(rows or [], key=lambda r: to_int(parse_data(r).get("printReq")) or 0):
            if self.stop_event.is_set():
                return
            oid = str(o.get("id"))
            req = to_int(parse_data(o).get("printReq")) or 0
            if req <= int(done.get(oid, 0)):
                continue
            if abs(time.time() - req / 1000) > REPRINT_MAX_AGE:
                done[oid] = req  # 오래된 요청은 기록만
                app.save_printed()
                continue
            try:
                view = build_order_view(o)
                app.log(f"관리자 요청으로 다시 인쇄: {view['order_no']} ({view['name']})")
                send_to_printer(app.port_var_value(), app.baud_var_value(),
                                build_receipt(view, reprint=True), log=app.log)
                done[oid] = req
                app.save_printed()
                app.post("last", f"{view['order_no']} (다시 인쇄 {datetime.now():%H:%M:%S})")
            except PortBusyError as e:
                app.log(f"⚠ {e} 5초 후 다시 시도합니다.")
                app.post("alert", str(e))
                return
            except Exception as e:
                app.log(f"⚠ 다시 인쇄 실패({oid}): {e}")
                app.log_file(traceback.format_exc())
                return

    def process(self, orders):
        app = self.app
        store = app.printed
        known = set(store["ids"])
        if not store.get("initialized"):
            # 첫 실행: 과거 주문은 인쇄하지 않고 처리됨으로만 기록
            for o in orders:
                known.add(str(o.get("id")))
            store["ids"] = list(known)
            store["initialized"] = True
            app.save_printed()
            app.log(f"첫 실행: 기존 주문 {len(orders)}건을 '이미 처리됨'으로 기록했습니다. 이후 새 주문만 인쇄합니다.")
            return

        new = [o for o in orders if str(o.get("id")) not in known]
        new.sort(key=lambda o: o.get("created_at") or "")  # 오래된 주문부터 출력
        for o in new:
            if self.stop_event.is_set():
                return
            oid = str(o.get("id"))
            if is_cancelled(o):
                app.mark_printed(oid)
                app.log(f"취소 주문 건너뜀: {oid}")
                continue
            try:
                view = build_order_view(o)
                payload = build_receipt(view)
                app.log(f"새 주문 인쇄 중: {view['order_no']} ({view['name']})")
                send_to_printer(app.port_var_value(), app.baud_var_value(), payload, log=app.log)
                app.mark_printed(oid)
                app.post("last", f"{view['order_no']}  ({datetime.now():%H:%M:%S})")
                app.log(f"인쇄 완료: {view['order_no']}")
            except PortBusyError as e:
                app.log(f"⚠ {e} 다음 확인 때(5초 후) 다시 인쇄합니다.")
                app.post("alert", str(e))
                return  # 이 주문은 기록하지 않음 → 다음 폴링에 재시도
            except Exception as e:
                app.log(f"⚠ 인쇄 실패({oid}): {e} - 다음 확인 때 다시 시도합니다.")
                app.log_file(traceback.format_exc())
                return


# ---------------------------------------------------------------- GUI
def run_gui():
    import tkinter as tk
    from tkinter import messagebox, scrolledtext, simpledialog, ttk

    class LoginDialog(simpledialog.Dialog):
        def __init__(self, parent, email=""):
            self.init_email = email
            self.result = None
            super().__init__(parent, "Supabase 관리자 로그인 설정")

        def body(self, master):
            tk.Label(master, text="관리자 이메일").grid(row=0, column=0, sticky="w", pady=3)
            tk.Label(master, text="비밀번호").grid(row=1, column=0, sticky="w", pady=3)
            self.e1 = tk.Entry(master, width=34)
            self.e2 = tk.Entry(master, width=34, show="*")
            self.e1.insert(0, self.init_email)
            self.e1.grid(row=0, column=1, padx=5)
            self.e2.grid(row=1, column=1, padx=5)
            tk.Label(master, text="※ 비밀번호는 이 PC의 config.json에 암호화(Windows DPAPI)되어 저장됩니다.",
                     fg="gray").grid(row=2, column=0, columnspan=2, pady=(6, 0))
            return self.e1 if not self.init_email else self.e2

        def validate(self):
            if not self.e1.get().strip() or not self.e2.get():
                messagebox.showwarning("입력 필요", "이메일과 비밀번호를 모두 입력하세요.", parent=self)
                return False
            return True

        def apply(self):
            self.result = (self.e1.get().strip(), self.e2.get())

    class App:
        def __init__(self, root):
            self.root = root
            self.q = queue.Queue()
            self.watcher = None
            self.lock = threading.Lock()
            self.cfg = load_json(CONFIG_FILE, {})
            self.printed = load_json(PRINTED_FILE, {"initialized": False, "ids": []})
            if isinstance(self.printed, list):  # 구버전 호환
                self.printed = {"initialized": True, "ids": self.printed}

            root.title(APP_TITLE)
            root.geometry("640x520")
            root.minsize(560, 420)

            top = ttk.LabelFrame(root, text="프린터 설정")
            top.pack(fill="x", padx=8, pady=6)
            ttk.Label(top, text="포트").grid(row=0, column=0, padx=4, pady=6)
            self.port = tk.StringVar(value=self.cfg.get("port", "COM1"))
            ttk.Combobox(top, textvariable=self.port, values=PORTS, width=7, state="readonly").grid(row=0, column=1)
            ttk.Label(top, text="속도").grid(row=0, column=2, padx=(12, 4))
            self.baud = tk.StringVar(value=str(self.cfg.get("baud", "9600")))
            ttk.Combobox(top, textvariable=self.baud, values=BAUDS, width=8, state="readonly").grid(row=0, column=3)
            ttk.Button(top, text="테스트 인쇄", command=self.test_print).grid(row=0, column=4, padx=(12, 4))
            ttk.Button(top, text="자동 찾기", command=self.auto_find).grid(row=0, column=5, padx=4)
            ttk.Button(top, text="로그인 설정", command=self.ask_login).grid(row=0, column=6, padx=4)
            self._port_val, self._baud_val = self.port.get(), self.baud.get()
            self.port.trace_add("write", lambda *a: self.save_cfg())
            self.baud.trace_add("write", lambda *a: self.save_cfg())

            st = ttk.LabelFrame(root, text="상태")
            st.pack(fill="x", padx=8, pady=2)
            self.status_var = tk.StringVar(value="정지됨")
            self.last_var = tk.StringVar(value=self.cfg.get("last_printed", "-"))
            self.user_var = tk.StringVar(value=self.cfg.get("email", "(로그인 정보 없음)"))
            for r, (k, var) in enumerate([("상태", self.status_var), ("최근 인쇄 주문", self.last_var),
                                          ("로그인 계정", self.user_var)]):
                ttk.Label(st, text=k + ":").grid(row=r, column=0, sticky="w", padx=6)
                ttk.Label(st, textvariable=var, font=("맑은 고딕", 10, "bold")).grid(row=r, column=1, sticky="w")
            self.btn = ttk.Button(st, text="▶ 시작", command=self.toggle)
            self.btn.grid(row=0, column=2, rowspan=3, padx=20, ipadx=10, ipady=8)
            st.columnconfigure(1, weight=1)

            lf = ttk.LabelFrame(root, text="로그")
            lf.pack(fill="both", expand=True, padx=8, pady=6)
            self.logbox = scrolledtext.ScrolledText(lf, height=12, state="disabled", font=("맑은 고딕", 9))
            self.logbox.pack(fill="both", expand=True)

            root.protocol("WM_DELETE_WINDOW", self.on_close)
            root.after(200, self.pump)
            if serial is None:
                messagebox.showerror("오류", "pyserial 모듈이 없습니다. (pip install pyserial)")
            root.after(300, self.startup)

        # ---- 공용
        def post(self, kind, value):
            self.q.put((kind, value))

        def log(self, msg):
            line = f"[{datetime.now():%H:%M:%S}] {msg}"
            self.q.put(("log", line))
            self.log_file(line)

        def log_file(self, text):
            try:
                if os.path.exists(LOG_FILE) and os.path.getsize(LOG_FILE) > 2_000_000:
                    os.replace(LOG_FILE, LOG_FILE + ".old")
                with open(LOG_FILE, "a", encoding="utf-8") as f:
                    f.write(f"{datetime.now():%Y-%m-%d} {text}\n")
            except Exception:
                pass

        def pump(self):
            try:
                while True:
                    kind, val = self.q.get_nowait()
                    if kind == "log":
                        self.logbox.configure(state="normal")
                        self.logbox.insert("end", val + "\n")
                        if int(self.logbox.index("end-1c").split(".")[0]) > 1000:
                            self.logbox.delete("1.0", "200.0")
                        self.logbox.see("end")
                        self.logbox.configure(state="disabled")
                    elif kind == "status":
                        self.status_var.set(val)
                    elif kind == "last":
                        self.last_var.set(val)
                        self.cfg["last_printed"] = val
                        self.save_cfg()
                    elif kind == "alert":
                        self.root.bell()
            except queue.Empty:
                pass
            self.root.after(200, self.pump)

        def port_var_value(self):  # 백그라운드 스레드용 (Tk 변수 직접 접근 금지)
            return self._port_val

        def baud_var_value(self):
            return self._baud_val

        def save_cfg(self):
            with self.lock:
                self._port_val, self._baud_val = self.port.get(), self.baud.get()
                self.cfg["port"] = self._port_val
                self.cfg["baud"] = self._baud_val
                save_json(CONFIG_FILE, self.cfg)

        def save_refresh_token(self, token):
            with self.lock:
                self.cfg["refresh_token"] = token
                save_json(CONFIG_FILE, self.cfg)

        def save_printed(self):
            with self.lock:
                self.printed["ids"] = self.printed["ids"][-2000:]
                rp = self.printed.get("reprints", {})
                if len(rp) > 500:
                    self.printed["reprints"] = dict(sorted(rp.items(), key=lambda kv: kv[1])[-300:])
                save_json(PRINTED_FILE, self.printed)

        def mark_printed(self, oid):
            if oid not in self.printed["ids"]:
                self.printed["ids"].append(oid)
            self.save_printed()

        # ---- 동작
        def startup(self):
            self.log(f"설정 폴더: {app_dir()}")
            if not self.cfg.get("email") or not self.cfg.get("password"):
                if not self.ask_login():
                    self.log("로그인 정보가 없어 대기합니다. [로그인 설정]을 눌러 입력하세요.")
                    return
            self.start()

        def ask_login(self):
            dlg = LoginDialog(self.root, self.cfg.get("email", ""))
            if not dlg.result:
                return False
            email, pw = dlg.result
            try:
                c = SupabaseClient(email, pw)
                c.login()
            except SupabaseError as e:
                messagebox.showerror("로그인 실패", f"로그인에 실패했습니다.\n{e}")
                return False
            self.cfg.update(email=email, password=protect_secret(pw), refresh_token=c.refresh_token)
            self.save_cfg()
            self.user_var.set(email)
            self.log(f"로그인 성공: {email}")
            if self.watcher:  # 실행 중이면 새 계정으로 재시작
                self.stop(); self.start()
            return True

        def toggle(self):
            self.stop() if self.watcher else self.start()

        def start(self):
            if self.watcher:
                return
            if not self.cfg.get("email"):
                if not self.ask_login():
                    return
            self.watcher = Watcher(self)
            self.watcher.start()
            self.btn.configure(text="■ 정지")
            self.log(f"주문 감시 시작 ({POLL_INTERVAL}초 간격, {self.port.get()} / {self.baud.get()}bps)")

        def stop(self):
            if self.watcher:
                self.watcher.stop_event.set()
                self.watcher = None
            self.btn.configure(text="▶ 시작")
            self.status_var.set("정지됨")
            self.log("주문 감시 정지")

        def _bg(self, fn):
            threading.Thread(target=fn, daemon=True).start()

        def test_print(self):
            port, baud = self.port.get(), self.baud.get()

            def work():
                self.log(f"테스트 인쇄: {port} / {baud}bps")
                try:
                    send_to_printer(port, baud, build_receipt(sample_view(port, baud), test=True), log=self.log)
                    self.log("테스트 인쇄 전송 완료 (용지가 안 나오면 포트/속도를 바꿔보세요. 글자가 깨지면 속도 불일치)")
                except Exception as e:
                    self.log(f"⚠ 테스트 인쇄 실패: {e}")
                    self.root.after(0, lambda: messagebox.showerror("테스트 인쇄 실패", str(e)))
            self._bg(work)

        def auto_find(self):
            baud = self.baud.get()

            def work():
                self.log("COM1~COM6 검색 중...")
                res = scan_ports()
                for p, s, d in res:
                    self.log(f"  {p}: {s} {('- ' + d) if d else ''}")
                avail = [p for p, s, _ in res if s == "사용 가능"]
                busy = [p for p, s, _ in res if s.startswith("사용 중")]
                if not avail:
                    self.root.after(0, lambda: messagebox.showinfo(
                        "자동 찾기", "열 수 있는 포트가 없습니다.\n"
                        + (f"사용 중인 포트: {', '.join(busy)}\n(포스 프로그램이 점유 중일 수 있습니다)" if busy else "")))
                    return
                self.root.after(0, lambda: ask(avail))

            def ask(avail):
                if not messagebox.askyesno(
                        "자동 찾기", f"사용 가능한 포트: {', '.join(avail)}\n\n"
                        f"각 포트로 짧은 확인 문구를 {baud}bps로 보냅니다.\n"
                        "용지에 찍힌 포트 이름을 보고 선택하세요. 진행할까요?"):
                    return

                def send_all():
                    for p in avail:
                        data = INIT + ALIGN_C + BIG + enc(f"{p} / {baud}\n") + NORMAL + \
                               enc("이 포트가 영수증 프린터입니다\n") + CUT
                        try:
                            send_to_printer(p, baud, data, retries=1, log=self.log)
                            self.log(f"  {p}: 확인 문구 전송")
                        except Exception as e:
                            self.log(f"  {p}: 실패 {e}")
                    self.log("용지에 찍힌 포트를 위 '포트'에서 선택하세요. 아무것도 안 나오면 속도를 바꿔 다시 시도.")
                    if len(avail) == 1:
                        self.root.after(0, lambda: self.port.set(avail[0]))
                self._bg(send_all)
            self._bg(work)

        def on_close(self):
            if self.watcher and not messagebox.askyesno("종료", "자동 인쇄를 중지하고 종료할까요?"):
                return
            self.stop()
            self.root.destroy()

    root = tk.Tk()
    App(root)
    root.mainloop()


if __name__ == "__main__":
    # 개발용: python receipt_printer.py --preview  → 샘플 영수증을 콘솔에 출력
    if "--preview" in sys.argv:
        raw = build_receipt(sample_view("COM1", "9600"), test=True)
        print(raw.decode("cp949", "replace"))
    else:
        run_gui()

"""Station logic without Bluetooth or GPIO, so it can be tested on any computer.

BLE protocol (service 12345678-1234-5678-1234-56789abcdef0):
  ...def1  Pi -> phone  read/notify  "1" item on the plate, "0" none
  ...def2  phone -> Pi  write        "S<bytes>" or "S<bytes>:<profileId>", then JPEG chunks (<= 180 B)
  ...def3  Pi -> phone  read/notify  JSON result (<= 180 B):
                                     {"s":"ok","c":"barcode","n":"name","a":["milk"],"t":["nuts"]}
                                     s: ok | no_barcode | not_found | unverified
  ...def4  both         write/notify profiles. Phone writes a command:
                                       "L"            list
                                       "P<json>"      save   {"i":id,"n":name,"a":mask,"s":0|1|2}
                                       "D<id>"        delete
                                       "I<barcode>"   product details for the product page
                                     Pi answers with one notification per profile, then {"end":count}.
                                     For "I": {"b":brand,"q":quantity,"f":1 if found}, then the
                                     ingredients text in pieces {"x":"..."}, then {"end":count,"k":"i"}.
                                     a = bit mask in safebite_db.ALLERGENS order, s = none/mild/hot.
"""
import json
import re

import safebite_db as db
from barcode_reader import read_barcode

MAX_NOTIFY = 180
HEADER = re.compile(rb"S(\d{1,7})(?::([A-Za-z0-9_-]{1,24}))?")


class StationLogic:
    def __init__(self, db_path=None, online=True):
        self.db_path = db_path
        self.online = online
        self.con = db.connect(db_path)      # used only from the main loop
        self.size = 0
        self.buf = bytearray()
        self.profile_id = None
        self.photos = []                    # finished photos: (bytes, profile_id)
        self.commands = []                  # profile commands waiting

    # ---------- writes from the phone (called by the BLE server) ----------
    def on_photo_write(self, value):
        value = bytes(value)
        m = HEADER.fullmatch(value)
        if m:                                # start of a new photo
            self.size = int(m.group(1))
            self.profile_id = m.group(2).decode() if m.group(2) else None
            self.buf.clear()
            self.photos.clear()
            return
        if not self.size:
            return
        self.buf.extend(value)
        if len(self.buf) >= self.size:
            self.photos.append((bytes(self.buf[:self.size]), self.profile_id))
            self.size = 0

    def receiving(self):
        return self.size > 0

    def on_profile_write(self, value):
        self.commands.append(bytes(value))

    # ---------- profiles ----------
    def run_command(self, cmd):
        """Run one profile command, return the notifications to send."""
        try:
            text = cmd.decode("utf-8")
            if text.startswith("I"):
                return self.details(text[1:].strip())
            if text.startswith("P"):
                p = db.clean_profile(json.loads(text[1:]))
                if p:
                    db.save_profile(self.con, p)
                    print("Profil kaydedildi:", p["n"])
            elif text.startswith("D"):
                db.delete_profile(self.con, text[1:].strip())
                print("Profil silindi:", text[1:].strip())
        except Exception as e:
            print("Profil komutu hatasi:", e)
        profiles = db.list_profiles(self.con)
        lines = [db.pack(p) for p in profiles]
        lines = [x for x in lines if len(x) <= MAX_NOTIFY]
        return lines + [db.pack({"end": len(lines)})]

    def details(self, code):
        """Product page data, split into notifications of at most MAX_NOTIFY bytes."""
        prod = db.find_product(self.con, code) if re.fullmatch(r"\d{6,14}", code) else None
        head = {"b": "", "q": "", "f": 0}
        lines = []
        if prod:
            head = {"b": prod["brand"][:40], "q": prod["quantity"][:20], "f": 1}
            lines = split_text(prod["ingredients"])
        lines = [db.pack(head)] + lines
        print("Urun detayi:", code, "bulundu" if prod else "yok", len(lines), "parca")
        return lines + [db.pack({"end": len(lines), "k": "i"})]

    # ---------- photo check (runs in a worker thread) ----------
    def check(self, data, profile_id=None):
        code = None
        try:
            code = read_barcode(data)
            if not code:
                res = {"s": "no_barcode"}
            else:
                print("Barkod:", code)
                res = self._lookup(code)
        except Exception as e:
            print("Hata:", e)
            res = {"s": "unverified"}
        try:
            con = db.connect(self.db_path)
            db.log_scan(con, profile_id, code, res)
            con.close()
        except Exception as e:
            print("Tarama kaydedilemedi:", e)
        return res

    def _lookup(self, code):
        con = db.connect(self.db_path)
        try:
            prod = db.find_product(con, code)
            if not prod and self.online:
                import off_api
                p = off_api.fetch_product(code)
                if p:                        # cache for next time (works offline later)
                    db.save_product(con, code, off_api.product_name(p, code),
                                    p.get("allergens_tags"), p.get("traces_tags"), "online", off_api.extra(p))
                    con.commit()
                    prod = db.find_product(con, code)
        finally:
            con.close()
        if not prod:
            return {"s": "not_found", "n": code}
        return fit({"s": "ok", "c": prod["code"], "n": prod["name"], "a": prod["a"], "t": prod["t"]})


def split_text(text):
    """Text -> [{"x": piece}] notifications, each JSON at most MAX_NOTIFY bytes."""
    out, piece = [], ""
    for ch in text:
        if len(db.pack({"x": piece + ch})) > MAX_NOTIFY:
            out.append(db.pack({"x": piece}))
            piece = ""
        piece += ch
    if piece:
        out.append(db.pack({"x": piece}))
    return out


def fit(res):
    """Shorten the name until the JSON fits one notification. Allergens are never cut."""
    res["n"] = res["n"][:40]
    while len(db.pack(res)) > MAX_NOTIFY and res["n"]:
        res["n"] = res["n"][:-1]
    return res if len(db.pack(res)) <= MAX_NOTIFY else {"s": "unverified"}

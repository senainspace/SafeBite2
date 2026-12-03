"""Tests for the Pi code. Runs on the Pi or any computer (no Bluetooth/GPIO needed).

    ~/ble/bin/python test_pi.py            offline tests
    ~/ble/bin/python test_pi.py --online   also asks Open Food Facts for one product
"""
import io
import os
import random
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFilter

os.environ["SAFEBITE_DB"] = os.path.join(tempfile.mkdtemp(), "test.db")
import safebite_db as db                      # noqa: E402
from barcode_reader import read_barcode, valid_ean   # noqa: E402
from station_logic import StationLogic, fit   # noqa: E402

failed = 0


def check(cond, label):
    global failed
    print(("PASS " if cond else "FAIL ") + label)
    failed += 0 if cond else 1


# ---------- EAN-13 drawing (to make test photos without extra libraries) ----------
L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"]
G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"]
R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"]
PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"]


def ean13_image(code, module=4, height=180):
    d = [int(c) for c in code]
    bits = "101"
    for i, par in enumerate(PARITY[d[0]]):
        bits += (L if par == "L" else G)[d[i + 1]]
    bits += "01010" + "".join(R[x] for x in d[7:]) + "101"
    quiet = 11 * module
    img = Image.new("L", (len(bits) * module + 2 * quiet, height + 2 * module), 255)
    draw = ImageDraw.Draw(img)
    for i, b in enumerate(bits):
        if b == "1":
            x = quiet + i * module
            draw.rectangle([x, module, x + module - 1, module + height], fill=0)
    return img


def phone_photo(code, width_frac, angle, blur, seed):
    """A barcode on a 'package' in a 900 px JPEG at quality 60, like the phone sends."""
    rnd = random.Random(seed)
    photo = Image.new("RGB", (900, 1200), (rnd.randint(120, 220), rnd.randint(60, 200), rnd.randint(40, 180)))
    bc = ean13_image(code).convert("RGB")
    w = int(900 * width_frac)
    bc = bc.resize((w, int(bc.height * w / bc.width)), Image.LANCZOS)
    label = Image.new("RGB", (bc.width + 30, bc.height + 30), "white")
    label.paste(bc, (15, 15))
    label = label.rotate(angle, expand=True, fillcolor=photo.getpixel((0, 0)))
    photo.paste(label, ((900 - label.width) // 2, (1200 - label.height) // 2))
    if blur:
        photo = photo.filter(ImageFilter.GaussianBlur(blur))
    out = io.BytesIO()
    photo.save(out, "JPEG", quality=60)
    return out.getvalue()


# ---------- 1. allergen tag normalisation (safety) ----------
n = db.normalize_tags
check(n(["en:milk", "en:gluten"]) == ["gluten", "milk"], "english tags")
check(n(["tr:Fındık"]) == ["nuts"], "tr:Fındık -> nuts")
check(n(["en:yer fıstığı"]) == ["peanuts"], "yer fıstığı -> peanuts only")
check(n(["tr:Antep fıstığı"]) == ["nuts"], "antep fıstığı -> nuts")
check(n(["tr:fıstık"]) == ["nuts", "peanuts"], "plain fıstık -> both (ambiguous)")
check(n(["tr:Sert Kabuklu Meyve"]) == ["nuts"], "sert kabuklu meyve -> nuts")
check(n(["tr:Buğday unu", "tr:Yağsız süt tozu"]) == ["gluten", "milk"], "buğday unu, süt tozu")
check(n(["tr:Soya ve gluten içerebilir."]) == ["gluten", "soybeans"], "free sentence")
check(n(["tr:SUSAM", "tr:İnek SÜTÜ", "tr:Yumurta"]) == ["eggs", "milk", "sesame-seeds"], "upper case Turkish (İ, Ü)")
check(n(["en:mustard"]) == ["mustard"], "unknown allergen kept")
check(n(["en:coconut"]) == ["coconut"], "coconut is not a tree nut")
check(n(["tr:karides", "tr:midye"]) == ["crustaceans", "molluscs"], "shellfish")
check(n([]) == [] and n(None) == [], "empty")
check(n(["de:Weizenmehl", "de:Vollmilch", "de:Volleipulver"]) == ["eggs", "gluten", "milk"], "German compound words")
check(n(["de:Schalenfrüchte (keine Erdnüsse)"]) == ["nuts", "peanuts"], "German tree nuts (peanut flagged: safer)")
check(n(["fr:fruits-à-coque", "fr:lait"]) == ["milk", "nuts"], "French")
check(n(["tr:antepfistigi-icerebilir"]) == ["nuts"], "antepfistigi without space")
check(n(["en:none"]) == [], "'none' dropped")
check(n(["it:soia", "it:latte", "it:frutta a guscio"]) == ["milk", "nuts", "soybeans"], "Italian")
check(n(["en:sesame-seeds", "en:sulphur-dioxide-and-sulphites"]) == ["sesame-seeds", "sulphur-dioxide-and-sulphites"], "canonical with dash")

# ---------- 2. barcode check digit ----------
check(valid_ean("8690504017301") and valid_ean("4006381333931"), "valid EAN-13")
check(not valid_ean("8690504017302"), "wrong check digit rejected")
check(valid_ean("96385074"), "valid EAN-8")

# ---------- 3. database ----------
con = db.connect()
db.save_product(con, "8690504017301", "Çubuk kraker 40 g", ["en:gluten", "en:sesame-seeds"], [], "tr")
db.save_product(con, "8690526069500", "Yulaf Ezmesi", ["en:gluten"], ["tr:Fındık", "en:milk"], "tr")
db.save_product(con, "8691381000486", "Maden Suyu", [], [], "tr")
con.commit()
p = db.find_product(con, "8690526069500")
check(p and p["t"] == ["milk", "nuts"], "product stored with normalised traces")
check(db.find_product(con, "0000000000000") is None, "unknown product")
check(db.clean_profile({"i": "p1", "n": "Sena", "a": 9, "s": 1}) is not None, "valid profile")
for bad in [{"i": "guest", "n": "x", "a": 0, "s": 0}, {"i": "p1", "n": " ", "a": 0, "s": 0},
            {"i": "p1", "n": "x", "a": 5000, "s": 0}, {"i": "p 1", "n": "x", "a": 0, "s": 0},
            {"i": "p1", "n": "x", "a": 0, "s": 7}, "junk", None]:
    check(db.clean_profile(bad) is None, "bad profile rejected: " + repr(bad)[:40])

# ---------- 4. station logic: profiles over BLE ----------
st = StationLogic(online=False)
out = st.run_command(b"L")
check(out == [b'{"end":0}'], "empty profile list")
out = st.run_command(('P' + '{"i":"p1","n":"Şükrü Öğüt Çağlayan","a":1023,"s":2}').encode())
check(len(out) == 2 and b'"end":1' in out[-1] and all(len(x) <= 180 for x in out), "save Turkish name, all allergens")
st.run_command(b'P{"i":"p2","n":"Sena","a":9,"s":1}')
out = st.run_command(b'P{"i":"p2","n":"Sena K","a":9,"s":1}')
check(len(out) == 3 and b"Sena K" in out[1], "update keeps one copy")
out = st.run_command(b"Dp1")
check(len(out) == 2 and b"p2" in out[0], "delete")
out = st.run_command(b"P{broken")
check(out[-1] == b'{"end":1}', "broken command ignored, list still sent")

# ---------- 5. station logic: photo transfer ----------
photo = phone_photo("8690526069500", 0.5, 0, 0, 1)
st.on_photo_write(b"S%d:p2" % len(photo))
for i in range(0, len(photo), 180):
    st.on_photo_write(photo[i:i + 180])
check(len(st.photos) == 1 and st.photos[0] == (photo, "p2"), "photo reassembled with profile id")
data, pid = st.photos.pop()
res = st.check(data, pid)
check(res == {"s": "ok", "c": "8690526069500", "n": "Yulaf Ezmesi", "a": ["gluten"], "t": ["milk", "nuts"]},
      "barcode read + product found: " + str(res))
res = st.check(phone_photo("4006381333931", 0.5, 0, 0, 2))
check(res == {"s": "not_found", "n": "4006381333931"}, "unknown product -> not_found")
blank = io.BytesIO()
Image.new("RGB", (900, 1200), "white").save(blank, "JPEG", quality=60)
check(st.check(blank.getvalue()) == {"s": "no_barcode"}, "no barcode in photo")
check(st.check(b"not a jpeg") == {"s": "unverified"}, "broken photo -> unverified")
st.on_photo_write(b"S10")
st.on_photo_write(b"12345")
st.on_photo_write(b"S4")                      # new photo started: old one dropped
st.on_photo_write(b"abcd")
check(st.photos == [(b"abcd", None)], "restart mid-transfer, header without profile")
rows = con.execute("SELECT profile_id, code, status FROM scans ORDER BY id").fetchall()
check(rows[0] == ("p2", "8690526069500", "ok") and len(rows) == 4, "scans logged: " + str(rows[:2]))
long = fit({"s": "ok", "n": "Çok uzun Türkçe ürün adı " * 5, "a": ["milk", "gluten", "eggs", "nuts", "peanuts",
            "soybeans", "fish", "crustaceans", "molluscs", "sesame-seeds", "celery"], "t": ["mustard"]})
check(len(db.pack(long)) <= 180 and len(long["a"]) == 11, "long name shortened, allergens kept")

# ---------- 5b. product details for the phone's product page ----------
import json  # noqa: E402
from station_logic import split_text  # noqa: E402
ing = "Buğday unu, şeker, *süt tozu*, fındık (%5), " * 20
db.save_product(con, "8690504017301", "Çubuk kraker 40 g", ["en:gluten"], [], "tr",
                {"ingredients": ing, "brand": "Eti, Ülker", "quantity": "40 g"})
con.commit()
out = st.run_command(b"I8690504017301")
objs = [json.loads(x) for x in out]
check(all(len(x) <= 180 for x in out), "details: every notification <= 180 bytes")
check(objs[0] == {"b": "Eti, Ülker", "q": "40 g", "f": 1} and objs[-1] == {"end": len(out) - 1, "k": "i"},
      "details: head + end marker " + str(objs[0]))
check("".join(o.get("x", "") for o in objs[1:-1]) == " ".join(ing.split()), "details: ingredients rebuilt exactly")
out = st.run_command(b"I4006381333931")
check([json.loads(x) for x in out] == [{"b": "", "q": "", "f": 0}, {"end": 1, "k": "i"}], "details: unknown product")
check(st.run_command(b"Iabc")[0] == b'{"b":"","q":"","f":0}', "details: junk barcode")
check(split_text("") == [], "split empty text")
old_dir = tempfile.mkdtemp()                   # database made by the previous version
import sqlite3  # noqa: E402
o = sqlite3.connect(os.path.join(old_dir, "old.db"))
o.execute("CREATE TABLE products(code TEXT PRIMARY KEY, name TEXT, allergens TEXT, traces TEXT, source TEXT, updated INTEGER)")
o.execute("INSERT INTO products VALUES ('96385074','Eski','milk','','csv',0)")
o.commit(); o.close()
o = db.connect(os.path.join(old_dir, "old.db"))
p = db.find_product(o, "96385074")
check(p["a"] == ["milk"] and p["ingredients"] == "", "old database upgraded, data kept")
check(db.merge_product(o, "96385074", "Eski", [], [], "csv", {"ingredients": "süt"}) == "updated"
      and db.find_product(o, "96385074")["ingredients"] == "süt", "ingredients filled in later")
check(db.merge_product(o, "96385074", "Eski", [], [], "csv", {"ingredients": ""}) == "unchanged"
      and db.find_product(o, "96385074")["ingredients"] == "süt", "ingredients never erased")
o.close()

# ---------- 6. CSV import (merge rules, delimiter, broken rows) ----------
check(db.clean_code("8690504017301") == "8690504017301" and db.clean_code(" 08690504017301 ") == "8690504017301",
      "barcode cleaned (spaces, GTIN-14 leading zero)")
check(db.clean_code("8690504017302") is None and db.clean_code("123") is None and db.clean_code("") is None,
      "invalid barcodes rejected")
check(db.merge_product(con, "4006381333931", "Test", [], [], "csv") == "new", "merge: new product")
check(db.merge_product(con, "4006381333931", "Test", [], [], "csv") == "unchanged", "merge: same again unchanged")
db.merge_product(con, "4006381333931", "Test", ["en:milk"], ["en:nuts"], "csv")
check(db.merge_product(con, "4006381333931", "Test", [], [], "csv") == "unchanged"
      and db.find_product(con, "4006381333931")["a"] == ["milk"], "merge: empty data never erases allergens")
db.merge_product(con, "4006381333931", "Test", ["en:gluten"], ["en:milk"], "csv")
p = db.find_product(con, "4006381333931")
check(p["a"] == ["gluten", "milk"] and p["t"] == ["nuts"], "merge: union, an allergen is not also a trace")

import import_csv  # noqa: E402
csv_dir = tempfile.mkdtemp()
csv_path = os.path.join(csv_dir, "small.csv")
with open(csv_path, "w", encoding="utf-8-sig", newline="") as f:
    f.write("code,product_name_tr,allergens_tags,traces_tags,ingredients_text\n")
    f.write('96385074,Bisküvi,"en:gluten,en:milk",en:nuts,"un, süt\n(yeni satır)"\n')   # quoted newline
    f.write("8690000000005,Su,-,-,su\n")                    # no allergen data
    f.write("8690000000002,Bad checksum,en:milk,,x\n")      # invalid barcode
    f.write("12345,Too short,en:milk,,x\n")                 # invalid barcode
    f.write("8690000000010,Shifted,en:milk\n")              # broken row
    f.write("<!doctype html>\n")                            # appended error page
os.environ["SAFEBITE_DB"] = os.path.join(csv_dir, "csv.db")
import_csv.main(csv_path, db_path=os.environ["SAFEBITE_DB"])
c2 = db.connect(os.environ["SAFEBITE_DB"])
rows = c2.execute("SELECT code, name, allergens, traces FROM products ORDER BY code").fetchall()
check(rows == [("8690000000005", "Su", "", ""), ("96385074", "Bisküvi", "gluten,milk", "nuts")],
      "small CSV: comma delimiter, BOM, quoted newline, '-' = no data, bad rows skipped: " + str(rows))
check(db.find_product(c2, "96385074")["ingredients"] == "un, süt (yeni satır)", "small CSV: ingredients stored on one line")

# ---------- 7. barcode reading from phone-like photos ----------
cases = [(w, a, b) for w in (0.7, 0.45, 0.3, 0.2) for a in (0, 8, 20) for b in (0, 1.0)]
ok = 0
for i, (w, a, b) in enumerate(cases):
    code = "8690504017301"
    got = read_barcode(phone_photo(code, w, a, b, i))
    ok += got == code
    if got not in (code, None):
        check(False, f"WRONG code read {got}")
    if got != code:
        print(f"     missed: width {int(w * 100)}% angle {a} blur {b}")
check(ok >= len(cases) * 0.8, f"barcode read in {ok}/{len(cases)} photos")

if "--online" in sys.argv:
    import off_api
    p = off_api.fetch_product("8690504017301")
    check(p is not None and "gluten" in db.normalize_tags(p.get("allergens_tags")), "Open Food Facts online lookup")

print("\nALL PASSED" if not failed else f"\n{failed} FAILED")
sys.exit(1 if failed else 0)

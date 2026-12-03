"""SafeBite SQLite database: products, user profiles, scan history.

One file: ~/safebite.db (override with the SAFEBITE_DB environment variable).
"""
import json
import os
import re
import sqlite3
import time
import unicodedata

DB_PATH = os.environ.get("SAFEBITE_DB", os.path.expanduser("~/safebite.db"))

# Order matters: the phone sends a profile's allergens as a bit mask in this order.
ALLERGENS = ["milk", "gluten", "eggs", "nuts", "peanuts", "soy", "fish", "shellfish", "sesame", "celery"]

# Canonical tags the phone understands (Open Food Facts names)
CANONICAL = {"milk", "gluten", "eggs", "nuts", "peanuts", "soybeans", "fish",
             "crustaceans", "molluscs", "sesame-seeds", "celery"}

# Free-text allergen words -> canonical tags (Turkish, English, German, French, Italian).
# Open Food Facts has many products sold in Turkey whose allergen tags are free
# text ("tr:Fındık", "en:yer fıstığı", "de:Weizenmehl", "fr:fruits à coque").
# Without this, a hazelnut allergy would not match "tr:Fındık": a dangerous
# "no match". When in doubt we add the allergen (a false warning is safer).
# Patterns are regex on ASCII-folded lower case text. "W" = must start a word
# (for short words: "nut" must not match "coconut"); others match anywhere,
# so German compound words ("Vollmilch", "Weizenmehl") are found too.
W = r"(?<![a-z])"
KEYWORDS = [
    # peanuts / tree nuts ("fıstık" alone is ambiguous: both)
    (r"yer ?fistig", ["peanuts"]), ("peanut", ["peanuts"]), ("erdnuss", ["peanuts"]),
    ("arachide", ["peanuts"]), (r"antep ?fistig", ["nuts"]),
    (W + r"(?<!yer )(?<!antep )fisti[kg]", ["nuts", "peanuts"]),
    ("findik", ["nuts"]), ("ceviz", ["nuts"]), ("badem", ["nuts"]), (W + "kaju", ["nuts"]),
    ("sert kabuklu", ["nuts"]), ("kabuklu yemis", ["nuts"]), ("pistacj", ["nuts"]),
    ("hazelnut", ["nuts"]), ("walnut", ["nuts"]), ("almond", ["nuts"]), ("cashew", ["nuts"]),
    ("pistachio", ["nuts"]), ("pecan", ["nuts"]), ("macadamia", ["nuts"]), (W + "nut", ["nuts"]),
    ("schalenfrucht", ["nuts"]), ("haselnuss", ["nuts"]), ("walnuss", ["nuts"]),
    ("frutta a guscio", ["nuts"]), ("nocciol", ["nuts"]), ("arachid", ["peanuts"]),
    ("mandel", ["nuts"]), ("fruits a coque", ["nuts"]), ("noisette", ["nuts"]),
    # milk
    (W + "sut", ["milk"]), ("peynir", ["milk"]), ("krema", ["milk"]), ("tereyag", ["milk"]),
    ("yogurt", ["milk"]), ("laktoz", ["milk"]), ("kazein", ["milk"]), ("whey", ["milk"]),
    ("milk", ["milk"]), ("lactose", ["milk"]), ("butter", ["milk"]), ("cheese", ["milk"]),
    ("milch", ["milk"]), ("kase", ["milk"]), ("sahne", ["milk"]), (W + "lait", ["milk"]),
    ("fromage", ["milk"]), ("beurre", ["milk"]), ("casein", ["milk"]), ("latte", ["milk"]),
    # gluten
    ("gluten", ["gluten"]), ("bugday", ["gluten"]), (W + "arpa", ["gluten"]), ("cavdar", ["gluten"]),
    ("yulaf", ["gluten"]), ("irmik", ["gluten"]), ("wheat", ["gluten"]), ("barley", ["gluten"]),
    (W + "rye", ["gluten"]), (W + "oat", ["gluten"]), ("weizen", ["gluten"]), ("gerste", ["gluten"]),
    ("roggen", ["gluten"]), ("hafer", ["gluten"]), ("dinkel", ["gluten"]), (W + "ble", ["gluten"]),
    ("orge", ["gluten"]), ("seigle", ["gluten"]), ("avoine", ["gluten"]), ("glutine", ["gluten"]),
    ("frumento", ["gluten"]), ("orzo", ["gluten"]),
    # eggs
    ("yumurta", ["eggs"]), (W + "egg", ["eggs"]), ("eipulver", ["eggs"]), (W + "eier", ["eggs"]),
    ("eigelb", ["eggs"]), ("eiklar", ["eggs"]), ("oeuf", ["eggs"]), (W + "uov", ["eggs"]),
    # soy
    ("soya", ["soybeans"]), (W + "soy", ["soybeans"]), ("soja", ["soybeans"]), (W + "soia", ["soybeans"]),
    # fish, shellfish
    ("balik", ["fish"]), ("hamsi", ["fish"]), ("fish", ["fish"]), ("fisch", ["fish"]),
    ("poisson", ["fish"]), (W + "pesce", ["fish"]), ("crostace", ["crustaceans"]), ("mollusch", ["molluscs"]),
    ("karides", ["crustaceans"]), ("yengec", ["crustaceans"]), ("istakoz", ["crustaceans"]),
    ("kabuklu deniz", ["crustaceans", "molluscs"]), ("crustace", ["crustaceans"]),
    ("shrimp", ["crustaceans"]), ("krebstier", ["crustaceans"]), ("garnele", ["crustaceans"]),
    ("midye", ["molluscs"]), ("kalamar", ["molluscs"]), ("ahtapot", ["molluscs"]),
    ("yumusakca", ["molluscs"]), ("mollus", ["molluscs"]), ("weichtier", ["molluscs"]),
    # sesame, celery
    ("susam", ["sesame-seeds"]), ("tahin", ["sesame-seeds"]), ("sesam", ["sesame-seeds"]),
    ("kereviz", ["celery"]), ("celery", ["celery"]), ("sellerie", ["celery"]), ("celeri", ["celery"]), ("sedano", ["celery"]),
]

# tags that mean "no allergens": dropped
NOTHING = {"none", "yok", "no", "keine", "aucun"}


def fold(text):
    """Lower case ASCII without accents ('Fındık' -> 'findik', 'à coque' -> 'a coque')."""
    text = text.replace("ı", "i").replace("İ", "i").replace("ß", "ss")
    text = unicodedata.normalize("NFKD", text)
    return "".join(c for c in text if not unicodedata.combining(c)).lower().replace("-", " ").strip()


def normalize_tags(tags):
    """Open Food Facts tags -> sorted list of canonical tags plus unknown ones.

    'en:milk' -> 'milk'; 'tr:Fındık' -> 'nuts'; 'en:mustard' stays 'mustard'.
    Unknown free text is kept (prefix removed) so the phone can show it.
    """
    out = set()
    for tag in tags or []:
        if not isinstance(tag, str) or not tag.strip():
            continue
        key = fold(tag.split(":", 1)[-1])
        if key.replace(" ", "-") in CANONICAL:
            out.add(key.replace(" ", "-"))
            continue
        if key in NOTHING or not key:
            continue
        hits = set()
        for pattern, canon in KEYWORDS:
            if re.search(pattern, key):
                hits.update(canon)
        out.update(hits if hits else {key.replace(" ", "-")[:30]})
    return sorted(out)


# Extra product details shown on the phone's product page (not used for the safety decision)
EXTRA = ("ingredients", "brand", "quantity")
MAX_INGREDIENTS = 2000      # characters kept


def clean_extra(extra):
    out = {}
    for k in EXTRA:
        v = (extra or {}).get(k) or ""
        v = " ".join(str(v).split())           # one line, single spaces
        out[k] = v[:MAX_INGREDIENTS] if k == "ingredients" else v[:60]
    return out


def connect(path=None):
    con = sqlite3.connect(path or DB_PATH, timeout=10)
    con.execute("PRAGMA journal_mode=WAL")
    con.executescript("""
        CREATE TABLE IF NOT EXISTS products(
            code TEXT PRIMARY KEY, name TEXT, allergens TEXT, traces TEXT,
            source TEXT, updated INTEGER);
        CREATE TABLE IF NOT EXISTS profiles(
            id TEXT PRIMARY KEY, name TEXT NOT NULL, allergens INTEGER NOT NULL,
            spice INTEGER NOT NULL, updated INTEGER);
        CREATE TABLE IF NOT EXISTS scans(
            id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, profile_id TEXT,
            code TEXT, status TEXT, name TEXT, allergens TEXT, traces TEXT);
    """)
    # columns added later: add them to an existing database without losing data
    have = {r[1] for r in con.execute("PRAGMA table_info(products)")}
    for col in EXTRA:
        if col not in have:
            con.execute(f"ALTER TABLE products ADD COLUMN {col} TEXT DEFAULT ''")
    con.commit()
    return con


# ---------- products ----------
def valid_gtin(code):
    """Barcode check digit (EAN-8, UPC-A, EAN-13). Weights 3,1,3,1... from the right."""
    if not isinstance(code, str) or not code.isdigit() or len(code) not in (8, 12, 13):
        return False
    digits = [int(c) for c in code]
    total = sum(d * (3 if i % 2 == 0 else 1) for i, d in enumerate(reversed(digits[:-1])))
    return (10 - total % 10) % 10 == digits[-1]


def clean_code(raw):
    """Barcode from a data file -> valid EAN/UPC string, or None."""
    code = (raw or "").strip()
    if len(code) == 14 and code.startswith("0"):   # GTIN-14 with a leading zero = EAN-13
        code = code[1:]
    return code if valid_gtin(code) else None


def merge_product(con, code, name, allergens_tags, traces_tags, source, extra=None):
    """Insert or update a product without ever losing allergen information.

    - new product                      -> inserted
    - new data has no allergen info    -> existing allergens/traces kept
    - both have allergen info          -> union (more warnings is the safe side)
    - ingredients / brand / quantity: filled in when still empty, never erased
    Returns 'new', 'updated' or 'unchanged'.
    """
    ex = clean_extra(extra)
    a_new = set(normalize_tags(allergens_tags))
    t_new = set(normalize_tags(traces_tags))
    name = (name or "").strip() or code
    row = con.execute("SELECT name, allergens, traces, ingredients, brand, quantity FROM products WHERE code=?",
                      (code,)).fetchone()
    if not row:
        con.execute("INSERT INTO products(code, name, allergens, traces, source, updated, ingredients, brand, quantity)"
                    " VALUES (?,?,?,?,?,?,?,?,?)",
                    (code, name, ",".join(sorted(a_new)), ",".join(sorted(t_new - a_new)),
                     source, int(time.time()), ex["ingredients"], ex["brand"], ex["quantity"]))
        return "new"
    old_name, a_old, t_old = row[:3]
    old_ex = dict(zip(EXTRA, (x or "" for x in row[3:])))
    a = set(filter(None, a_old.split(","))) | a_new
    t = (set(filter(None, t_old.split(","))) | t_new) - a
    keep_name = old_name if old_name and old_name != code else name
    new_ex = {k: old_ex[k] or ex[k] for k in EXTRA}
    if (keep_name, ",".join(sorted(a)), ",".join(sorted(t))) == (old_name, a_old, t_old) and new_ex == old_ex:
        return "unchanged"
    con.execute("UPDATE products SET name=?, allergens=?, traces=?, source=?, updated=?,"
                " ingredients=?, brand=?, quantity=? WHERE code=?",
                (keep_name, ",".join(sorted(a)), ",".join(sorted(t)), source, int(time.time()),
                 new_ex["ingredients"], new_ex["brand"], new_ex["quantity"], code))
    return "updated"


def save_product(con, code, name, allergens_tags, traces_tags, source, extra=None):
    ex = clean_extra(extra)
    con.execute("INSERT OR REPLACE INTO products(code, name, allergens, traces, source, updated,"
                " ingredients, brand, quantity) VALUES (?,?,?,?,?,?,?,?,?)",
                (code, (name or code).strip(), ",".join(normalize_tags(allergens_tags)),
                 ",".join(normalize_tags(traces_tags)), source, int(time.time()),
                 ex["ingredients"], ex["brand"], ex["quantity"]))


def code_variants(code):
    """EAN-13 / UPC-A spellings of the same barcode."""
    v = [code]
    if len(code) < 13:
        v.append(code.zfill(13))
    if len(code) == 13 and code.startswith("0"):
        v.append(code[1:])
    return v


def find_product(con, code):
    variants = code_variants(code)
    q = ("SELECT code, name, allergens, traces, ingredients, brand, quantity FROM products"
         " WHERE code IN (%s)" % ",".join("?" * len(variants)))
    row = con.execute(q, variants).fetchone()
    if not row:
        return None
    found, name, a, t, ing, brand, qty = row
    return {"code": found, "name": name, "a": [x for x in a.split(",") if x],
            "t": [x for x in t.split(",") if x],
            "ingredients": ing or "", "brand": brand or "", "quantity": qty or ""}


# ---------- profiles ----------
def clean_profile(p):
    """Validate a profile dict from the phone. Returns None if invalid."""
    if not isinstance(p, dict):
        return None
    pid, name, mask, spice = p.get("i"), p.get("n"), p.get("a"), p.get("s")
    if not isinstance(pid, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,24}", pid) or pid == "guest":
        return None
    if not isinstance(name, str) or not name.strip():
        return None
    if not isinstance(mask, int) or not 0 <= mask < (1 << len(ALLERGENS)):
        return None
    if spice not in (0, 1, 2):
        return None
    return {"i": pid, "n": name.strip()[:20], "a": mask, "s": spice}


def list_profiles(con):
    rows = con.execute("SELECT id, name, allergens, spice FROM profiles ORDER BY updated, id").fetchall()
    return [{"i": r[0], "n": r[1], "a": r[2], "s": r[3]} for r in rows]


def save_profile(con, p):
    con.execute("INSERT OR REPLACE INTO profiles VALUES (?,?,?,?,?)",
                (p["i"], p["n"], p["a"], p["s"], int(time.time() * 1000)))
    con.commit()


def delete_profile(con, pid):
    con.execute("DELETE FROM profiles WHERE id=?", (pid,))
    con.commit()


# ---------- scan history ----------
def log_scan(con, profile_id, code, res):
    con.execute("INSERT INTO scans(ts, profile_id, code, status, name, allergens, traces) VALUES (?,?,?,?,?,?,?)",
                (int(time.time()), profile_id, code, res.get("s"), res.get("n"),
                 ",".join(res.get("a", [])), ",".join(res.get("t", []))))
    con.commit()


def pack(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()

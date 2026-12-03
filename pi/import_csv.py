"""Import an Open Food Facts CSV/TSV export into ~/safebite.db.

    ~/ble/bin/python import_csv.py                       (default file: data/off_turkey.csv)
    ~/ble/bin/python import_csv.py path/to/export.csv
    SAFEBITE_DB=/tmp/test.db python import_csv.py ...    (another database)

- The delimiter and the columns are detected from the header, not assumed.
- The file is read row by row (fine on a Pi with 2 GB RAM).
- Existing products are kept; allergen data is never replaced by empty values
  (both lists are merged, see safebite_db.merge_product).
- A product without allergen data is stored with empty lists: the app shows
  it as "Unverified", never as "safe". Traces ("may contain") go to traces.
- Rows without a valid barcode, or with a broken column count, are skipped.
- Ingredients text (Turkish first), brand and quantity are stored for the
  phone's product page. They are only shown, never used for the safety decision.
"""
import csv
import os
import sys
import time

import safebite_db as db

DEFAULT_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "off_turkey.csv")


def detect_delimiter(header_line):
    counts = {d: header_line.count(d) for d in ("\t", ",", ";")}
    return max(counts, key=counts.get)


def find_columns(header):
    """Pick the columns we need by name. Exits if there is no barcode column."""
    idx = {h.strip(): i for i, h in enumerate(header)}
    if "code" not in idx:
        sys.exit("No 'code' column. Columns are: " + ", ".join(header[:40]))

    def source_cols(kind):
        # allergens / allergens_tags / allergens_en ... and tags_sources.allergens.<source>.tags
        names = [h for h in idx if h in (kind, kind + "_tags", kind + "_en", kind + "_tr")
                 or (h.startswith(f"tags_sources.{kind}.") and h.endswith(".tags"))]
        return [idx[h] for h in names], names

    a_cols, a_names = source_cols("allergens")
    t_cols, t_names = source_cols("traces")
    preferred = ["product_name_tr", "product_name", "product_name_en"]
    name_cols = [idx[h] for h in preferred if h in idx]
    lang_names = {h[len("product_name_"):]: idx[h] for h in idx if h.startswith("product_name_")}
    other_names = [i for h, i in idx.items() if h.startswith("product_name_") and i not in name_cols]
    ing_first = ["ingredients_text_tr", "ingredients_text", "ingredients_text_en"]
    ing_cols = [idx[h] for h in ing_first if h in idx]
    ing_lang = {h[len("ingredients_text_"):]: idx[h] for h in idx if h.startswith("ingredients_text_")}
    ing_other = [i for h, i in idx.items() if h.startswith("ingredients_text_") and i not in ing_cols]
    return {
        "ingredients": ing_cols, "ing_lang": ing_lang, "ing_other": ing_other,
        "brands": idx.get("brands"), "quantity": idx.get("quantity"),
        "code": idx["code"], "lc": idx.get("lc"), "allergens": a_cols, "traces": t_cols,
        "names": name_cols, "lang_names": lang_names, "other_names": other_names,
        "a_names": a_names, "t_names": t_names,
    }


def tags(row, cols):
    """All tags from several columns. '-' means 'nothing from this source'."""
    out = []
    for i in cols:
        for t in row[i].split(","):
            t = t.strip()
            if t and t != "-":
                out.append(t)
    return out


def product_name(row, c, code):
    for i in c["names"]:
        if row[i].strip():
            return row[i].strip()
    lc = row[c["lc"]].strip() if c["lc"] is not None else ""
    if lc in c["lang_names"] and row[c["lang_names"][lc]].strip():
        return row[c["lang_names"][lc]].strip()
    for i in c["other_names"]:
        if row[i].strip():
            return row[i].strip()
    return code


def extra(row, c):
    """Ingredients (Turkish, then generic, English, product language, any), brand, quantity."""
    lc = row[c["lc"]].strip() if c["lc"] is not None else ""
    order = c["ingredients"] + ([c["ing_lang"][lc]] if lc in c["ing_lang"] else []) + c["ing_other"]
    ing = next((row[i].strip() for i in order if row[i].strip()), "")
    brand = row[c["brands"]].split(",")[0].strip() if c["brands"] is not None else ""
    qty = row[c["quantity"]].strip() if c["quantity"] is not None else ""
    return {"ingredients": ing, "brand": brand, "quantity": qty}


def main(path, db_path=None):
    if not os.path.exists(path):
        sys.exit(f"File not found: {path}")
    csv.field_size_limit(2**31 - 1)
    with open(path, encoding="utf-8-sig", newline="") as f:
        first = f.readline()
    delim = detect_delimiter(first)

    con = db.connect(db_path)
    stats = dict(rows=0, new=0, updated=0, unchanged=0, bad_code=0, bad_row=0, html=0,
                 with_data=0, without_data=0, with_ing=0)
    started = time.time()
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader = csv.reader(f, delimiter=delim)
        header = next(reader)
        c = find_columns(header)
        print(f"File: {path}")
        print(f"Delimiter: {'TAB' if delim == chr(9) else repr(delim)}, columns: {len(header)}")
        print("Allergen columns:", ", ".join(c["a_names"]) or "NONE")
        print("Trace columns:   ", ", ".join(c["t_names"]) or "NONE")
        print("Ingredient columns:", len(c["ingredients"]) + len(c["ing_other"]))
        if not c["a_names"]:
            print("WARNING: no allergen column found: every product will be 'Unverified'.")

        for row in reader:
            stats["rows"] += 1
            if len(row) != len(header):
                # a shifted row could put allergens in the wrong column: never trust it
                stats["bad_row"] += 1
                if row and row[0].lstrip().lower().startswith(("<!doctype", "<html")):
                    stats["html"] += 1
                continue
            code = db.clean_code(row[c["code"]])
            if not code:
                stats["bad_code"] += 1
                continue
            a, t = tags(row, c["allergens"]), tags(row, c["traces"])
            ex = extra(row, c)
            stats["with_ing"] += bool(ex["ingredients"])
            result = db.merge_product(con, code, product_name(row, c, code), a, t, "csv", ex)
            stats[result] += 1
            if db.normalize_tags(a) or db.normalize_tags(t):
                stats["with_data"] += 1
            else:
                stats["without_data"] += 1
            if stats["rows"] % 1000 == 0:
                con.commit()
                print(f"  {stats['rows']} rows...")
    con.commit()

    total = con.execute("SELECT COUNT(*) FROM products").fetchone()[0]
    total_data = con.execute("SELECT COUNT(*) FROM products WHERE allergens != '' OR traces != ''").fetchone()[0]
    total_ing = con.execute("SELECT COUNT(*) FROM products WHERE ingredients != ''").fetchone()[0]
    con.close()

    s = stats
    print(f"\nDone in {time.time() - started:.1f} s")
    print(f"Rows read:        {s['rows']}")
    print(f"Imported (new):   {s['new']}")
    print(f"Updated:          {s['updated']}")
    print(f"Unchanged:        {s['unchanged']}")
    print(f"Skipped:          {s['bad_code'] + s['bad_row']}  "
          f"(invalid barcode: {s['bad_code']}, broken rows: {s['bad_row']})")
    if s["html"]:
        print("  NOTE: the file contains an HTML page (a failed download was appended to it).")
        print("        Its lines were skipped; the product rows before it were imported.")
    print(f"In this file:     {s['with_data']} with allergen data, "
          f"{s['without_data']} without (shown as 'Unverified')")
    print(f"Database now:     {total} products, {total_data} with allergen data, "
          f"{total - total_data} without")
    print(f"Ingredients:      {s['with_ing']} in this file, {total_ing} in the database")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else DEFAULT_FILE)

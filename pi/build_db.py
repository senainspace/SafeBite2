"""Download products sold in Turkey from Open Food Facts into ~/safebite.db.

Run once while the Pi has internet (takes ~15 minutes, the API is rate limited):
    ~/ble/bin/python build_db.py
Can be stopped and restarted: it continues from the last finished page.
Extra barcodes (products not tagged as sold in Turkey): put them in barcodes.txt.
"""
import os
import sys
import time

import off_api
import safebite_db as db

PAGE_SIZE = 100
WAIT = 7  # seconds between search requests (limit ~10 per minute)


def main(max_pages=None):
    con = db.connect()
    con.execute("CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT)")
    row = con.execute("SELECT value FROM meta WHERE key='tr_page'").fetchone()
    page = int(row[0]) + 1 if row else 1

    total_pages = None
    while total_pages is None or page <= total_pages:
        if max_pages and page > max_pages:
            break
        products, count = off_api.search_turkey(page, PAGE_SIZE)
        total_pages = (count + PAGE_SIZE - 1) // PAGE_SIZE
        for p in products:
            code = str(p.get("code", "")).strip()
            if code.isdigit():
                db.save_product(con, code, off_api.product_name(p, code),
                                p.get("allergens_tags"), p.get("traces_tags"), "tr", off_api.extra(p))
        con.execute("INSERT OR REPLACE INTO meta VALUES ('tr_page', ?)", (str(page),))
        con.commit()
        print(f"sayfa {page}/{total_pages}: {len(products)} urun")
        if not products:
            break
        page += 1
        time.sleep(WAIT)

    if os.path.exists("barcodes.txt"):
        for code in open("barcodes.txt").read().split():
            p = off_api.fetch_product(code)
            if p:
                db.save_product(con, code, off_api.product_name(p, code),
                                p.get("allergens_tags"), p.get("traces_tags"), "manual", off_api.extra(p))
                con.commit()
                print("eklendi:", code)
            else:
                print("bulunamadi:", code)
            time.sleep(1)

    n = con.execute("SELECT COUNT(*) FROM products").fetchone()[0]
    with_data = con.execute("SELECT COUNT(*) FROM products WHERE allergens != '' OR traces != ''").fetchone()[0]
    print(f"Toplam {n} urun, {with_data} tanesinde alerjen bilgisi var.")
    con.close()


if __name__ == "__main__":
    # optional argument: stop after N pages (for testing)
    main(int(sys.argv[1]) if len(sys.argv) > 1 else None)

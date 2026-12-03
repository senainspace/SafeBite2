"""Open Food Facts access (needs internet)."""
import json
import time
import urllib.parse
import urllib.request

UA = "SafeBite-student-project/1.0"
FIELDS = ("code,product_name,product_name_tr,allergens_tags,traces_tags,"
          "ingredients_text_tr,ingredients_text,ingredients_text_en,brands,quantity")


def _get(url, timeout):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def product_name(p, code):
    return (p.get("product_name_tr") or p.get("product_name") or code).strip()


def extra(p):
    """Ingredients (Turkish first), brand, quantity for the phone's product page."""
    ing = p.get("ingredients_text_tr") or p.get("ingredients_text") or p.get("ingredients_text_en") or ""
    return {"ingredients": ing, "brand": (p.get("brands") or "").split(",")[0], "quantity": p.get("quantity") or ""}


def fetch_product(code, timeout=6):
    """One product by barcode, or None (not found / no internet)."""
    url = f"https://world.openfoodfacts.org/api/v2/product/{urllib.parse.quote(code)}.json?fields={FIELDS}"
    try:
        data = _get(url, timeout)
    except Exception as e:
        print("Open Food Facts erisilemedi:", e)
        return None
    return data.get("product") if data.get("status") == 1 else None


def search_turkey(page, page_size=100, retries=5):
    """One page of products sold in Turkey. Returns (products, total_count).

    Uses the classic search endpoint (the v2 search answers 503 under load).
    Search is rate limited (about 10 requests per minute): callers must wait.
    """
    params = urllib.parse.urlencode({
        "action": "process", "json": 1, "tagtype_0": "countries", "tag_contains_0": "contains",
        "tag_0": "turkey", "page_size": page_size, "page": page, "fields": FIELDS,
    })
    url = "https://world.openfoodfacts.org/cgi/search.pl?" + params
    for attempt in range(retries):
        try:
            data = _get(url, 60)
            return data.get("products", []), int(data.get("count", 0))
        except Exception as e:
            wait = 15 * (attempt + 1)
            print(f"  sayfa {page} alinamadi ({e}), {wait} sn sonra tekrar")
            time.sleep(wait)
    raise RuntimeError(f"page {page} failed {retries} times")

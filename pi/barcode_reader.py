"""Find a product barcode (EAN-13, EAN-8, UPC) in a JPEG photo from the phone."""
import io

from PIL import Image, ImageFilter, ImageOps
from pyzbar.pyzbar import ZBarSymbol, decode

from safebite_db import valid_gtin

SYMBOLS = [ZBarSymbol.EAN13, ZBarSymbol.EAN8, ZBarSymbol.UPCA, ZBarSymbol.UPCE]


def valid_ean(code):
    """GTIN check digit (EAN-8, UPC-A, EAN-13)."""
    return valid_gtin(code)


def _variants(gray):
    """Versions of the photo to try, cheapest first."""
    yield gray
    yield ImageOps.autocontrast(gray, cutoff=2)
    w, h = gray.size
    big = gray.resize((w * 2, h * 2), Image.LANCZOS)          # small barcodes in a 900 px photo
    yield big
    yield big.filter(ImageFilter.SHARPEN)
    for t in (90, 120, 150):                                    # hard black / white
        yield ImageOps.autocontrast(gray).point(lambda p, t=t: 255 if p > t else 0)
    for angle in (15, -15, 30, -30):                            # tilted barcode
        yield gray.rotate(angle, expand=True, fillcolor=255)


def read_barcode(jpeg_bytes):
    """Return the barcode digits, or None if no valid barcode was found."""
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(jpeg_bytes)))
    gray = img.convert("L")
    for v in _variants(gray):
        for sym in decode(v, symbols=SYMBOLS):
            code = sym.data.decode("ascii", "ignore")
            if valid_ean(code):
                return code
    return None

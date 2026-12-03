# SafeBite Web (Bluefy): VS Code asistanı için proje bağlamı

## Çalışma şekli
- Benimle Türkçe konuş, adım adım ilerle, her adımı test etmeden diğerine geçme.
- Yanındaki **SafeBite_UI.html** tasarım referansıdır. Ekranlar, renkler ve düzen aynı olsun; butonlar gerçekten çalışsın.

## Proje
CME4436 Basics of IoT (DEU), Grup 3: Eda Kırcı, Sena Koç, Sude Özer.
Paylaşımlı alerjen istasyonu: plakaya ürün konur, Raspberry Pi telefona haber verir,
telefonda fotoğraf çekilir, BLE ile Pi'ye gider, Pi barkodu okuyup yerel veritabanında arar,
uygulama aktif profile göre sonucu gösterir.

## Teknoloji
- React + Vite (JavaScript), Web Bluetooth. TypeScript, router ve UI kütüphanesi şart değil
- Yapı: `src/components` (GreenHeader, WhiteSheet, ListRow, PillButton, BottomNav, FoodPlate), `src/screens`, `src/ble.js`
- Ekran geçişi tek bir `screen` state'i ile; BLE bağlantısı ekran değişince kopmamalı (ble.js veya App seviyesinde tut)
- GitHub Pages için `vite.config.js` içinde `base: '/<repo-adı>/'`; yayın GitHub Actions ile
- iPhone'da **Bluefy** tarayıcısında çalışır (Safari desteklemez)
- HTTPS gerekir: GitHub Pages'te yayınla
- Kod Windows'ta, VS Code'da yazılır. Mac gerekmez
- Profiller localStorage'da (try/catch ile), sunucu ve giriş/kayıt yok
- Arayüz dili İngilizce, font Poppins

## Donanım (çalışıyor)
- Pi 4 (2 GB), Raspberry Pi OS 64-bit, `sena@SafeBite`, erişim Raspberry Pi Connect
- 3 buton paralel, 10 kΩ üzerinden GPIO5 (pin 29), diğer uçlar GND (pin 39)
- Kırmızı LED: GPIO20 (pin 38), 1 kΩ
- Test edildi: butonlar, LED, BLE bağlantısı (nRF Connect, 0x31 / 0x30)

## BLE protokolü
Ad `SafeBite`, servis `12345678-1234-5678-1234-56789abcdef0`

| Karakteristik | Yön | Özellik | İçerik |
|---|---|---|---|
| ...def1 | Pi → telefon | read, notify | "1" ürün var, "0" yok |
| ...def2 | telefon → Pi | write | "S<bayt sayısı>", sonra en fazla 180 baytlık JPEG parçaları |
| ...def3 | Pi → telefon | read, notify | JSON sonuç, en fazla 180 bayt |

Sonuç: `{"s":"ok","n":"ad","a":["milk"],"t":["nuts"]}`; `s`: ok, no_barcode, not_found, unverified
Alerjen eşleme: Milk=milk, Gluten=gluten, Eggs=eggs, Nuts=nuts, Peanuts=peanuts, Soy=soybeans,
Fish=fish, Shellfish=crustaceans veya molluscs, Sesame=sesame-seeds, Celery=celery

## Ekranlar ve işlev
| Ekran | İşlev |
|---|---|
| Welcome | Create profile / Continue as guest |
| Allergens, Spice | ad, alerjenler, acı toleransı; profil kaydet |
| Station | Connect → navigator.bluetooth.requestDevice (servis UUID filtresi), def1 ve def3 notify |
| Home | durum, aktif profil, Take photo; alt menü |
| Item detected | def1 "1" olunca açılır; Open camera |
| Camera | ayrı ekran yazma: `<input type="file" accept="image/*" capture="environment">`, kullanıcı dokunuşuyla açılır |
| Sending photo | fotoğrafı yaklaşık 900 px, JPEG 0.6'ya küçült; parçalı gönder; yüzde; Cancel; 20 sn zaman aşımı |
| Allergic / No match / Unverified | profile göre sonuç; tabak görseli yerine çekilen fotoğraf |
| Profiles | aktif profili seç, düzenle, ekle |
| Meal result | sonraki aşama (YOLO). Gerçek veri gelene kadar uygulama akışına koyma |

## Güvenlik kuralları
- Barkod okunamadı, ürün yok, alerjen verisi boş, profilde alerjen yok veya hata → **Unverified**
- Sonuç olarak asla "Safe" yazma; "None of your allergens listed" yaz
- "May contain" (traces) eşleşmesi de uyarıdır
- Ürün adlarını ekrana basmadan önce HTML kaçışı uygula
- Bağlantı koparsa Station ekranına dön

## Pi tarafı
Aşağıdaki iki dosyanın sözdizimi kontrol edildi ama **Pi'de denenmedi**.
Kurulum: `sudo apt install libzbar0` ve `~/ble/bin/pip install pyzbar pillow`
Veritabanı: ürün barkodlarını `barcodes.txt`'ye yaz, internet varken `~/ble/bin/python build_db.py`.
Çalıştırma: `sudo rfkill unblock bluetooth` ve `~/ble/bin/python ~/ble.py`

### ble.py
```python
import asyncio, io, json, os, sqlite3
from gpiozero import Button, LED
from PIL import Image, ImageOps
from pyzbar.pyzbar import decode
from bless import (BlessServer, GATTCharacteristicProperties as P,
                   GATTAttributePermissions as A)

SERVICE = "12345678-1234-5678-1234-56789abcdef0"
STATE, PHOTO, RESULT = (SERVICE[:-1] + n for n in "123")
DB = os.path.expanduser("~/products.db")


def check(data):
    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("L")
        codes = decode(img)
        if not codes:
            return {"s": "no_barcode"}
        code = codes[0].data.decode()
        print("Barkod:", code)
        con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
        row = con.execute(
            "SELECT name, allergens, traces FROM products WHERE code IN (?, ?)",
            (code, code.zfill(13))).fetchone()
        con.close()
        if not row:
            return {"s": "not_found", "n": code}
        name, a, t = row
        res = {"s": "ok", "n": name[:30],
               "a": [x for x in a.split(",") if x],
               "t": [x for x in t.split(",") if x]}
        # BLE bildirimi kisa olmali; alerjen listesi asla kirpilmaz
        while len(pack(res)) > 180 and res["n"]:
            res["n"] = res["n"][:-1]
        return res if len(pack(res)) <= 180 else {"s": "unverified"}
    except Exception as e:
        print("Hata:", e)
        return {"s": "unverified"}


def pack(res):
    return json.dumps(res, ensure_ascii=False, separators=(",", ":")).encode()


async def main():
    buton, led = Button(5), LED(20)
    buf, size, done = bytearray(), [0], []

    def write(c, value, **kw):
        value = bytes(value)
        if value[:1] == b"S" and value[1:].isdigit():
            size[0] = int(value[1:])
            buf.clear()
            done.clear()
            return
        if not size[0]:
            return
        buf.extend(value)
        if len(buf) >= size[0]:
            done.append(bytes(buf[:size[0]]))
            size[0] = 0

    server = BlessServer(name="SafeBite")
    server.read_request_func = lambda c, **kw: c.value
    server.write_request_func = write
    await server.add_new_service(SERVICE)
    await server.add_new_characteristic(SERVICE, STATE, P.read | P.notify, bytearray(b"0"), A.readable)
    await server.add_new_characteristic(SERVICE, PHOTO, P.write, None, A.writeable)
    await server.add_new_characteristic(SERVICE, RESULT, P.read | P.notify, bytearray(b"{}"), A.readable)
    await server.start()
    print("SafeBite yayinda")

    def send(uuid, data):
        server.get_characteristic(uuid).value = bytearray(data)
        server.update_value(SERVICE, uuid)

    before = None
    while True:
        now = buton.is_pressed
        if now != before:
            led.value = now
            send(STATE, b"1" if now else b"0")
            print("Urun var" if now else "Urun yok")
            before = now
        if done:
            data = done.pop()
            print("Foto alindi:", len(data), "bayt")
            res = await asyncio.to_thread(check, data)
            if not size[0]:          # bu arada yeni foto baslamadiysa
                send(RESULT, pack(res))
                print("Sonuc:", res)
        await asyncio.sleep(0.2)


asyncio.run(main())
```

### build_db.py
```python
"""barcodes.txt icindeki barkodlari Open Food Facts'ten bir kez ceker (internet gerekir)."""
import json, os, sqlite3, time, urllib.request

con = sqlite3.connect(os.path.expanduser("~/products.db"))
con.execute("CREATE TABLE IF NOT EXISTS products(code TEXT PRIMARY KEY, name TEXT, allergens TEXT, traces TEXT)")

for code in open("barcodes.txt").read().split():
    url = f"https://world.openfoodfacts.org/api/v2/product/{code}.json?fields=product_name,allergens_tags,traces_tags"
    req = urllib.request.Request(url, headers={"User-Agent": "SafeBite-student-project/1.0"})
    try:
        p = json.load(urllib.request.urlopen(req, timeout=15))["product"]
    except Exception as e:
        print(code, "alinamadi:", e)
        continue
    tags = lambda k: ",".join(x.split(":", 1)[-1] for x in p.get(k, []))
    row = (code, p.get("product_name") or code, tags("allergens_tags"), tags("traces_tags"))
    con.execute("INSERT OR REPLACE INTO products VALUES (?,?,?,?)", row)
    con.commit()
    print(row)
    time.sleep(1)
```

## İş sırası
1. `npm create vite@latest safebite -- --template react`, ekranlar sahte veriyle, gezinme çalışsın
2. GitHub Pages'te yayınla, Bluefy'de aç
3. BLE bağlantısı ve ürün var/yok
4. Pi'de yeni ble.py ve veritabanı
5. Fotoğraf gönderme, barkod sonucu
6. Hata durumları testi
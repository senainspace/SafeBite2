# SafeBite: Paylaşımlı Alerjen İstasyonu

CME4436 Basics of IoT (DEÜ), Grup 3: Eda Kırcı, Sena Koç, Sude Özer.

Ürün plakaya konur, Raspberry Pi bunu algılayıp telefona haber verir. Telefonda barkodun fotoğrafı çekilir ve Bluetooth (BLE) ile Pi'ye gönderilir. Pi barkodu okur ve ürünü kendi veritabanında arar. Uygulama da ürünün alerjenlerini aktif profille karşılaştırıp sonucu gösterir.

**Uygulama:** https://senainspace.github.io/SafeBite2/
Telefonda (iPhone'da Bluefy ile) bu adresi açmak yeterli. Bilgisayara bir şey kurmak yalnızca kodu değiştirmek için gerekir.

## İçindekiler

1. [Gerekenler](#1-gerekenler)
2. [Çalıştırma: kurulu Pi ile](#2-çalıştırma-kurulu-pi-ile)
3. [Telefonda kullanma](#3-telefonda-kullanma)
4. [Proje detayları: teknoloji, mimari, akış](#4-proje-detayları-teknoloji-mimari-akış)
5. [Web uygulaması: bilgisayarda geliştirme](#5-web-uygulaması-bilgisayarda-geliştirme)
6. [Raspberry Pi kurulumu (sıfırdan)](#6-raspberry-pi-kurulumu-sıfırdan)
7. [Test](#7-test)
8. [Sorun giderme](#8-sorun-giderme)

---

## 1. Gerekenler

**Donanım** (kurulu ve çalışıyor)
- Raspberry Pi 4 (2 GB), Raspberry Pi OS 64-bit, kullanıcı `sena`, cihaz adı `SafeBite`
- 5V 3A USB-C güç adaptörü
- Plaka altında 3 buton paralel bağlı: bir uç 10 kΩ üzerinden **GPIO5 (pin 29)**, diğer uç **GND (pin 39)**
- Kırmızı LED: **GPIO20 (pin 38)**, 1 kΩ direnç ile

**Telefon**
- **iPhone:** [Bluefy](https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055) tarayıcısı (App Store'dan ücretsiz). Safari ve iPhone'daki Chrome Web Bluetooth desteklemez.
- **Android:** Chrome yeterli.

**Bilgisayar**
- Pi'ye komut yazmak için tarayıcı yeterli (Raspberry Pi Connect) ya da SSH.
- Kodu değiştirmek için ayrıca [Git](https://git-scm.com/download/win) ve [Node.js](https://nodejs.org/) 20 veya 22 LTS gerekir ([5. bölüm](#5-web-uygulaması-bilgisayarda-geliştirme)).

> **Pi'nin bilgisayara kabloyla bağlanması gerekmez.** Pi'nin sadece güce ve WiFi'ye ihtiyacı var. Bilgisayar yalnızca Pi'ye komut yazmak için kullanılır. Uygulama telefondan doğrudan Pi'ye Bluetooth ile bağlanır.

---

## 2. Çalıştırma: kurulu Pi ile

Bu bölüm, kurulumu daha önce yapılmış Pi içindir. **Pi'ye yeniden bir şey kurmaya gerek yok.** Python kütüphaneleri, Bluetooth ayarı, ürün veritabanı (`~/safebite.db`) ve profiller Pi'nin kendisinde duruyor ve Pi ile birlikte taşınıyor. Pi'yi sıfırdan kurman gerekirse [6. bölüme](#6-raspberry-pi-kurulumu-sıfırdan) bak.

### 2.1 Pi'yi yeni yerin WiFi'sine bağla

Pi'ye uzaktan komut yazabilmek için internete bağlı olması gerekir. Üç yol var:

**a) Taşımadan önce (önerilen).** Pi hâlâ eski WiFi'deyken yeni ağı ekle. Pi yeni yerde açılınca kendiliğinden bağlanır.

*Pi terminali:*
```bash
sudo nmcli connection add type wifi con-name yeni-ev ssid "WIFI_ADI" \
  wifi-sec.key-mgmt wpa-psk wifi-sec.psk "WIFI_SIFRESI"
nmcli connection show          # listede "yeni-ev" görünmeli
```

**b) Telefonun hotspot'u.** Telefonun kişisel erişim noktasının adını ve şifresini Pi'nin daha önce bildiği bir ağla aynı yap.

**c) Ekran ve klavye.** Pi'ye HDMI ekran ve klavye tak. Sağ üstteki WiFi simgesinden ağı seç.

### 2.2 Pi'ye bağlan

- **Raspberry Pi Connect:** https://connect.raspberrypi.com adresinde Pi'nin kayıtlı olduğu hesapla giriş yap. **SafeBite** cihazında **Remote shell**'i aç.
- **SSH:** Bilgisayar ve Pi aynı WiFi'deyse:

  *Windows terminali (PowerShell):*
  ```powershell
  ssh sena@SafeBite.local
  ```

### 2.3 Pi'deki kod güncel mi? (bir kez kontrol et)

*Pi terminali:*
```bash
grep -c "def details" ~/pi/station_logic.py
~/ble/bin/python -c "import sqlite3,os; c=sqlite3.connect(os.path.expanduser('~/safebite.db')); print(c.execute('SELECT COUNT(*) FROM products').fetchone()[0], 'urun')"
```
- İlk komut `1` yazıyorsa kod güncel demektir. Ürün detayı sayfası da çalışır.
- İkinci komut ürün sayısını yazar, örneğin `12048 urun`.

İki komut da beklenen sonucu verdiyse **2.4'e geç.**

İlk komut `0` yazıyorsa ya da `No such column` benzeri bir hata çıkıyorsa, kodu GitHub'dan güncelle ve ürün verisini yeniden içe aktar.

*Pi terminali:*
```bash
cd ~
git clone https://github.com/senainspace/SafeBite2.git     # ilk sefer
# daha önce indirdiysen bunun yerine:  cd ~/SafeBite2 && git pull
cp ~/SafeBite2/pi/*.py ~/SafeBite2/pi/requirements.txt ~/SafeBite2/pi/safebite.service ~/pi/
cd ~/pi
~/ble/bin/python test_pi.py          # sonunda "ALL PASSED" görünmeli
~/ble/bin/python import_csv.py       # ~/pi/data/off_turkey.csv içeriğini veritabanına ekler
```
`import_csv.py` mevcut ürünleri ve profilleri silmez, sadece eksik bilgileri tamamlar. Sonunda `Ingredients: 3159 ...` satırı görünür.

### 2.4 İstasyonu başlat

*Pi terminali:*
```bash
sudo rfkill unblock bluetooth
sudo iw wlan0 set power_save off
~/ble/bin/python ~/pi/ble.py
```
`SafeBite yayinda. Urunler + profiller: /home/sena/safebite.db` satırı görününce istasyon hazırdır. Telefona geç ([3. bölüm](#3-telefonda-kullanma)).

Terminalde göreceğin satırlar:

| Satır | Anlamı |
|---|---|
| `Urun var` / `Urun yok` | Plakaya ürün kondu / kaldırıldı |
| `Profil komutu geldi: L` | Telefon bağlandı, profilleri istedi |
| `Profil kaydedildi: Sena` | Profil Pi'deki veritabanına yazıldı |
| `Foto basladi: 55456 bayt bekleniyor` | Fotoğraf gelmeye başladı |
| `Foto alindi`, `Barkod: ...`, `Sonuc: {...}` | Barkod okundu, sonuç telefona gönderildi |
| `Urun detayi: ... bulundu` | Telefonda ürün detayı sayfası açıldı |

**Terminal kapanınca istasyon da kapanmasın:**
```bash
nohup ~/ble/bin/python -u ~/pi/ble.py > ~/ble.log 2>&1 &
tail -f ~/ble.log      # çıktıyı izle (Ctrl+C sadece izlemeyi bırakır)
pkill -f ble.py        # durdur
```

**Pi her açıldığında kendiliğinden başlasın (isteğe bağlı):**
```bash
sudo cp ~/pi/safebite.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now safebite
journalctl -u safebite -f              # çıktıyı izle (Ctrl+C ile çık)
```
Bundan sonra Pi'yi prize takmak yeterli olur. Durdurmak için `sudo systemctl stop safebite`, otomatik başlatmayı kapatmak için `sudo systemctl disable safebite`. Servis çalışırken `ble.py`'yi ayrıca elle başlatma; iki kopya aynı anda çalışırsa Bluetooth karışır.

---

## 3. Telefonda kullanma

1. **Pi'de istasyonu başlat** ([2.4](#24-istasyonu-başlat)).
2. **iPhone ayarı:** Ayarlar → Ekran ve Parlaklık → **Otomatik Kilit → Hiçbir Zaman** (deneme süresince). Ekran kilitlenince iOS, Bluefy'yi durdurur ve Bluetooth bağlantısı kopar.
3. **Bluefy'de aç:** https://senainspace.github.io/SafeBite2/
4. **Profil oluştur:** ad, alerjenler, acı tercihi.
5. **İstasyon → BAĞLAN** → listeden **SafeBite**'ı seç. Profil bu sırada Pi'ye kaydedilir.
6. **Ürünü plakaya koy.** Kamera ekranı kendiliğinden açılır. Deklanşöre dokun ve barkodu yakından, net çek.
7. **Sonucu oku:**
   - **Alerjen var:** Profilindeki alerjenlerden biri üründe var (İçerir) ya da eser miktarda olabilir (Eser).
   - **Eşleşme yok:** Ürünün listesinde senin alerjenlerinden hiçbiri yok. Paketin etiketini yine de kontrol et.
   - **Doğrulanamadı:** Barkod okunamadı, ürün bulunamadı ya da ürünün alerjen bilgisi yok.

   **ÜRÜN DETAYI** düğmesi içindekileri, markayı ve tüm alerjenleri gösterir. Ana sayfada son taranan ürün de görünür.

Adresin sonuna `?debug` eklersen (https://senainspace.github.io/SafeBite2/?debug) ekranın altında Bluetooth olay günlüğü görünür. Sorun ararken işe yarar.

---

## 4. Proje detayları: teknoloji, mimari, akış

### 4.1 Teknoloji yığını

| Katman | Teknoloji | Ne için |
|---|---|---|
| Web uygulaması | **React 18 + Vite 5**, JavaScript, sade CSS | Arayüz (10 ekran, Türkçe) |
| Telefon ↔ Pi | **Web Bluetooth API** (BLE GATT) | Sunucusuz, doğrudan bağlantı |
| Tarayıcı | **Bluefy** (iPhone), Chrome (Android, Windows) | Web Bluetooth desteği |
| Yayın | **GitHub Pages + GitHub Actions** | HTTPS zorunlu (Web Bluetooth için) |
| Telefonda veri | localStorage | Profillerin çevrimdışı kopyası |
| İstasyon | **Raspberry Pi 4**, Python 3, asyncio | Plaka, LED, BLE sunucusu |
| BLE sunucusu | **bless** (BlueZ / D-Bus) | GATT servisi ve karakteristikler |
| Donanım erişimi | **gpiozero** (lgpio) | Buton (GPIO5), LED (GPIO20) |
| Barkod okuma | **pyzbar** (zbar) + **Pillow** | EAN-13, EAN-8, UPC; görüntü iyileştirme |
| Veritabanı | **SQLite** (WAL modu), `~/safebite.db` | Ürünler, profiller, tarama geçmişi |
| Ürün verisi | **Open Food Facts** (CSV dışa aktarımı + API) | Türkiye'de satılan ~12.000 ürün |

Uygulamanın ayrı bir sunucusu yok. Web sayfası statik olarak GitHub Pages'ten gelir. Bütün veri Pi'de ve telefonda durur.

### 4.2 Mimari

```
┌──────────────────────── Telefon (Bluefy) ────────────────────────┐
│  React uygulaması                                                │
│   • Ekranlar: profil, bağlantı, kamera, gönderim, sonuç, ürün    │
│   • evaluate.js: alerjen karşılaştırması (karar burada verilir)  │
│   • bleStation.js: bağlantı, otomatik yeniden bağlanma           │
│   • localStorage: profillerin kopyası                            │
└───────────────────────────────┬──────────────────────────────────┘
                                │ Bluetooth LE (GATT, 4 karakteristik)
┌───────────────────────────────┴───── Raspberry Pi 4 ─────────────┐
│  ble.py           BLE sunucusu (bless), buton ve LED döngüsü     │
│  station_logic.py fotoğrafı birleştirir, barkod → ürün,          │
│                   profil ve ürün detayı komutları                │
│  barcode_reader.py pyzbar + görüntü varyantları                  │
│  safebite_db.py   SQLite: products, profiles, scans;             │
│                   alerjen adlarını eşleme (TR/EN/DE/FR/IT)       │
│  off_api.py       veritabanında olmayan ürün → Open Food Facts   │
└───────┬─────────────────────────────────────────┬────────────────┘
        │ GPIO5                                   │ GPIO20
   Plaka butonları                               LED
```

**Görev dağılımı:**
- **Pi** barkodu okur ve ürünün alerjen listesini gönderir. Profilleri saklar ve hangi profille tarama yapıldığını kaydeder.
- **Uygulama** bu listeyi aktif profille karşılaştırır (`src/lib/evaluate.js`) ve hangi sonuç ekranının gösterileceğine karar verir.
- Profiller Pi'deki veritabanında saklanır, bağlanınca telefona kopyalanır. Bağlantı yokken yapılan değişiklikler bir sonraki bağlanışta Pi'ye gönderilir.

### 4.3 Akış

```
Telefon                                         Raspberry Pi
───────                                         ────────────
BAĞLAN ──── BLE bağlantısı ───────────────────► 
profilleri gönder / iste (def4: P…, L) ───────► SQLite profiles
                                                
                                     ürün konur → buton basılır, LED yanar
◄────────────────────────── def1 = "1" ──────── 
kamera ekranı açılır
fotoğraf çekilir → 800 px, JPEG %55 (~50 KB)
"S<bayt>:<profil>" + 180 baytlık parçalar ────► parçaları birleştirir (def2)
(ekranda yüzde, animasyon)                      pyzbar ile barkod okur
                                                SQLite'ta arar
                                                (yoksa → Open Food Facts API)
◄──── def3 = {"s":"ok","c":barkod,"n":ad,"a":[…],"t":[…]}
evaluate(sonuç, profil)                         taramayı scans tablosuna yazar
→ Alerjen var / Eşleşme yok / Doğrulanamadı
ÜRÜN DETAYI → "I<barkod>" (def4) ─────────────► içindekiler, marka, gramaj
◄──── parça parça bildirim + {"end":n} ────────
```

1. **Bağlantı:** Kullanıcı BAĞLAN'a dokunur ve listeden SafeBite'ı seçer. Uygulama bildirimlere abone olur, plakanın durumunu okur ve profilleri eşitler.
2. **Algılama:** Ürün plakaya konunca buton basılır ve LED yanar. Pi `def1`'e `"1"` yazar, uygulama kamera ekranına geçer. Sistem kamerası kullanıcı dokununca açılır; tarayıcılar kamerayı dokunuş olmadan açmaya izin vermez.
3. **Gönderim:** Fotoğraf telefonda küçültülür ve 180 baytlık parçalar halinde onaylı yazmayla gönderilir. İlk paket boyutu ve profil kimliğini taşır.
4. **Okuma:** Pi parçaları birleştirir. Barkodu bulmak için fotoğrafın birkaç varyantını dener (kontrast, büyütme, keskinleştirme, eşikleme, döndürme). Barkodun kontrol hanesini doğrular ve ürünü veritabanında arar. Bulamazsa ve internet varsa Open Food Facts'e sorar, bulduğunu kaydeder.
5. **Sonuç:** Pi en fazla 180 baytlık bir JSON gönderir. Uygulama bunu profille karşılaştırıp sonuç ekranını gösterir.
6. **Ürün detayı:** İstenirse içindekiler metni ayrı bir komutla parça parça gelir.

### 4.4 Güvenlik kuralları

- Uygulama hiçbir ürün için **"güvenli" demez.** En iyi sonuç "Alerjenlerinden hiçbiri listelenmemiş" olur.
- Şu durumların hepsi **Doğrulanamadı** sayılır: barkod okunamadı, ürün bulunamadı, ürünün alerjen bilgisi boş, profilde alerjen yok, zaman aşımı, bozuk veri, gönderim hatası.
- **Eser miktar** ("may contain") eşleşmesi de uyarıdır.
- **Alerjen adlarını eşleme:** Open Food Facts'teki serbest metin etiketler ("tr:Fındık", "de:Weizenmehl", "fr:fruits à coque") standart alerjenlere çevrilir. Kararsız kalınan durumda alerjen eklenir; örneğin tek başına "fıstık" hem fındık hem yer fıstığı sayılır. Yanlış alarm, kaçırılan bir alerjenden daha güvenlidir.
- **Veri birleştirme:** İçe aktarmada boş veri, var olan alerjen bilgisini asla silmez. İki kaynak çakışırsa alerjenler birleştirilir.
- Ürün adları ekrana HTML olarak basılmaz; React metni kaçışlar.
- Bağlantı koparsa istasyon ekranlarından çıkılır, ama gösterilmekte olan sonuç ekranı açık kalır.

### 4.5 Bağlantının güvenilirliği

| Önlem | Neden |
|---|---|
| 15 saniyede bir plaka durumunu okuma | Bağlantı boşta kalmasın; kaçan bir bildirim de böylece yakalanır |
| Otomatik yeniden bağlanma (4 deneme, ~11 sn) | Kısa kopmalarda kullanıcının bir şey yapması gerekmez |
| Fotoğrafı yeniden gönderme (en fazla 2 kez) | Gönderim yarıda koparsa fotoğraf baştan gider |
| Ekranı açık tutma (Wake Lock) | iPhone kilitlenince bağlantı kopuyor |
| 20 saniyelik sonuç zaman aşımı | Pi cevap vermezse kullanıcı beklemede kalmaz |
| Pi'de BlueZ `Client = false` ayarı | Pi'nin bağlantıyı kendiliğinden kesmesini önler |

### 4.6 Veritabanı (`~/safebite.db`)

| Tablo | Sütunlar |
|---|---|
| `products` | `code` (barkod), `name`, `allergens`, `traces`, `ingredients`, `brand`, `quantity`, `source`, `updated` |
| `profiles` | `id`, `name`, `allergens` (bit maskesi), `spice` (0 acısız, 1 az, 2 acı), `updated` |
| `scans` | `ts`, `profile_id`, `code`, `status`, `name`, `allergens`, `traces` |

Alerjen sırası (bit maskesi, telefon ve Pi'de aynı): süt, gluten, yumurta, kabuklu yemiş, yer fıstığı, soya, balık, kabuklu deniz ürünü, susam, kereviz.

### 4.7 BLE protokolü

Cihaz adı `SafeBite`, servis UUID'si `12345678-1234-5678-1234-56789abcdef0`.

| Karakteristik | Yön | İçerik |
|---|---|---|
| `...def1` | Pi → telefon (read, notify) | `"1"` plakada ürün var, `"0"` yok |
| `...def2` | telefon → Pi (write) | `"S<bayt>[:<profilId>]"`, ardından en fazla 180 baytlık JPEG parçaları |
| `...def3` | Pi → telefon (read, notify) | Sonuç JSON'u: `{"s":"ok","c":"barkod","n":"ad","a":["milk"],"t":["nuts"]}`. `s` değerleri: `ok`, `no_barcode`, `not_found`, `unverified` |
| `...def4` | iki yönlü (write, notify) | Komutlar: `L` profil listesi, `P<json>` profil kaydet, `D<id>` profil sil, `I<barkod>` ürün detayı. Pi her satırı ayrı bildirim olarak gönderir ve `{"end":n}` ile bitirir. |

Bildirim başına en fazla 180 bayt gönderilir, çünkü iPhone'un BLE paket sınırı 185 bayttır. Ayrıntılar `pi/station_logic.py` dosyasının başında.

### 4.8 Klasör yapısı

```
SafeBite2/
├── index.html               giriş sayfası, ikonlar (SVG)
├── src/
│   ├── App.jsx              ekranlar arası akış, durum, profil senkronizasyonu
│   ├── screens/             Welcome, ProfileScreens, Station, Scan, Results, Product
│   ├── components/          ortak arayüz parçaları, demo ve günlük panelleri
│   └── lib/
│       ├── bleStation.js    Web Bluetooth bağlantısı (gerçek istasyon)
│       ├── mockStation.js   sahte istasyon (?mock)
│       ├── evaluate.js      alerjen karşılaştırması → sonuç ekranı
│       ├── data.js          alerjen listesi, profil kodlama
│       ├── photo.js         fotoğraf küçültme
│       ├── wakeLock.js      ekranı açık tutma
│       └── storage.js       telefondaki profil kopyası (localStorage)
├── pi/
│   ├── ble.py               istasyon: BLE sunucusu, buton, LED
│   ├── station_logic.py     fotoğraf alma, barkod → ürün, komutlar
│   ├── barcode_reader.py    barkod okuma
│   ├── safebite_db.py       SQLite, alerjen adı eşleme
│   ├── import_csv.py        Open Food Facts CSV içe aktarma
│   ├── build_db.py          Open Food Facts API'den indirme
│   ├── off_api.py           Open Food Facts API erişimi
│   ├── test_pi.py           testler
│   ├── requirements.txt     Python kütüphaneleri
│   └── safebite.service     açılışta otomatik başlatma
└── .github/workflows/deploy.yml   GitHub Pages yayını
```

---

## 5. Web uygulaması: bilgisayarda geliştirme

Yalnızca kodu değiştirmek ya da bilgisayarda denemek için. Bütün komutlar **Windows terminalinde** (PowerShell veya VS Code terminali) çalıştırılır.

### 5.1 Kurulum (bir kez)

[Git](https://git-scm.com/download/win) ve [Node.js](https://nodejs.org/) 20 veya 22 LTS kur, sonra:
```powershell
git clone https://github.com/senainspace/SafeBite2.git
cd SafeBite2
npm ci
```
`npm ci`, `package-lock.json`'daki sürümlerle React, Vite ve eklentisini kurar.

### 5.2 Geliştirme sunucusu

```powershell
npm run dev
```
Terminalde yazan adresi aç: `http://localhost:5173/`. Kodu kaydettikçe sayfa kendiliğinden yenilenir.

- **Pi olmadan deneme (sahte istasyon):** `http://localhost:5173/?mock`. Sağ altta bir "Demo" paneli çıkar. Plakaya ürün koymayı ve farklı sonuçları buradan taklit edebilirsin.
- **Gerçek Pi ile deneme:** Bilgisayarda Bluetooth açık olmalı. Chrome veya Edge'de `http://localhost:5173/` adresini aç ve **BAĞLAN**'a bas.
- **Olay günlüğü:** Adrese `?debug` ekle.

> Telefon bilgisayardaki `http://` adresine Bluetooth ile bağlanamaz, çünkü Web Bluetooth HTTPS ister. Telefonda her zaman GitHub Pages adresini kullan.

### 5.3 Yayınlama (GitHub Pages)

`main` dalına her `git push`'ta GitHub Actions uygulamayı derleyip yayınlar (`.github/workflows/deploy.yml`):
```powershell
git add .
git commit -m "degisiklik aciklamasi"
git push
```
Depodaki **Actions** sekmesinde "Deploy to GitHub Pages" işi yeşil tik alınca (yaklaşık 1 dakika) yeni sürüm yayındadır.

**Projeyi kendi GitHub hesabına kopyalarsan (fork):**
1. Deponun **Settings → Pages → Source** ayarını **GitHub Actions** yap.
2. Adres `https://<kullanici-adin>.github.io/<depo-adi>/` olur. `vite.config.js` içindeki `base: './'` her depo adıyla çalışır, değiştirmen gerekmez.

Elle derlemek için `npm run build` çalıştır; çıktı `dist/` klasörüne yazılır. `npm run preview` ile derlenmiş hali `http://localhost:4173/` adresinde açılır.

---

## 6. Raspberry Pi kurulumu (sıfırdan)

**Kurulu Pi'yi kullanıyorsan bu bölümü atla.** Yalnızca yeni bir Pi'ye ya da yeniden kurulmuş bir sisteme kurmak için. Bütün komutlar **Pi terminalinde** çalıştırılır.

### 6.1 İşletim sistemi

[Raspberry Pi Imager](https://www.raspberrypi.com/software/) ile **Raspberry Pi OS (64-bit)** kur. Imager'ın ayarlar ekranında şunları gir:
- Kullanıcı adı `sena` (başka bir ad seçersen `pi/safebite.service` içindeki yolları değiştir)
- Cihaz adı `SafeBite`
- WiFi adı ve şifresi
- SSH'i aç

### 6.2 Sistem paketleri

```bash
sudo apt update
sudo apt install -y git python3-venv python3-lgpio libzbar0 bluez
```

| Paket | Ne için |
|---|---|
| `libzbar0` | Barkod okuma kütüphanesi (pyzbar bunu kullanır) |
| `python3-lgpio` | GPIO erişimi (gpiozero bunu kullanır) |
| `bluez` | Bluetooth servisi (Raspberry Pi OS'ta zaten kurulu gelir) |

### 6.3 Kodu indir

```bash
cd ~
git clone https://github.com/senainspace/SafeBite2.git
ln -s ~/SafeBite2/pi ~/pi
```
`ln -s` komutu kısayol oluşturur, böylece istasyon kodu `~/pi` yolundan çalışır. README'deki bütün komutlar bu yolu kullanıyor. Güncellemek için `cd ~/SafeBite2 && git pull` yeterli.

### 6.4 Python ortamı ve kütüphaneler

```bash
python3 -m venv --system-site-packages ~/ble
~/ble/bin/pip install -r ~/pi/requirements.txt
~/ble/bin/python -c "import bless, gpiozero, pyzbar.pyzbar, PIL; print('kutuphaneler tamam')"
```
`--system-site-packages` gerekli, çünkü sistemdeki `lgpio` paketinin venv içinden görünmesini sağlıyor.

### 6.5 Bluetooth ayarı (bağlantı kopmasını önler)

Pi'deki Bluetooth servisi, telefonun kendi servislerini de taramaya çalışıyor. iPhone bu taramaya cevap vermeyince Pi bağlantıyı yaklaşık bir dakikada bir kesiyor. Bu taramayı kapat:

```bash
sudo cp /etc/bluetooth/main.conf /etc/bluetooth/main.conf.bak
sudo sed -i '/^\[GATT\]/a Client = false' /etc/bluetooth/main.conf
grep -n -A2 "^\[GATT\]" /etc/bluetooth/main.conf     # [GATT] altında "Client = false" görünmeli
sudo systemctl restart bluetooth
```

### 6.6 Ürün veritabanı

**Yol A: Open Food Facts CSV'si (önerilen, birkaç saniye sürer)**

1. Bilgisayarda https://world.openfoodfacts.org adresinde Türkiye'de satılan ürünleri ara: **Explore → Countries → Turkey**. Arama sonuçlarının altındaki **Download → CSV** ile indir. Dosya büyük olduğu için GitHub'a yüklenmiyor (`.gitignore`).
2. Dosyayı Pi'ye kopyala.

   *Windows terminali* (CSV'nin bulunduğu klasörde):
   ```powershell
   ssh sena@SafeBite.local "mkdir -p ~/pi/data"
   scp openfoodfacts_export.csv sena@SafeBite.local:~/pi/data/off_turkey.csv
   ```
3. İçe aktar.

   *Pi terminali:*
   ```bash
   cd ~/pi
   ~/ble/bin/python import_csv.py
   ```

**Yol B: Open Food Facts API'si (CSV yoksa; yaklaşık 15 dakika sürer)**
```bash
cd ~/pi
~/ble/bin/python build_db.py
```
Yarıda kesilirse tekrar çalıştır; kaldığı sayfadan devam eder.

### 6.7 Test ve çalıştırma

```bash
cd ~/pi
~/ble/bin/python test_pi.py          # sonunda "ALL PASSED" görünmeli
```
Sonra [2.4](#24-istasyonu-başlat)'teki gibi başlat.

---

## 7. Test

| Ne | Nerede | Komut |
|---|---|---|
| İstasyon testleri (alerjen eşleme, veritabanı, BLE protokolü, barkod okuma) | Pi | `cd ~/pi && ~/ble/bin/python test_pi.py` |
| Aynı testler bilgisayarda | Windows | `pip install pyzbar pillow`, sonra `cd pi` ve `python test_pi.py` |
| Web uygulaması derlemesi | Windows | `npm run build` |
| Arayüzü Pi olmadan deneme | Windows | `npm run dev` → `http://localhost:5173/?mock` |

`test_pi.py` geçici bir veritabanı kullanır, gerçek `~/safebite.db`'ye dokunmaz.

**Denemek için ürünler** (veritabanında bulunanlar):

| Ürün | Barkod | Alerjenler |
|---|---|---|
| Ülker Çokoprens | 8690504007807 | gluten, süt |
| Eti Karam Gurme Bitter Gofret | 8690526095417 | gluten, süt · eser: fındık, yer fıstığı, susam, soya |
| Nutella 400 g | 80135876 | süt, fındık, soya |
| Eti Crax Acı Baharatlı Çubuk Kraker | 8690526044873 | gluten, süt, yumurta, kereviz, susam |
| Tadım Kavrulmuş Tuzlu Yer Fıstığı 90 g | 8690787131022 | yer fıstığı |
| Dimes Kayısı Nektarı 1 L | 8690558010013 | eser: gluten, süt |
| Erikli Su 500 ml | 8690793010052 | bilgi yok → Doğrulanamadı |

---

## 8. Sorun giderme

| Belirti | Çözüm |
|---|---|
| "Bu tarayıcıda Bluetooth yok" | iPhone'da Bluefy kullan. Safari ve iPhone'daki Chrome desteklemez. |
| BAĞLAN'a basınca listede SafeBite yok | Pi'de `ble.py` çalışıyor mu? Ekranda `SafeBite yayinda` yazmalı. `sudo rfkill unblock bluetooth` komutunu çalıştırdın mı? Telefonu Pi'ye yaklaştır. |
| Bağlantı yaklaşık 1 dakikada bir kopuyor | `grep -A2 "^\[GATT\]" /etc/bluetooth/main.conf` çıktısında `Client = false` var mı bak; yoksa [6.5](#65-bluetooth-ayarı-bağlantı-kopmasını-önler)'i uygula. `sudo iw wlan0 set power_save off` çalıştır. iPhone'da Otomatik Kilit'i kapat. iPhone Ayarlar → Bluetooth'ta SafeBite görünüyorsa **Bu Aygıtı Unut**. |
| Bağlantının neden koptuğunu görmek | İkinci bir Pi terminalinde `sudo btmon \| grep -iE -A4 "Disconnect Complete"`. `Reason` satırı: 0x16 = Pi kesti, 0x13 = telefon kesti, 0x08 = sinyal zayıf. |
| Pi terminalinde "Foto basladi" var ama "Foto alindi" yok | Gönderim yarıda koptu. Uygulama yeniden bağlanıp tekrar gönderir. Sürekli oluyorsa yukarıdaki bağlantı adımlarını uygula. |
| Hep "Barkod okunamadı" | Barkodu yakından çek, kadrajı doldursun. Işık iyi olsun, parlama ve bulanıklık olmasın. |
| Ürün detayında "İçindekiler alınamadı" | Pi'deki kod eski. [2.3](#23-pideki-kod-güncel-mi-bir-kez-kontrol-et)'teki güncellemeyi yap. |
| Profil "İstasyona kaydedilmedi" diyor | Profil telefonda duruyor; istasyona bir sonraki bağlanışta otomatik gönderilir. |
| `ModuleNotFoundError: bless` (veya gpiozero, pyzbar) | Komutu `python3` ile değil `~/ble/bin/python` ile çalıştır. Kütüphaneler hâlâ yoksa `~/ble/bin/pip install -r ~/pi/requirements.txt`. |
| `ImportError: Unable to find zbar shared library` | `sudo apt install -y libzbar0` |
| GPIO hatası (`lgpio`, `pin factory`) | `sudo apt install -y python3-lgpio`. venv'i `--system-site-packages` ile yeniden oluştur ([6.4](#64-python-ortamı-ve-kütüphaneler)). |
| GitHub Actions "Ensure GitHub Pages has been enabled" hatası | Settings → Pages → Source: **GitHub Actions**, sonra Actions'ta **Re-run all jobs**. |

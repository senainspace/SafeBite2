"""SafeBite station: BLE server + plate buttons + LED.

Run:  sudo rfkill unblock bluetooth
      ~/ble/bin/python ble.py
Protocol: see station_logic.py
"""
import asyncio

from bless import BlessServer, GATTAttributePermissions as A, GATTCharacteristicProperties as P
from gpiozero import LED, Button

import safebite_db as db
from station_logic import StationLogic

SERVICE = "12345678-1234-5678-1234-56789abcdef0"
STATE, PHOTO, RESULT, PROFILES = (SERVICE[:-1] + n for n in "1234")


async def main():
    button, led = Button(5), LED(20)
    logic = StationLogic()

    def on_write(c, value, **kw):
        # Errors here would be swallowed by D-Bus: print them.
        try:
            uuid = str(c.uuid).lower()
            if uuid == PHOTO:
                started = logic.receiving()
                logic.on_photo_write(value)
                if logic.receiving() and not started:
                    print("Foto basladi:", logic.size, "bayt bekleniyor")
            elif uuid == PROFILES:
                print("Profil komutu geldi:", bytes(value)[:1].decode(errors="replace"))
                logic.on_profile_write(value)
            else:
                print("Bilinmeyen yazma:", uuid, len(value), "bayt")
        except Exception as e:
            print("Yazma hatasi:", repr(e))

    server = BlessServer(name="SafeBite")
    server.read_request_func = lambda c, **kw: c.value
    server.write_request_func = on_write
    await server.add_new_service(SERVICE)
    await server.add_new_characteristic(SERVICE, STATE, P.read | P.notify, bytearray(b"0"), A.readable)
    await server.add_new_characteristic(SERVICE, PHOTO, P.write, None, A.writeable)
    await server.add_new_characteristic(SERVICE, RESULT, P.read | P.notify, bytearray(b"{}"), A.readable)
    await server.add_new_characteristic(SERVICE, PROFILES, P.read | P.write | P.notify,
                                        bytearray(b"{}"), A.readable | A.writeable)
    await server.start()
    print("SafeBite yayinda. Urunler + profiller:", db.DB_PATH)

    def send(uuid, data):
        server.get_characteristic(uuid).value = bytearray(data)
        server.update_value(SERVICE, uuid)

    async def check_photo(data, profile_id):
        print("Foto alindi:", len(data), "bayt, profil:", profile_id)
        res = await asyncio.to_thread(logic.check, data, profile_id)
        if not logic.receiving():           # no newer photo started meanwhile
            send(RESULT, db.pack(res))
            print("Sonuc:", res)

    before = None
    while True:
        now = button.is_pressed
        if now != before:
            led.value = now
            send(STATE, b"1" if now else b"0")
            print("Urun var" if now else "Urun yok")
            before = now
        while logic.commands:
            for line in logic.run_command(logic.commands.pop(0)):
                send(PROFILES, line)
                await asyncio.sleep(0.05)   # give BlueZ time to send each notification
        if logic.photos:
            data, profile_id = logic.photos.pop()
            asyncio.create_task(check_photo(data, profile_id))
        await asyncio.sleep(0.1)


asyncio.run(main())

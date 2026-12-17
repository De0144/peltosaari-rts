"""Local web server for the Peltosaari RTS (browser) (no installs needed, Python 3 only).

  python3 rts/palvelin.py            -> http://localhost:8770/rts/  (opens the browser)
  python3 rts/palvelin.py 8770 --ei-selainta

Serves the repository root so the game can read ../export/*.glb and *.json. Caching is disabled so that
edited files always reload. Phones in the same Wi-Fi can open http://<this computer's IP>:8770/rts/
"""
import http.server
import os
import sys
import threading
import webbrowser

JUURI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORTTI = next((int(a) for a in sys.argv[1:] if a.isdigit()), 8770)


class Kasittelija(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=JUURI, **k)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


Kasittelija.extensions_map.update({".js": "text/javascript", ".glb": "model/gltf-binary", ".json": "application/json"})

if __name__ == "__main__":
    palvelin = http.server.ThreadingHTTPServer(("", PORTTI), Kasittelija)
    osoite = f"http://localhost:{PORTTI}/rts/"
    print(f"Peltosaari RTS: {osoite}  (Ctrl+C lopettaa)", flush=True)
    if "--ei-selainta" not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(osoite)).start()
    try:
        palvelin.serve_forever()
    except KeyboardInterrupt:
        pass

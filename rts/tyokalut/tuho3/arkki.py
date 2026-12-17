# Kontaktiarkki kuvasarjasta: uv run --no-project --with pillow python -I arkki.py 'kuvio*.jpg' ulos.jpg [sarakkeita]
import sys, glob
from PIL import Image
pat, out, cols = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 3
fs = sorted(glob.glob(pat))
w, h = (800, 450) if cols <= 3 else (640, 360)
rows = (len(fs) + cols - 1) // cols
W = Image.new('RGB', (cols * w, rows * h))
for i, f in enumerate(fs): W.paste(Image.open(f).resize((w, h)), ((i % cols) * w, (i // cols) * h))
W.save(out, quality=80)
print(len(fs), 'kuvaa ->', out)

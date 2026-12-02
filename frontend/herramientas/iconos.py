"""Genera los iconos de la app (instalación, pantalla de carga y favicon) a partir del logo.

    python3 herramientas/iconos.py            (desde la carpeta frontend)
"""
from pathlib import Path
from PIL import Image

AQUI = Path(__file__).parent
SALIDA = AQUI.parent / "public" / "icons"
logo = Image.open(AQUI / "logo-original.png").convert("RGB")


def lienzo(lado: int, ancho_logo: float) -> Image.Image:
    """Cuadrado blanco con el logo centrado ocupando ancho_logo (fracción del lado)."""
    im = Image.new("RGB", (lado, lado), "white")
    w = int(lado * ancho_logo)
    h = round(logo.height * w / logo.width)
    l = logo.resize((w, h), Image.LANCZOS)
    im.paste(l, ((lado - w) // 2, (lado - h) // 2))
    return im


SALIDA.mkdir(parents=True, exist_ok=True)
lienzo(192, .88).save(SALIDA / "icon-192.png", optimize=True)
lienzo(512, .88).save(SALIDA / "icon-512.png", optimize=True)
lienzo(512, .70).save(SALIDA / "maskable-512.png", optimize=True)     # zona segura de los iconos adaptables de Android
lienzo(180, .86).save(SALIDA / "apple-touch-icon.png", optimize=True)
# Logo para la pantalla de carga y la entrada, a doble resolución
logo.resize((logo.width * 2, logo.height * 2), Image.LANCZOS).save(SALIDA / "logo.png", optimize=True)
fav = lienzo(256, .96)
fav.save(AQUI.parent / "public" / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
print("Iconos generados en", SALIDA)

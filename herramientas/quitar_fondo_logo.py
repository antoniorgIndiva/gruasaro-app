import numpy as np
from PIL import Image
from scipy import ndimage
src = np.asarray(Image.open('/mnt/user-data/uploads/bd9953e0-image.jpg').convert('RGB')).astype(np.float32)
ai = np.asarray(Image.open('rembg-isnet-general-use.png'))[..., 3].astype(np.float32) / 255
h, w, _ = src.shape
mx = src.max(axis=2)
yy, xx = np.mgrid[0:h, 0:w]
# Zona de vehículos: por encima de la línea azul, más las ruedas que bajan un poco
veh = yy < 392
for cx in (261, 326, 396, 794, 947):
    veh |= (abs(xx - cx) <= 38) & (yy >= 340) & (yy <= 425)
# Vehículos: silueta del modelo, limpia (sin halos grises)
a_veh = np.clip((ai - 0.35) / 0.3, 0, 1)
a_veh = np.where(ndimage.binary_opening(a_veh > 0.5, iterations=1), a_veh, 0)
# Texto: lo que tiene luz; lo negro (fondo y huecos de letras) transparente, borde suave según brillo
a_txt = np.clip((mx - 14) / 40, 0, 1)
alfa = np.where(veh, a_veh, a_txt)
# Ruedas: disco macizo (el buje negro no es fondo) y nada por debajo de la rueda
for cx, cy, r in ((261, 383, 24), (326, 383, 24), (396, 383, 24), (794, 381, 28), (947, 381, 28)):
    d = np.hypot(xx - cx, yy - cy)
    alfa[d <= r] = 1.0
    bajo = (abs(xx - cx) <= 38) & (yy > cy + r - 2) & (yy <= 425) & (d > r)
    alfa[bajo] = np.where(mx[bajo] > 60, alfa[bajo], 0)
# Quitar motas sueltas de fondo
m = alfa > 0.05
lab, n = ndimage.label(m)
tam = ndimage.sum(m, lab, range(1, n + 1))
pequeñas = np.isin(lab, np.where(tam < 25)[0] + 1)
alfa[pequeñas] = 0
# Color: en los bordes semitransparentes del texto, deshacer la mezcla con el negro
rgb = src.copy()
borde = (~veh) & (alfa > 0.02) & (alfa < 1)
rgb[borde] = np.clip(src[borde] / alfa[borde, None], 0, 255)
out = np.dstack([rgb, alfa * 255]).astype(np.uint8)
o = Image.fromarray(out, 'RGBA'); o = o.crop(o.getbbox()); o.save('logo-transparente.png'); print(o.size)
W, H = o.size
c = Image.new('RGB', (W, H * 3 + 40), (255, 255, 255))
for i, bg in enumerate([(255, 255, 255), (31, 42, 128), (0, 0, 0)]):
    b = Image.new('RGBA', (W, H), bg + (255,)); b.alpha_composite(o); c.paste(b.convert('RGB'), (0, i * (H + 20)))
c.save('/tmp/comb.png')

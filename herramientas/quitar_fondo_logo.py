import sys, numpy as np
from PIL import Image
from scipy import ndimage
src = Image.open(sys.argv[1]).convert('RGB')
im = np.asarray(src).astype(np.float32)
h, w, _ = im.shape
mx = im.max(axis=2)
T = 34
luz = mx > T
# 1) Fondo = oscuro conectado con el borde
lab, _ = ndimage.label(~luz)
borde = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
opaco = ~np.isin(lab, list(borde))
# 2) Zona del texto (de la línea azul hacia abajo): lo oscuro es hueco de letra, transparente
Y_TEXTO = 392
opaco[Y_TEXTO:] &= luz[Y_TEXTO:]
# 3) Cabina del camión y excavadora: su silueta tiene huecos en el contorno; se cierran y se rellenan de negro
def rellenar(x0, y0, x1, y1, r):
    z = luz[y0:y1, x0:x1]
    est = ndimage.generate_binary_structure(2, 1)
    cerr = ndimage.binary_closing(z, structure=est, iterations=r)
    lleno = ndimage.binary_fill_holes(cerr)
    opaco[y0:y1, x0:x1] |= lleno
rellenar(885, 195, 1075, 400, 6)     # cabina
rellenar(480, 225, 715, 335, 4)      # excavadora (cabina y cadenas)
for cx in (261, 326, 396, 794, 947): # ruedas
    rellenar(cx - 36, 343, cx + 36, 424, 5)
# 4) Borde suave
alfa = opaco.astype(np.float32)
alfa = ndimage.gaussian_filter(alfa, 0.6)
alfa = np.where(opaco, np.maximum(alfa, 0.5), alfa * 0.6)
rgb = im
out = np.dstack([rgb, np.clip(alfa, 0, 1) * 255]).astype(np.uint8)
o = Image.fromarray(out, 'RGBA'); o = o.crop(o.getbbox()); o.save(sys.argv[2]); print(o.size)

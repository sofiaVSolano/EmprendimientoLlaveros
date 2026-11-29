"""
Prepara fotos de producto para la web.

Toma una foto de llavero sobre fondo blanco y genera un recorte .webp con
transparencia (fondo eliminado) y tamaño optimizado.

Uso:
    python scripts/prepare_images.py <foto_origen> <salida.webp> [--max 1000]

Ejemplo:
    python scripts/prepare_images.py "../ImagenesProductos/foto.jpeg" media/products/pinguino-frente.webp
"""
import argparse
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

# Un píxel es "fondo" si sus tres canales superan este umbral.
WHITE_THRESHOLD = 246
# Huecos blancos encerrados más pequeños que esta fracción de la imagen se
# consideran parte del producto (ojos, brillos). Los grandes (interior del aro)
# se vuelven transparentes.
HOLE_KEEP_FRACTION = 0.006


def cutout(src: str, dst: str, max_side: int) -> None:
    img = Image.open(src).convert("RGB")
    rgb = np.asarray(img).astype(np.int16)

    background = (rgb >= WHITE_THRESHOLD).all(axis=2)
    # Limpieza: quita puntos sueltos dentro de las fibras.
    background = ndimage.binary_opening(background, iterations=2)

    # Etiqueta regiones de fondo. Las que tocan el borde son fondo seguro;
    # las encerradas solo se eliminan si son grandes (p. ej. el aro del llavero).
    labels, count = ndimage.label(background)
    min_hole = HOLE_KEEP_FRACTION * background.size
    border = set(np.unique(np.concatenate([
        labels[0, :], labels[-1, :], labels[:, 0], labels[:, -1]
    ]))) - {0}
    sizes = ndimage.sum(background, labels, index=range(1, count + 1))
    remove = np.zeros(count + 1, dtype=bool)
    for idx, size in enumerate(sizes, start=1):
        if idx in border or size >= min_hole:
            remove[idx] = True
    mask_bg = remove[labels]

    alpha = np.where(mask_bg, 0, 255).astype(np.uint8)
    alpha_img = Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(1.2))

    out = img.copy()
    out.putalpha(alpha_img)
    bbox = alpha_img.point(lambda v: 255 if v > 8 else 0).getbbox()
    if bbox:
        pad = 12
        l, t, r, b = bbox
        out = out.crop((max(l - pad, 0), max(t - pad, 0),
                        min(r + pad, out.width), min(b + pad, out.height)))
    out.thumbnail((max_side, max_side), Image.LANCZOS)
    out.save(dst, "WEBP", quality=86, method=6)
    print(f"OK {dst} {out.size}")
    make_variants(dst)


# Anchos de las variantes responsivas (srcset). El backend las detecta solo.
VARIANT_WIDTHS = (160, 480)


def make_variants(path: str) -> None:
    """Crea foto-160.webp y foto-480.webp junto a foto.webp."""
    img = Image.open(path)
    stem = path[: -len(".webp")]
    for w in VARIANT_WIDTHS:
        if img.width <= w:
            continue
        h = round(img.height * w / img.width)
        img.resize((w, h), Image.LANCZOS).save(f"{stem}-{w}.webp", "WEBP", quality=82, method=6)
        print(f"   variante {stem}-{w}.webp ({w}x{h})")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("src", nargs="?")
    parser.add_argument("dst", nargs="?")
    parser.add_argument("--max", type=int, default=1000)
    parser.add_argument("--variants-only", metavar="CARPETA",
                        help="solo regenera las variantes de los .webp de CARPETA")
    args = parser.parse_args()
    if args.variants_only:
        import glob, re
        for f in sorted(glob.glob(f"{args.variants_only}/*.webp")):
            if not re.search(r"-\d+\.webp$", f):
                make_variants(f)
        return 0
    if not (args.src and args.dst):
        parser.error("faltan <foto_origen> y <salida.webp>")
    cutout(args.src, args.dst, args.max)
    return 0


if __name__ == "__main__":
    sys.exit(main())

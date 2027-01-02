"""Pirámide de teselas del suelo desde Blue Marble a 500 m (NASA). Uso: build_ground.py <carpeta con A1..D2.jpg> <salida>

Nivel 7: 128×64 teselas de 675 px (unos 460 m por píxel en el ecuador). Niveles 6 y 5: la mitad y la cuarta parte.
Solo se guardan las teselas que enseñan algo que no esté ya en el nivel anterior; index.json dice cuáles hay.
"""
import base64
import json
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
TILE, QUALITY = 675, 84
BLOCK = 75  # una isla pequeña no se nota en la media de la tesela, pero sí en la de su bloque
DETAIL = 3.0  # diferencia media, sobre 255, a partir de la cual se ve


def luma(img: Image.Image) -> np.ndarray:
    return np.asarray(img.convert("L"), np.float32)


def detail(tile: Image.Image, coarse: int) -> float:
    """Lo que se pierde al reducir la tesela a `coarse` píxeles, en el bloque donde más se nota."""
    soft = tile.resize((coarse, coarse), Image.BOX).resize((TILE, TILE), Image.BICUBIC)
    d = ((luma(tile) - luma(soft)) ** 2).reshape(TILE // BLOCK, BLOCK, TILE // BLOCK, BLOCK)
    return float(np.sqrt(d.mean((1, 3)).max()))


def source(job: tuple[Path, Path]) -> list[tuple[int, int, int, int]]:
    path, out = job
    col, row = "ABCD".index(path.stem[0]), int(path.stem[1]) - 1
    full, made = Image.open(path).convert("RGB"), []
    for z, k in ((7, 1), (6, 2), (5, 4)):
        img, n = full if k == 1 else full.reduce(k), 32 // k
        for y in range(n):
            for x in range(n):
                t = img.crop((x * TILE, y * TILE, (x + 1) * TILE, (y + 1) * TILE))
                # El nivel 5 se compara con la textura global, de 8192 px: 256 por tesela
                if detail(t, 256 if z == 5 else TILE // 2) < DETAIL:
                    continue
                gx, gy = col * n + x, row * n + y
                f = out / str(z) / f"{gx}-{gy}.webp"
                t.save(f, "WEBP", quality=QUALITY, method=4)
                made.append((z, gx, gy, f.stat().st_size))
    return made


def main(raw: Path, out: Path) -> None:
    for z in (5, 6, 7):
        (out / str(z)).mkdir(parents=True, exist_ok=True)
    jobs = [(raw / f"{c}{r}.jpg", out) for r in "12" for c in "ABCD"]
    # Cada original descomprimido ocupa 1,4 GB
    with Pool(5) as pool:
        made = [t for part in pool.imap_unordered(source, jobs, chunksize=1) for t in part]
    levels = {}
    for z in (5, 6, 7):
        w, here = 1 << z, [t for t in made if t[0] == z]
        bits = np.zeros(w * w // 2, np.uint8)
        for _, x, y, _ in here:
            bits[y * w + x] = 1
        levels[z] = base64.b64encode(np.packbits(bits, bitorder="little").tobytes()).decode()
        print(f"nivel {z}: {len(here)} de {w * w // 2} teselas, {sum(t[3] for t in here) / 1e6:.1f} MB")
    (out / "index.json").write_text(json.dumps({"tile": TILE, "levels": levels}))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))

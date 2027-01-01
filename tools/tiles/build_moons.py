"""Texturas de lunas y asteroides: reduce mosaicos reales o genera superficies craterizadas verosímiles."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
OUT = Path(__file__).resolve().parents[2] / "packages/client/public/tiles"
W, H = 2048, 1024
# Tono medio real aproximado de cada cuerpo para los mosaicos en blanco y negro
TINT = {"titan": (222, 165, 84), "europa": (214, 200, 178), "callisto": (140, 126, 110), "enceladus": (238, 242, 246), "charon": (150, 142, 136), "phobos": (118, 106, 96), "pluto": (206, 178, 150), "vesta": (168, 160, 150)}

def save(name, rgb):
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(OUT / f"{name}.webp", quality=88, method=5)

def mosaic(name, path):
    im = Image.open(path)
    im.draft(None, (W * 2, H * 2))
    f = max(1, min(im.width // (W * 2), im.height // (H * 2)))
    im = im.reduce(f) if f > 1 else im
    a = np.asarray(im.convert("RGB") if im.mode != "F" and im.mode != "I;16" else im, dtype=np.float32)
    if a.ndim == 2: a = np.repeat(a[..., None], 3, 2)
    hole = a.max(2) < 2
    ok = a[~hole]
    lo, hi = np.percentile(ok, 1), np.percentile(ok, 99.5)
    a = np.clip((a - lo) / (hi - lo), 0, 1) * 235 + 12
    if name in TINT:
        g = a.mean(2, keepdims=True) / 128
        a = np.array(TINT[name], np.float32) * (0.35 + 0.65 * g)
    # Las zonas nunca fotografiadas toman el tono medio, con grano para que no parezcan un hueco
    rng = np.random.default_rng(1)
    mean = a[~hole].mean(0)
    a[hole] = mean * rng.normal(1, 0.03, (hole.sum(), 1))
    save(name, np.asarray(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((W, H), Image.LANCZOS), dtype=np.float32))

GEN = {  # nombre: (color, cráteres, contraste)
    "ceres": ((112, 108, 104), 900, 0.5), "rhea": ((190, 188, 184), 1100, 0.45), "iapetus": ((170, 156, 138), 900, 0.5), "mimas": ((188, 188, 188), 1200, 0.5),
    "dione": ((200, 198, 194), 900, 0.4), "tethys": ((214, 214, 212), 900, 0.4), "miranda": ((158, 160, 164), 800, 0.6), "ariel": ((176, 174, 172), 700, 0.45),
    "umbriel": ((98, 98, 102), 900, 0.4), "titania": ((158, 148, 142), 900, 0.45), "oberon": ((146, 132, 124), 1000, 0.5), "deimos": ((136, 120, 104), 300, 0.3),
    "psyche": ((150, 138, 124), 500, 0.6), "eros": ((158, 126, 96), 500, 0.5), "bennu": ((74, 74, 78), 250, 0.9), "apophis": ((146, 126, 108), 200, 0.8), "eris": ((222, 220, 216), 300, 0.25),
    "encke": ((112, 106, 102), 220, 0.7),  # al final: la semilla depende de la posición
}

def sphere():
    lat = (0.5 - (np.arange(H) + 0.5) / H) * np.pi; lon = ((np.arange(W) + 0.5) / W - 0.5) * 2 * np.pi
    lon, lat = np.meshgrid(lon, lat)
    return np.stack([np.cos(lat) * np.cos(lon), np.sin(lat), np.cos(lat) * np.sin(lon)], -1).astype(np.float32)

def noise(p, rng, octaves):
    """Ruido suave sin costuras: suma de ondas planas de dirección aleatoria sobre la esfera."""
    out = np.zeros(p.shape[:2], np.float32)
    for o in range(octaves):
        for _ in range(7):
            k = rng.normal(size=3); k *= 2.1 * 1.9 ** o / np.linalg.norm(k)
            out += np.sin(p @ k.astype(np.float32) + rng.uniform(0, 6.28)) * 0.62 ** o
    return out / np.abs(out).max()

def generate():
    p = sphere()
    for i, (name, (color, craters, contrast)) in enumerate(GEN.items()):
        if (OUT / f"{name}.webp").exists(): continue
        rng = np.random.default_rng(100 + i)
        h = noise(p, rng, 7) * 0.5
        light = np.zeros(p.shape[:2], np.float32)
        for _ in range(craters):
            c = rng.normal(size=3); c /= np.linalg.norm(c); r = 0.012 * (1 - rng.random()) ** -0.62
            r = min(r, 0.35)
            band = np.abs(np.arcsin(p[:, 0, 1]) - np.arcsin(c[1])) < r * 1.9
            if not band.any(): continue
            d = np.arccos(np.clip(p[band] @ c.astype(np.float32), -1, 1)) / r
            light[band] += np.where(d < 0.9, -0.16 * (1 - d * 0.6), 0) + 0.26 * np.exp(-((d - 1) / 0.12) ** 2) + 0.05 * np.exp(-((d - 1.3) / 0.35) ** 2)
        v = 1 + contrast * (h * 0.55 + np.clip(light, -0.7, 0.8))
        if name == "iapetus": v *= 0.35 + 0.65 / (1 + np.exp(-(p[..., 2] + 0.15 + h * 0.3) * 9))  # un hemisferio oscuro
        if name == "ceres": v += 1.1 * np.exp(-((np.arccos(np.clip(p @ np.array([0.5, 0.34, 0.8], np.float32) / 1.0, -1, 1))) / 0.03) ** 2)  # Occator
        save(name, np.array(color, np.float32) * v[..., None]); print(name, flush=True)

if __name__ == "__main__":
    mosaic(sys.argv[2], sys.argv[3]) if sys.argv[1] == "mosaic" else generate()

"""Genera una textura web a partir de los originales de NASA. Uso: build_textures.py <capa> <raw> <salida>"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

Image.MAX_IMAGE_PIXELS = None
W, H = 8192, 4096  # máximo garantizado por WebGPU sin pedir límites extra


def save(img: Image.Image, path: Path, quality: int = 88) -> None:
    img.save(path, "WEBP", quality=quality, method=4)
    print(f"{path.name}: {img.size} {path.stat().st_size / 1e6:.1f} MB")


def normal_map(dem_m: np.ndarray, radius_m: float, exaggeration: float) -> Image.Image:
    """Mapa de normales tangente (este, norte, arriba) desde elevaciones en metros."""
    h, w = dem_m.shape
    lat = (0.5 - (np.arange(h) + 0.5) / h) * np.pi
    dx = 2 * np.pi * radius_m / w * np.maximum(np.cos(lat), 0.05)[:, None]
    dy = np.pi * radius_m / h
    east = (np.roll(dem_m, -1, 1) - np.roll(dem_m, 1, 1)) / (2 * dx)
    north = -np.gradient(dem_m, axis=0) / dy
    n = np.stack([-east * exaggeration, -north * exaggeration, np.ones_like(dem_m)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return Image.fromarray(((n * 0.5 + 0.5) * 255).round().astype(np.uint8))


def countries(raw: Path) -> list[dict]:
    return json.loads((raw / "countries.geojson").read_text())["features"]


def polygons(feature: dict) -> list:
    g = feature["geometry"]
    return [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]


def main(layer: str, raw: Path, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    if layer == "earth_day":
        img = Image.open(raw / "earth_day.jpg").convert("RGB")
        save(img.resize((W, H), Image.LANCZOS), out / "earth_day.webp")
    elif layer == "earth_night":
        # Solo luces: el fondo azul del original apenas tiene rojo, así que el rojo aísla las ciudades
        img = Image.open(raw / "earth_night.jpg").convert("RGB").resize((4096, 2048), Image.LANCZOS)
        rgb = np.asarray(img, dtype=np.float32)
        light = np.clip((rgb[..., 0] - 45) / 210, 0, 1) ** 0.75
        warm = np.stack([light, light * 0.80, light * 0.52], -1)
        save(Image.fromarray((warm * 255).astype(np.uint8)), out / "earth_night.webp")
    elif layer == "earth_rough":
        # Canal G = rugosidad (convenio PBR de Babylon): mar pulido, tierra mate
        img = Image.new("L", (4096, 2048), 95)
        draw = ImageDraw.Draw(img)
        for f in countries(raw):
            for poly in polygons(f):
                for i, ring in enumerate(poly):
                    pts = [((x + 180) / 360 * 4096, (90 - y) / 180 * 2048) for x, y, *_ in ring]
                    draw.polygon(pts, fill=235 if i == 0 else 95)
        zero = Image.new("L", img.size, 0)
        save(Image.merge("RGB", (zero, img, zero)), out / "earth_rough.webp", 90)
    elif layer == "clouds":
        # Nubosidad real: brillo de una pasada diaria VIIRS menos el de la superficie despejada
        size = (4096, 2048)
        sat = np.asarray(Image.open(raw / "viirs.jpg").convert("RGB").resize(size, Image.LANCZOS), dtype=np.float32)
        ground = Image.open(raw / "earth_day.jpg").convert("RGB").resize(size, Image.LANCZOS)
        base = np.asarray(ground.filter(ImageFilter.GaussianBlur(3)), dtype=np.float32)
        excess = (sat.min(-1) - 55 - 0.75 * base.min(-1)) / 150
        # Sin datos en la noche polar austral, y hielo confundible con nubes en el Ártico: se desvanecen
        lat = 90 - (np.arange(size[1]) + 0.5) / size[1] * 180
        fade = np.clip((lat + 61) / 12, 0, 1) * np.clip((84 - lat) / 12, 0, 1)
        cover = np.clip(excess, 0, 1) ** 0.9 * fade[:, None]
        save(Image.fromarray((cover * 255).astype(np.uint8)).convert("RGB"), out / "clouds.webp")
    elif layer == "moon_color":
        save(Image.open(raw / "moon_color.tif").convert("RGB").resize((W, H), Image.LANCZOS), out / "moon_color.webp")
    elif layer == "moon_normal":
        # ldem_16: km sobre un radio de 1737,4 km, float32, 16 px/grado
        dem = np.asarray(Image.open(raw / "moon_dem.tif"), dtype=np.float32) * 1000
        img = normal_map(dem, 1_737_400, 1.0).resize((4096, 2048), Image.LANCZOS)
        save(img, out / "moon_normal.webp", 92)
    elif layer == "stars":
        save(Image.open(raw / "stars.png").convert("RGB"), out / "stars.webp", 90)
    elif layer == "planets":
        for name in ("mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune"):
            save(Image.open(raw / f"{name}.jpg").convert("RGB"), out / f"{name}.webp")
        save(Image.open(raw / "saturn_ring.png").convert("RGBA"), out / "saturn_ring.webp")
    elif layer == "countries":
        data = [
            {
                "id": f["properties"]["ADM0_A3"],
                "name": f["properties"]["NAME_ES"] or f["properties"]["NAME"],
                "population": int(f["properties"]["POP_EST"] or 0),
                "polygons": [[[round(c, 3) for p in ring for c in p[:2]] for ring in poly] for poly in polygons(f)],
            }
            for f in countries(raw)
        ]
        path = out / "countries.json"
        path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
        print(f"countries.json: {len(data)} territorios {path.stat().st_size / 1e6:.1f} MB")
    else:
        raise SystemExit(f"capa desconocida: {layer}")


if __name__ == "__main__":
    main(sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3]))

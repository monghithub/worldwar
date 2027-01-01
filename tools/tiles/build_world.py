"""Genera los datos de reglas: países (packages/sim/data/countries.json) y malla de navegación (grid.json)."""
import json
import math
from collections import Counter, deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

RAW, OUT = Path("data/raw"), Path("packages/sim/data")
GW, GH, SS = 720, 360, 6  # malla de 0,5° y supermuestreo
SEA = 255
CAPITAL = {"ZAF": "Pretoria", "CIV": "Yamoussoukro", "BOL": "La Paz", "SDS": "Juba"}
ALIAS = {"SDS": "SSD", "SAH": "SAH", "PSX": "PSE", "KAS": "KAS"}
# Pasos marítimos que a 0,5° quedarían cerrados. Canales y puentes: también transitables por tierra.
STRAITS = {
    "suez": [(32.6, 31.6), (32.4, 30.5), (32.6, 29.7), (33.4, 28.4), (34.4, 27.0)],
    "panama": [(-80.0, 9.8), (-79.7, 9.1), (-79.4, 8.5)],
    "bosforo": [(25.6, 39.8), (26.6, 40.4), (28.0, 40.7), (29.1, 41.0), (29.3, 41.6)],
    "gibraltar": [(-7.0, 35.9), (-5.6, 35.9), (-4.0, 35.9)],
    "dover": [(-1.0, 50.3), (1.0, 50.7), (1.9, 51.3), (2.6, 52.0)],
    "malaca": [(97.0, 6.0), (100.3, 3.6), (102.5, 1.9), (103.8, 1.1), (105.2, 1.6)],
    "ormuz": [(54.0, 25.9), (56.4, 26.5), (57.2, 25.2)],
    "bab": [(41.5, 15.0), (43.2, 12.8), (44.5, 12.0)],
    "oresund": [(11.0, 57.8), (11.2, 56.2), (10.9, 55.3), (11.5, 54.5), (13.5, 54.8)],
}
BOTH = {"suez", "panama", "bosforo"}


# Natural Earth solo trae el nombre inglés de las ciudades
CAPITALS_ES = {
    'Abu Dhabi': 'Abu Dabi', 'Yerevan': 'Ereván', "Saint John's": 'Saint John', 'Vienna': 'Viena', 'Baku': 'Bakú', 'Bujumbura': 'Buyumbura',
    'Brussels': 'Bruselas', 'Cotonou': 'Cotonú', 'Ouagadougou': 'Uagadugú', 'Dhaka': 'Daca', 'Sofia': 'Sofía', 'Nassau': 'Nasáu',
    'Belmopan': 'Belmopán', 'Thimphu': 'Timbu', 'Bern': 'Berna', 'Beijing': 'Pekín', 'Yaoundé': 'Yaundé', 'Bogota': 'Bogotá',
    'Prague': 'Praga', 'Berlin': 'Berlín', 'Djibouti': 'Yibuti', 'København': 'Copenhague', 'Algiers': 'Argel', 'Cairo': 'El Cairo',
    'Tallinn': 'Tallin', 'Addis Ababa': 'Adís Abeba', 'Paris': 'París', 'London': 'Londres', 'Tbilisi': 'Tiflis', 'Accra': 'Acra',
    'Conakry': 'Conakri', 'Bissau': 'Bisáu', 'Athens': 'Atenas', 'Guatemala City': 'Ciudad de Guatemala', 'Port-au-Prince': 'Puerto Príncipe', 'Jakarta': 'Yakarta',
    'New Delhi': 'Nueva Delhi', 'Dublin': 'Dublín', 'Tehran': 'Teherán', 'Baghdad': 'Bagdad', 'Reykjavík': 'Reikiavik', 'Rome': 'Roma',
    'Amman': 'Amán', 'Tokyo': 'Tokio', 'Bishkek': 'Biskek', 'Phnom Penh': 'Nom Pen', 'Seoul': 'Seúl', 'Kuwait City': 'Ciudad de Kuwait',
    'Vientiane': 'Vientián', 'Tripoli': 'Trípoli', 'Vilnius': 'Vilna', 'Luxembourg': 'Luxemburgo', 'Macau': 'Macao', 'Monaco': 'Mónaco',
    'Chișinău': 'Chisináu', 'Mexico City': 'Ciudad de México', 'Valletta': 'La Valeta', 'Naypyidaw': 'Naipyidó', 'Ulaanbaatar': 'Ulán Bator', 'Nouakchott': 'Nuakchot',
    'Lilongwe': 'Lilongüe', 'Windhoek': 'Windhoek', 'Abuja': 'Abuya', 'Amsterdam': 'Ámsterdam', 'Kathmandu': 'Katmandú', 'Muscat': 'Mascate',
    'Panama City': 'Ciudad de Panamá', 'Warsaw': 'Varsovia', 'Pyongyang': 'Pionyang', 'Lisbon': 'Lisboa', 'Bucharest': 'Bucarest', 'Moscow': 'Moscú',
    'Riyadh': 'Riad', 'Khartoum': 'Jartum', 'Juba': 'Yuba', 'Singapore': 'Singapur', 'Mogadishu': 'Mogadiscio', 'Belgrade': 'Belgrado',
    'Ljubljana': 'Liubliana', 'Stockholm': 'Estocolmo', 'Mbabane': 'Mbabane', 'Damascus': 'Damasco', "N'Djamena": 'Yamena', 'Dushanbe': 'Dusambé',
    'Ashgabat': 'Asjabad', "Nuku'alofa": 'Nukualofa', 'Port-of-Spain': 'Puerto España', 'Tunis': 'Túnez', 'Taipei': 'Taipéi', 'Dar es Salaam': 'Dar es-Salam',
    'Kyiv': 'Kiev', 'Washington,  D.C.': 'Washington D. C.', 'Tashkent': 'Taskent', 'Vatican City': 'Ciudad del Vaticano', 'Hanoi': 'Hanói', 'Sanaa': 'Saná',
}

def rings(f):
    g = f["geometry"]
    return [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]


def ring_area(ring):
    s = 0.0
    for (x1, y1, *_), (x2, y2, *_) in zip(ring, ring[1:]):
        s += math.radians(x2 - x1) * (2 + math.sin(math.radians(y1)) + math.sin(math.radians(y2)))
    return abs(s * 6371**2 / 2)


def cell(lon, lat):
    return min(GH - 1, max(0, int((90 - lat) * 2))), int((lon + 180) * 2) % GW


def main():
    feats = json.loads((RAW / "countries.geojson").read_text())["features"]
    feats.sort(key=lambda f: f["properties"]["ADM0_A3"])
    cities = [f["properties"] for f in json.loads((RAW / "places.geojson").read_text())["features"]]
    ids = [f["properties"]["ADM0_A3"] for f in feats]
    assert len(ids) < SEA

    big = Image.new("L", (GW * SS, GH * SS), SEA)
    draw = ImageDraw.Draw(big)
    for i, f in enumerate(feats):
        for poly in rings(f):
            for k, ring in enumerate(poly):
                draw.polygon([((x + 180) * 2 * SS, (90 - y) * 2 * SS) for x, y, *_ in ring], fill=i if k == 0 else SEA)
    hi = np.asarray(big)

    pairs = set()
    for a, b in ((hi[:, :-1], hi[:, 1:]), (hi[:-1], hi[1:])):
        m = (a != b) & (a != SEA) & (b != SEA)
        pairs |= set(zip(a[m].tolist(), b[m].tolist()))
    near = {i: set() for i in range(len(ids))}
    for a, b in pairs:
        near[a].add(b)
        near[b].add(a)

    grid = np.full((GH, GW), SEA, np.uint8)
    blocks = hi.reshape(GH, SS, GW, SS).transpose(0, 2, 1, 3).reshape(GH, GW, SS * SS)
    for r in range(GH):
        for c in range(GW):
            b = blocks[r, c]
            land = b[b != SEA]
            if len(land) * 2 >= SS * SS:
                grid[r, c] = Counter(land.tolist()).most_common(1)[0][0]

    def capital(f):
        p = f["properties"]
        a3 = {p["ADM0_A3"], ALIAS.get(p["ADM0_A3"])}
        own = [c for c in cities if c["adm0_a3"] in a3 or (c["iso_a2"] == p["ISO_A2_EH"] and p["ISO_A2_EH"] != "-99")]
        want = CAPITAL.get(p["ADM0_A3"])
        best = max(own, key=lambda c: (c["name"] == want, c["adm0cap"] == 1, c["pop_max"]), default=None)
        if best:
            return {"name": CAPITALS_ES.get(best["name"], best["name"]), "lat": round(best["latitude"], 3), "lon": round(best["longitude"], 3)}
        return {"name": p["NAME_ES"], "lat": round(p["LABEL_Y"], 3), "lon": round(p["LABEL_X"], 3)}

    caps = [capital(f) for f in feats]
    for i, c in enumerate(caps):  # todo país existe en la malla, aunque sea un islote
        grid[cell(c["lon"], c["lat"])] = i

    both, straits = set(), {}
    for name, line in STRAITS.items():
        for (x1, y1), (x2, y2) in zip(line, line[1:]):
            n = int(max(abs(x2 - x1), abs(y2 - y1)) * 8) + 1
            prev = None
            for k in range(n + 1):
                r, c = cell(x1 + (x2 - x1) * k / n, y1 + (y2 - y1) * k / n)
                cells = [(r, c)] + ([(r, prev[1])] if prev and prev[0] != r and prev[1] != c else [])
                for rc in cells:  # sin saltos en diagonal
                    if grid[rc] == SEA:
                        continue
                    if name in BOTH or any(cell(q["lon"], q["lat"]) == rc for q in caps):
                        both.add(rc[0] * GW + rc[1])
                    else:
                        grid[rc] = SEA
                prev = (r, c)

    navigable = grid == SEA
    for k in both:
        navigable[k // GW, k % GW] = True
    ocean = np.zeros_like(navigable)
    q = deque([cell(-30, 30)])
    ocean[q[0]] = True
    while q:
        r, c = q.popleft()
        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (r + dr, (c + dc) % GW)
            if 0 <= n[0] < GH and navigable[n] and not ocean[n]:
                ocean[n] = True
                q.append(n)

    out = []
    for i, f in enumerate(feats):
        p, cap = f["properties"], caps[i]
        v0 = np.array([math.cos(math.radians(cap["lat"])) * math.cos(math.radians(cap["lon"])), math.cos(math.radians(cap["lat"])) * math.sin(math.radians(cap["lon"])), math.sin(math.radians(cap["lat"]))])
        best = None
        for r, c in zip(*np.where(grid == i)):
            for dr in (-1, 0, 1):
                for dc in (-1, 0, 1):
                    n = (r + dr, (c + dc) % GW)
                    if 0 <= n[0] < GH and ocean[n] and grid[n] == SEA:
                        la, lo = math.radians(90 - (n[0] + 0.5) / 2), math.radians((n[1] + 0.5) / 2 - 180)
                        d = -float(v0 @ np.array([math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la)]))
                        if best is None or d < best[0]:
                            best = (d, round(math.degrees(la), 2), round(math.degrees(lo), 2))
        iso = p["ISO_A2_EH"].lower()
        iso = {"SOL": "", "CYN": "", "KAS": ""}.get(p["ADM0_A3"], iso)
        out.append({
            "id": ids[i], "iso": iso, "name": p["NAME_ES"] or p["NAME"], "continent": p["CONTINENT"],
            "population": max(0, int(p["POP_EST"] or 0)), "gdp": max(0, int(p["GDP_MD"] or 0)),
            "area": round(sum(ring_area(poly[0]) for poly in rings(f))),
            "playable": p["TYPE"] in ("Sovereign country", "Country", "Sovereignty", "Disputed", "Indeterminate") and bool(iso) and int(p["POP_EST"] or 0) > 0,
            "capital": cap, "port": {"lat": best[1], "lon": best[2]} if best else None,
            "neighbors": sorted(ids[k] for k in near[i]),
        })
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "countries.json").write_text("[\n" + ",\n".join(json.dumps(o, ensure_ascii=False, separators=(",", ":")) for o in out) + "\n]\n")

    flat, rle = grid.flatten().tolist(), []
    for v in flat:
        if rle and rle[-2] == v:
            rle[-1] += 1
        else:
            rle += [v, 1]
    (OUT / "grid.json").write_text(json.dumps({"width": GW, "height": GH, "sea": SEA, "rle": rle, "both": sorted(both)}, separators=(",", ":")))
    byid = {o["id"]: o for o in out}
    print(len(out), "territorios;", sum(o["playable"] for o in out), "jugables;", sum(o["port"] is not None for o in out), "con puerto")
    print("sin puerto y jugables:", " ".join(o["id"] for o in out if o["playable"] and not o["port"]))
    for k in ("ESP", "USA", "SDS", "VAT", "SGP"):
        print({a: byid[k][a] for a in ("name", "area", "gdp", "capital", "port", "neighbors")})


if __name__ == "__main__":
    main()

"""Ajusta el termómetro de victoria (regresión logística) y mide su acierto con partidas que no ha visto.
Uso: python3 tools/ia/termometro_ajuste.py data/termometro/*.jsonl"""
import json, sys
import numpy as np

rows = [json.loads(l) for f in sys.argv[1:] for l in open(f)]
def features(r):
    # Antisimétricas salvo fuerza y ciencia, que del rival no se conocen
    h = min(1.0, r["hora"] / 100)
    share = np.log((r["produccion"] + 0.3) / (r["produccionRival"] + 0.3))
    lands = np.log((r["paises"] + 1) / (r["paisesRival"] + 1))
    return [share * (1 - h), share * h, lands * (1 - h), lands * h, np.log1p(r["fuerza"]) * h - 5.5 * h, np.log1p(r["ciencia"]) - 3]
X = np.array([features(r) for r in rows]); y = np.array([r["won"] for r in rows]); m = np.array([r["m"] for r in rows]); hour = np.array([r["hora"] for r in rows])
games = np.unique(m); rng = np.random.default_rng(7); rng.shuffle(games); held = np.isin(m, games[: len(games) // 4])
# Cada partida pesa lo mismo, dure lo que dure
weight = 1 / np.array([np.sum(m == k) for k in games])[np.argsort(games)][np.searchsorted(np.sort(games), m)]

def fit(X, y, w, l2=0.05):
    A = np.c_[X, np.ones(len(X))]; b = np.zeros(A.shape[1]); R = np.eye(A.shape[1]) * l2
    for _ in range(40):
        p = 1 / (1 + np.exp(-A @ b)); g = A.T @ (w * (p - y)) + R @ b; H = (A * (w * p * (1 - p))[:, None]).T @ A + R; b -= np.linalg.solve(H, g)
    return b
def predict(b, X): return 1 / (1 + np.exp(-(np.c_[X, np.ones(len(X))] @ b)))
b = fit(X[~held], y[~held], weight[~held]); p = predict(b, X[held]); t = y[held]; w = weight[held]; hh = hour[held]
brier = np.average((p - t) ** 2, weights=w)
print(f"{len(games)} partidas, {len(rows)} muestras; prueba con {held.sum()} muestras de {len(games)//4} partidas")
print(f"Brier {brier:.3f} (0,25 es lanzar una moneda) · acierto {np.average((p > .5) == t, weights=w):.0%}")
for a, z in ((0, 12), (12, 36), (36, 72), (72, 301)):
    k = (hh >= a) & (hh < z)
    if k.sum(): print(f"  horas {a}-{z}: acierto {np.mean((p[k] > .5) == t[k]):.0%}, n={k.sum()}")
for a in np.arange(0, 1, .2):
    k = (p >= a) & (p < a + .2)
    if k.sum(): print(f"  previsto {a:.0%}-{a+.2:.0%}: ocurre {t[k].mean():.0%}, n={k.sum()}")
print("WEIGHTS =", [round(float(v), 3) for v in b])

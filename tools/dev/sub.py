"""Cambios de texto seguros para ediciones en lote: todo o nada. Uso: from sub import apply; apply({fichero: [(antes, después), …]})"""
def apply(changes):
    out, bad = {}, []
    for path, pairs in changes.items():
        s = open(path).read()
        for a, b in pairs:
            if a not in s: bad.append((path, a[:110]))
            s = s.replace(a, b, 1)
        out[path] = s
    if bad: raise SystemExit('Sin cambios. No encontrado:\n' + '\n'.join(map(str, bad)))
    for path, s in out.items(): open(path, 'w').write(s)

#!/usr/bin/env python3
"""Zet in sw.js de VERSIE: een vingerafdruk (sha256) van alle kernbestanden en van sw.js zelf. Zet dezelfde VERSIE in de
pagina's achter hun scripts en stijlen ("js/laden.js?v=..."), zodat een pagina en haar scripts altijd uit één versie komen.

Verandert er één kernbestand, dan verandert sw.js, en installeert de browser de nieuwe versie (met een eigen, complete kast).
Gebruik:  python3 tools/sw_versie.py [map]     (standaard de map van de app; de publicatie draait het op dist/)
          python3 tools/sw_versie.py --controle [map]   (fout als de VERSIE niet klopt; voor de tests)
"""
import hashlib, os, re, sys

args = [a for a in sys.argv[1:] if not a.startswith("--")]
controle = "--controle" in sys.argv
map_ = args[0] if args else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
pad = os.path.join(map_, "sw.js")
sw = open(pad, encoding="utf-8").read()
m = re.search(r"const KERN = \[(.*?)\];", sw, re.S)
if not m:
    sys.exit("KERN niet gevonden in sw.js")
kern = re.findall(r"'([^']+)'", m.group(1))
# verwijzingen in de pagina's naar eigen scripts en stijlen (die tot de kern horen)
VERW = re.compile(r'((?:src|href)=")((?:js|css)/[^"?#]+\.(?:js|css)|spirix-basis\.css)(?:\?v=[0-9a-f]*)?"')
def met(tekst, v):
    return VERW.sub(lambda m: m.group(1) + m.group(2) + ("?v=" + v if v else "") + '"', tekst)

h = hashlib.sha256()
zonder = re.sub(r"const VERSIE = '[^']*';", "const VERSIE = '';", sw)
h.update(zonder.encode("utf-8"))
paginas = {}
for rel in kern:
    with open(os.path.join(map_, rel), "rb") as f:
        inhoud = f.read()
    if rel.endswith(".html"):
        paginas[rel] = inhoud.decode("utf-8")
        inhoud = met(paginas[rel], "").encode("utf-8")   # de versie zelf telt niet mee
    h.update(rel.encode() + b"\0" + inhoud + b"\0")
versie = h.hexdigest()[:16]
nieuw = re.sub(r"const VERSIE = '[^']*';", f"const VERSIE = '{versie}';", sw)
fout = [] if nieuw == sw else ["sw.js"]
fout += [rel for rel, t in paginas.items() if met(t, versie) != t]
if controle:
    if fout:
        sys.exit(f"VERSIE klopt niet in {', '.join(fout)} (moet {versie} zijn). Draai: python3 tools/sw_versie.py")
    print("sw.js VERSIE klopt:", versie)
else:
    open(pad, "w", encoding="utf-8").write(nieuw)
    for rel, t in paginas.items():
        if met(t, versie) != t:
            open(os.path.join(map_, rel), "w", encoding="utf-8").write(met(t, versie))
    print("sw.js VERSIE =", versie)

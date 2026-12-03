#!/usr/bin/env python3
"""Zet in sw.js de VERSIE: een vingerafdruk (sha256) van alle kernbestanden en van sw.js zelf.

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
h = hashlib.sha256()
zonder = re.sub(r"const VERSIE = '[^']*';", "const VERSIE = '';", sw)
h.update(zonder.encode("utf-8"))
for rel in kern:
    with open(os.path.join(map_, rel), "rb") as f:
        h.update(rel.encode() + b"\0" + f.read() + b"\0")
versie = h.hexdigest()[:16]
nieuw = re.sub(r"const VERSIE = '[^']*';", f"const VERSIE = '{versie}';", sw)
if controle:
    if nieuw != sw:
        sys.exit(f"sw.js: VERSIE klopt niet (moet {versie} zijn). Draai: python3 tools/sw_versie.py")
    print("sw.js VERSIE klopt:", versie)
else:
    open(pad, "w", encoding="utf-8").write(nieuw)
    print("sw.js VERSIE =", versie)

"""Second opinion on the PSD files with psd-tools (independent reader, Python).
Usage: python scripts/verifier-psd-tools.py dossier/  -> reads every .psd, checks layer kinds and text.
"""
import sys, pathlib
from psd_tools import PSDImage

bad = 0
files = sorted(pathlib.Path(sys.argv[1]).rglob('*.psd'))
for f in files:
    psd = PSDImage.open(f)
    kinds = {}
    for layer in psd.descendants():
        kinds[layer.kind] = kinds.get(layer.kind, 0) + 1
        if layer.kind == 'type' and not layer.text.strip():
            print(f'{f.name}: calque texte vide « {layer.name} »'); bad += 1
    if not kinds:
        print(f'{f.name}: aucun calque'); bad += 1
    print(f'{f.name}: {psd.width}x{psd.height}', ', '.join(f'{k} {v}' for k, v in sorted(kinds.items())))
if not files:
    print('aucun PSD trouvé'); bad += 1
sys.exit(1 if bad else 0)

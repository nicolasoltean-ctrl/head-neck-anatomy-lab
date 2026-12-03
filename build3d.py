#!/usr/bin/env python3
"""Build the 3D lab.

  python3 build3d.py [mesh_dir]      (default: ./meshes)

<mesh_dir> holds <id>.bin files and manifest.json produced by the Blender exporter (tools/export_meshes.py).
The export is kept in ./meshes (ignored by git, about 24 MB); re-export only to change which structures are included.
Outputs:
  lab3d.html           - artifact page (claude.ai adds the document skeleton); fetches packs/<system>.pack
  packs/<system>.pack  - concatenated meshes per system (published alongside the page)
  docs/index.html + docs/packs/  - standalone copy, published by GitHub Pages from the docs/ folder
"""
import hashlib
import json, sys, pathlib, re, difflib, shutil
here = pathlib.Path(__file__).parent
mesh_dir = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent / "meshes"
man = json.load(open(mesh_dir / "manifest.json"))["meshes"]

# ---------------- cards ----------------
CATS = [c for c in ["bone", "muscle", "fascia", "nerve", "lymph", "artery", "vein", "viscera", "cns"] if (here / "data" / f"{c}.json").exists()]
cards = []
for cat in CATS:
    for it in json.load(open(here / "data" / f"{cat}.json")):
        it["category"] = cat; cards.append(it)
card_by_id = {c["id"]: c for c in cards}

SYN = [(r"\bbucinator\b", "buccinator"), (r"\bmuscle\b", ""), (r"\bbone\b", ""), (r"\(.*?\)", ""), (r"\bcn [ivx]+ – ", ""),
       (r"scalenus anterior", "anterior scalene"), (r"scalenus medius", "middle scalene"), (r"scalenus posterior", "posterior scalene"),
       (r"\bcolli\b", "cervicis"), (r"crico-arytenoid", "cricoarytenoid"), (r"thyro-arytenoid", "thyroarytenoid"), (r"ary-epiglottic", "aryepiglottic"),
       (r"infra-orbital", "infraorbital"), (r"supra-orbital", "supraorbital"), (r"thyro-epiglottic", "thyroepiglottic"), (r"lymph nodes", "nodes"),
       (r"\bnodes?\b", "nodes"), (r"&", "and"), (r"[’']s?\b", ""), (r"[^a-z0-9 ]", " "), (r"\s+", " ")]
def norm(s):
    s = s.lower()
    for a, b in SYN: s = re.sub(a, b, s)
    return s.strip()
cn = {c["id"]: norm(c["name"]) for c in cards}
alias = {}
for c in cards:
    for part in [c["name"]] + re.split(r" – | / |,", c["name"]):
        alias.setdefault(norm(part), []).append(c["id"])

def find_card(substr, cat=None):
    s = substr.lower()
    hits = [c for c in cards if s in c["name"].lower() and (cat is None or c["category"] == cat)]
    return hits[0]["id"] if hits else None

# manual synonyms: Z-Anatomy label -> (card name substring, category)
MANUAL = {
    "Vertebra C3": ("Typical cervical vertebra", "bone"), "Vertebra C4": ("Typical cervical vertebra", "bone"), "Vertebra C5": ("Typical cervical vertebra", "bone"), "Vertebra C6": ("Typical cervical vertebra", "bone"),
    "Vertebra C7": ("Vertebra prominens", "bone"), "Superior labial artery": ("labial arteries", "artery"), "Inferior labial artery": ("labial arteries", "artery"),
    "Supra-orbital artery": ("Supraorbital and supratrochlear", "artery"), "Supratrochlear artery": ("Supraorbital and supratrochlear", "artery"),
    "Transverse sinus": ("Transverse and sigmoid", "vein"), "Superior ophthalmic vein": ("ophthalmic veins", "vein"), "Superior labial vein": ("Facial vein", "vein"), "Inferior labial veins": ("Facial vein", "vein"),
    "Ophthalmic nerve": ("Ophthalmic division", "nerve"), "Anterior division of mandibular nerve": ("Mandibular division", "nerve"), "Posterior division of mandibular nerve": ("Mandibular division", "nerve"),
    "Vestibular nerve": ("Vestibulocochlear", "nerve"), "Cochlear nerve": ("Vestibulocochlear", "nerve"),
    "Occipitalis muscle": ("Occipitofrontalis", "muscle"), "Frontalis muscle": ("Occipitofrontalis", "muscle"), "Epicranial aponeurosis": ("Occipitofrontalis", "muscle"),
    "Transverse arytenoid muscle": ("Transverse & oblique arytenoids", "muscle"), "Levator nasolabialis": ("alaeque nasi", "muscle"),
    "Obliquus inferior capitis muscle": ("Suboccipital", "muscle"), "Obliquus superior capitis muscle": ("Suboccipital", "muscle"), "Rectus posterior major capitis muscle": ("Suboccipital", "muscle"), "Rectus posterior minor capitis muscle": ("Suboccipital", "muscle"),
    "Rectus anterior capitis muscle": ("Rectus capitis anterior", "muscle"), "Rectus lateralis capitis muscle": ("Rectus capitis anterior", "muscle"),
    "Paratracheal cervical nodes": ("Paratracheal", "lymph"), "Intraglandular parotid nodes": ("Deep parotid", "lymph"), "Superficial parotid nodes": ("Preauricular", "lymph"),
    "Infra-auricular nodes": ("Preauricular", "lymph"), "Lateral superior jugular node": ("Level II", "lymph"), "Anterior inferior jugular nodes": ("Level IV", "lymph"), "Bucinator node": ("Facial nodes", "lymph"), "Nasolabial node": ("Facial nodes", "lymph"), "Pre-auricular nodes": ("preauricular", "lymph"),
        "Lateral thyrohyoid ligament": ("Thyrohyoid membrane", "bone"), "Median thyrohyoid ligament": ("Thyrohyoid membrane", "bone"), "Median cricothyroid ligament": ("cricothyroid ligament", "bone"), "Corniculate cartilage": ("Corniculate", "bone"),
    "Nasal septal cartilage": ("Nasal cartilages", "bone"), "Lateral process of nasal septal cartilage": ("Nasal cartilages", "bone"), "Major alar cartilage": ("Nasal cartilages", "bone"), "Pterygospinous ligament": ("Pterygoid process", "bone"), "Cochlea": ("Bony labyrinth", "bone"), "Vestibule": ("Bony labyrinth", "bone"), "Tympanic membrane": ("Tympanic membrane", "bone"), "Quadrangular membrane": ("Epiglottis", "bone"),
    "Lateral temporomandibular ligament": ("Temporomandibular joint", "bone"), "Sphenomandibular ligament": ("Temporomandibular joint", "bone"), "Stylomandibular ligament": ("Temporomandibular joint", "bone"), "Stylohyoid ligament": ("Styloid process", "bone"),
    "Anterior deep temporal artery": ("Deep temporal, masseteric", "artery"), "Posterior deep temporal artery": ("Deep temporal, masseteric", "artery"), "Buccal artery": ("Deep temporal, masseteric", "artery"), "Descending palatine artery": ("Descending (greater) palatine", "artery"), "Artery of pterygoid canal": ("Artery of the pterygoid canal", "artery"),
    "Mental branch of inferior alveolar artery": ("Mental and mylohyoid", "artery"), "Mylohyoid branch of inferior alveolar artery": ("Mental and mylohyoid", "artery"),
    "Long posterior ciliary arteries": ("ciliary arteries", "artery"), "Short posterior ciliary arteries": ("ciliary arteries", "artery"), "Septal branches of posterior ethmoidal artery": ("Posterior ethmoidal", "artery"),
    "Middle cerebral artery (M1-segment)": ("Middle cerebral artery", "artery"), "Anterior spinal artery": ("spinal arteries", "artery"),
    "Callosomarginal artery": ("Anterior cerebral artery", "artery"), "Frontal branches of callosomarginal artery": ("Anterior cerebral artery", "artery"), "Pericallosal artery": ("Anterior cerebral artery", "artery"), "Orbitofrontal branches of anterior cerebral artery": ("Anterior cerebral artery", "artery"),
    "Artery of central sulcus": ("Middle cerebral artery", "artery"), "Artery of precentral sulcus": ("Middle cerebral artery", "artery"), "Branch to angular gyrus": ("Middle cerebral artery", "artery"), "Distal lateral striate branches": ("Middle cerebral artery", "artery"), "Proximal lateral striate branches": ("Middle cerebral artery", "artery"), "Insular branches of middle cerebral artery (M2)": ("Middle cerebral artery", "artery"), "Insular branches of middle cerebral artery (M2-segment)": ("Middle cerebral artery", "artery"), "Lateral frontobasal artery": ("Middle cerebral artery", "artery"), "Middle cerebral artery (M3 segment)": ("Middle cerebral artery", "artery"), "Middle cerebral artery (M3-segment)": ("Middle cerebral artery", "artery"), "Parietal branches of middle cerebral artery": ("Middle cerebral artery", "artery"), "Postcentral arterial branch": ("Middle cerebral artery", "artery"), "Posterior parietal artery": ("Middle cerebral artery", "artery"), "Prefrontal artery": ("Middle cerebral artery", "artery"), "Temporal branches of middle cerebral artery": ("Middle cerebral artery", "artery"), "Temporo-occipital branch": ("Middle cerebral artery", "artery"),
    "Lateral occipital artery": ("Posterior cerebral artery", "artery"), "Medial occipital artery": ("Posterior cerebral artery", "artery"), "Parieto-occipital artery": ("Posterior cerebral artery", "artery"),
    "Aortic arch": ("Brachiocephalic trunk", "artery"), "Deep cervical artery": ("Deep cervical and supreme", "artery"),
    "Anterior temporal branch": ("Superficial temporal artery", "artery"), "Posterior temporal branch": ("Superficial temporal artery", "artery"),
    "Anterior intercavernous sinus": ("intercavernous sinuses", "vein"), "Posterior intercavernous sinus": ("intercavernous sinuses", "vein"),
}

# explicit Z-Anatomy label -> card id map from the Netter divisions audit (data/label_map.json); it wins over name matching.
LABEL_MAP = json.load(open(here / "data" / "label_map.json")) if (here / "data" / "label_map.json").exists() else {}
# part mesh -> whole-structure card it used to sit on (data/label_parents.json), so the whole stays selectable as the sum of its parts
LABEL_PARENTS = json.load(open(here / "data" / "label_parents.json")) if (here / "data" / "label_parents.json").exists() else {}
parents = {(sysname, label): cid for sysname, d in LABEL_PARENTS.items() for label, cid in d.items()}
def match_label(label, system):
    mapped = LABEL_MAP.get(system, {}).get(label)
    return mapped if mapped and mapped in card_by_id else match_label_auto(label, system)
def match_label_auto(label, system):
    if label in MANUAL:
        cid = find_card(MANUAL[label][0], MANUAL[label][1])
        if cid: return cid
    nl = norm(label)
    cands = [c["id"] for c in cards if c["category"] == system]
    if nl in alias:
        same = [cid for cid in alias[nl] if card_by_id[cid]["category"] == system]
        return (same or alias[nl])[0]
    if cands:
        best = difflib.get_close_matches(nl, [cn[c] for c in cands], n=1, cutoff=0.86)
        if best: return next(c for c in cands if cn[c] == best[0])
        for cid in sorted(cands, key=lambda c: -len(cn[c])):
            if len(cn[cid]) >= 6 and (cn[cid] in nl or nl in cn[cid]): return cid
    return None

# ---------------- pack ----------------
packs_dir = here / "packs"; packs_dir.mkdir(exist_ok=True)
for old in packs_dir.glob("*.pack"): old.unlink()
systems = ["skin", "muscle", "fascia", "bone", "artery", "vein", "nerve", "lymph", "viscera", "cns"]
manifest = {"packs": {}, "center": None, "radius": None, "extent": None}
matched = 0; labels_seen = {}
for sysname in systems:
    items = [m for m in man if m["system"] == sysname]
    if not items: continue
    out = bytearray(); recs = []
    for m in sorted(items, key=lambda x: x["label"]):
        data = (mesh_dir / f"{m['id']}.bin").read_bytes()
        while len(out) % 4: out += b"\0"
        off = len(out); out += data
        card = labels_seen.get((sysname, m["label"]))
        if card is None and (sysname, m["label"]) not in labels_seen:
            card = match_label(m["label"], sysname); labels_seen[(sysname, m["label"])] = card
            if card: matched += 1
        group = card_by_id[card]["group"] if card else ""
        recs.append({"id": m["id"], "label": m["label"], "side": m["side"], "tier": m["tier"], "off": off, "len": len(data), "tris": m["tris"], "card": card, "group": group, "bbox": m["bbox"], **({"auth": 1} if m.get("authored") == "drawn" else {}), **{k: m[k] for k in ("mat", "on") if m.get(k)}, **({"parent": parents[(sysname, m["label"])]} if (sysname, m["label"]) in parents else {})})
    (packs_dir / f"{sysname}.pack").write_bytes(out)
    manifest["packs"][sysname] = {"file": f"packs/{sysname}.pack", "bytes": len(out), "v": hashlib.sha1(out).hexdigest()[:10], "meshes": recs} # v: so a browser never reads a new index against an old cached pack
    print(f"{sysname}: {len(recs)} meshes, {len(out)//1024} KB")
# model frame from skin + bone
boxes = [m["bbox"] for m in man if m["system"] in ("skin", "bone")]
mn = [min(b[i] for b in boxes) for i in range(3)]; mx = [max(b[i + 3] for b in boxes) for i in range(3)]
center = [(mn[i] + mx[i]) / 2 for i in range(3)]; ext = [(mx[i] - mn[i]) / 2 for i in range(3)]
manifest["center"] = [round(c, 4) for c in center]; manifest["extent"] = [round(e, 4) for e in ext]; manifest["radius"] = round(max(ext), 4)
print("labels", len(labels_seen), "with cards", matched, "center", manifest["center"], "radius", manifest["radius"])

# strip bbox from the embedded manifest to keep the page small (kept in packs manifest file)
slim = json.loads(json.dumps(manifest))
for p in slim["packs"].values():
    for r in p["meshes"]: r.pop("bbox", None)
(packs_dir / "manifest.json").write_text(json.dumps(manifest))
# base64 text copies for the artifact host (which serves text but not raw binary)
import base64
b64_dir = here / "packs_b64"; b64_dir.mkdir(exist_ok=True)
for old in b64_dir.glob("*.txt"): old.unlink()
art = json.loads(json.dumps(slim))
for sysname, p in art["packs"].items():
    (b64_dir / f"{sysname}.txt").write_bytes(base64.b64encode((packs_dir / f"{sysname}.pack").read_bytes()))
    p["file"] = f"packs/{sysname}.txt"; p["b64"] = True

# ---------------- splice ----------------
items = []
for cat in CATS:
    for it in json.load(open(here / "data" / f"{cat}.json")):
        it["category"] = cat; items.append(it)
tpl = (here / "template3d.html").read_text()
assert tpl.count("/*__PREOP__*/") == 1
tpl = tpl.replace("/*__PREOP__*/", (here / "preop.js").read_text() + "\n" + (here / "orkit.js").read_text())
# training content: surgical walkthroughs (data/procedures/*.json, in PROC_ORDER) and the scope route (data/scope.json)
PROC_ORDER = ["thyroidectomy", "open-tracheostomy", "thyroid-lobectomy", "superficial-parotidectomy", "submandibular-gland-excision", "selective-neck-dissection", "tonsillectomy"]
pdir = here / "data" / "procedures"; procs = []
if pdir.exists():
    found = {f.stem: json.load(open(f)) for f in sorted(pdir.glob("*.json"))}
    procs = [found[k] for k in PROC_ORDER if k in found] + [v for k, v in sorted(found.items()) if k not in PROC_ORDER]
    for pr in procs: pr.pop("notes", None)
scope_data = json.load(open(here / "data" / "scope.json")) if (here / "data" / "scope.json").exists() else {}
scope_data.pop("_about", None)
assert tpl.count("/*__PROCS__*/[]") == 1 and tpl.count("/*__SCOPE__*/{}") == 1
instr = json.load(open(here / "data" / "instruments.json")) if (here / "data" / "instruments.json").exists() else []
assert tpl.count("/*__INSTR__*/[]") == 1
tpl = tpl.replace("/*__INSTR__*/[]", json.dumps(instr, ensure_ascii=False, separators=(",", ":")))
tpl = tpl.replace("/*__PROCS__*/[]", json.dumps(procs, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")).replace("/*__SCOPE__*/{}", json.dumps(scope_data, separators=(",", ":")))
print("procedures", [pr["id"] for pr in procs], "| scope path points", len(scope_data.get("path", [])))
assert tpl.count("/*__DATA__*/[]") == 1 and tpl.count("/*__MANIFEST__*/{}") == 1
j = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
out_art = tpl.replace("/*__DATA__*/[]", j(items)).replace("/*__MANIFEST__*/{}", j(art))
(here / "lab3d.html").write_text(out_art)
print("artifact ->", here / "lab3d.html", f"{len(out_art)//1024} KB")
out = tpl.replace("/*__DATA__*/[]", j(items)).replace("/*__MANIFEST__*/{}", j(slim))

# standalone
split = out.index('<div class="intro')  # first body element (its class list varies)
head_part = out[:split].replace('<meta name="claude:viewport-fit-sides" content="cover">\n', "")
body_part = out[split:]
favicon = ("data:image/svg+xml," + "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='12' fill='%231f6f8b'/%3E%3Cpath d='M20 50 C14 40 16 24 30 18 C42 13 52 22 50 34 C49 42 44 44 42 48 L36 50 L34 46 L28 46 L26 52 Z' fill='%23f5f0e6'/%3E%3Ccircle cx='27' cy='29' r='3' fill='%231f6f8b'/%3E%3C/svg%3E")
standalone = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="Rotatable 3D head and neck anatomy: peel from skin to brain, click any bone, muscle, nerve, vessel or lymph node to identify it, read its function and a Step 2 CK pearl, or quiz yourself.">
<meta name="color-scheme" content="light dark">
<meta property="og:title" content="Head and Neck Simulator">
<meta property="og:type" content="website">
<link rel="icon" href="{favicon}">
<style>
:root {{ color-scheme: light; padding-top: env(safe-area-inset-top, 0px); padding-bottom: env(safe-area-inset-bottom, 0px); }}
body {{ margin: 0; font: 14px system-ui, sans-serif; }}
img {{ max-width: 100%; }}
[hidden] {{ display: none !important; }}
</style>
{head_part}</head>
<body>
{body_part}</body>
</html>
"""
site = here / "docs"; site.mkdir(parents=True, exist_ok=True)
(site / "index.html").write_text(standalone)
(site / "robots.txt").write_text("User-agent: *\nAllow: /\n")
(site / "404.html").write_text('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not found</title><style>body{font:16px system-ui;padding:40px;max-width:40ch}</style></head><body><h1>Page not found</h1><p>The 3D lab lives at <a href="/">the home page</a>.</p></body></html>\n')
# update pack files in place and only when they changed: deleting and recreating the folder makes OneDrive rename it to "packs 2"
(site / "packs").mkdir(exist_ok=True)
for f in sorted(packs_dir.iterdir()):
    dst = site / "packs" / f.name
    data = f.read_bytes()
    if not dst.exists() or dst.read_bytes() != data: dst.write_bytes(data)
print("standalone ->", site / "index.html")

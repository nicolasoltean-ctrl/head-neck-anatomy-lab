# Mesh pipeline (Z-Anatomy → packs)

1. Download `Z-Anatomy.zip` from https://github.com/Z-Anatomy/Models-of-human-anatomy (CC BY-SA 4.0) and unzip `Z-Anatomy/Startup.blend`.
2. Install Blender (`brew install --cask blender`).
3. Inspect:  `blender -b Startup.blend --python inspect_blend.py -- objects.json` and `... --python inspect_curves.py -- curves.json`
4. Select head & neck objects and assign systems/tiers: `python3 select.py <dir containing zanatomy_objects.json and zanatomy_curves.json>` → `selection.json`
5. Export: `blender -b Startup.blend --python export_meshes.py -- selection.json <mesh_dir> 12000` → `<mesh_dir>/*.bin` + `manifest.json`
6. Build the page: `python3 ../build3d.py` (reads `../meshes` by default) → `lab3d.html`, `packs/`, `packs_b64/`, `docs/` (the hosted site root)

## Branches hidden inside fused curves

Many Z-Anatomy nerves and vessels are one curve object holding several splines (the trunk plus its branches), so a
plain export fuses them under the parent's name. To separate them:

1. `blender -b Startup.blend --python export_splines.py -- selection.json <outdir>` writes every spline of every
   multi-spline curve as its own mesh plus `splines.json` (centrelines). Copy the output into `meshes/splines/`.
2. Name the splines in `data/branches.json` (whole splines, or a stretch of one between two length fractions).
3. `python3 tools/split_branches.py` replaces the fused meshes in `meshes/manifest.json` with the named pieces.
   It is re-runnable; unnamed pieces keep the parent's label.
4. Map new labels to cards in `data/label_map.json` and to their whole structure in `data/label_parents.json`, then
   run `build3d.py`.

## Training content (Surgery and Scope modes)

- `data/procedures/<id>.json`: one surgical walkthrough each. A step has `view` (`from`, `systems`, `peel`), `focus` (highlighted
  blue), `risk` (amber; a model label or `card:<id>` for a structure with no geometry), cumulative `hide`, per-step `ghost`,
  `landmarks`, `pearl` and an optional `check` (click-to-identify). Labels must match the model exactly; `build3d.py` embeds the
  files in `PROC_ORDER`. Each file's `notes` field records what the model lacks and what the author was unsure of; it is not shipped.
- `data/scope.json`: the nasopharyngoscopy route (`path`, 1 mm spacing), region texts and landmark `anchors`. Regenerate the path
  with `tools/scope_path.py` (needs numpy; Blender's bundled Python has it), which centres a hand-set waypoint route between the
  airway walls. `palate_offset` moves the soft palate and uvula in Scope mode only, to open the velopharyngeal port.
  The last points of the path, from above the laryngeal inlet down into the vestibule, were appended by hand as a straight
  midline run (the script stops above the inlet), so re-append them after regenerating. The route is stored for the left passage
  and mirrored at run time for the right. Z-Anatomy has no mucosal folds in the larynx: Scope mode draws the aryepiglottic,
  vestibular and vocal folds itself (`larynxBuild` and the `LX` table in template3d.html, in millimetres, fitted to the model's
  cartilages) and hides the bare muscles named in `hide_labels`. Examination results are kept in the browser (`hnal3d:scopeExam`).

## Simulation cases (Surgery mode)

A procedure file with `"sim": true` is played task by task with the instrument tray (`data/instruments.json`; icons are
`TOOL_ICON` in template3d.html). Each step has `tasks`; a task has `do` (the goal, never naming the instrument), then either
`tool` (accepted instrument ids, or null for find-only) with an optional `target` (labels to click) or a `choice` list, plus
`ok`, `bad` (feedback per wrong instrument), `also` (an instrument that does this and skips following tasks), and `hide` /
`ghost` effects that persist. `"Label*"` means both sides; a plain label means the operated `side`. Every target must be
clickable in its step's view: check with a scripted playthrough in the preview. `source` is shown as the attribution line.
Cases are adapted, in our own words, from the Open Access Atlas of Otolaryngology, Head & Neck Operative Surgery
(CC BY-NC 3.0: attribution required, non-commercial use only).

## Authored structures and tissue (2026-11, rebuilt 2026-12)

`tools/author_structures.py` (any Python with numpy, e.g. Blender's; run from the project root after `split_branches.py` and before
`build3d.py`; pass `--extra DIR` with oesophagus.bin and thymus-lobe-l/r.bin exported by `export_meshes.py` from objects
"Oesophagus", "Left lobe of thymus", "Right lobe of thymus") adds what thyroid surgery needs and Z-Anatomy lacks or gets wrong:

- a full-sized thyroid (lobes, isthmus, pyramidal lobe, tubercles of Zuckerkandl, ligaments of Berry) and four parathyroids, lofted
  around the model's airway (`tools/thyroid_field.py`; the source gland was a thin shell with no room around it);
- room for it: strap muscles carried forward, carotid sheath contents sideways, scalenus anterior and some nodes moved with them;
- thyroid arteries and veins, the venous plexus, anterior jugular veins and arch, brachiocephalic veins and SVC, laryngeal nerves,
  ansa cervicalis, phrenic nerve, prelaryngeal node;
- the fascial planes as sheets, in their own "fascia" system (cards in `data/fascia.json`; colours in `FASCIA_LOOK`).

Re-runnable: untouched copies of reshaped meshes stay in `meshes/pristine/` (do not delete them). Drawn pieces carry
`"authored": "drawn"` (the card says "Schematic"). Courses and relations follow Netter 7e plates 33-34 and 87-89 and the atlas
chapter; millimetres are not measurements, so check new routes from the front, back and side.

Mesh records may carry `mat` (`thyroid`, `parathyroid`, `ligament`, `fascia`: the special materials, `TISSUE` in template3d.html)
and `on` (the id of the structure it is stuck to: it follows only that parent when pulled or posed, and is hidden with it).
`build3d.py` adds a content hash (`v`) per pack to the manifest, and the viewer asks for `pack?v=hash`, so a cached old pack is
never read against a new manifest.

Tissue is always soft (Explore and Surgery): dragging a muscle, vessel, nerve or organ pulls it, in proportion to its length, and it
springs back on release; drag empty space, bone or skin, or hold Alt/Option, to orbit. Muscles, vessels and nerves stay held at their
ends (`tRec` pins), vessels, nerves, nodes and small glands touching a pulled piece follow it over 5 mm, the gland's parts carry
each other, bone/cartilage/skin/brain are rigid. What lies on a lobe (`on`) turns rigidly with it at full weight, and a node or small gland is carried whole by the point it sits on, so a rolled lobe does not crumple its riders (`lin` on the record holds the turn). The venous plexus on the gland is six smooth tributaries per lobe, each drawn to the thyroid vein it drains to, with no random twigs. A fascial plane is never carried along in pieces: only a muscle's own
fascia goes with it, as one sheet (`WRAPS`); every other plane stays whole where it lies until a step poses or hides it. Procedure tasks can carry `"pose": [{"label", "v": [lateral,
up, anterior] mm}]`; finished tasks move those structures (the latest pose per label wins). A step may carry its own `pose`,
applied as it opens. A task's `free` lists `on` pieces dissected off their parent, which then stay put while it is moved further
(the parathyroids left behind on their supply). `on: "airway"` is not a mesh: it holds a piece on the larynx or trachea while the
gland is moved (the nodes in front of the airway, the external laryngeal nerve). A task's `mark` lists structures it uncovers:
once the task is done they are drawn orange for the rest of that step, and the first one is named on screen (`placeMarkTag`).

## Instrument physics (simulation cases)

In a `sim` case the instruments act on the tissue (template3d.html, `phys*`). Haemostat and ligature place marks at the clicked
point along the structure's long axis (two each side of it); bipolar seals; a task flagged `"divide": true` (or an `also` harmonic)
really divides the structure there with a scalpel, scissors or harmonic scalpel: the mesh is split in two with closed ends that
recoil apart, vessels without a clamp, tie or seal within 9 mm bleed (blood pool, mL counter, a forced "control the bleeding" task),
heat within 3 mm of a laryngeal nerve or a grip on one records a nerve injury, and a task with `"retract": {"min": mm}` is done by
dragging the structure aside with a retractor or finger (a plain click applies the scripted `pose`). Every act is logged in the
structure's resting frame (`surg.acts`), so Back and Next rebuild the same field by replay. Blood lost and injuries are kept for the
case result.

The Surgery menu shows only procedures without `"hidden": true`. Since 2026-12-02 only the thyroidectomy is shown (the focus for
now); the other six are parked with that flag. With one open procedure the menu is its step list (click a step to start there).

## Theatre and the positioning intro (preop.js, orkit.js)

`preop.js` and `orkit.js` (both inlined by build3d.py at `/*__PREOP__*/`) open a simulation case full-window, play a step's
`"intro"`, and then show the operation on the same draped patient on the table.
`"intro"`: `{"beats": [{"anim", "text"}], "done", "begin"}`. Animations are named in `PRE_ANIM` (intubate, bolster, ring, tilt,
drape, noabx); each sets a state object from its progress u, so any moment can be shown (`preop.i`, `preop.u`, `preopRender()` -
use that to test in the preview, whose hidden pane throttles frames). The patient is the atlas skin sculpted smooth plus a
procedural trunk and limbs; neck extension, head turn, bolster lift and breathing are vertex-shader deformations shared by every
patient material. `orkit.js` holds the equipment (table, bolster, head ring, nerve-monitoring tube, mask and circuit,
monitoring, positioning aids, lights, retractors, carts). Its header comment says which dimensions come from the sources and
which are assumed; the sourcing report is kept locally in `reports/` (not in the repository). Nothing is faculty-reviewed.

Operating view (after the intro): the preop scene is drawn first through a camera matched to the atlas camera, then the atlas
over it with the same depth buffer. Atlas meshes are re-posed on the CPU to the same neck extension (`theatreAnatomy`, which
puts the smoothed skin normals back on leaving). The wound is cut in the skin shader (`woundShape`); a closed bowl under it
(`woundBowl`) stops views passing through the patient, and the drape is stuck to the skin round its window (`WIN`).

Case fields used only in theatre:
- procedure `where`: `{label: {sup, deep, med, lat, ceph, caud, note}}`, the relations of a structure in the undisturbed neck (superficial/in front, deep/behind, medial, lateral, above, below). Shown under the task box for the structure a task just dealt with (`whereHtml`; a task may name another label with `where`), and for the step's `focus` structures in the step notes.
- a `where` entry may carry `place: {solid, plain, ghost, span, note}`: a button on its card opens a small side view (`placeShow`) of the structure and those neighbours at rest, before any pose, with a colour key. The superior parathyroid is authored 2.6 mm behind the lobe surface so that it lies behind the nerve's plane there.
- View and motion: `orbit` is the view asked for and `cam` the view drawn; `camStep` eases one to the other every frame (`updateCamera(true)` jumps, `'hand'` follows a drag closely). A plain drag always turns the specimen; tissue is pulled only by an instrument in a `retract` task or with Alt/Option held. `tBinds` results are kept (they depend only on rest shapes), `surgWarm` computes them for a step's posed pieces while it is read, and `tAnimate` warms before its clock starts, so a manoeuvre does not stall.
- task `field`: `{mark, cut, open 0..1, shut, retractor, rblade, dressing}`, cumulative.
- step `window`: `[dx, dy]` metres, where this step's retractors have drawn the opening.
- step `view.theatre`: `{angle: [theta, phi], dist, target}` overriding the step's framing.
- task `pose` may also carry `roll` (degrees) and `pivot` (mm).

When changing a window or a view, check targets by screen pixels as well as by playthrough: `visibleThroughSkin` is lenient, so
a target can be clickable while hidden under the skin. Highlight the target (`sel`), call `renderOperating()`, and compare
`gl.readPixels` with an unhighlighted frame.

"""Prépare assets/skin.js à partir du skin exporté de Roblox Studio.

Usage : blender -b --python tools/build_skin.py -- "C:/chemin/SkinRobloxZari.obj"

- range chaque morceau du skin dans un os (R15) ;
- réunit toutes les textures dans une seule image (luminosité des parties néon dans le canal alpha) ;
- modélise les objets qui tombent autour : cube, logos Blender et Lua, morceaux de code ;
- échantillonne les points de la constellation (skin et Suzanne).
"""
import bpy, sys, os, math, json, base64, random
import numpy as np
from mathutils import Vector, Matrix

SRC = sys.argv[sys.argv.index('--') + 1]
DIR = os.path.dirname(SRC)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCALE, CENTER = .78, Vector((-10.17, 7.55, -9.805))
random.seed(4); rng = np.random.default_rng(4)

# 0 racine/bassin, 1 torse, 2 tête, 3-5 bras droit, 6-8 bras gauche, 9 jambe droite (Korblox), 10-12 jambe gauche
BONE = {'Zaridv3': 0, 'Zaridv5': 1, 'Zaridv8': 3, 'Zaridv10': 4, 'Zaridv12': 5, 'Zaridv9': 6, 'Zaridv11': 7, 'Zaridv13': 8,
        'Zaridv1': 9, 'Zaridv4': 10, 'Zaridv6': 11, 'Zaridv7': 12, **{f'Handle{i}': 2 for i in range(1, 7)}}
SKIP = {'Zaridv2'}  # visage vide (headless)

# ---------- Atlas 2048 : case (x, y, taille) en pixels, origine en bas à gauche ----------
A = 2048
CELLS = {'Handle2': (0, 0, 1024, 1024), 'Handle6': (1024, 0, 1024, 1024), 'Handle1': (0, 1024, 512, 512), 'Handle3': (512, 1024, 512, 512),
         'Handle4': (0, 1536, 512, 512), 'Handle5': (512, 1536, 176, 176), 'Zaridv1': (1024, 1024, 916, 568)}
KD = {'Zaridv1': (0, .7, .93)}
atlas = np.zeros((A, A, 4)); atlas[..., 3] = .5

def load(name, w, h):
    im = bpy.data.images.load(os.path.join(DIR, name)); im.scale(w, h) if tuple(im.size) != (w, h) else None
    return np.array(im.pixels[:], dtype=np.float64).reshape(h, w, 4)

for name, (x, y, w, h) in CELLS.items():
    d = load(f'{name}_diff.png', w, h); kd = np.array(KD.get(name, (.64, .64, .65)))
    rgb = d[..., :3] * d[..., 3:] + kd * (1 - d[..., 3:]); glow = np.zeros((h, w))
    e = os.path.join(DIR, f'{name}_emap.png')
    if os.path.exists(e) and name in ('Handle1', 'Handle6'):
        em = load(f'{name}_emap.png', w, h)[..., :3]; glow = em.max(-1); rgb = np.maximum(rgb, em)
    atlas[y:y + h, x:x + w, :3] = rgb; atlas[y:y + h, x:x + w, 3] = .5 + .5 * glow

SW = {'white': (.97, .98, 1), 'orange': (.62, .78, 1), 'blue': (.08, .26, 1), 'lua': (.2, .42, 1), 'code': (.8, .9, 1), 'grey': (.56, .58, .62), 'edge': (.42, .68, 1)}
swatch = {}
for i, (k, c) in enumerate(SW.items()):
    x, y = 1100 + i * 64, 1800; atlas[y:y + 64, x:x + 64, :3] = c; atlas[y:y + 64, x:x + 64, 3] = 1 if k == 'edge' else .5; swatch[k] = ((x + 32) / A, (y + 32) / A)

verts, index, tris, seen = [], [], [], {}
def put(p, n, uv, bone):
    k = (*[round(v * 2500) for v in p], *[max(-127, min(127, round(v * 127))) for v in n], *[max(0, min(65535, round(v * 65535))) for v in uv], bone)
    if k not in seen: seen[k] = len(verts); verts.append(k)
    return seen[k]

# ---------- Skin ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
V, T, N, cur = [], [], [], None
for l in open(SRC, errors='replace'):
    p = l.split()
    if not p: continue
    if p[0] == 'v':
        q = (Vector(map(float, p[1:4])) - CENTER) * SCALE; V.append(Vector((-q.x, q.y, -q.z)))   # face vers +z
    elif p[0] == 'vt': T.append((float(p[1]), float(p[2])))
    elif p[0] == 'vn': N.append(Vector((-float(p[1]), float(p[2]), -float(p[3]))))
    elif p[0] == 'g': cur = p[1]
    elif p[0] == 'f' and cur not in SKIP:
        cx, cy, cw, ch = CELLS[cur if cur in CELLS else 'Zaridv1']; b = BONE[cur]
        c = [[int(i) - 1 if i else None for i in q.split('/')] for q in p[1:]]
        for j in range(1, len(c) - 1):
            tri = []
            for a in (c[0], c[j], c[j + 1]):
                u, v = T[a[1]]; u = min(max(u, .003), .997); v = min(max(v, .003), .997)
                tri.append((V[a[0]], N[a[2]], ((cx + u * cw) / A, (cy + v * ch) / A)))
            tris.append((tri, b)); index += [put(*t, b) for t in tri]
ranges = {'skin': [0, len(index)]}

# ---------- Objets autour ----------
def add_mesh(me, color, offset=(0, 0, 0), scale=1):
    me.calc_loop_triangles(); o = Vector(offset)
    for t in me.loop_triangles:
        for li, vi in zip(t.loops, t.vertices):
            n = me.corner_normals[li].vector
            index.append(put((me.vertices[vi].co + o) * scale, n, swatch[color], 0))

def extrude(loops, depth, z, color, bevel=.06):
    """Contours 2D (le premier plein, les suivants en trous) -> volume avec bords adoucis."""
    cu = bpy.data.curves.new('c', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.extrude = depth; cu.bevel_depth = bevel; cu.bevel_resolution = 3
    for lp in loops:
        s = cu.splines.new('POLY'); s.points.add(len(lp) - 1); s.use_cyclic_u = True
        for q, pt in zip(s.points, lp): q.co = (*pt, 0, 1)
    finish(cu, z, color)

def finish(cu, z, color, scale=1, center=False, x=0, y=0):
    ob = bpy.data.objects.new('o', cu); bpy.context.scene.collection.objects.link(ob); bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    if center:
        xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]; x -= (min(xs) + max(xs)) / 2; y -= (min(ys) + max(ys)) / 2
    add_mesh(me, color, (x, y, z), scale)

def circle(cx, cy, r, n=40, ry=None, a0=0, a1=2 * math.pi):
    return [(cx + math.cos(a0 + (a1 - a0) * i / n) * r, cy + math.sin(a0 + (a1 - a0) * i / n) * (ry or r)) for i in range(n)]

def text(body, color, size, font=None, depth=.05, z=0, x=0, y=0, bevel=0, res=2):
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = body; cu.size = size; cu.extrude = depth; cu.bevel_depth = bevel; cu.bevel_resolution = 1 if bevel else 0; cu.resolution_u = res
    if font and os.path.exists(font): cu.font = bpy.data.fonts.load(font)
    finish(cu, z, color, center=True, x=x, y=y)

def group(name, fn):
    s = len(index); fn(); ranges[name] = [s, len(index) - s]

def cube():
    # le cube par défaut de Blender, en mode édition : faces grises, arêtes et sommets sélectionnés
    def block(sx, sy, sz, at, color):
        me = bpy.data.meshes.new('b'); c = [(x * sx / 2 + at[0], y * sy / 2 + at[1], z * sz / 2 + at[2]) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
        me.from_pydata(c, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); add_mesh(me, color)
    block(1, 1, 1, (0, 0, 0), 'grey'); e = .02
    for a in (-.5, .5):
        for b in (-.5, .5):
            block(1, e, e, (0, a, b), 'edge'); block(e, 1, e, (a, 0, b), 'edge'); block(e, e, 1, (a, b, 0), 'edge')
            for c in (-.5, .5): block(.065, .065, .065, (a, b, c), 'edge')

def blender_logo():
    # anneau ovale, trois branches à gauche, œil bleu
    c = (.22, -.12); R = (.92, .78)
    def limb(x0, y0, x1, y1, w):
        d = Vector((x1 - x0, y1 - y0)).normalized(); n = Vector((-d.y, d.x)) * w
        cap = [(x0 + n.x * math.cos(a) - d.x * w * math.sin(a), y0 + n.y * math.cos(a) - d.y * w * math.sin(a)) for a in [math.pi * i / 10 for i in range(11)]]
        return cap + [(x1 - n.x, y1 - n.y), (x1 + n.x, y1 + n.y)]
    extrude([circle(*c, R[0], 56, R[1]), circle(*c, .54, 44, .47)[::-1]], .13, 0, 'orange')
    extrude([limb(-.1, 1.02, .78, .34, .15)], .12, 0, 'orange')
    extrude([limb(-.95, .46, .35, .5, .15)], .12, 0, 'orange')
    extrude([limb(-1.12, -.5, -.3, .22, .16)], .12, 0, 'orange')
    extrude([circle(*c, .5, 40, .43)], .06, 0, 'white', .02)
    extrude([circle(*c, .31, 36, .27)], .1, .02, 'blue', .03)

def lua_logo():
    extrude([circle(0, 0, .92, 64), circle(.36, .36, .27, 32)[::-1]], .13, 0, 'lua')
    extrude([circle(.92, .92, .27, 32)], .13, 0, 'lua')
    text('Lua', 'white', .72, 'C:/Windows/Fonts/arial.ttf', .04, .18, 0, -.28, .012, 4)
    n = 26                                              # orbite en pointillés
    for i in range(n):
        a = math.pi / 4 + .32 + i * (2 * math.pi - .64) / (n - 1)
        if abs(a - math.pi / 4) < .25: continue
        r, t = Vector((math.cos(a), math.sin(a))), Vector((-math.sin(a), math.cos(a)))
        q = [r * 1.28 + t * .06 + r * .018, r * 1.28 - t * .06 + r * .018, r * 1.28 - t * .06 - r * .018, r * 1.28 + t * .06 - r * .018]
        extrude([[tuple(v) for v in q[::-1]]], .03, 0, 'white', .006)

MONO = 'C:/Windows/Fonts/consola.ttf'
group('cube', cube); group('blender', blender_logo); group('lua', lua_logo)
for i, line in enumerate(['task.wait()', 'local zari = {}', 'Instance.new()', ':Connect(fall)']):
    group(f'code{i}', lambda: text(line, 'code', .4, MONO, .012))

# ---------- Points de la constellation ----------
def sample(tl, n, edge=.35):
    area = np.array([((t[1] - t[0]).cross(t[2] - t[0])).length for t in tl]); pick = rng.choice(len(tl), n, p=area / area.sum()); out = []
    for i in pick:
        a, b = rng.random(2)
        if a + b > 1: a, b = 1 - a, 1 - b
        if rng.random() < edge: b = 0 if rng.random() < .5 else 1 - a
        out.append((i, 1 - a - b, a, b))
    return out

flat = [[t[0] for t in tr] for tr, _ in tris]
# les petites pièces (cornes, chapeau) ont beaucoup de détails : on tire 40 % des points sur la tête
head = [i for i, (_, b) in enumerate(tris) if b == 2]; rest = [i for i, (_, b) in enumerate(tris) if b != 2]
NP = 10450; pts = []
for ids, n in ((head, int(NP * .4)), (rest, NP - int(NP * .4))):
    for i, u, v, w in sample([flat[k] for k in ids], n):
        tr, b = tris[ids[i]]; p = tr[0][0] * u + tr[1][0] * v + tr[2][0] * w
        uv = [tr[0][2][k] * u + tr[1][2][k] * v + tr[2][2][k] * w for k in (0, 1)]
        col = atlas[int(uv[1] * (A - 1)), int(uv[0] * (A - 1)), :3]; m = col.max()
        if m < .35: col = np.array((.25, .48, 1)) * .8                         # les pièces noires deviennent bleues pour rester visibles
        else: col = col / m * max(m, .75)
        pts.append((p, col, b))
random.shuffle(pts)
P = np.array([[*(round(c * 2500) for c in p)] for p, _, _ in pts], np.int16); PC = np.array([[*(c * 255), b] for _, c, b in pts]).clip(0, 255).astype(np.uint8)

bpy.ops.mesh.primitive_monkey_add(size=2); me = bpy.context.object.data
# les arêtes tournées vers l'avant sont favorisées, et les yeux (îlots séparés du maillage) sont marqués
root = list(range(len(me.vertices)))
def find(i):
    while root[i] != i: i = root[i]
    return i
for e in me.edges: root[find(e.vertices[0])] = find(e.vertices[1])
isl = [find(i) for i in range(len(me.vertices))]; big = max(set(isl), key=isl.count)
ed = [(me.vertices[e.vertices[0]], me.vertices[e.vertices[1]], isl[e.vertices[0]] != big) for e in me.edges]
L = np.array([(a.co - b.co).length * (2.6 if eye else 1 if -(a.normal.y + b.normal.y) > .1 else .12) for a, b, eye in ed]); S = []
for i in rng.choice(len(ed), NP, p=(L / L.sum())):
    a, b, eye = ed[i]; q = a.co.lerp(b.co, rng.random()); S.append([round(q.x * 5000), round(q.z * 5000), round(-q.y * 5000), int(eye)])
S = np.array(S, np.int16)

# ---------- Écriture ----------
tmp = os.path.join(bpy.app.tempdir or '.', 'atlas.webp')
im = bpy.data.images.new('atlas', A, A, alpha=True); im.alpha_mode = 'CHANNEL_PACKED'; im.pixels = atlas.ravel().tolist()
sc = bpy.context.scene; sc.view_settings.view_transform = 'Raw' if 'Raw' in [i.identifier for i in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'
sc.render.image_settings.file_format = 'WEBP'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.quality = 84
im.filepath_raw = tmp; im.file_format = 'WEBP'; im.save(quality=84)
vb = np.zeros(len(verts), dtype=[('p', '<i2', 3), ('b', '<u2'), ('n', 'i1', 4), ('t', '<u2', 2)])
for i, k in enumerate(verts): vb[i] = (k[0:3], k[8], (*k[3:6], 0), k[6:8])
b64 = lambda b: base64.b64encode(b).decode()
assert len(verts) < 65536
joint = lambda x, y, z=-9.805: [round(v, 4) for v in (-(x - CENTER.x) * SCALE, (y - CENTER.y) * SCALE, -(z - CENTER.z) * SCALE)]
out = {'unit': 2500, 'ranges': ranges, 'np': NP,
       'joints': {'root': joint(-10.17, 6.75), 'waist': joint(-10.17, 6.95), 'neck': joint(-10.17, 8.55), 'shR': joint(-9.3, 8.25), 'elR': joint(-9.02, 7.57), 'wrR': joint(-9.02, 6.82),
                  'shL': joint(-11.04, 8.25), 'elL': joint(-11.31, 7.57), 'wrL': joint(-11.31, 6.82), 'hipR': joint(-9.8, 6.7), 'hipL': joint(-10.55, 6.65), 'knL': joint(-10.55, 5.73), 'anL': joint(-10.55, 4.79)},
       'verts': b64(vb.tobytes()), 'index': b64(np.array(index, '<u2').tobytes()), 'points': b64(P.tobytes()), 'colors': b64(PC.tobytes()), 'suzanne': b64(S.tobytes()),
       'atlas': 'data:image/webp;base64,' + b64(open(tmp, 'rb').read())}
with open(os.path.join(ROOT, 'assets', 'skin.js'), 'w') as f: f.write('/* Généré par tools/build_skin.py, ne pas modifier à la main. */\nwindow.SKIN=' + json.dumps(out) + ';')
print('OK', len(verts), len(index) // 3, ranges, 'atlas', os.path.getsize(tmp), 'total', os.path.getsize(os.path.join(ROOT, 'assets', 'skin.js')))
if os.environ.get('ATLAS_PNG'): im.filepath_raw = os.environ['ATLAS_PNG']; im.file_format = 'PNG'; im.save()

"""The backdrop of start page, library and lobby: the closed curtain with two pools of light.
blender --factory-startup -b -P art/backstage.py -- <out.png> <width> <samples> <font.ttf> world"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figures import *

setup()
world(rgb('#2a0d14'), .25)


def curtain(x0, x1, y, z0, z1, material, folds=1.15, deep=.42):
    """Velvet in round folds, a little gathered towards the floor."""
    n, rows = int((x1 - x0) * 14), 24
    verts, faces = [], []
    for j in range(rows + 1):
        t = j / rows
        for i in range(n + 1):
            x = x0 + (x1 - x0) * i / n
            a = 2 * math.pi * x / folds + .55 * math.sin(x * .9)
            fold = math.sin(a) + .28 * math.sin(2.1 * a + 1.3)
            verts.append((x + .10 * math.sin(a * .5) * t, y + deep * (.65 + .45 * t) * fold, z1 + (z0 - z1) * t))
    for j in range(rows):
        for i in range(n):
            a = j * (n + 1) + i
            faces.append((a, a + n + 1, a + n + 2, a + 1))
    me = bpy.data.meshes.new('curtain')
    me.from_pydata(verts, [], faces)
    for f in me.polygons:
        f.use_smooth = True
    return add(me, 'curtain', material)


velvet = mat('velvet', rgb('#b3141c'), .78)
p = velvet.node_tree.nodes['Principled BSDF'].inputs
p['Sheen Weight'].default_value = .55
p['Sheen Tint'].default_value = (*rgb('#ff7a5a'), 1)
curtain(-25, 25, 8, .02, 24, velvet)
gold = mat('gold', rgb('#d9962e'), .35, .6)
box((40, .12, .22), gold, (0, 7.05, .62), round_=.05)
bpy.ops.mesh.primitive_plane_add(size=120)
last(mat('floor', rgb('#1c1016'), .22, coat=.5), False)


def spot(loc, target, power, angle, color, soft=.7):
    l = bpy.data.lights.new('spot', 'SPOT')
    l.energy, l.color, l.spot_size, l.spot_blend, l.shadow_soft_size = power, color, math.radians(angle), soft, .6
    o = add(l, 'spot', None, loc)
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()


spot((-9, -9, 17), (-5.2, 7.5, 5.6), 9000, 42, (1, .80, .60), 1)
spot((11, -9, 17), (7.5, 7.5, 5.6), 5200, 42, (1, .76, .58), 1)
area((0, -6, 15), (0, 8, 6), 16, 1100, rgb('#ff8a66'), mirrored=False)
camera((0, -20, 5.6), (0, 6, 6.2), 40)
render(.06)

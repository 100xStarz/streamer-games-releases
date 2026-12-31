"""Wackelkandidat: the frog clings to a chair that tips on one leg, and one of three glass hearts breaks."""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from figures import *

random.seed(7)
setup()
if MODE == 'world':
    # The arena without anyone in it: rows of round steps, one round stage and three lamps.
    world(rgb('#6a2f86'), .35)
    plum = mat('plum', rgb('#4a1a5c'), .7)
    for i in range(7):
        o = lathe([(11 + i * 1.9, -1), (11 + i * 1.9, .9 + i * 1.25), (12.9 + i * 1.9, .9 + i * 1.25)], plum, (0, 2, 0), 160)
        # Only the far half, or the seats would stand in front of the camera.
        near = [f for f in o.data.polygons if f.center.y < 0]
        import bmesh
        b = bmesh.new()
        b.from_mesh(o.data)
        b.faces.ensure_lookup_table()
        bmesh.ops.delete(b, geom=[b.faces[f.index] for f in near], context='FACES')
        b.to_mesh(o.data)
    bpy.ops.mesh.primitive_plane_add(size=120)
    last(mat('floor', rgb('#1d0b28'), .3, coat=.3), False)
    lathe([(0, .5), (8.2, .5), (8.4, .42), (8.4, 0)], mat('stage', rgb('#8a2f6e'), .32, coat=.4), (0, 2, 0), 160)
    for i in range(48):
        a = 2 * math.pi * i / 48
        ball((.11,) * 3, mat('bulb', (1, .85, .7), .3, emit=rgb('#ff9ab0'), power=5), (8.52 * math.cos(a), 2 + 8.52 * math.sin(a), .22))
    haze(.010, (1, 1, 1), (0, 6, 9), (44, 24, 17.6))
    for x, tx, power, color in ((-13, -1, 26000, '#ff9ac0'), (13, 1, 26000, '#c79aff'), (0, 0, 30000, '#ffe2cf')):
        l = bpy.data.lights.new('spot', 'SPOT')
        l.energy, l.color, l.spot_size, l.spot_blend, l.shadow_soft_size = power, rgb(color), math.radians(20), .25, .1
        o = add(l, 'spot', None, (x, 5, 18))
        o.rotation_euler = (Vector((tx, 2, 0)) - o.location).to_track_quat('-Z', 'Y').to_euler()
    camera((0, -20, 7.2), (0, 6, 6.0), 40)
    render(.10)
    sys.exit()
world(rgb('#7a2f8f'), .40)
UP = math.pi / 2

if MODE != 'emblem':
    # The round stage of the arena, with bulbs along its edge.
    bpy.ops.mesh.primitive_plane_add(size=120)
    last(mat('floor', rgb('#2a0f3a'), .4, coat=.2), False)
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 16, 10), rotation=(UP, 0, 0))
    last(mat('back', rgb('#5a1f74'), .8), False)
    lathe([(0, .5), (4.9, .5), (5.1, .4), (5.1, -.6)], mat('stage', rgb('#e0508c'), .3, coat=.5), (0, 1, 0), 160)
    for i in range(44):
        a = 2 * math.pi * i / 44
        ball((.15,) * 3, mat('bulb', (1, .85, .7), .3, emit=rgb('#ffd9a0'), power=4), (5.2 * math.cos(a), 1 + 5.2 * math.sin(a), .02))

# The chair, upright, with its back on the right. Then it tips over the front right foot.
paint = mat('chair', rgb('#ffd23f'), .3, coat=.8)
SEAT = 2.5
parts = [box((2.7, 2.3, .3), paint, (0, 0, SEAT - .15), round_=.12)]
for x in (-1.15, 1.15):
    for y in (-.95, .95):
        parts.append(rod((x * 1.08, y * 1.1, 0), (x, y, SEAT - .2), .15, paint))
for y in (-.95, .95):
    parts.append(rod((1.15, y, SEAT - .2), (1.55, y, SEAT + 3.0), .15, paint))
for h in (1.25, 2.05, 2.85):
    parts.append(box((.2, 2.0, .42), paint, (1.15 + .4 * h / 3, 0, SEAT + h), (0, .13, 0), .08))
if MODE == 'emblem':
    # The chair alone, tipping.
    world(rgb('#ffd9f0'), .7)
    group(parts, 'tipping', Matrix.Rotation(math.radians(24), 4, 'Y') @ Matrix.Rotation(-.7, 4, 'Z') @ Matrix.Translation((-.1, 0, -2.75)))
    area((-5, -8, 8), (0, 0, 0), 4, 900, (1, .95, .9))
    camera((0, -18, 4.5), (0, 0, 0), 98)
    render()
    sys.exit()
place = dict(loc=(-.25, -.25, SEAT), turn=.16, lean=(.04, .10), scale=1.10)
frog = figure('frosch', 4, mood='angst', tilt=(-.02, -.20, .10), look=(-.8, -.9),
              hands=(local((.92, -1.38, SEAT + 1.95), **place), local((1.62, -1.02, SEAT + 2.9), **place)),
              feet=((-1.15, -.45, .75), (.34, -.12, 0)), **place)
foot = Vector((1.24, -1.04, 0))
group([*parts, frog], 'tipping', Matrix.Translation((.45, -.4, .5)) @ Matrix.Scale(1.10, 4) @ Matrix.Rotation(math.radians(20), 4, 'Y') @ Matrix.Rotation(math.radians(-5), 4, 'X') @ Matrix.Translation(-foot))


# Glass hearts.
def outline(n=60):
    pts = []
    for i in range(n + 1):
        t = math.pi * i / n
        pts.append((16 * math.sin(t) ** 3 / 16, (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 16))
    # The curve is nearly still at the notch and the tip, and points that close make the bevel shoot out.
    kept = [pts[0]]
    for p in pts[1:-1]:
        if math.dist(p, kept[-1]) > .06 and math.dist(p, pts[-1]) > .06:
            kept.append(p)
    return kept + [pts[-1]]  # right half, from the notch to the tip


def solid(polygon, material, loc, rot, scale):
    c = bpy.data.curves.new('heart', 'CURVE')
    c.dimensions, c.fill_mode = '2D', 'BOTH'
    c.extrude = .24
    s = c.splines.new('POLY')
    s.points.add(len(polygon) - 1)
    for p, (x, y) in zip(s.points, polygon):
        p.co = (x, y, 0, 1)
    s.use_cyclic_u = True
    o = add(c, 'heart', material, loc, rot)
    mesh(o)
    # Remeshing and smoothing turns the flat plate into a soft glass cushion, crack included.
    r = o.modifiers.new('r', 'REMESH')
    r.mode, r.voxel_size, r.use_smooth_shade = 'VOXEL', .022, True
    m = o.modifiers.new('s', 'SMOOTH')
    m.factor, m.iterations = .5, 26
    o.scale = (scale,) * 3
    return o


red = mat('heart', rgb('#ff2f5e'), .05, 0, .55, emit=rgb('#ff1846'), power=.12, ior=1.4, coat=1)
right = outline()
left = [(-x, y) for x, y in right]
whole = right[:-1] + left[::-1][:-1]
zig = [(.20, .16), (-.16, -.10), (.17, -.36), (-.10, -.66)]
top, tip = right[0], right[-1]
solid(whole, red, (-3.1, -.6, 6.35), (UP, .22, .15), 1.0)
solid(whole, red, (-3.35, -.8, 4.1), (UP, -.10, .2), .86)
at = Vector((3.45, -1.2, 3.9))
solid(right[:-1] + [tip] + zig[::-1], red, at + Vector((.34, 0, -.10)), (UP, .42, -.1), 1.0)
solid(left[:-1] + [tip] + zig[::-1], red, at + Vector((-.26, 0, .06)), (UP, -.24, .1), 1.0)
for i in range(11):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=random.uniform(.05, .15), location=at + Vector((random.gauss(0, .38), random.uniform(-.6, .2), random.uniform(-2.3, -.9))))
    o = last(red, False)
    o.scale, o.rotation_euler = (1, .5, random.uniform(.8, 1.8)), [random.uniform(0, 6) for _ in range(3)]

# No letter stands straight, and the last one is already falling.
ink, deep = mat('title', rgb('#fff4e6'), .3, coat=.6, emit=rgb('#fff0dc'), power=.4), mat('depth', rgb('#ff4f86'), .4)
sway = [(.10, -.10), (0, .07), (.16, -.05), (.02, .10), (.12, -.08), (0, .06), (.10, -.04), (-.24, .30)]
lettering('WACKEL', 7.7, 0, -2.2, 9.75, 1.85, ink, deep, 'titan-one-400.ttf', .12, lambda i: (*sway[i], 1))
lettering('KANDIDAT', 7.7, -.2, -2.2, 7.95, 1.5, ink, deep, 'titan-one-400.ttf', .10, lambda i: (*sway[i], 1))

haze(.008, (1, 1, 1), (0, 6, 8), (30, 12, 16))
spot = bpy.data.lights.new('spot', 'SPOT')
spot.energy, spot.color, spot.spot_size, spot.spot_blend, spot.shadow_soft_size = 26000, rgb('#fff0d0'), math.radians(26), .12, .2
s = add(spot, 'spot', None, (-5, -1, 19))
s.rotation_euler = (Vector((.2, .6, 2)) - s.location).to_track_quat('-Z', 'Y').to_euler()
area((-7, -11, 9), (0, 0, 4), 4, 1500, rgb('#ffe3d0'), mirrored=False)
area((8, -5, 7), (0, 0, 4), 3, 900, rgb('#b48cff'))
area((5, 6, 9), (0, 0, 5), 3, 1300, rgb('#ff6fae'), mirrored=False)
area((0, -10, 15), (0, -2, 10.5), 5, 700, (1, .97, .92), mirrored=False)
camera((0, -20, 6.6), (0, 0, 5.75), 47, 19.5, 5)
render(.10)

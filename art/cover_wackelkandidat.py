import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from mathutils import Euler, Matrix, Vector

random.seed(7)
setup()
world((.020, .002, .008), 1)

# Stage floor and backdrop in deep wine red.
bpy.ops.mesh.primitive_plane_add(size=80)
last(mat('floor', (.16, .010, .030), .42, 0, coat=.15), False)
bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 13, 10), rotation=(math.pi / 2, 0, 0))
last(mat('back', (.10, .006, .022), .85), False)

# Chair, modelled upright with the tipping foot at the origin, then tilted.
paint = mat('chair', (.90, .90, .92), .24, 0, coat=1)
before = set(bpy.data.objects)
S, SEAT, LEG = 1.9, 2.0, .105
feet = [(0, 0), (-S, 0), (-S, S), (0, S)]
for x, y in feet[:2]:
    rod((x, y, 0), (x * .94 - .05, y + .06, SEAT), LEG, paint)
for x, y in feet[2:]:
    rod((x, y, 0), (x * .94 - .05, y, SEAT), LEG, paint)
    rod((x * .94 - .05, y, SEAT), (x * .94 - .05, y + .42, SEAT + 2.5), LEG, paint)
box((S + .24, S + .2, .2), paint, (-S / 2, S / 2, SEAT + .06), round_=.09)
for h, d in ((.85, .5), (1.5, .5), (2.2, .66)):
    box((S - .02, .12, d * .62), paint, (-S / 2, S + .42 * h / 2.5, SEAT + h), (-.166, 0, 0), .055)
for y in (.05, S):
    rod((-S * .97, y, .85), (-.03, y, .85), .06, paint)
for x in (-S * .97, -.03):
    rod((x, .05, 1.1), (x, S, 1.1), .06, paint)
FOOT = Vector((.75, 1.9, 0))
tilt = Matrix.Translation(FOOT) @ Matrix.Rotation(math.radians(19), 4, 'Y') @ Matrix.Rotation(math.radians(7), 4, 'X') @ Matrix.Rotation(math.radians(24), 4, 'Z')
bpy.context.view_layer.update()
for o in set(bpy.data.objects) - before:
    o.matrix_world = tilt @ o.matrix_world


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


red = mat('heart', (1, .05, .11), .03, 0, .95, emit=(1, .01, .05), power=.16, ior=1.45)
right = outline()
left = [(-x, y) for x, y in right]
whole = right[:-1] + left[::-1][:-1]
up = math.pi / 2
solid(whole, red, (-2.35, .9, 6.35), (up, math.radians(-10), .15), 1.08)
solid(whole, red, (0, .9, 7.35), (up, 0, 0), 1.08)
top, tip = right[0], right[-1]
zig = [(.20, .16), (-.16, -.10), (.17, -.36), (-.10, -.66)]
at, turn = Vector((2.35, .9, 6.35)), math.radians(10)
solid(right[:-1] + [tip] + zig[::-1], red, at + Vector((.25, 0, .02)), (up, turn + .15, -.1), 1.08)
solid(left[:-1] + [tip] + zig[::-1], red, at + Vector((-.20, 0, 0)), (up, turn - .12, .1), 1.08)
for i in range(13):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=random.uniform(.035, .12), location=at + Vector((random.gauss(.05, .30), random.uniform(-.5, .3), random.uniform(-1.7, -.5))))
    o = last(red, False)
    o.scale = (1, .45, random.uniform(.8, 1.9))
    o.rotation_euler = [random.uniform(0, 6) for _ in range(3)]

# Thin haze, so the spotlight has a visible beam.
haze = bpy.data.materials.new('haze')
haze.use_nodes = True
nodes, links = haze.node_tree.nodes, haze.node_tree.links
nodes.remove(nodes['Principled BSDF'])
fog = nodes.new('ShaderNodeVolumeScatter')
fog.inputs['Density'].default_value = .006
fog.inputs['Color'].default_value = (1, .55, .55, 1)
links.new(fog.outputs[0], nodes['Material Output'].inputs['Volume'])
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 3, 7))
bpy.context.object.scale = (24, 12, 14)
last(haze, False)

# Title standing on the floor. The last letter is about to fall as well.
face = mat('title', (1, .95, .93), .3, 0, coat=1, emit=(1, .90, .87), power=.5)
deep = mat('depth', (.42, .01, .05), .35, 0, coat=1)
text('WACKEL', 1.72, face, (0, -4.0, 1.80), (up, 0, 0), .2, .02, .97, deep)
text('KANDIDA', 1.27, face, (-.42, -4.6, .52), (up, 0, 0), .2, .02, .97, deep)
text('T', 1.27, face, (2.60, -4.6, .60), (up, math.radians(14), 0), .2, .02, 1, deep)

# One hard spotlight. The chair stands on the edge of its circle.
spot = bpy.data.lights.new('spot', 'SPOT')
spot.energy, spot.color, spot.spot_size, spot.spot_blend, spot.shadow_soft_size = 19000, (1, .90, .80), math.radians(25), .06, .06
s = add(spot, 'spot', None, (-3.4, -2.5, 14))
s.rotation_euler = (Vector((-1.6, 2.0, 0)) - s.location).to_track_quat('-Z', 'Y').to_euler()

# Edge light on the glass from both sides.
for x in (-1, 1):
    area((x * 6, -1, 9), (x * .5, .9, 6.6), 1.2, 260, (1, .75, .75))
area((-5, -8, 7), (0, 0, 3), 4, 420, (1, .72, .68), mirrored=False)
area((0, 6, 9), (0, 13, 6), 8, 380, (1, .05, .14), mirrored=False)
area((5.5, 5, 6), (0, 0, 3.5), 2.5, 600, (1, .12, .28), mirrored=False)
area((-5.5, 5, 5), (0, 0, 3), 2.5, 300, (1, .25, .20), mirrored=False)
area((0, -9, 3.5), (0, -3, .9), 4, 160, (1, .9, .86), mirrored=False)

camera((0, -16, 8.6), (0, 0, 2.95), 46, 17, 2.4)
render()

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from mathutils import Vector

setup()
world((.030, .003, .006), 1)
up = math.pi / 2


def plate(points, material, loc, scale, depth, round_=.02):
    """A flat drawing, extruded and rounded."""
    c = bpy.data.curves.new('plate', 'CURVE')
    c.dimensions, c.fill_mode = '2D', 'BOTH'
    c.extrude, c.bevel_depth, c.bevel_resolution = depth, round_, 3
    s = c.splines.new('POLY')
    s.points.add(len(points) - 1)
    for p, (x, y) in zip(s.points, points):
        p.co = (x, y, 0, 1)
    s.use_cyclic_u = True
    o = add(c, 'plate', material, loc, (up, 0, 0))
    o.scale = (scale,) * 3
    return o


# Backdrop, and a moon with shallow craters.
bpy.ops.mesh.primitive_plane_add(size=70, location=(0, 16, 10), rotation=(up, 0, 0))
last(mat('back', (.16, .010, .014), .9), False)
bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=3.15, location=(.35, 9, 8.0))
moon = mat('moon', (1, .42, .12), .8, emit=(1, .36, .08), power=1.15)
last(moon)
crater = mat('crater', (.75, .25, .06), .9, emit=(1, .26, .04), power=.72)
for x, z, r in ((-1.5, 1.0, .62), (1.45, 1.55, .42), (1.9, -.35, .7), (-1.9, -.7, .4), (.3, 2.2, .34), (-.3, -1.9, .5)):
    y = -math.sqrt(3.15 ** 2 - x * x - z * z)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=r, location=(.35 + x, 9 + y, 8.0 + z))
    o = last(crater)
    o.rotation_euler = Vector((x, y, z)).to_track_quat('Z', 'Y').to_euler()
    o.scale = (1, 1, .05)

# Hill with the howling wolf, dark against the moon.
earth = mat('earth', (.035, .012, .016), .7)
bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=1, location=(.6, 5.2, 1.0))
last(earth).scale = (6.2, 2.2, 3.55)
fur = mat('fur', (.055, .022, .030), .38, coat=.7)
WOLF = [
    (-1.30, 0), (-1.02, 0), (-.96, .20), (-.80, .62), (-.52, .80), (-.10, .74), (.14, .44), (.16, 0), (.46, 0), (.46, .16), (.38, .24), (.46, .70),
    (.62, 1.16), (.74, 1.62), (.98, 2.02), (1.42, 2.44), (1.36, 2.56), (1.20, 2.52), (1.08, 2.50), (.78, 2.36), (.44, 2.46), (.02, 2.78), (.16, 2.22),
    (.10, 1.92), (-.06, 1.56), (-.42, 1.28), (-.88, 1.10), (-1.24, .82), (-1.42, .46), (-1.86, .20), (-2.20, .24), (-2.02, .02), (-1.62, -.04),
]
for _ in range(2):  # rounds the corners a little, the ears and the tail stay sharp
    WOLF = [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for a, b in zip(WOLF, WOLF[1:] + WOLF[:1]) for t in (.12, .88)]
plate(WOLF, fur, (.35, 5.0, 4.42), 1.12, .16, .05)

# A crooked village below, with warm windows.
wall, roof = mat('wall', (.17, .060, .055), .7), mat('roof', (.30, .035, .040), .75)
glow = mat('window', (1, .55, .16), .4, emit=(1, .46, .10), power=5)
wood = mat('wood', (.07, .025, .022), .6)


def house(x, y, w, h, lean, windows):
    before = set(bpy.data.objects)
    box((w, 1.3, h), wall, (0, 0, h / 2), round_=.05)
    e = w * .5 + .22
    plate([(-e, 0), (e, 0), (.10, w * .95), (-.10, w * .95)], roof, (0, 0, h - .05), 1, .78, .05)
    box((.26, .26, .9), wood, (w * .28, .1, h + w * .55), round_=.03)
    for wx, wz in windows:
        box((.36, .08, .46), glow, (wx, -.66, wz), round_=.02)
        box((.40, .05, .05), wood, (wx, -.72, wz), round_=.01)
        box((.05, .05, .50), wood, (wx, -.72, wz), round_=.01)
    turn = bpy.data.objects.new('house', None)
    bpy.context.collection.objects.link(turn)
    for o in set(bpy.data.objects) - before - {turn}:
        o.parent = turn
    turn.location, turn.rotation_euler = (x, y, 0), (0, math.radians(lean), math.radians(-x * 5))


house(-3.35, 1.4, 1.7, 2.7, -4, [(-.36, 1.75), (.36, 1.75)])
house(-1.55, 2.3, 1.4, 2.0, 3, [(0, 1.3)])
house(3.35, 1.5, 1.7, 2.4, 4, [(0, 1.55)])
house(1.75, 2.4, 1.35, 2.2, -3, [(-.3, 1.35), (.3, 1.35)])

bpy.ops.mesh.primitive_plane_add(size=80)
last(mat('floor', (.11, .012, .018), .38, coat=.3), False)

# Fog at the ground catches the light of the windows.
haze = bpy.data.materials.new('haze')
haze.use_nodes = True
nodes, links = haze.node_tree.nodes, haze.node_tree.links
nodes.remove(nodes['Principled BSDF'])
fog = nodes.new('ShaderNodeVolumeScatter')
fog.inputs['Density'].default_value = .006
fog.inputs['Color'].default_value = (1, .45, .35, 1)
links.new(fog.outputs[0], nodes['Material Output'].inputs['Volume'])
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 6, 6))
bpy.context.object.scale = (26, 17, 12)
last(haze, False)

# Title standing on the floor, like on the other two covers.
face = mat('title', (1, .95, .90), .3, 0, coat=1, emit=(1, .88, .80), power=.5)
deep = mat('depth', (.50, .045, .02), .35, 0, coat=1)
text('WER', 1.95, face, (0, -3.6, 1.98), (up, 0, 0), .2, .02, .97, deep)
text('WÖLFE', 1.55, face, (0, -4.3, .60), (up, 0, 0), .2, .02, .97, deep)

area((-4, -7, 13), (0, -1, 1), 7, 900, (1, .70, .58), mirrored=False)
area((7.5, 7, 8), (.4, 5, 5), 3, 500, (1, .36, .12), 1.2, mirrored=False)
area((-7, 7, 8), (.4, 5, 5), 3, 400, (1, .20, .10), 1.2, mirrored=False)
area((0, 12, 3), (0, 16, 9), 9, 700, (1, .06, .04), mirrored=False)
area((0, -9, 3.5), (0, -3, .9), 4, 160, (1, .9, .84), mirrored=False)

camera((0, -16, 7.4), (0, 0, 4.15), 46, 19, 3.2)
render()

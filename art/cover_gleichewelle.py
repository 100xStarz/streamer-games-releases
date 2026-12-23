import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

setup()
world((.002, .016, .020), 1)

face = mat('title', (.93, 1, .98), .3, 0, coat=1, emit=(.8, 1, .95), power=.35)
deep = mat('depth', (.01, .30, .28), .3, 0, coat=1, emit=(.01, .34, .30), power=.25)
bpy.ops.mesh.primitive_plane_add(size=80)
last(mat('floor', (.004, .014, .017), .16, 0, coat=.6), False)

# Ten columns from cold to hot stand on one wave. A marker sits on the seventh.
stops = [(.02, .18, 1), (.02, .42, .95), (.02, .62, .55), (.55, .72, .05), (1, .55, .02), (1, .22, .02), (.95, .03, .03)]


def heat(t):
    f = t * (len(stops) - 1)
    i = min(int(f), len(stops) - 2)
    return tuple(a + (b - a) * (f - i) for a, b in zip(stops[i], stops[i + 1]))


for i in range(10):
    c = heat(i / 9)
    x = -3.42 + i * .76
    h = 2.75 + 1.05 * math.sin(i * .78 - .4)
    hit = i == 6
    m = mat(f'n{i}', c, .2, 0, coat=1, emit=c, power=1.5 if hit else .5)
    box((.64, .64, h), m, (x, 0, h / 2), (0, 0, 0), .16)
    text(str(i + 1), .42 if i == 9 else .5, face, (x, -.34, h - .46), (math.pi / 2, 0, 0), .02, .006, .9)
    if hit:
        top = h
        ball = mat('ball', (1, .98, .92), .12, 0, coat=1, emit=(1, .9, .7), power=.9)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.42, location=(x, 0, top + .95), segments=64, ring_count=32)
        last(ball)
        bpy.ops.mesh.primitive_cone_add(radius1=.36, radius2=.02, depth=.75, location=(x, 0, top + .42), rotation=(math.pi, 0, 0), vertices=64)
        last(ball)

# Rings of light behind it: two people on the same wavelength.
ring = mat('ring', (.2, 1, .85), .4, emit=(.08, .85, .70), power=2.2)
for side in (-1, 1):
    for k, r in enumerate((1.5, 2.6, 3.7)):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=.05 - k * .009, location=(side * 2.4, 4.5, 3.3), rotation=(math.pi / 2, 0, 0), major_segments=160)
        last(ring)

text('GLEICHE', 1.42, face, (0, .8, 9.0), (math.radians(84), 0, 0), .18, .02, .97, deep)
text('WELLE', 2.0, face, (0, .8, 7.35), (math.radians(84), 0, 0), .18, .02, .97, deep)

area((-6, -5, 8), (-1, 0, 2.5), 3, 600, (.45, .85, 1))
area((6, -4, 6), (1, 0, 2), 3, 500, (1, .65, .45))
area((0, -7, 11), (0, 1, 8), 5, 500, (.9, 1, .97))

camera((0, -13.5, 5.2), (0, 0, 4.65), 41, 13.2, 2.4)
render()

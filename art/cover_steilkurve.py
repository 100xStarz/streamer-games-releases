import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

setup()
world((.030, .003, .022), 1)

face = mat('title', (1, .95, .97), .3, 0, coat=1, emit=(1, .92, .95), power=.35)
deep = mat('depth', (.50, .02, .28), .3, 0, coat=1, emit=(.55, .02, .30), power=.25)
bpy.ops.mesh.primitive_plane_add(size=80)
last(mat('floor', (.026, .005, .020), .16, 0, coat=.6), False)

# A staircase that bends to the right and gets steeper with every step. The question waits at the top.
STEPS = 13
glow = mat('glow', (1, .85, .5), .4, emit=(1, .72, .25), power=3)
for i in range(STEPS):
    t = i / (STEPS - 1)
    x = -2.75 + 5.1 * t
    h = .35 + 4.2 * t ** 2.1
    y = -1.2 + 2.0 * t
    c = tuple(a + (b - a) * t for a, b in zip((.95, .02, .30), (1, .50, .04)))
    box((.80, 1.9, h), mat(f's{i}', c, .22, 0, coat=1, emit=c, power=.28 + .3 * t), (x, y, h / 2), (0, 0, 0), .07)
    # A strip of light on every edge.
    box((.72, .05, .06), glow, (x, y - .95, h - .10), (0, 0, 0), .02)
text('?', 2.7, glow, (2.35, .3, 5.85), (math.pi / 2, 0, -.12), .16, .03)

text('STEIL', 1.95, face, (0, .8, 9.35), (math.radians(84), 0, 0), .18, .02, .97, deep)
# Without rounding: it breaks the leg of the R at this size.
text('KURVE', 1.72, face, (0, .8, 7.75), (math.radians(84), 0, 0), .20, 0, .97, deep)

area((-6, -6, 8), (-1, 0, 2.5), 3, 700, (1, .60, .85))
area((6, -5, 7), (1, 0, 3), 3, 500, (1, .80, .50))
area((0, -7, 11), (0, 1, 8), 5, 500, (1, .95, .97))

camera((0, -13.5, 5.2), (0, 0, 4.75), 41, 13.2, 2.4)
render()

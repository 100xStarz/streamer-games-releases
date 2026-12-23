import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

setup()
world((.012, .006, .030), 1)

face = mat('title', (1, .97, .92), .3, 0, coat=1, emit=(1, .95, .85), power=.35)
deep = mat('depth', (.22, .05, .50), .3, 0, coat=1, emit=(.20, .04, .55), power=.25)
floor = mat('floor', (.012, .007, .026), .18, 0, coat=.6)
bpy.ops.mesh.primitive_plane_add(size=80)
last(floor, False)

# Two cards face each other. The left one shows its bar, the right one keeps its secret.
frame = mat('frame', (.03, .02, .06), .25, .3, coat=1)
up = mat('up', (.02, .42, .22), .22, 0, coat=1, emit=(.02, .75, .32), power=.55)
down = mat('down', (.62, .05, .09), .22, 0, coat=1, emit=(1, .05, .10), power=.55)
bars = mat('bars', (.80, .52, .12), .25, 0, coat=1, emit=(1, .55, .08), power=.45)
glow = mat('glow', (1, .85, .5), .4, emit=(1, .72, .25), power=3)

for x, turn in ((-1.95, .20), (1.95, -.20)):
    box((3.3, .36, 4.5), frame, (x, 0, 3.0), (0, 0, turn), .22)
    box((2.95, .1, 4.12), mat('panel', (.10, .045, .24), .22, 0, coat=1), (x + math.sin(turn) * .17, -.17, 3.0), (0, 0, turn), .16)

for i, h in enumerate((.8, 1.5, 2.3, 3.1)):
    a = .20
    dx = -1.0 + i * .66
    box((.50, .34, h), bars, (-1.95 + dx * math.cos(a) + .35 * math.sin(a), dx * math.sin(a) - .35, 1.25 + h / 2), (0, 0, a), .08)
text('?', 3.9, glow, (1.95 - .30 * math.sin(.20), -.34, 3.05), (math.pi / 2, 0, -.20), .16, .03)


def arrow(material, loc, flip):
    """A fat arrow, pointing up or down."""
    pts = [(0, 1.15), (1.05, .05), (.45, .05), (.45, -1.05), (-.45, -1.05), (-.45, .05), (-1.05, .05)]
    c = bpy.data.curves.new('arrow', 'CURVE')
    c.dimensions, c.fill_mode, c.extrude, c.bevel_depth, c.bevel_resolution = '2D', 'BOTH', .20, .07, 4
    s = c.splines.new('POLY')
    s.points.add(len(pts) - 1)
    for p, (x, y) in zip(s.points, pts):
        p.co = (x, y * flip, 0, 1)
    s.use_cyclic_u = True
    return add(c, 'arrow', material, loc, (math.pi / 2, 0, 0))


arrow(up, (-.62, -1.75, 1.32), 1)
arrow(down, (1.02, -2.05, 1.32), -1)

text('HÖHER', 1.72, face, (0, .8, 9.15), (math.radians(84), 0, 0), .18, .02, .97, deep)
text('ODER', .80, face, (0, .8, 7.80), (math.radians(84), 0, 0), .12, .015, 1.05, deep)
text('TIEFER', 1.66, face, (0, .8, 6.55), (math.radians(84), 0, 0), .18, .02, .97, deep)

area((-6, -5, 8), (-1, 0, 2.5), 3, 700, (.70, .50, 1))
area((6, -4, 6), (1, 0, 2), 3, 600, (1, .55, .45))
area((0, -7, 11), (0, 1, 8), 5, 500, (1, .95, .9))
area((0, 5, 6), (0, 0, 5), 7, 500, (.45, .20, 1))

camera((0, -13.5, 5.2), (0, 0, 4.75), 41, 13.2, 2.4)
render()

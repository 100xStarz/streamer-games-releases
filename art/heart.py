"""The glass heart of Wackelkandidat. Modes: heart, lost (the empty cracked one).
blender --factory-startup -b -P art/heart.py -- <out.png> <width> <samples> <font.ttf> heart"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figures import *


def outline(n=60):
    pts = []
    for i in range(n + 1):
        t = math.pi * i / n
        pts.append((math.sin(t) ** 3, (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 16))
    # Points that close would make the edge shoot out.
    kept = [pts[0]]
    for p in pts[1:-1]:
        if math.dist(p, kept[-1]) > .06 and math.dist(p, pts[-1]) > .06:
            kept.append(p)
    return kept + [pts[-1]]  # right half, from the notch to the tip


RIGHT = outline()
LEFT = [(-x, y) for x, y in RIGHT]
WHOLE = RIGHT[:-1] + LEFT[::-1][:-1]
ZIG = [(.20, .16), (-.16, -.10), (.17, -.36), (-.10, -.66)]


def solid(polygon, material, loc=(0, 0, 0), rot=(math.pi / 2, 0, 0), scale=1, deep=.30):
    c = bpy.data.curves.new('heart', 'CURVE')
    c.dimensions, c.fill_mode, c.extrude = '2D', 'BOTH', deep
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
    m.factor, m.iterations = .5, 60
    o.scale = (scale,) * 3
    return o


if __name__ == '__main__':
    setup()
    world(rgb('#ffd6e4'), .6)
    if MODE == 'heart':
        solid(WHOLE, mat('heart', rgb('#ff2f5e'), .06, 0, .35, emit=rgb('#ff1448'), power=.12, coat=1))
    else:
        grey = mat('lost', rgb('#4a3557'), .35, coat=.4)
        solid(RIGHT[:-1] + [RIGHT[-1]] + ZIG[::-1], grey, (.05, 0, 0), (math.pi / 2, .05, 0))
        solid(LEFT[:-1] + [RIGHT[-1]] + ZIG[::-1], grey, (-.05, 0, 0), (math.pi / 2, -.05, 0))
    area((-3, -5, 4), (0, 0, 0), 2, 420, (1, 1, 1))
    area((3, -2, -3), (0, 0, 0), 2, 160, rgb('#ffb0d8'))
    camera((0, -9, .35), (0, 0, -.06), 138)
    render()

"""Höher oder Tiefer: the cat stands between a card that goes up and one that goes down, and cannot decide."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figures import *

setup()
UP = math.pi / 2
FACE = 'bowlby-one-400.ttf'
ARROW = [(0, 1.15), (1.10, .02), (.46, .02), (.46, -1.05), (-.46, -1.05), (-.46, .02), (-1.10, .02)]
paper = mat('paper', rgb('#fff8f0'), .35, coat=.5)
black = mat('ink', rgb('#1c0a0c'), .35, coat=.5)
red = mat('red', rgb('#e8321f'), .35, coat=.6)
sun = mat('sun', rgb('#ffc02e'), .3, coat=.6)


def card(x, y, z, turn, roll, mark, w=2.9, h=4.0, back=False, lower=0.0):
    """A thick playing card without pips: a value or the back of it."""
    parts = [box((w, .34, h), paper, round_=.24)]
    if back:
        parts.append(box((w - .36, .10, h - .36), red, (0, -.16, 0), round_=.16))
    parts.append(text(mark, 3.0 if len(mark) == 1 else 1.95, paper if back else black, (0, -.24, lower), (UP, 0, 0), .05, .02, .96, None, FACE))
    m = Matrix.Translation((x, y, z)) @ Euler((0, roll, turn)).to_matrix().to_4x4()
    return group(parts, 'card', m)


if MODE == 'emblem':
    world(rgb('#ffd9cf'), .8)
    for x, z, flip, a, b in ((-1.25, .35, 1, paper, red), (1.25, -.35, -1, black, sun)):
        box((2.3, .5, 3.6), a, (x, 0, z), round_=.36)
        plate([(px, pz * flip) for px, pz in ARROW], b, (x, -.36, z), .86, .16, .08)
    area((-5, -8, 8), (0, 0, 0), 4, 900, (1, .95, .9))
    camera((0, -18, 1.5), (0, 0, 0), 128)
    render()
elif MODE == 'world':
    # Two lift shafts in the wall: chevrons climb on the left and sink on the right.
    world(rgb('#ff7a5a'), .10)
    ground(rgb('#4a0d10'), .35, coat=.3)
    bpy.ops.mesh.primitive_plane_add(size=120, location=(0, 12, 20), rotation=(UP, 0, 0))
    last(mat('back', rgb('#7a1512'), .8), False)
    low, lamp = mat('chevron', rgb('#a5221a'), .5), mat('lamp', rgb('#ff8a5a'), .5, emit=rgb('#ff5a36'), power=.35)
    CHEVRON = [(0, 1.5), (4.2, -1.6), (4.2, -3.4), (0, -.3), (-4.2, -3.4), (-4.2, -1.6)]
    for x, flip in ((-11.5, 1), (11.5, -1)):
        for i in range(5):
            z = i * 4.4 - .4
            plate([(px, pz * flip) for px, pz in CHEVRON], lamp if i == (3 if flip > 0 else 1) else low, (x, 11.4, z + (1 if flip > 0 else -1)), 1, .35, .10)
        for s in (-1, 1):
            box((.5, 1.2, 40), mat('rail', rgb('#3a090c'), .4), (x + s * 5.2, 11.2, 18), round_=.1)
    area((-10, -6, 20), (-11, 11, 8), 8, 2600, rgb('#ffb38a'), mirrored=False)
    area((12, -6, 2), (11, 11, 5), 8, 1200, rgb('#ff6a5a'), mirrored=False)
    camera((0, -20, 7.5), (0, 8, 7.6), 40)
    render(.08)
else:
    world(rgb('#ffd2c0'), .55)
    # Light above, dark below, split on the diagonal that both words follow.
    bpy.ops.mesh.primitive_plane_add(size=90, location=(0, 14, 5), rotation=(UP, 0, 0))
    last(mat('high', rgb('#ff5638'), .9, emit=rgb('#ff4a2c'), power=.35), False)
    plate([(-30, -30), (30, -30), (30, 3.0), (-30, -4.6)], mat('low', rgb('#7d0f1c'), .9), (0, 13.4, 5.6), 1, .2, 0)
    lathe([(0, 0), (1.7, 0), (1.85, -.12), (1.85, -.9), (0, -.9)], sun, (0, 0, 2.55), 96)
    rod((0, .2, -6), (0, .2, 1.8), .55, black)

    card(-2.75, .6, 6.35, .22, -.07, '38')
    card(2.75, .6, 3.55, -.22, .07, '?', back=True)
    plate(ARROW, sun, (-3.35, -1.3, 3.35), .80, .22, .08, .15)
    plate([(x, -z) for x, z in ARROW], black, (3.35, -1.3, 7.0), .80, .22, .08, -.15)

    place = dict(loc=(0, -.1, 2.55), scale=1.02)
    figure('katze', 1, mood='staunend', tilt=(-.08, .20, .22), look=(-1.0, .9),
           hands=(local((-.42, -1.45, 4.55), **place), local((1.45, -.9, 4.1), **place)), **place)

    ink, deep = mat('title', rgb('#fffaf2'), .3, coat=.6, emit=rgb('#fff0e0'), power=.4), black
    # One word climbs, the other one sinks.
    lettering('HÖHER', 7.4, 0, -2.0, 9.15, 1.62, ink, deep, FACE, .10, lambda i: (.17 * i, 0, 1), .24)
    lettering('TIEFER', 7.4, 0, -2.0, .02, 1.62, ink, deep, FACE, .10, lambda i: (.65 - .13 * i, 0, 1), .24)
    lettering('ODER', 1.9, -2.75, -2.0, 8.35, .52, ink, deep, FACE, .06, depth=.10)

    area((-7, -11, 13), (0, 0, 5), 5, 2600, (1, .94, .86), mirrored=False)
    area((8, -7, 5), (0, 0, 4), 4, 800, rgb('#ffd0c0'), mirrored=False)
    area((0, 8, 12), (0, 0, 5), 5, 1500, rgb('#ffb090'), mirrored=False)
    camera((0, -20, 6.0), (0, 0, 5.75), 47, 19.5, 6)
    render(.05)

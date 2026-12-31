"""Punktewand: the bear slams the buzzer, the title is made of the wall's own tiles."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figures import *

random.seed(4)
setup()
FACE = 'passion-one-900.ttf'
UP = math.pi / 2

frame = mat('frame', rgb('#0b1640'), .35, .3)
blue = mat('tile', rgb('#2146d8'), .22, coat=.8, emit=rgb('#1b3fe0'), power=.22)
gone = mat('gone', rgb('#070d28'), .6)
gold = mat('gold', rgb('#ffc53d'), .3, coat=.6, emit=rgb('#ffb21f'), power=.55)
goldside = mat('goldside', rgb('#c4510e'), .4)
white = mat('white', rgb('#fff6e0'), .35, emit=rgb('#fff0cf'), power=.75)
bulb = mat('bulb', rgb('#fff1c4'), .3, emit=rgb('#ffbe4a'), power=6)
steel = mat('steel', rgb('#cfd6e4'), .18, 1)
black = mat('black', rgb('#10121c'), .28, .1, coat=.8)


def tile(x, z, w, h, label, y=3.5, size=1.0, material=blue, ink=white, side=None, depth=.05, font='big-shoulders-900.ttf'):
    """One lit tile in its dark frame. Without a label it has been played."""
    if label is None:
        box((w - .16, .2, h - .16), gone, (x, y + .75, z), round_=.12)
        return
    box((w - .16, .9, h - .16), material, (x, y, z), round_=.17)
    text(label, size, ink, (x * (.975 if depth > .1 else .985), y - .50 - depth, z - (.075 if depth > .1 else .03) * size), (UP, 0, 0), depth, .02, 1.04, side, font)


def buzzer(loc, scale, press=.0, power=.32, lamps=None):
    lamps = lamps or bulb
    parts = [
        lathe([(0, 0), (2.92, 0), (3.05, .10), (3.05, .50), (2.90, .68), (2.55, .74), (0, .74)], black),
        lathe([(2.10, .70), (2.52, .72), (2.62, .84), (2.58, 1.02), (2.42, 1.10), (2.18, 1.06)], steel),
    ]
    red = mat('red', rgb('#f0100c'), .16, coat=.7, emit=rgb('#ff0a02'), power=power) if power else mat('dead', rgb('#6d1d22'), .3, coat=.5)
    h = 1.55 - press
    side = [(2.16, .8), (2.16, 1.10)]
    top = [(2.16 * math.cos(t) ** .72, 1.10 + h * math.sin(t)) for t in [i / 40 * math.pi / 2 for i in range(1, 40)]]
    parts.append(lathe(side + top + [(0, 1.10 + h)], red))
    for i in range(14):
        a = 2 * math.pi * (i + .5) / 14
        parts.append(ball((.13,) * 3, lamps, (3.02 * math.cos(a), 3.02 * math.sin(a), .30)))
    return group(parts, 'buzzer', Matrix.Translation(loc) @ Matrix.Scale(scale, 4))


def wall_frame(w, z0, z1, y):
    box((w, .3, z1 - z0), frame, (0, y + 1.0, (z0 + z1) / 2), round_=.05)


if MODE == 'emblem':
    world(rgb('#8fa4d8'), .5)
    buzzer((0, 0, 0), 1)
    area((-4, -6, 8), (0, 0, 1), 3, 900, (1, .95, .9))
    area((5, -3, 4), (0, 0, 1), 2, 350, (.7, .8, 1))
    camera((0, -13, 5.2), (0, 0, 1.10), 86)
    render()
elif MODE in ('dead', 'armed', 'pressed'):
    # The button of the app, seen by the person standing in front of it.
    world(rgb('#8fa4d8'), .45 if MODE != 'dead' else .30)
    off = mat('off', rgb('#4a4636'), .4)
    buzzer((0, 0, 0), 1, .75 if MODE == 'pressed' else 0, {'dead': 0, 'armed': .5, 'pressed': .9}[MODE], off if MODE == 'dead' else None)
    area((-4, -5, 9), (0, 0, 1), 3, 900 if MODE != 'dead' else 420, (1, .95, .9))
    area((5, -3, 5), (0, 0, 1), 2, 350 if MODE != 'dead' else 200, (.7, .8, 1))
    camera((0, -10.5, 10.5), (0, -.05, .80), 78)
    render()
elif MODE == 'world':
    # The studio before the show: the lamp frame around the place where the app hangs its own tiles.
    world(rgb('#0a1650'), .30)
    bpy.ops.mesh.primitive_plane_add(size=120)
    last(mat('floor', rgb('#0c1a55'), .18, coat=.4), False)
    back = mat('back', rgb('#1c2f86'), .55)
    for i in range(-14, 15):
        box((1.96, .5, 16), back, (i * 2.0, 8 + .10 * (i % 2), 8), round_=.22)
    for x in (-17.3, 17.3):
        box((1.1, 1.0, 15.5), frame, (x, 5.6, 7.6), round_=.25)
        for k in range(13):
            ball((.20,) * 3, bulb, (x, 5.0, .9 + k * 1.12))
    area((0, -4, 15), (0, 8, 3), 10, 1500, rgb('#8ea6ff'))
    area((-15, 2, 9), (-8, 8, 6), 5, 800, rgb('#ffb347'))
    area((15, 2, 9), (8, 8, 6), 5, 800, rgb('#ffb347'))
    camera((0, -20, 5.2), (0, 6, 6.6), 40)
    render(.10)
else:
    world(rgb('#16245e'), .45)
    bpy.ops.mesh.primitive_plane_add(size=80)
    last(mat('floor', rgb('#101f6b'), .16, coat=.5), False)
    wall_frame(14.6, 0, 16.4, 3.5)
    C = 2.08
    for i, ch in enumerate('PUNKTE'):
        tile((i - 2.5) * C, 13.55, C, 2.75, ch, size=2.5, ink=gold, side=goldside, depth=.20, font=FACE)
    for i, ch in enumerate('WAND'):
        tile((i - 1.5) * C * 1.5, 10.55, C * 1.5, 3.1, ch, size=3.05, ink=gold, side=goldside, depth=.20, font=FACE)
    dark = {(0, 0), (4, 0), (1, 1), (5, 1), (0, 2), (4, 2), (2, 0), (1, 3)}
    for row in range(4):
        for col in range(6):
            tile((col - 2.5) * C, 7.95 - row * 2.02, C, 1.98, None if (col, row) in dark else str((row + 1) * 100), size=1.42)
    for side in (-1, 1):
        for k in range(15):
            ball((.17,) * 3, bulb, (side * 6.62, 3.0, .7 + k * 1.03))

    AT, S = (-.95, -4.4, 0), .98
    buzzer(AT, S, .42)
    place = dict(loc=(1.25, -2.5, 1.75), turn=-.34, lean=(.20, -.24), scale=1.52)
    figure('baer', 2, mood='lachend', tilt=(-.10, .16, .10), look=(-.5, -.6),
           hands=(local((AT[0] + .25, AT[1] + .25, 2.52), **place), (1.55, -.10, 2.75)),
           feet=((-.55, .45, -.05), (.62, .15, .30)), **place)
    area((-7, -11, 13), (0, -2, 4), 4, 2300, (1, .90, .76), mirrored=False)
    area((8, -7, 8), (1, -2, 5), 2.5, 900, rgb('#8fb0ff'))
    area((4, 2.2, 11), (1, -2, 5), 2.5, 1300, rgb('#ffc36a'), 1.5, mirrored=False)
    area((AT[0], AT[1] + .1, 3.0), (1.0, -2.4, 5.5), 2.2, 120, rgb('#ff3a18'), mirrored=False)
    area((0, -9, 17), (0, 3.5, 11.5), 5, 1000, (1, .97, .9), mirrored=False)
    camera((0, -17.4, 3.2), (0, 0, 5.72), 39.4, 14.2, 5.6)
    render(.10)

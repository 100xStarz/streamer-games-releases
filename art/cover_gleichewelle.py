"""Gleiche Welle: two with headphones, one thought, and between them the dial from 1 to 10."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figures import *

setup()
UP = math.pi / 2
FACE = 'righteous-400.ttf'
BANDS = ['#5a2410', '#d9541e', '#f59a23', '#ffd98a', '#1f9a8f']
cream = mat('cream', rgb('#fff1d2'), .35, coat=.5)
dark = mat('dark', rgb('#2a120a'), .35, coat=.5)
orange = mat('orange', rgb('#ec5a1c'), .3, coat=.7)


def waves(y, z0, width, count, length, amp, dim=1.0, depth=.25):
    """Broad stripes that run across like a wave, each a little in front of the next."""
    for k in range(count):
        top = lambda x: z0 - k * width + amp * math.sin(x * 2 * math.pi / length)
        xs = [i * .5 - 32 for i in range(129)]
        c = tuple(v * dim for v in rgb(BANDS[k % len(BANDS)]))
        plate([(x, top(x)) for x in xs] + [(x, top(x) - width - .4) for x in xs[::-1]], mat('band', c, .7), (0, y - k * depth, 0), 1, depth / 2, .03)


def dial(at, r, turn, numbers=True):
    """Half a round dial. The needle points at `turn`, a number from 1 to 10."""
    parts = []
    angle = lambda n: math.radians(172 - (n - 1) * 164 / 9)
    arc = [(r * math.cos(math.radians(a)), r * math.sin(math.radians(a))) for a in range(0, 181, 3)]
    parts.append(plate([(r * 1.16, -.55), *[(x * 1.16, z * 1.16) for x, z in arc], (-r * 1.16, -.55)], orange, (0, .22, 0), 1, .40, .12))
    parts.append(plate([(r * 1.0, -.10), *arc, (-r, -.10)], mat('scale', rgb('#fff1d2'), .5, emit=rgb('#ffe2a4'), power=.55), (0, -.30, 0), 1, .06, .02))
    for n in range(1, 11):
        a = angle(n)
        p = Vector((math.cos(a), 0, math.sin(a)))
        parts.append(rod(p * r * .93 + Vector((0, -.40, 0)), p * r * .84 + Vector((0, -.40, 0)), .035 * r / 2.4, dark))
        if numbers:
            parts.append(text(str(n), .40 * r / 2.4 * (1.25 if n == turn else 1), orange if n == turn else dark, p * r * .70 + Vector((0, -.40, 0)), (UP, 0, 0), .02, .005, .9, None, FACE))
    a = angle(turn)
    tip, side = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))
    hand = mat('needle', rgb('#0f8b82'), .25, coat=.8, emit=rgb('#0fb0a4'), power=.3)
    end = r * (.56 if numbers else .86)
    pts = [tip * end, side * .13 * r / 2.4, -side * .13 * r / 2.4]
    parts.append(plate([(p.x, p.z) for p in pts], hand, (0, -.58, 0), 1, .07, .05))
    parts.append(ball((.34 * r / 2.4,) * 3, hand, (0, -.58, .02)))
    return group(parts, 'dial', Matrix.Translation(at))


def phones(color):
    """Headphones, in the space of a figure."""
    band, pad = mat('phones', color, .3, coat=.7), dark
    top = tube([(-1.22, 0, 2.75), (-1.20, 0, 3.55), (-.55, 0, 4.02), (.55, 0, 4.02), (1.20, 0, 3.55), (1.22, 0, 2.75)], .12, band)
    cups = [o for s in (-1, 1) for o in (ball((.24, .46, .50), band, (s * 1.30, -.05, 2.70)), ball((.16, .38, .42), pad, (s * 1.12, -.06, 2.70)))]
    return [*top, *cups]


if MODE == 'emblem':
    world(rgb('#ffe9c8'), .8)
    dial((0, 0, -1.2), 2.4, 7, False)
    area((-5, -8, 8), (0, 0, 0), 4, 900, (1, .95, .88))
    camera((0, -18, .4), (0, 0, .12), 100)
    render()
elif MODE == 'world':
    # The wall of an old radio studio: the wave runs through it, below stands the dark desk.
    world(rgb('#ffb070'), .10)
    waves(14, 13.5, 1.9, 9, 26, 2.2, .42)
    bpy.ops.mesh.primitive_plane_add(size=140, location=(0, 14.6, 20), rotation=(UP, 0, 0))
    last(mat('back', tuple(v * .5 for v in rgb('#4a1d0e')), .9), False)
    area((-14, -10, 22), (-6, 14, 10), 6, 4200, rgb('#ffd9a0'), mirrored=False)
    area((16, -8, 6), (8, 14, 4), 6, 900, rgb('#ff9a5a'), mirrored=False)
    camera((0, -20, 7.5), (0, 8, 7.5), 40)
    render(.06)
else:
    world(rgb('#ffe2b4'), .60)
    bpy.ops.mesh.primitive_plane_add(size=120, location=(0, 15, 20), rotation=(UP, 0, 0))
    last(mat('back', rgb('#ffd98a'), .9), False)
    waves(13, 8.4, 1.75, 9, 15, 1.5, 1.0)

    dial((0, -2.0, .35), 2.95, 7)
    for s, kind, color, mood, c in ((-1, 'baer', 1, 'lachend', '#fff1d2'), (1, 'stier', 5, 'lachend', '#fff1d2')):
        place = dict(loc=(s * 2.1, .8, 2.15), turn=s * -.16, lean=(0, s * -.05), scale=1.15)
        figure(kind, color, mood=mood, look=(-s * .4, .5), extras=phones(rgb(c)),
               hands=[local(p, **place) for p in sorted(((s * 1.1, -1.75, 3.75), (s * 3.35, -1.75, 2.55)))], **place)
    # One cloud for both heads, and in it an ice cream.
    puff = mat('puff', rgb('#fffdf6'), .8, emit=rgb('#fff6e4'), power=.25)
    melt([ball((r, .42, r * .92), puff, (x, .2, z)) for x, z, r in ((0, 7.95, 1.0), (-.85, 7.85, .70), (.85, 7.85, .70), (-.35, 8.5, .58), (.45, 8.45, .56), (0, 7.4, .66))], .05, 6)
    for s in (-1, 1):
        ball((.26, .22, .24), puff, (s * .40, -.3, 6.72))
        ball((.16, .14, .15), puff, (s * .66, -.5, 6.34))
    cone(.02, .85, .36, mat('waffle', rgb('#d98a3a'), .6), (0, -.45, 7.18))
    ball((.42, .34, .38), mat('berry', rgb('#ff5d7a'), .35, coat=.5), (0, -.45, 8.16))
    ball((.30, .26, .28), mat('mint', rgb('#58d6bd'), .35, coat=.5), (0, -.45, 8.62))

    ink, deep = mat('title', rgb('#fff6e0'), .3, coat=.6, emit=rgb('#ffedc8'), power=.35), mat('depth', rgb('#7a2b10'), .4)
    # The letters ride on the wave.
    ride = lambda n, p: lambda i: (.22 * math.sin(2 * math.pi * i / (n - 1) + p), .16 * math.cos(2 * math.pi * i / (n - 1) + p) * -1, 1)
    lettering('GLEICHE', 7.6, 0, -2.0, 11.12, 1.4, ink, deep, FACE, .14, ride(7, 0))
    lettering('WELLE', 6.0, 0, -2.0, 9.28, 1.35, ink, deep, FACE, .14, ride(7, 0))

    area((-7, -11, 13), (0, 0, 5), 5, 2500, (1, .94, .84), mirrored=False)
    area((8, -7, 6), (0, 0, 4), 4, 700, rgb('#ffe0c0'), mirrored=False)
    area((0, 9, 14), (0, 0, 5), 5, 1200, rgb('#ffc890'), mirrored=False)
    camera((0, -20, 6.4), (0, 0, 6.15), 44, 19.5, 6)
    render(.05)

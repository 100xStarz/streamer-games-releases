"""Werwölfe: villagers sit around the fire at night. The hare looks harmless, its shadow does not."""
import random

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figures import *

random.seed(4)
setup()
UP = math.pi / 2
NIGHT = MODE != 'day'

# The outline of a howling wolf, sitting, and of a wolf that is about to jump at somebody.
HOWL = [
    (-1.30, 0), (-1.02, 0), (-.96, .20), (-.80, .62), (-.52, .80), (-.10, .74), (.14, .44), (.16, 0), (.46, 0), (.46, .16), (.38, .24), (.46, .70),
    (.62, 1.16), (.74, 1.62), (.98, 2.02), (1.42, 2.44), (1.36, 2.56), (1.20, 2.52), (1.08, 2.50), (.78, 2.36), (.44, 2.46), (.02, 2.78), (.16, 2.22),
    (.10, 1.92), (-.06, 1.56), (-.42, 1.28), (-.88, 1.10), (-1.24, .82), (-1.42, .46), (-1.86, .20), (-2.20, .24), (-2.02, .02), (-1.62, -.04),
]
WOLF = [
    (-2.0, -3.2), (-2.05, -1.9), (-1.75, -1.0), (-2.1, -.75), (-1.55, -.35), (-1.9, .05), (-1.35, .30), (-1.6, .75), (-1.05, .95), (-1.12, 1.45),
    (-.92, 2.75), (-.38, 1.98), (.02, 1.96), (.16, 2.62), (.52, 1.72), (.86, 1.38), (1.62, 1.12), (2.18, .98), (2.30, .74), (2.10, .60),
    (1.98, .28), (1.84, .58), (1.52, .54), (1.42, .24), (1.28, .52), (.92, .42), (.80, .20), (1.08, .02), (1.18, .24), (1.32, -.02), (1.62, .02),
    (1.72, .22), (1.84, -.04), (1.70, -.26), (1.12, -.42), (.72, -.62), (.50, -1.05), (1.05, -1.25), (1.75, -.95), (2.05, -.35), (2.10, .02), (2.30, -.40),
    (2.52, -.05), (2.55, -.50), (2.86, -.25), (2.72, -.72), (3.02, -.70), (2.62, -1.15), (2.05, -1.85), (1.35, -2.2), (1.30, -3.2),
]

wall = mat('wall', rgb('#6d5a52') if NIGHT else rgb('#e9d8bd'), .85)
beam = mat('beam', rgb('#2c1c1c') if NIGHT else rgb('#6a4128'), .7)
roof = mat('roof', rgb('#39324a') if NIGHT else rgb('#a8452e'), .75)
glow = mat('window', rgb('#ffb347'), .4, emit=rgb('#ff9a2e'), power=5 if NIGHT else 0) if NIGHT else mat('window', rgb('#3d5a70'), .15)


def house(x, y, w, h, turn=0, lean=0, windows=(), door=None, deep=1.7):
    """Half-timbered, a little crooked, its gable to the front."""
    parts, e = [box((w, deep, h), wall, (0, 0, h / 2), round_=.05)], w * .5 + .32
    parts.append(plate([(-w / 2, 0), (w / 2, 0), (0, w * .82)], wall, (0, 0, h - .02), 1, deep / 2 - .06, .04))
    for s in (-1, 1):
        a = math.atan2(w * .82, w / 2)
        long = math.hypot(w / 2, w * .82) + .42
        mid = Vector((s * (w / 4 + .10), 0, h + w * .41 - .02))
        parts.append(box((long, deep + .5, .16), roof, mid + Vector((s * .10, 0, .02)), (0, s * a, 0), .05))
    front = -deep / 2 - .03
    for s in (-1, 1):
        parts.append(box((.14, .10, h), beam, (s * (w / 2 - .07), front, h / 2), round_=.02))
        parts.append(rod((s * (w / 2 - .1), front, h * .5), (s * w * .22, front, h - .05), .05, beam))
    for z in (.07, h * .5, h - .05):
        parts.append(box((w, .10, .13), beam, (0, front, z), round_=.02))
    parts.append(box((.30, .30, 1.0), beam, (w * .24, .2, h + w * .72), round_=.04))
    for wx, wz in windows:
        parts += [box((.44, .08, .52), glow, (wx, front - .01, wz), round_=.02), box((.56, .10, .08), beam, (wx, front - .04, wz - .30), round_=.02), box((.05, .06, .52), beam, (wx, front - .06, wz), round_=.01), box((.44, .06, .05), beam, (wx, front - .06, wz), round_=.01)]
    if door is not None:
        parts.append(box((.62, .10, 1.1), beam, (door, front - .02, .55), round_=.06))
    return group(parts, 'house', Matrix.Translation((x, y, 0)) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(lean, 4, 'Y'))


def fir(x, y, s, m):
    rod((x, y, 0), (x, y, .5 * s), .12 * s, beam)
    for k in range(4):
        cone((1.0 - k * .2) * s, 1.15 * s, .02, m, (x, y, (.35 + k * .62) * s))


def moon(loc, r, power):
    ball((r,) * 3, mat('moon', rgb('#ffe9c2'), .9, emit=rgb('#ffdf9e'), power=power), loc, detail=2)
    spot = mat('crater', rgb('#e8b878'), .9, emit=rgb('#f2bd6e'), power=power * .82)
    for x, z, q in ((-.48, .32, .20), (.46, .49, .13), (.60, -.11, .22), (-.60, -.22, .13), (.10, .70, .11), (-.10, -.60, .16), (.06, .10, .09)):
        at = Vector((x, -math.sqrt(1 - x * x - z * z), z))
        o = ball((q * r, q * r, .012 * r), spot)
        o.rotation_euler, o.location = at.to_track_quat('Z', 'Y').to_euler(), Vector(loc) + at * r


if MODE in ('emblem', 'moon'):
    world(rgb('#6a78b0'), .6)
    moon((0, 2, 0), 3.0, 1.0)
    if MODE == 'emblem':
        plate(HOWL, mat('fur', rgb('#1a1630'), .5), (.38, -1.6, -2.0), 1.18, .20, .06, soft=2)
    area((-6, -8, 7), (0, 0, 0), 4, 700, (1, .95, .9))
    camera((0, -18, 0), (0, 0, 0), 96)
    render()
elif MODE in ('world', 'day'):
    # The same village twice, by night and in the low sun. The moon is a picture of its own.
    if NIGHT:
        world(rgb('#5a72b8'), .6)
        sky(60, '#3f4f86', '#1b2654', '#0a1030', -12, 46, .8)
        ground(rgb('#26304a'), .85)
        firs = mat('firs', rgb('#141d33'), .9)
    else:
        world(rgb('#bcd8ee'), .55)
        sky(60, '#ffdca0', '#6fb1d8', '#1d63a4', -12, 46, .62)
        ground(rgb('#5f7a3a'), .9)
        firs = mat('firs', rgb('#2c5a3c'), .9)
    for x, y, r, h in ((-26, 44, 22, 8.5), (6, 52, 26, 7), (30, 42, 20, 10)):
        ball((r, 6, h), firs, (x, y, 0), detail=2)
    house(-13.0, 6, 5.2, 4.2, .30, .02, ((-1.2, 3.1), (1.2, 3.1), (1.2, 1.2)), -.9, 3)
    house(-7.6, 13, 4.2, 3.4, .16, -.03, ((-.9, 2.5), (.9, 2.5)), .1, 3)
    house(-2.6, 20, 4.0, 3.0, .05, .02, ((0, 2.1),), None, 3)
    house(3.2, 21, 4.2, 3.6, -.05, -.02, ((-.9, 2.6), (.9, 2.6)), None, 3)
    house(8.6, 13, 4.6, 3.6, -.16, .03, ((-1.0, 2.6), (1.0, 2.6)), -.2, 3)
    house(14.2, 6, 5.4, 4.6, -.30, -.02, ((-1.3, 3.4), (1.3, 3.4), (-1.3, 1.3)), .8, 3)
    for x, y, s in ((-20, 12, 2.4), (-17.5, 17, 2.0), (-10.5, 21, 1.8), (12.6, 21, 2.0), (18.8, 14, 2.3), (21, 9, 2.6), (-5.6, 27, 1.6), (6.6, 28, 1.7)):
        fir(x, y, s, firs)
    # The well in the middle of the square.
    lathe([(0, .2), (.75, .2), (.75, .95), (1.0, .95), (1.0, 0)], mat('stone', rgb('#565c78') if NIGHT else rgb('#a9a294'), .9), (.4, 8.5, 0), 40)
    for s in (-1, 1):
        rod((.4 + s * .85, 8.5, .8), (.4 + s * .85, 8.5, 2.5), .08, beam)
    plate([(-1.35, 0), (1.35, 0), (0, .9)], roof, (.4, 8.5, 2.45), 1, .7, .05)
    if NIGHT:
        area((16, 40, 34), (-4, 4, 0), 3, 26000, rgb('#8fb0ff'), mirrored=False)
        area((-16, -10, 22), (0, 12, 1), 6, 9000, rgb('#6f86d8'), mirrored=False)
        for x, y in ((-12, 2.6), (-7, 10), (8.4, 10), (13, 2.6), (-2.6, 17), (3.2, 18)):
            area((x, y, 2.4), (x, y - 3, 0), 1.4, 320, rgb('#ff9a3c'), mirrored=False)
    else:
        l = bpy.data.lights.new('sun', 'SUN')
        l.energy, l.angle, l.color = 3.2, .02, rgb('#ffd9a0')
        add(l, 'sun', None).rotation_euler = Vector((1.0, .55, -.42)).to_track_quat('-Z', 'Y').to_euler()
    camera((0, -20, 5.4), (0, 6, 4.6), 34)
    render(.08)
else:
    world(rgb('#4a5fae'), .42)
    sky(30, '#4b5ea6', '#1c2a63', '#0a0f2c', -6, 30, .8)
    ground(rgb('#2b2a4a'), .8)
    moon((-6.6, 24, 10.6), 1.55, 1.3)
    firs = mat('firs', rgb('#101733'), .9)
    for x, y, s in ((-6.5, 12, 2.0), (-8.6, 15, 2.4), (7.4, 12, 2.1), (9.0, 15, 2.4)):
        fir(x, y, s, firs)
    # The gable wall behind the fire is the screen for the shadow.
    house(0, 6.4, 8.6, 6.4, 0, 0, (), None, 1.6)
    shade = bpy.data.materials.new('shade')
    shade.use_nodes = True
    nodes, links = shade.node_tree.nodes, shade.node_tree.links
    nodes.clear()
    clear, out = nodes.new('ShaderNodeBsdfTransparent'), nodes.new('ShaderNodeOutputMaterial')
    clear.inputs[0].default_value = (.055, .03, .06, 1)
    links.new(clear.outputs[0], out.inputs[0])
    o = plate(WOLF, shade, (-.75, 5.32, 5.55), 1.50, 0, 0, soft=2)
    o.visible_shadow = False

    # The fire.
    log = mat('log', rgb('#5a3423'), .8)
    for a in (0, 1.05, 2.1):
        c, s = math.cos(a), math.sin(a)
        rod((-1.0 * c, -.4 - .9 * s, .18), (1.0 * c, -.4 + .9 * s, .34), .20, log)
    for i in range(11):
        a = 2 * math.pi * i / 11
        ball((.30, .26, .22), mat('stone', rgb('#595a78'), .9), (1.55 * math.cos(a), -.4 + 1.35 * math.sin(a), .12))
    FLAME = [(0, 2.3), (.16, 1.75), (.46, 1.45), (.44, 1.05), (.72, 1.25), (.80, .70), (.58, .16), (.24, -.06), (-.24, -.06), (-.60, .18), (-.78, .72), (-.56, 1.08), (-.50, .86), (-.30, 1.25), (-.26, 1.75)]
    for size, y, c, p in ((1.05, -.40, '#f2400a', 1.0), (.74, -.62, '#ff8a12', 1.3), (.44, -.80, '#ffd75a', 1.6)):
        plate(FLAME, mat('fire', (0, 0, 0), 1, emit=rgb(c), power=p), (0, y - .5, .22), size, .10, .12, soft=2)
    for _ in range(9):
        ball((.05,) * 3, mat('spark', rgb('#ffb347'), .5, emit=rgb('#ffa030'), power=7), (random.choice((-1, 1)) * random.uniform(1.2, 2.0), -.4, random.uniform(1.8, 4.6)))

    # The hare sits right behind it, as innocent as can be. The others look at one another.
    trunk = lambda x, y, turn: group([rod((-1.2, 0, .38), (1.2, 0, .38), .38, log)], 'trunk', Matrix.Translation((x, y, 0)) @ Matrix.Rotation(turn, 4, 'Z'))
    trunk(0, 2.5, 0)
    figure('hase', 9, (0, 2.35, .35), mood='froh', tilt=(.02, .10, 0), look=(.6, .5), hands=((-.30, -.80, 1.15), (.30, -.80, 1.15)), feet=((-.45, -.95, .15), (.45, -.95, .15)), scale=1.0)
    trunk(-3.0, .6, .95)
    figure('baer', 8, (-2.85, .7, .10), .70, mood='angst', tilt=(0, -.06, .15), look=(.9, .4), hands=((-.55, -.95, 1.5), (.55, -.95, 1.5)), feet=((-.45, -.95, .15), (.45, -.95, .15)))
    trunk(3.0, .6, -.95)
    figure('katze', 3, (2.85, .7, .10), -.70, mood='grimmig', tilt=(0, .06, -.15), look=(-.9, .3), hands=((-1.0, -.75, 1.9), (.75, -.55, 1.0)), feet=((-.45, -.95, .15), (.45, -.95, .15)))

    ink = mat('title', rgb('#fff1d6'), .35, coat=.5, emit=rgb('#ffe2ac'), power=.55)
    lettering('Werwölfe', 7.7, 0, -1.8, 9.6, 1.95, ink, mat('depth', rgb('#8e2a1a'), .5), 'grenze-gotisch-900.ttf', .06)

    fire = bpy.data.lights.new('fire', 'POINT')
    fire.energy, fire.color, fire.shadow_soft_size = 1000, rgb('#ff8a3a'), .5
    add(fire, 'fire', None, (0, -1.6, 2.0))
    area((0, 1.2, 1.2), (-.2, 5.5, 5.6), 1.2, 3800, rgb('#ffa860'), mirrored=False)
    area((-9, 12, 15), (0, 1, 2), 3, 4200, rgb('#8fa8ff'), mirrored=False)
    area((0, -13, 8), (0, 0, 3), 6, 900, rgb('#ffb98a'), mirrored=False)
    area((0, -10, 14), (0, -1.8, 11), 5, 420, (1, .95, .88), mirrored=False)
    camera((0, -20, 7.6), (0, 0, 5.55), 46, 20, 5)
    render(.14)

"""Eingeschult: the bull on the first day of school, with the big paper cone full of sweets, in front of the chalkboard."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figures import *

random.seed(13)
setup()
UP = math.pi / 2
FACE = 'titan-one-400.ttf'
DIM = MODE == 'world'
chalk = mat('chalk', rgb('#fdfbf0'), .9, emit=rgb('#fdfbf0'), power=.12 if DIM else .35)
yellow = mat('chalk2', rgb('#ffd95a'), .9, emit=rgb('#ffd95a'), power=.12 if DIM else .4)
wood = mat('wood', rgb('#c17a3c') if not DIM else rgb('#8a5429'), .45, coat=.3)
slate = mat('slate', rgb('#1f6b4c') if not DIM else rgb('#1b5740'), .85)


def star(r, n=5, inner=.5):
    return [(r * (1 if i % 2 == 0 else inner) * math.sin(math.pi * i / n), r * (1 if i % 2 == 0 else inner) * math.cos(math.pi * i / n)) for i in range(2 * n)]


def sweets(h, r):
    """The cone stands on its tip at the origin."""
    blue, red = mat('cone', rgb('#2c6bed'), .35, coat=.6), mat('ribbon', rgb('#f0433f'), .45, coat=.3)
    gold, tissue = mat('star', rgb('#ffcf3a'), .3, coat=.6, emit=rgb('#ffc21f'), power=.2), mat('tissue', rgb('#ffe38a'), .8)
    parts = [lathe([(.01, 0), (.10, .03), (r * .5, h * .46), (r, h), (r * .97, h + .05)], blue)]
    # Crepe paper, gathered by the ribbon, open above it.
    n = 168
    rows = [(r * .97, h, .02), (r * .70, h + .34, .05), (r * .80, h + .56, .09), (r * 1.12, h + .98, .17)]
    verts = [((q + w * math.cos(14 * a)) * math.cos(a), (q + w * math.cos(14 * a)) * math.sin(a), z + w * .6 * math.sin(7 * a)) for q, z, w in rows for a in (2 * math.pi * i / n for i in range(n))]
    faces = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(rows) - 1) for i in range(n)]
    me = bpy.data.meshes.new('crepe')
    me.from_pydata(verts, [], faces)
    for f in me.polygons:
        f.use_smooth = True
    o = add(me, 'crepe', tissue)
    s = o.modifiers.new('s', 'SUBSURF')
    s.levels = s.render_levels = 2
    o.modifiers.new('t', 'SOLIDIFY').thickness = .03
    parts.append(o)
    bpy.ops.mesh.primitive_torus_add(major_radius=r * .74, minor_radius=.10, location=(0, 0, h + .36), major_segments=72, minor_segments=20)
    parts.append(last(red))
    for side in (-1, 1):
        parts.append(ball((.34, .12, .22), red, (side * .36, -r * .74 - .10, h + .40), (0, side * -.35, 0)))
        parts.append(box((.17, .05, .62), red, (side * .17, -r * .78 - .08, h + .04), (.16, side * -.25, 0), round_=.02))
    parts.append(ball((.15, .14, .15), red, (0, -r * .74 - .16, h + .37)))
    for x, y, z, q, c in ((-.34, .1, .80, .30, '#ff6fa5'), (.32, -.05, .86, .32, '#5fd07a'), (0, -.35, .78, .27, '#ff8a3d'), (.02, .35, .98, .30, '#a05cf0')):
        parts.append(ball((q, q, q), mat('sweet', rgb(c), .15, coat=1), (x * r, y * r, h + z)))
    for t, a, q in ((.34, -1.50, .15), (.53, -1.95, .20), (.62, -1.08, .22), (.82, -1.62, .27), (.86, -2.35, .22), (.88, -.62, .22)):
        rad = r * t + .035
        p = plate(star(q, 5, .48), gold, (rad * math.cos(a), rad * math.sin(a), h * t), 1, .02, .015)
        p.rotation_euler = (UP - math.atan2(r, h), 0, a + UP)
        parts.append(p)
    return parts


def standing(tip, end, h, r):
    """The cone from its tip on the floor to where its opening points."""
    tip, d = Vector(tip), (Vector(end) - Vector(tip)).normalized()
    turn = Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4()
    return group(sweets(h, r), 'cone', Matrix.Translation(tip) @ turn)


def board(w, h, at, frame=.34):
    x, y, z = at
    box((w, .14, h), slate, at, round_=.02)
    for dz in (-1, 1):
        box((w + 2 * frame, .34, frame), wood, (x, y - .06, z + dz * (h + frame) / 2), round_=.07)
    for dx in (-1, 1):
        box((frame, .34, h + .1), wood, (x + dx * (w + frame) / 2, y - .06, z), round_=.07)
    box((w * .9, .55, .12), wood, (x, y - .34, z - h / 2 - frame * .55), round_=.04)


def scribble(points, y, m=chalk, r=.035):
    tube([(x, y, z) for x, z in points], r, m)


def corners(points, y, m=chalk, r=.035):
    for a, b in zip(points, points[1:] + points[:1]):
        scribble([a, b], y, m, r)


def books(x, y, colors, w=1.9, z=0):
    for i, c in enumerate(colors):
        turn, t = random.uniform(-.22, .22), .36
        m = mat('book', rgb(c), .45, coat=.3)
        pages = mat('pages', rgb('#fff3d9'), .8)
        for dz in (-.15, .15):
            box((w, 1.35, .06), m, (x, y, z + t / 2 + dz), (0, 0, turn), .02)
        box((w - .1, 1.25, .26), pages, (x + .03, y, z + t / 2), (0, 0, turn), .02)
        box((.06, 1.35, .36), m, (x - w / 2 * math.cos(turn), y - w / 2 * math.sin(turn), z + t / 2), (0, 0, turn), .02)
        z += t
    return z


def apple(x, y, z, s=1):
    lathe([(.0, .08 * s), (.20 * s, .0), (.42 * s, .18 * s), (.50 * s, .46 * s), (.40 * s, .74 * s), (.20 * s, .82 * s), (0, .70 * s)], mat('apple', rgb('#e2332d'), .2, coat=.9), (x, y, z))
    tube([(x, y, z + .68 * s), (x + .03, y, z + .9 * s), (x + .12 * s, y, z + 1.08 * s)], .04 * s, mat('stem', rgb('#6a3d1f'), .8))
    ball((.20 * s, .05 * s, .10 * s), mat('leaf', rgb('#56b53f'), .5), (x + .28 * s, y, z + .98 * s), (0, -.4, 0))


def globe(x, y, z, s):
    ball((s, s, s), mat('sea', rgb('#2f7fb8'), .3, coat=.6), (x, y, z + s * 1.55))
    land = mat('land', rgb('#6fae4b'), .6)
    for a, b, q in ((-1.9, .3, .46), (-1.2, -.1, .40), (-.9, .5, .36), (-1.6, -.55, .34), (-2.3, -.1, .3)):
        p = Vector((math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b))) * s * .86
        ball((q * s,) * 3, land, (x + p.x, y + p.y, z + s * 1.55 + p.z))
    rod((x, y, z + .1), (x, y, z + s * .6), .09 * s, wood)
    lathe([(0, .0), (.6 * s, .0), (.55 * s, .14 * s), (0, .2 * s)], wood, (x, y, z))


if MODE == 'emblem':
    world(rgb('#dfe9ff'), .8)
    standing((-.95, 0, -2.25), (1.05, -.5, 2.0), 3.2, 1.12)
    area((-5, -8, 8), (0, 0, 0), 4, 950, (1, .96, .9))
    camera((0, -18, 1.2), (.16, 0, -.02), 124)
    render()
elif MODE == 'world':
    # The same classroom in the evening, only the lamp over the board is on.
    world(rgb('#a07c5c'), .26)
    box((90, .3, 40), mat('wall', rgb('#7a5a42'), .9), (0, 9, 12), round_=0)
    box((90, .5, 5.4), mat('panelling', rgb('#4e2f1c'), .6), (0, 8.8, -.3), round_=0)
    box((90, .7, .3), wood, (0, 8.7, 2.5), round_=.05)
    box((90, 60, .2), mat('floor', rgb('#5b3720'), .5, coat=.2), (0, -12, -3.1), round_=0)
    board(22, 9.0, (0, 8.5, 8.6), .45)
    y = 8.36
    for s, x, z, size, m in (('A B C', -7.0, 11.3, 1.7, chalk), ('1 2 3', 7.4, 11.3, 1.7, yellow)):
        text(s, size, m, (x, y, z), (UP, 0, 0), .01, .004, 1, None, FACE)
    corners([(5.6, 5.7), (9.2, 5.7), (5.6, 8.4)], y)
    scribble([(-9.6 + i * .28, 7.1 + .8 * math.sin(i * .62)) for i in range(20)], y, yellow)
    top = books(-16.6, 6.5, ('#2c6bed', '#e2a32d', '#c8373a'), 3.0, 2.6)
    apple(-16.6, 6.3, top, 1.1)
    globe(16.8, 6.6, 2.6, 1.9)
    box((6.4, 3, .3), wood, (-16.6, 7.2, 2.4), round_=.06)
    box((6.4, 3, .3), wood, (16.8, 7.2, 2.4), round_=.06)
    for x in (-13, 0, 13):
        box((8, 3.4, .35), mat('desk', rgb('#8f5a2e'), .4, coat=.4), (x, -3.5, -.3), round_=.1)
        for dx in (-3.4, 3.4):
            rod((x + dx, -3.5, -3), (x + dx, -3.5, -.4), .13, mat('leg', rgb('#39424e'), .4, .6))
    area((0, 1, 19), (0, 9, 6), 7, 2600, rgb('#ffd9a0'), mirrored=False)
    camera((0, -20, 5.5), (0, 8, 6.2), 37)
    render(.06)
else:
    world(rgb('#fff0d8'), .62)
    box((60, .3, 40), mat('wall', rgb('#ffc968'), .9), (0, 4.4, 10), round_=0)
    box((60, 40, .2), mat('floor', rgb('#d98a48'), .45, coat=.3), (0, -10, -.1), round_=0)
    for x in range(-12, 13):
        box((.03, 40, .02), mat('gap', rgb('#a8612b'), .8), (x * 1.3 + .4, -10, .0), round_=0)
    board(9.6, 9.5, (0, 4.0, 8.5), .42)
    y = 3.88
    corners([(-4.2, 4.9), (-3.0, 4.9), (-4.2, 6.2)], y, yellow, .045)
    text('1+1=2', .85, chalk, (3.3, y, 7.5), (UP, 0, .0), .01, .004, 1, None, FACE)
    scribble([(3.0 + .55 * math.cos(a), 5.9 + .55 * math.sin(a)) for a in (2 * math.pi * i / 24 for i in range(25))], y, yellow, .045)
    for i in range(8):
        a = math.pi * i / 4
        scribble([(3.0 + q * math.cos(a), 5.9 + q * math.sin(a)) for q in (.75, .9, 1.05)], y, yellow, .045)

    tip, end = (1.15, -2.3, .05), (2.25, -1.5, 5.0)
    standing(tip, end, 3.75, 1.22)
    at = lambda t: Vector(tip) + (Vector(end) - Vector(tip)) * t
    place = dict(loc=(-.75, -.5, 0), turn=.12, lean=(0, .03), scale=1.38)
    strap = mat('strap', rgb('#e5533d'), .5)
    s = [*tube([(-.48, -.32, 1.86), (-.52, -.62, 1.35), (-.60, -.48, .80)], .09, strap), *tube([(.48, -.32, 1.86), (.52, -.62, 1.35), (.60, -.48, .80)], .09, strap), box((1.5, .7, 1.6), strap, (0, .85, 1.35), round_=.2)]
    figure('stier', 1, mood='lachend', tilt=(.02, .08, .10), look=(.4, .2), extras=s,
           hands=(local(at(.30) + Vector((-.72, -.50, .05)), **place), local(at(.50) + Vector((-.35, .55, .1)), **place)), **place)
    top = books(-3.3, -2.2, ('#2c8f5a', '#e2a32d', '#c8373a'), 2.1)
    apple(-3.25, -2.3, top, 1.0)

    deep = mat('deep', rgb('#d8432e'), .5)
    lettering('EIN', 4.3, 0, 2.2, 10.35, 2.0, chalk, deep, FACE, .16, lambda i: ((0, .12, .04)[i], (-.07, .03, .07)[i], 1), .24)
    lettering('GESCHULT', 8.7, 0, 2.2, 8.05, 1.85, yellow, deep, FACE, .10, lambda i: (.10 * math.sin(i * 1.9), .05 * math.sin(i * 2.6), 1), .24)
    area((-9, -11, 14), (0, 0, 4), 4, 3600, (1, .92, .8), mirrored=False)
    area((9, -9, 7), (0, 0, 4), 5, 900, rgb('#cfe4ff'), mirrored=False)
    camera((0, -20, 5.4), (0, 0, 6.1), 45, 19.5, 6)
    render(.08)

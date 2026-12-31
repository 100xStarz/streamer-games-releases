"""Stadt Land Fluss: the fox draws a town, hills and a river onto the answer sheet, and they grow out of it."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figures import *

random.seed(7)
setup()
UP = math.pi / 2
FACE = 'alfa-slab-one-400.ttf'
DIM = MODE == 'world'
paper = mat('paper', rgb('#fbfdff') if not DIM else rgb('#c9d8d2'), .75)
rule = mat('rule', rgb('#8cc3ea') if not DIM else rgb('#6fa3a8'), .8)
margin = mat('margin', rgb('#ff6b5e'), .8)
water = mat('water', rgb('#1f8fe8'), .12, coat=1, emit=rgb('#1f8fe8'), power=.15)
grass = [mat('grass', rgb(c), .8) for c in ('#55b845', '#3f9e3c', '#7ccb4a')]
window = mat('window', rgb('#ffe08a'), .5, emit=rgb('#ffcf5a'), power=1.2)
wood = mat('wood', rgb('#7a4a2a'), .7)


def sheet(w, d, step=.95):
    """The sheet lies on the ground, ruled across, with a red margin on the left."""
    box((w, d, .16), paper, (0, d / 2 - 3.4, -.08), round_=.05)
    for i in range(int(d / step)):
        box((w - .1, .05, .02), rule, (0, i * step - 3.0, .0), round_=.004)
    box((.06, d - .1, .024), margin, (-w / 2 + 1.0, d / 2 - 3.4, .0), round_=.004)


def river(points, widths):
    steps, verts, faces = 80, [], []
    p = lambda t: points[0] * (1 - t) ** 3 + points[1] * 3 * t * (1 - t) ** 2 + points[2] * 3 * t * t * (1 - t) + points[3] * t ** 3
    for i in range(steps + 1):
        t = i / steps
        a, b = p(max(0, t - .01)), p(min(1, t + .01))
        n = Vector((-(b - a).y, (b - a).x, 0)).normalized()
        w = widths[0] + (widths[1] - widths[0]) * t
        q = p(t)
        verts += [q - n * w + Vector((0, 0, .05)), q + n * w + Vector((0, 0, .05))]
        if i:
            k = 2 * i
            faces.append((k - 2, k - 1, k + 1, k))
    me = bpy.data.meshes.new('river')
    me.from_pydata(verts, [], faces)
    o = add(me, 'river', water)
    s = o.modifiers.new('t', 'SOLIDIFY')
    s.thickness = .12
    return bevel(o, .04)


def tower(x, y, w, h, color, roof):
    box((w, w, h), mat('wall', rgb(color), .6), (x, y, h / 2), round_=.05)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=w * .84, depth=w * .85, location=(x, y, h + w * .42), rotation=(0, 0, math.pi / 4))
    last(mat('roof', rgb(roof), .6), False)
    for z in range(max(1, int(h / .62))):
        for dx in (-.21, .21):
            box((.17 * w / .85, .05, .27), window, (x + dx * w / .85, y - w / 2, .45 + z * .6), round_=.01)


def tree(x, y, s, k=0):
    rod((x, y, 0), (x, y, .5 * s), .09 * s, wood)
    ball((.46 * s, .46 * s, .52 * s), grass[k], (x, y, .85 * s))


def town(x, y, s=1):
    for dx, dy, w, h, c, r in ((-1.4, 0, .9, 1.7, '#ffcf6b', '#d8432e'), (-.45, .5, .95, 2.9, '#ff9d7a', '#a62f3c'), (.5, .1, .85, 1.9, '#fff0d2', '#d8432e'), (-1.0, -1.0, .8, 1.0, '#ffb59a', '#a62f3c'), (1.35, .6, .85, 2.3, '#ffcf6b', '#a62f3c')):
        tower(x + dx * s, y + dy * s, w * s, h * s, c, r)


def pencil(a, b, r):
    """From the tip a to the end b."""
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    yellow = mat('pencil', rgb('#ffc21f'), .3, coat=.6)
    parts = []

    def piece(p, q, r1, r2, m, n=6):
        bpy.ops.mesh.primitive_cone_add(vertices=n, radius1=r1, radius2=r2, depth=(q - p).length, location=(p + q) / 2)
        o = last(m, n > 8)
        o.rotation_mode, o.rotation_quaternion = 'QUATERNION', Vector((0, 0, 1)).rotation_difference(d)
        parts.append(o)

    long = (b - a).length
    piece(a, a + d * r * .75, .02, r * .27, mat('lead', rgb('#1f8fe8'), .4), 24)
    piece(a + d * r * .72, a + d * r * 2.7, r * .26, r * .96, mat('cedar', rgb('#ffdcae'), .7), 24)
    piece(a + d * r * 2.65, a + d * (long - r * 1.9), r, r, yellow)
    piece(a + d * (long - r * 1.9), a + d * (long - r * 1.0), r * 1.03, r * 1.03, mat('band', rgb('#b8c4d0'), .25, .8), 40)
    piece(a + d * (long - r * 1.0), b, r * .98, r * .86, mat('rubber', rgb('#ff7f8f'), .6), 40)
    return parts


def letter(ch, at, size, turn=0, roll=0):
    tile = mat('tile', rgb('#ff5a36'), .3, coat=.8)
    m = Matrix.Translation(at) @ Euler((0, roll, turn)).to_matrix().to_4x4()
    return group([box((size, size * .36, size), tile, round_=size * .15), text(ch, size * .92, paper, (0, -size * .19, 0), (UP, 0, 0), .05 * size, .02, 1, None, FACE)], 'tile', m)


if MODE == 'emblem':
    world(rgb('#d8ecff'), .8)
    letter('S', (-.35, 0, .15), 2.5, .22, -.05)
    pencil((.55, -1.35, -1.75), (2.05, -.6, 1.75), .34)
    area((-5, -8, 8), (0, 0, 0), 4, 900, (1, .96, .9))
    camera((0, -18, 1.6), (.15, 0, 0), 122)
    render()
elif MODE == 'world':
    # The drawn landscape in the evening, seen across the sheet.
    world(rgb('#6fb59a'), .20)
    sky(60, '#d9c57a', '#3c8a6a', '#0b3a34', -10, 40, .40)
    box((260, 70, .16), mat('paper2', rgb('#5f9a80'), .8), (0, 22, -.08), round_=0)
    line = mat('rule2', rgb('#8fc7ae'), .8)
    for i in range(26):
        box((260, .07, .02), line, (0, -14 + i * 2.0, .0), round_=0)
    for x, y, r, h, k in ((14, 44, 16, 9, 1), (25, 38, 13, 6.5, 0), (4, 50, 14, 6, 0), (-24, 48, 16, 7, 1)):
        ball((r, 6, h), grass[k], (x, y, 0), detail=2)
    river([Vector((8, 40, 0)), Vector((-8, 26, 0)), Vector((12, 14, 0)), Vector((1, -12, 0))], (.5, 3.0))
    town(-15, 24, 2.6)
    town(-23, 30, 2.4)
    for x, y, s, k in ((16, 22, 3, 0), (20, 26, 3.6, 1), (24, 20, 2.8, 2), (13, 30, 3, 1), (-7, 30, 2.4, 0), (28, 28, 3.6, 0)):
        tree(x, y, s, k)
    area((-26, -4, 26), (0, 26, 2), 6, 17000, rgb('#ffdf9a'), mirrored=False)
    camera((0, -20, 9.5), (0, 14, 6.4), 38)
    render(.07)
else:
    world(rgb('#cfeaff'), .70)
    sky(40, '#d8f3ff', '#7fd0f7', '#2a9be6', -14, 34)
    puff = mat('cloud', rgb('#ffffff'), .95, emit=rgb('#ffffff'), power=.15)
    for x, z, s in ((-6.8, 9.6, 1.1), (7.0, 8.2, 1.2)):
        for dx, dz, r in ((0, 0, 1), (.95, -.18, .7), (-.95, -.2, .74), (.3, .35, .66)):
            ball((r * s, r * s * .7, r * s * .75), puff, (x + dx * s, 18, z + dz * s))
    box((60, 60, .1), mat('meadow', rgb('#7cc954'), .8), (0, 20, -.4), round_=0)
    sheet(9.4, 15.0)
    for x, y, r, h, k in ((3.0, 10.6, 3.6, 3.7, 1), (6.6, 10.4, 3.6, 2.4, 0), (-.6, 11.2, 3.0, 2.2, 2), (-6.4, 11.6, 4.4, 1.7, 0)):
        ball((r, 1.7, h), grass[k], (x, y, 0), detail=2)
    river([Vector((1.4, 8.6, 0)), Vector((-3.2, 6.4, 0)), Vector((3.0, 2.6, 0)), Vector((-.9, -1.9, 0))], (.22, .60))
    town(-2.85, 4.2, 1.18)
    for x, y, s, k in ((2.9, 5.2, 1.3, 0), (3.9, 6.0, 1.6, 1), (3.7, 3.9, 1.1, 2), (.2, 7.4, 1.0, 1), (-4.0, 1.6, .9, 0)):
        tree(x, y, s, k)
    tip, end = Vector((-.9, -2.0, .10)), Vector((.95, -.9, 5.3))
    pencil(tip, end, .42)
    at = lambda t: tip + (end - tip) * t
    place = dict(loc=(2.5, .5, 0), turn=-.42, lean=(0, -.06), scale=1.12)
    figure('fuchs', 0, mood='froh', tilt=(.10, -.10, -.12), look=(-.8, -.7), hands=(local(at(.40) + Vector((.1, .28, 0)), **place), local(at(.60) + Vector((.3, .1, 0)), **place)), **place)
    letter('S', (-3.0, -1.5, .98), 1.85, .28, .06)

    # Every word is made of what it means.
    brick, deep = mat('brick', rgb('#fff3dc'), .5, emit=rgb('#fff0d0'), power=.25), mat('brickside', rgb('#c8452f'), .6)
    lettering('STADT', 6.8, 0, -2.0, 10.72, 1.36, brick, deep, FACE, .12, depth=.26)
    green, soil = mat('green', rgb('#2f9a35'), .7), mat('soil', rgb('#6a3d1f'), .8)
    lettering('LAND', 6.2, 0, -2.0, 9.12, 1.36, green, soil, FACE, .12, depth=.26)
    wet = mat('wet', rgb('#0a62c9'), .1, coat=1)
    lettering('FLUSS', 6.6, 0, -2.0, 7.5, 1.36, wet, mat('foam', rgb('#eaf8ff'), .4), FACE, .12, lambda i: (.10 * math.sin(i * 1.6), .06 * math.cos(i * 1.6), 1), .26)

    area((-8, -11, 14), (0, 1, 3), 4, 3600, (1, .95, .84), mirrored=False)
    area((9, -6, 7), (0, 2, 3), 4, 700, rgb('#d8f0ff'), mirrored=False)
    camera((0, -20, 9.4), (0, 0, 5.85), 47, 20.5, 6)
    render(.05)

"""The avatar animals of the app as 3D figures, posable by hand and foot positions.
A figure stands on z = 0 and looks towards -y. It is about 3.8 units high. Head and body are vinyl-smooth shapes,
everything on the face lies exactly on the surface under it.
Line-up of all eight: blender --factory-startup -b -P art/figures.py -- <out.png> <width> <samples> <font.ttf>"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree


def rgb(hexa):
    """A colour from the app's style sheet, as Blender wants it."""
    c = [int(hexa[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in c)


COLORS = [rgb(c) for c in ('#e5533d', '#4aa8e6', '#e6b02e', '#a65cab', '#1fa39c', '#f088ad', '#8bb03f', '#5169d6', '#bd7b4a', '#8b9bab')]
CREAM, INK, PINK = rgb('#fff3e4'), rgb('#141a28'), rgb('#ff9a92')
_mats = {}


def skin(name, color, rough=.42, **more):
    key = (name, tuple(color), rough)
    if key not in _mats:
        m = _mats[key] = mat(name, color, rough, **more)
        p = m.node_tree.nodes['Principled BSDF'].inputs
        # A little light goes through, so the shadows stay warm and the shapes soft.
        p['Subsurface Weight'].default_value = .12
        p['Subsurface Radius'].default_value = (.35, .18, .12)
        p['Subsurface Scale'].default_value = .25
    return _mats[key]


def ball(radii, material, loc=(0, 0, 0), rot=(0, 0, 0), detail=1):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48 * detail, ring_count=28 * detail, radius=1, location=loc, rotation=rot)
    o = last(material)
    o.scale = radii
    bpy.context.view_layer.update()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def cone(base, height, tip, material, loc, rot=(0, 0, 0), flat=1):
    bpy.ops.mesh.primitive_cone_add(radius1=base, radius2=tip, depth=height, vertices=40, location=(0, 0, height / 2))
    o = last(material)
    o.data.transform(Matrix.Translation((0, 0, height / 2)))
    o.data.transform(Matrix.Translation(loc) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((1, flat, 1, 1)))
    o.location = (0, 0, 0)
    return o


def melt(parts, voxel=.035, smooth=14):
    """Joins shapes into one, with soft seams."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.object
    r = o.modifiers.new('r', 'REMESH')
    r.mode, r.voxel_size, r.use_smooth_shade = 'VOXEL', voxel, True
    s = o.modifiers.new('s', 'SMOOTH')
    s.factor, s.iterations = .5, smooth
    mesh(o)
    return o


class Surface:
    """What a shape looks like from the front, to put flat things on it."""

    def __init__(self, parts):
        bpy.context.view_layer.update()
        self.trees = [BVHTree.FromPolygons([o.matrix_world @ v.co for v in o.data.vertices], [p.vertices for p in o.data.polygons]) for o in parts]

    def at(self, x, z, out=0.0):
        best = None
        for t in self.trees:
            hit = t.ray_cast(Vector((x, -9, z)), Vector((0, 1, 0)))
            if hit[0] and (best is None or hit[0].y < best[0].y):
                best = hit
        if not best:
            return Vector((x, 0, z))
        n = best[1] if best[1].y < 0 else -best[1]
        return best[0] + n * out

    def patch(self, outline, material, out=.012, rings=16):
        """A filled outline of (x, z) points laid onto the surface."""
        cx = sum(p[0] for p in outline) / len(outline)
        cz = sum(p[1] for p in outline) / len(outline)
        n = len(outline)
        verts, faces = [self.at(cx, cz, out)], []
        for r in range(1, rings + 1):
            # The rim dips below the surface, so no edge stands out.
            verts += [self.at(cx + (x - cx) * r / rings, cz + (z - cz) * r / rings, out if r < rings - 1 else out * .7 if r < rings else -.012) for x, z in outline]
        for i in range(n):
            faces.append((0, 1 + i, 1 + (i + 1) % n))
            for r in range(rings - 1):
                a, b = 1 + r * n, 1 + (r + 1) * n
                faces.append((a + i, b + i, b + (i + 1) % n, a + (i + 1) % n))
        me = bpy.data.meshes.new('patch')
        me.from_pydata(verts, [], faces)
        for f in me.polygons:
            f.use_smooth = True
        return add(me, 'patch', material)

    def line(self, points, radius, material, out=.0):
        return tube([self.at(x, z, out) for x, z in points], radius, material)


def tube(points, radius, material, ends=None):
    """A round line through the points. `ends` are the thicknesses along it."""
    c = bpy.data.curves.new('tube', 'CURVE')
    c.dimensions, c.bevel_depth, c.bevel_resolution, c.use_fill_caps, c.resolution_u = '3D', radius, 8, True, 16
    s = c.splines.new('NURBS')
    s.points.add(len(points) - 1)
    for i, (p, v) in enumerate(zip(s.points, points)):
        p.co = (*v, 1)
        p.radius = ends[i] if ends else 1
    s.use_endpoint_u, s.order_u = True, min(4, len(points))
    o = add(c, 'tube', material)
    tips = [ball((radius * (ends[i] if ends else 1),) * 3, material, points[i]) for i in (0, -1)]
    return [mesh(o), *tips]


def oval(cx, cz, w, h, turn=0, n=96):
    pts = [(w * math.cos(a), h * math.sin(a)) for a in (2 * math.pi * i / n for i in range(n))]
    return [(cx + x * math.cos(turn) - z * math.sin(turn), cz + x * math.sin(turn) + z * math.cos(turn)) for x, z in pts]


def grin(cx, cz, w, h, n=20):
    """An open laughing mouth: nearly straight on top, round below."""
    top = [(cx + w * math.cos(a), cz + .10 * h * (1 - math.sin(a)) - 0) for a in (math.pi * i / n for i in range(n))]
    low = [(cx - w * math.cos(a), cz - h * math.sin(a) + .10 * h) for a in (math.pi * i / n for i in range(n))]
    return top + low


def both(make):
    """The same on the left and on the right."""
    return [o for side in (-1, 1) for o in (lambda r: r if isinstance(r, list) else [r])(make(side))]


HEAD_Z = 2.72


def face(kind, s, mood, look, color, up=0.0):
    """Eyes and mouth. `look` moves the lights in the eyes, `up` lifts the eyes."""
    ink = skin('ink', INK, .12) if kind != 'roboter' else mat('screen-eye', (.5, .95, 1), .4, emit=(.45, .92, 1), power=4)
    white = mat('glint', (1, 1, 1), .3, emit=(1, 1, 1), power=1.4)
    dark, tongue = skin('mouth', rgb('#4a0f1f'), .5), skin('tongue', rgb('#ff7d86'), .4)
    out = []
    ez, ex = .10 + up, .44
    big = {'staunend': 1.25, 'angst': 1.22}.get(mood, 1)

    def eye(side):
        x = side * ex
        if mood == 'lachend' or (mood == 'frech' and side > 0):
            return s.line([(x + .19 * t, ez - .06 + .17 * (1 - t * t)) for t in [i / 5 - 1 for i in range(11)]], .045, ink, .01)
        c = s.at(x, ez, -.03)
        parts = []
        if mood == 'angst' or kind == 'frosch':
            parts.append(ball((.27 * big, .10, .31 * big), skin('eyewhite', (1, .99, .95), .2), s.at(x, ez, -.02)))
            c = c + Vector((0, -.07, 0))
            r = .60 if mood == 'angst' else .8
        else:
            r = 1
        parts.append(ball((.165 * big * r, .09, .21 * big * r), ink, c + Vector((look[0] * .05, 0, look[1] * .05))))
        if kind != 'roboter':
            parts.append(ball((.052 * big, .03, .062 * big), white, c + Vector((-.055 + look[0] * .06, -.085, .085 + look[1] * .06))))
            parts.append(ball((.026, .02, .03), white, c + Vector((.06 + look[0] * .05, -.085, -.07 + look[1] * .05))))
        return parts

    out += both(eye)
    brow = {'grimmig': (.17, -.03), 'angst': (-.02, .15), 'staunend': (.10, .10), 'mutig': (.12, .02)}.get(mood)
    if brow:
        out += both(lambda side: s.line([(side * (ex - .20 + .40 * t), ez + .36 * big + brow[1] + (brow[0] - brow[1]) * t) for t in (0, .33, .66, 1)], .042, ink if kind != 'roboter' else white, .015))
    mz = {'baer': -.60, 'fuchs': -.66, 'frosch': -.30, 'geist': -.42, 'roboter': -.38, 'stier': -.66}.get(kind, -.54)
    if mood in ('froh', 'mutig'):
        out += s.line([(.24 * t, mz + .10 * t * t) for t in [i / 5 - 1 for i in range(11)]], .032, ink, .01)
    elif mood in ('lachend', 'frech'):
        w, h = (.34, .36) if kind != 'frosch' else (.55, .42)
        out.append(s.patch(grin(0, mz + .10, w, h), dark))
        out.append(s.patch(oval(0, mz + .10 - h * .62, w * .55, h * .24), tongue, .03))
    elif mood in ('staunend', 'angst'):
        out.append(s.patch(oval(0, mz - .02, .13 if mood == 'staunend' else .20, .17 if mood == 'staunend' else .13), dark))
        if mood == 'angst':
            out.append(s.patch(oval(0, mz + .045, .15, .035), skin('teeth', (1, 1, .97), .3), .03))
    else:
        out += s.line([(.2 * t, mz - .08 * t * t) for t in [i / 5 - 1 for i in range(11)]], .032, ink, .01)
    return out


def head(kind, color, mood, look):
    fur, cream, pink, ink = skin('fur', color), skin('cream', CREAM), skin('pink', PINK), skin('ink', INK, .12)
    r = (1.16, 1.0, 1.02)
    parts, up = [], 0.0
    if kind == 'katze':
        skull = melt([ball(r, fur), *both(lambda s: cone(.44, .98, .07, fur, (s * .64, .05, .52), (0, s * .42, 0), .5))])
        parts += [skull, *both(lambda s: ball((.27, .17, .21), cream, (s * .20, -.88, -.42))), ball((.20, .14, .15), cream, (0, -.84, -.60))]
        s = Surface(parts)
        parts += both(lambda q: s.patch([(q * (.66 + .02 + (x - .0)), z) for x, z in ((-.17, .84), (.24, .72), (.17, 1.30))], pink, .02, 6))
        parts.append(ball((.10, .07, .07), pink, s.at(0, -.27, .02)))
        for x, l in ((0, .30), (-.21, .22), (.21, .22)):
            parts += s.line([(x, .93), (x, .93 - l * .5), (x * .9, .93 - l)], .05, skin('stripe', tuple(c * .32 for c in color)), -.015)
        for q in (-1, 1):
            for dz in (0, -.15):
                a = s.at(q * .36, -.40 + dz * .6, .0)
                parts += tube([a, a + Vector((q * .35, -.06, .05 + dz * .3)), a + Vector((q * .72, .06, .06 + dz))], .013, skin('whisker', (1, 1, 1)))
    elif kind == 'fuchs':
        skull = melt([ball((1.18, .98, .98), fur), *both(lambda s: cone(.46, 1.18, .06, fur, (s * .68, .05, .48), (0, s * .30, 0), .5)), *both(lambda s: cone(.42, .55, .10, fur, (s * .80, -.10, -.30), (0, s * 1.95, 0), .7))])
        parts += [skull, ball((.36, .46, .27), cream, (0, -.92, -.42)), *both(lambda s: ball((.46, .34, .40), cream, (s * .50, -.62, -.44)))]
        s = Surface(parts)
        tip = skin('tip', rgb('#2a2230'))
        parts += both(lambda q: cone(.19, .42, .07, tip, (q * .925, .05, 1.26), (0, q * .30, 0), .56))
        parts += both(lambda q: s.patch([(q * .60, .86), (q * .92, .76), (q * .90, 1.18)], cream, .02, 6))
        parts.append(ball((.13, .10, .10), ink, s.at(0, -.33, .02)))
    elif kind == 'baer':
        skull = melt([ball(r, fur), *both(lambda s: ball((.36, .20, .36), fur, (s * .80, .1, .76)))])
        parts += [skull, ball((.48, .34, .37), cream, (0, -.82, -.40))]
        s = Surface(parts)
        parts += both(lambda q: s.patch(oval(q * .84, .82, .19, .19), cream, .02, 6))
        parts.append(ball((.16, .10, .11), ink, s.at(0, -.24, .02)))
    elif kind == 'hase':
        skull = melt([ball((1.10, .98, 1.0), fur), *both(lambda s: ball((.27, .16, .82), fur, (s * .40, .08, 1.42), (0, s * .14, 0)))])
        parts += [skull, *both(lambda s: ball((.25, .16, .21), cream, (s * .19, -.88, -.42)))]
        s = Surface(parts)
        parts += both(lambda q: s.patch(oval(q * .42, 1.46, .13, .52, -q * .14), pink, .02, 8))
        parts.append(ball((.10, .07, .07), pink, s.at(0, -.27, .02)))
        parts.append(box((.20, .05, .19), skin('teeth', (1, 1, .97), .3), (0, -.98, -.69), round_=.03))
        parts += both(lambda q: s.patch(oval(q * .72, -.28, .15, .12), skin('blush', rgb('#ff8f9a')), .012, 6))
    elif kind == 'frosch':
        skull = melt([ball((1.30, 1.0, .86), fur), *both(lambda s: ball((.42, .40, .42), fur, (s * .50, -.12, .66)))])
        parts.append(skull)
        s, up = Surface(parts), .62
        parts.append(s.patch([(x, z) for x, z in oval(0, -.62, .80, .20)], skin('light', tuple(min(1, c * 1.5 + .25) for c in color)), .012))
        parts += both(lambda q: ball((.035, .03, .045), ink, s.at(q * .11, .08, 0)))
    elif kind == 'stier':
        skull = melt([ball((1.04, .96, 1.0), fur), ball((.86, .7, .5), fur, (0, -.12, -.52)), *both(lambda s: ball((.42, .12, .20), fur, (s * 1.18, .05, .22), (0, s * .5, 0)))])
        horn = skin('horn', rgb('#ffe2ae'), .3)
        parts += [skull, ball((.74, .42, .40), horn, (0, -.60, -.56))]
        s = Surface(parts)
        parts += both(lambda q: tube([(q * .50, 0, .72), (q * .95, -.02, .92), (q * 1.05, -.05, 1.40)], .17, horn, (1.2, .85, .3)))
        parts += both(lambda q: ball((.07, .04, .09), ink, s.at(q * .26, -.40, 0)))
        parts.append(melt([ball((.42, .28, .24), fur, (0, -.50, .92)), ball((.20, .20, .26), fur, (-.18, -.76, .70)), ball((.18, .18, .24), fur, (.16, -.78, .72))]))
    elif kind == 'roboter':
        shell = skin('shell', color, .25)
        grey = mat('joint', rgb('#a9b8c8'), .28, .6)
        skull = box((2.1, 1.7, 1.86), shell, round_=.42)
        mesh(skull)
        for f in skull.data.polygons:
            f.use_smooth = True
        screen = box((1.62, .3, 1.28), mat('screen', rgb('#0d1523'), .08, coat=1), (0, -.76, -.04), round_=.14)
        mesh(screen)
        parts += [skull, screen, *both(lambda s: box((.26, .62, .62), grey, (s * 1.12, 0, 0), round_=.1)), rod((0, 0, .9), (0, 0, 1.35), .05, grey), ball((.15,) * 3, mat('lamp', color, .3, emit=color, power=1.5), (0, 0, 1.45))]
        s = Surface([skull, screen])
    else:  # Geist
        skull = ball((1.12, .98, 1.12), fur)
        parts.append(skull)
        s = Surface(parts)
        parts += both(lambda q: s.patch(oval(q * .74, -.26, .17, .11), skin('blush', rgb('#ff8f9a')), .012, 6))
    return parts + face(kind, s, mood, look, color, up)


def group(parts, name, matrix):
    e = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(e)
    for o in parts:
        o.parent = e
    e.matrix_world = matrix
    return e


def figure(kind, color, loc=(0, 0, 0), turn=0, lean=(0, 0), scale=1.0, tilt=(0, 0, 0), mood='froh', look=(0, 0),
           hands=((-1.05, -.25, 1.0), (1.05, -.25, 1.0)), feet=((-.42, -.12, 0), (.42, -.12, 0)), body=(0, 0, 0), extras=()):
    """hands, feet, body and extras are in the figure's own space. tilt: nod, roll and turn of the head."""
    c = COLORS[color] if isinstance(color, int) else color
    fur, cream = skin('fur', c), skin('cream', CREAM)
    shell = skin('shell', c, .25) if kind == 'roboter' else fur
    b = Vector(body)
    parts = []
    if kind == 'geist':
        # One sheet from head to hem, with waves.
        n, rows = 96, 22
        verts, faces = [], []
        for j in range(rows + 1):
            t = j / rows
            for i in range(n):
                a = 2 * math.pi * i / n
                r = .98 + .20 * t ** 2 + .10 * t ** 3 * math.cos(7 * a)
                verts.append((b.x * (1 - t) + r * 1.02 * math.cos(a), b.y * (1 - t) + r * .88 * math.sin(a), b.z + 2.7 - 2.25 * t + .13 * t ** 4 * math.cos(7 * a)))
        for j in range(rows):
            for i in range(n):
                k = (i + 1) % n
                faces.append((j * n + i, (j + 1) * n + i, (j + 1) * n + k, j * n + k))
        me = bpy.data.meshes.new('sheet')
        me.from_pydata(verts, [], faces)
        for f in me.polygons:
            f.use_smooth = True
        parts.append(add(me, 'sheet', fur))
    else:
        torso = ball((.76, .64, .92), shell, (0, 0, 1.18), detail=3)
        torso.data.transform(Matrix.Translation(b))
        parts.append(torso)
        s = Surface([torso])
        if kind != 'roboter':
            parts.append(s.patch(oval(b.x, b.z + 1.10, .46, .60), skin('light', tuple(min(1, v * 1.5 + .25) for v in c)) if kind == 'frosch' else cream))
        else:
            parts.append(s.patch(oval(b.x, b.z + 1.35, .20, .20), mat('light', (.4, .9, 1), .4, emit=(.35, .85, 1), power=2.5)))
        for side, foot in zip((-1, 1), feet):
            foot = Vector(foot)
            hip = b + Vector((side * .36, 0, .62))
            knee = (hip + foot + Vector((0, 0, .2))) / 2 + Vector((side * .08, -.22, .05))
            parts += tube([hip, knee, foot + Vector((0, .04, .26))], .25, shell, (1.05, 1, .9))
            parts.append(ball((.30, .42, .22), cream if kind in ('katze', 'hase') else shell, foot + Vector((side * .03, -.12, .20))))
    paw = cream if kind in ('katze', 'hase', 'baer') else skin('sock', rgb('#2a2230')) if kind == 'fuchs' else mat('joint', rgb('#a9b8c8'), .28, .6) if kind == 'roboter' else shell
    for side, hand in zip((-1, 1), hands):
        hand = Vector(hand)
        shoulder = b + Vector((side * (.60 if kind != 'geist' else .85), 0, 1.72))
        reach = hand - shoulder
        slack = max(0, 1.35 - reach.length) * .55
        elbow = (shoulder + hand) / 2 + Vector((side * slack, slack * .4, -slack * .8))
        parts += tube([shoulder, elbow, hand], .20, shell, (1.1, .95, .9))
        d = reach.normalized()
        parts.append(ball((.27, .27, .27), paw, hand + d * .08))
        across = d.cross(Vector((0, 1, 0)))
        across = across.normalized() if across.length > .1 else Vector((1, 0, 0))
        for k in (-1, 0, 1):
            parts.append(ball((.115,) * 3, paw, hand + d * (.26 - .03 * abs(k)) + across * k * .145))
        parts.append(ball((.10, .10, .13), paw, hand + d * .10 - across * side * -.24 + Vector((0, -.05, 0))))
    if kind in ('katze', 'fuchs'):
        tail = [b + Vector(p) for p in ((.2, .45, .75), (.75, 1.0, .55), (1.35, 1.0, 1.0), (1.45, .8, 1.75))]
        parts += tube(tail, .17 if kind == 'katze' else .30, fur, (.9, 1, 1, .9) if kind == 'katze' else (.5, 1.1, 1.35, .9))
        if kind == 'fuchs':
            parts.append(ball((.30, .30, .42), cream, tail[-1] + Vector((.02, -.02, .12))))
    if kind == 'hase':
        parts.append(ball((.26,) * 3, cream, b + Vector((0, .68, .75))))
    h = group(head(kind, c, mood, look), 'head', Matrix.Translation(b + Vector((0, -.04, HEAD_Z))) @ Euler((tilt[0], tilt[1], tilt[2])).to_matrix().to_4x4())
    m = Matrix.Translation(loc) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(lean[0], 4, 'X') @ Matrix.Rotation(lean[1], 4, 'Y') @ Matrix.Scale(scale, 4)
    e = group([*parts, h, *extras], kind, m)
    return e


def local(p, loc=(0, 0, 0), turn=0, lean=(0, 0), scale=1.0):
    """A point of the scene in the space of a figure placed like this, for its hands and feet."""
    m = Matrix.Translation(loc) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(lean[0], 4, 'X') @ Matrix.Rotation(lean[1], 4, 'Y') @ Matrix.Scale(scale, 4)
    return m.inverted() @ Vector(p)


def blend(a, b, t):
    a, b = rgb(a), rgb(b)
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def sky(y, low, mid, high, z0, z1, dim=1.0):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, y, (z0 + z1) / 2), rotation=(math.pi / 2, 0, 0))
    o = bpy.context.object
    o.scale = (200, z1 - z0, 1)
    m = bpy.data.materials.new('sky')
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    co, sep, ramp, em, out = (nodes.new(k) for k in ('ShaderNodeTexCoord', 'ShaderNodeSeparateXYZ', 'ShaderNodeValToRGB', 'ShaderNodeEmission', 'ShaderNodeOutputMaterial'))
    links.new(co.outputs['UV'], sep.inputs[0])
    links.new(sep.outputs['Y'], ramp.inputs[0])
    links.new(ramp.outputs[0], em.inputs[0])
    links.new(em.outputs[0], out.inputs[0])
    e = ramp.color_ramp.elements
    e[0].color, e[1].color = (*rgb(low), 1), (*rgb(high), 1)
    e.new(.42).color = (*rgb(mid), 1)
    em.inputs[1].default_value = dim
    o.data.materials.append(m)
    o.visible_shadow = False


def plate(points, material, loc, scale=1, depth=.1, round_=.02, turn=0, soft=0):
    """A flat drawing of (x, z) points, extruded and rounded. `soft` rounds its corners that many times."""
    for _ in range(soft):
        points = [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for a, b in zip(points, points[1:] + points[:1]) for t in (.12, .88)]
    c = bpy.data.curves.new('plate', 'CURVE')
    c.dimensions, c.fill_mode = '2D', 'BOTH'
    c.extrude, c.bevel_depth, c.bevel_resolution = depth, round_, 3
    s = c.splines.new('POLY')
    s.points.add(len(points) - 1)
    for p, (x, y) in zip(s.points, points):
        p.co = (x * scale, y * scale, 0, 1)
    s.use_cyclic_u = True
    return add(c, 'plate', material, loc, (math.pi / 2, 0, turn))


def haze(density, color, loc, size):
    """A box of thin fog that catches the light."""
    m = bpy.data.materials.new('haze')
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.remove(nodes['Principled BSDF'])
    fog = nodes.new('ShaderNodeVolumeScatter')
    fog.inputs['Density'].default_value, fog.inputs['Color'].default_value = density, (*color, 1)
    links.new(fog.outputs[0], nodes['Material Output'].inputs['Volume'])
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    bpy.context.object.scale = size
    last(m, False)


def curtain(x0, x1, y, z0, z1, material, folds=1.15, deep=.42):
    """Velvet in round folds, a little gathered towards the floor."""
    n, rows = int((x1 - x0) * 14), 24
    verts, faces = [], []
    for j in range(rows + 1):
        t = j / rows
        for i in range(n + 1):
            x = x0 + (x1 - x0) * i / n
            a = 2 * math.pi * x / folds + .55 * math.sin(x * .9)
            fold = math.sin(a) + .28 * math.sin(2.1 * a + 1.3)
            verts.append((x + .10 * math.sin(a * .5) * t, y + deep * (.65 + .45 * t) * fold, z1 + (z0 - z1) * t))
    for j in range(rows):
        for i in range(n):
            a = j * (n + 1) + i
            faces.append((a, a + n + 1, a + n + 2, a + 1))
    me = bpy.data.meshes.new('curtain')
    me.from_pydata(verts, [], faces)
    for f in me.polygons:
        f.use_smooth = True
    return add(me, 'curtain', material)


def velvet():
    m = mat('velvet', rgb('#b3141c'), .78)
    p = m.node_tree.nodes['Principled BSDF'].inputs
    p['Sheen Weight'].default_value = .55
    p['Sheen Tint'].default_value = (*rgb('#ff7a5a'), 1)
    return m


def ground(color, rough=.6, size=140, **more):
    bpy.ops.mesh.primitive_plane_add(size=size)
    return last(mat('floor', color, rough, **more), False)


KINDS = ['katze', 'fuchs', 'baer', 'hase', 'frosch', 'stier', 'roboter', 'geist']

if __name__ == '__main__':
    s = setup()
    s.render.resolution_y = int(WIDTH) * 9 // 16
    world((.55, .68, .78), .55)
    bpy.ops.mesh.primitive_plane_add(size=80)
    last(skin('floor', rgb('#2b6f86'), .6), False)
    moods = ['froh', 'lachend', 'froh', 'staunend', 'lachend', 'grimmig', 'froh', 'angst']
    for i, kind in enumerate(KINDS):
        x, row = (i % 4 - 1.5) * 3.9, i // 4
        figure(kind, [0, 8, 2, 5, 6, 3, 1, 7][i], (x + row * .5, row * 4.6, 0), mood=moods[i], tilt=(0, .06 * (-1) ** i, 0))
    area((-8, -9, 12), (0, 0, 2), 6, 2600, (1, .93, .85))
    area((9, -4, 7), (0, 2, 2), 4, 900, (.7, .85, 1))
    area((0, 12, 10), (0, 0, 3), 6, 1500, (1, .8, .7))
    camera((0, -21, 8.5), (0, 1.6, 2.2), 50)
    render(0.02)

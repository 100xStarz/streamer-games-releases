"""Steilkurve: the hare climbs steps that get steeper and steeper, far above the clouds."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figures import *

random.seed(11)
setup()
FACE = 'big-shoulders-900.ttf'
UP = math.pi / 2


def step_mat(t):
    c = blend('#ffd15c', '#ff6a3d', t * 2) if t < .5 else blend('#ff6a3d', '#d81e5b', t * 2 - 1)
    return mat('step', c, .38, coat=.4)


lit = mat('goal', rgb('#ffe27a'), .3, coat=.5, emit=rgb('#ffcf3d'), power=1.5)


def stairs(n, x0, dx0, dx1, dz0, dz1, y0=0.0, dy=.28, width=2.7, thick=.52, goal=True):
    """Floating slabs. Both the rise and the shortness of the tread grow with every step."""
    x, z, out = x0, 0.0, []
    for i in range(n):
        t = i / (n - 1)
        w = dx0 + (dx1 - dx0) * t
        m = lit if goal and i == n - 1 else step_mat(t)
        box((w * 1.16, width, thick), m, (x, y0 + i * dy, z - thick / 2), round_=.15)
        out.append((x, y0 + i * dy, z))
        nxt = dx0 + (dx1 - dx0) * min(1, (i + 1) / (n - 1))
        x += (w + nxt) / 2
        z += dz0 * (dz1 / dz0) ** t
    return out


def cloud(x, y, z, s, material):
    for dx, dz, r in ((0, 0, 1), (.95, -.18, .72), (-.95, -.2, .76), (1.65, -.38, .45), (-1.6, -.4, .48), (.42, .32, .66), (-.4, .22, .7)):
        ball((r * s, r * s * .8, r * s * .82), material, (x + dx * s, y + random.uniform(-.3, .3) * s, z + dz * s))


if MODE == 'emblem':
    world(rgb('#cfe6f0'), .7)
    stairs(3, -1.6, 1.75, 1.45, 1.15, 1.9, 0, .30, 2.2, .95)
    area((-5, -7, 9), (0, 0, 1), 3, 1100, (1, .93, .82))
    camera((-3.4, -12, 5.0), (.1, 0, 1.05), 88)
    render()
elif MODE == 'world':
    # The same sky after sunset.
    world(rgb('#3c8a90'), .22)
    sky(30, '#4e9b8d', '#1f6b72', '#062c3a', -16, 34, .42)
    c = mat('cloud', rgb('#6fb7b4'), .95, emit=rgb('#3f8f90'), power=.06)
    for x, y, z, s in ((-19, 20, -1.6, 3.6), (-9, 22, -3.6, 3.4), (2, 21, -3.8, 3.4), (12, 20, -3.0, 3.4), (22, 21, -1.4, 3.8), (-13, 26, 9.5, 1.5)):
        cloud(x, y, z, s, c)
    stairs(12, 7.2, 1.5, .9, .5, 2.7, 6, .3, 3.2, .6)
    area((-14, -4, 14), (6, 10, 3), 6, 1300, rgb('#d8f0ff'))
    camera((0, -20, 5), (0, 4, 5.6), 40)
    render(.08)
else:
    world(rgb('#bfe4ee'), .75)
    sky(32, '#fff0bd', '#7fd6c6', '#0b7f94', -14, 32)
    puff = mat('cloud', rgb('#fffaf0'), .95, emit=rgb('#fff0d8'), power=.18)
    for x, y, z, s in ((-6.5, 3, -2.4, 2.6), (-1, 5, -3.0, 2.8), (4.6, 3, -2.0, 2.7), (8.6, 12, 3.4, 2.4), (-8.6, 12, 5.4, 1.9), (2.4, -4.2, -2.6, 1.8), (-3.6, -4.5, -2.4, 1.4)):
        cloud(x, y, z, s, puff)
    st = stairs(11, -4.85, 1.22, .62, .42, 2.45, -1.5, .30, 2.7)
    x, y, z = st[4]
    nx, ny, nz = st[5]
    place = dict(loc=(x - .30, y - .40, z), turn=.66, lean=(.12, .14), scale=1.10)
    figure('hase', 5, mood='mutig', tilt=(-.24, -.10, -.22), look=(.5, .7),
           hands=(local((x - 1.75, y - 1.1, z + 3.0), **place), local((nx + .35, ny - 1.15, nz + .16), **place)),
           feet=((-.42, .10, 0), local((nx - .18, ny - 1.15, nz), **place)), **place)

    # The letters climb as well: every one is taller than the one before it.
    ink, deep = mat('title', rgb('#fffaf0'), .35, coat=.5, emit=rgb('#fff3df'), power=.35), mat('depth', rgb('#c4215a'), .4)
    for word, base in (('STEIL', 10.55), ('KURVE', 7.72)):
        letters = [text(ch, 2.0, ink, (0, -2.2, 0), (UP, 0, 0), .20, .03, 1, deep, FACE) for ch in word]
        bpy.context.view_layer.update()
        gap = .15
        wide = (6.3 - gap * (len(word) - 1)) / sum(o.dimensions.x for o in letters)
        px = -4.5
        for i, o in enumerate(letters):
            w, h = o.dimensions.x * wide, o.dimensions.y * (1.0 + .13 * i)
            o.scale = (wide, 1.0 + .13 * i, 1)
            o.location = (px + w / 2, -2.2, base + .042 * i * i + h / 2)
            px += w + gap

    card = mat('card', rgb('#1b3f8f'), .3, coat=.7)
    for (tx, tz, turn, roll), ch in zip(((1.75, 2.45, -.22, .10), (3.30, 2.85, .16, -.08), (1.95, .92, -.12, -.07), (3.45, 1.25, .20, .10)), 'ABCD'):
        m = Matrix.Translation((tx, -3.4, tz)) @ Euler((0, roll, turn)).to_matrix().to_4x4()
        group([box((1.28, .40, 1.28), card, round_=.22), text(ch, 1.24, ink, (0, -.27, -.02), (UP, 0, 0), .05, .02, 1, None, FACE)], ch, m)
    area((-11, -10, 13), (0, 0, 4), 4, 4200, (1, .90, .74), mirrored=False)
    area((9, -9, 6), (0, 0, 4), 5, 900, rgb('#b8f0ea'), mirrored=False)
    gx, gy, gz = st[-1]
    # Light spreads from the goal, brightest at the step.
    bpy.ops.mesh.primitive_plane_add(size=9, location=(gx, gy + 3, gz + .1), rotation=(UP, 0, 0))
    halo = bpy.data.materials.new('halo')
    halo.use_nodes = True
    nodes, links = halo.node_tree.nodes, halo.node_tree.links
    nodes.clear()
    co, grad, curve, em, clear, mix, out = (nodes.new(k) for k in ('ShaderNodeTexCoord', 'ShaderNodeTexGradient', 'ShaderNodeMath', 'ShaderNodeEmission', 'ShaderNodeBsdfTransparent', 'ShaderNodeMixShader', 'ShaderNodeOutputMaterial'))
    grad.gradient_type, curve.operation, curve.inputs[1].default_value = 'SPHERICAL', 'POWER', 1.7
    space = nodes.new('ShaderNodeMapping')
    space.inputs['Scale'].default_value = (.24, .24, .24)
    links.new(co.outputs['Object'], space.inputs[0])
    links.new(space.outputs[0], grad.inputs[0])
    links.new(grad.outputs[1], curve.inputs[0])
    links.new(curve.outputs[0], mix.inputs[0])
    links.new(clear.outputs[0], mix.inputs[1])
    links.new(em.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], out.inputs[0])
    em.inputs[0].default_value, em.inputs[1].default_value = (*rgb('#fff0a0'), 1), 1.25
    last(halo, False).visible_shadow = False
    area((gx, gy - .3, gz + .4), (0, -1, 5), 1.4, 500, rgb('#ffd768'), mirrored=False)
    camera((0, -20, 5.0), (0, 0, 6.6), 45, 19, 6)
    render(.12)

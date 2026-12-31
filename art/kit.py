"""Shared helpers for the cover scenes. Run headless:
blender --factory-startup -b -P art/cover_x.py -- <out.png> <width> <samples> <font.ttf> [emblem|world]
world: the dark wide backdrop for the app. emblem and the names of single objects: a transparent square."""
import math
import os
import sys

import addon_utils
import bpy

OUT, WIDTH, SAMPLES, FONT = sys.argv[sys.argv.index('--') + 1:][:4]
MODE = (sys.argv[sys.argv.index('--') + 1:] + [''])[4] or 'cover'


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable('cycles')
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'HIP'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = 'RX' in d.name
    s.cycles.device = 'GPU'
    s.cycles.samples = int(SAMPLES)
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 14
    s.cycles.transmission_bounces = 10
    s.cycles.sample_clamp_indirect = 6
    s.render.resolution_x = int(WIDTH)
    s.render.resolution_y = {'cover': int(WIDTH) * 3 // 2, 'world': int(WIDTH) * 9 // 16, 'day': int(WIDTH) * 9 // 16}.get(MODE, int(WIDTH))
    s.render.film_transparent = MODE not in ('cover', 'world', 'day')
    s.view_settings.view_transform = 'Khronos PBR Neutral'
    s.world = bpy.data.worlds.new('w')
    s.world.use_nodes = True
    return s


def world(color, strength):
    bg = bpy.context.scene.world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (*color, 1)
    bg.inputs[1].default_value = strength


def mat(name, color, rough=.4, metal=0, glass=0, emit=None, power=0, coat=0, ior=1.45):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF'].inputs
    p['Base Color'].default_value = (*color, 1)
    p['Roughness'].default_value = rough
    p['Metallic'].default_value = metal
    p['Transmission Weight'].default_value = glass
    p['IOR'].default_value = ior
    p['Coat Weight'].default_value = coat
    if emit:
        p['Emission Color'].default_value = (*emit, 1)
        p['Emission Strength'].default_value = power
    return m


def add(data, name, material, loc=(0, 0, 0), rot=(0, 0, 0)):
    o = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(o)
    if material:
        data.materials.append(material)
    o.location = loc
    o.rotation_euler = rot
    return o


def last(material, smooth=True):
    o = bpy.context.object
    o.data.materials.append(material)
    if smooth:
        for f in o.data.polygons:
            f.use_smooth = True
    return o


def bevel(o, width, segments=4):
    b = o.modifiers.new('b', 'BEVEL')
    b.width = width
    b.segments = segments
    b.limit_method = 'ANGLE'
    return o


def box(size, material, loc=(0, 0, 0), rot=(0, 0, 0), round_=.05):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = last(material)
    o.scale = size
    bpy.context.view_layer.update()
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return bevel(o, round_)


def rod(a, b, radius, material):
    from mathutils import Vector
    a, b = Vector(a), Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=(b - a).length, location=(a + b) / 2, vertices=48)
    o = last(material)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(b - a)
    return bevel(o, radius * .3)


def lathe(profile, material, loc=(0, 0, 0), steps=128):
    """Spins a list of (radius, height) around the upright axis."""
    verts, faces, n = [], [], len(profile)
    for i in range(steps):
        a = 2 * math.pi * i / steps
        verts += [(r * math.cos(a), r * math.sin(a), z) for r, z in profile]
        for j in range(n - 1):
            k = (i + 1) % steps
            faces.append((i * n + j, k * n + j, k * n + j + 1, i * n + j + 1))
    me = bpy.data.meshes.new('lathe')
    me.from_pydata(verts, [], faces)
    me.validate()
    for f in me.polygons:
        f.use_smooth = True
    return add(me, 'lathe', material, loc)


_fonts = {}


def text(body, size, material, loc=(0, 0, 0), rot=(math.pi / 2, 0, 0), depth=.05, round_=.01, spacing=1, side=None, font=None):
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fonts', font) if font else FONT
    _font = _fonts[path] = _fonts.get(path) or bpy.data.fonts.load(path)
    c = bpy.data.curves.new(body, 'FONT')
    c.body, c.font, c.size, c.extrude, c.bevel_depth = body, _font, size, depth, round_
    c.bevel_resolution, c.space_character = 3, spacing
    c.align_x, c.align_y = 'CENTER', 'CENTER'
    o = add(c, body, material, loc, rot)
    if side:  # front in one colour, the letters' depth in another
        mesh(o).data.materials.append(side)
        for f in o.data.polygons:
            f.material_index = 0 if abs(f.normal.z) > .9 else 1
    return o


def mesh(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    return o


def area(loc, target, size, power, color, spread=None, mirrored=True):
    from mathutils import Vector
    l = bpy.data.lights.new('a', 'AREA')
    l.size, l.energy, l.color = size, power, color
    if spread:
        l.spread = spread
    o = add(l, 'a', None, loc)
    o.visible_glossy = mirrored
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def camera(loc, target, lens, focus=None, fstop=2.8):
    from mathutils import Vector
    c = bpy.data.cameras.new('c')
    c.lens = lens
    c.sensor_fit = 'VERTICAL'
    c.sensor_height = 36
    o = add(c, 'c', None, loc)
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    if focus:
        c.dof.use_dof = True
        c.dof.focus_distance = focus
        c.dof.aperture_fstop = fstop
    bpy.context.scene.camera = o



def render(strength=.12, threshold=.9, size=.6):
    s = bpy.context.scene
    if s.render.film_transparent:  # the bloom would lose the transparency
        s.render.image_settings.color_mode = 'RGBA'
        s.render.filepath = OUT
        return bpy.ops.render.render(write_still=True)
    tree = bpy.data.node_groups.new('glow', 'CompositorNodeTree')
    s.compositing_node_group = tree
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    layers, out, glare = (tree.nodes.new(n) for n in ('CompositorNodeRLayers', 'NodeGroupOutput', 'CompositorNodeGlare'))
    glare.inputs['Type'].default_value = 'Bloom'
    glare.inputs['Threshold'].default_value = threshold
    glare.inputs['Strength'].default_value = strength
    glare.inputs['Size'].default_value = size
    tree.links.new(layers.outputs['Image'], glare.inputs['Image'])
    tree.links.new(glare.outputs['Image'], out.inputs[0])
    s.render.filepath = OUT
    bpy.ops.render.render(write_still=True)


def lettering(word, width, center, y, base, height, face, side, font, gap=.12, shape=lambda i: (0, 0, 1), depth=.2):
    """One word, letter by letter, exactly as wide as asked. shape(i) lifts, turns and stretches the letter i."""
    from mathutils import Matrix
    letters = [text(ch, 2, face, (0, 0, 0), (0, 0, 0), depth, .03, 1, side, font) for ch in word]
    cap = text('H', 2, face, (0, 0, 0), (0, 0, 0), 0, 0, 1, side, font)
    bpy.context.view_layer.update()
    tall = cap.dimensions.y
    bpy.data.objects.remove(cap)
    wide = (width - gap * (len(word) - 1)) / sum(o.dimensions.x for o in letters)
    x, out = center - width / 2, []
    for i, o in enumerate(letters):
        lift, turn, stretch = shape(i)
        xs, ys = [c[0] for c in o.bound_box], [c[1] for c in o.bound_box]
        w = (max(xs) - min(xs)) * wide
        h = height * stretch
        # Stand the letter up with its foot in the middle, then turn it around that foot.
        flat = Matrix.Diagonal((wide, h / tall, 1, 1)) @ Matrix.Translation((-(max(xs) + min(xs)) / 2, -min(ys), 0))
        o.data.transform(flat)
        o.matrix_world = Matrix.Translation((x + w / 2, y, base + lift)) @ Matrix.Rotation(turn, 4, 'Y') @ Matrix.Rotation(math.pi / 2, 4, 'X')
        x += w + gap
        out.append(o)
    return out

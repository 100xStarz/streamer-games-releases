import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

random.seed(4)
setup()
world((.004, .010, .022), 1)

# The wall: a curved grid of point tiles, some already gone.
frame = mat('frame', (.006, .012, .024), .35, .6)
tile = mat('tile', (.012, .055, .16), .16, 0, coat=1)
lit = mat('digits', (.6, .9, 1), .4, emit=(.35, .78, 1), power=2)
R, STEP, H, W = 9, math.radians(13.2), 1.10, 1.92
gone = {(-2, 1), (-1, 3), (0, 1), (1, 2), (2, 4), (1, 0), (-2, 4), (2, 1), (-1, 0), (0, 4)}
for row in range(5):
    for col in range(-4, 5):
        a = col * STEP
        x, y, z = R * math.sin(a), R * math.cos(a), 0.95 + row * (H + .13)
        rot = (0, 0, -a)
        inward = (-math.sin(a), -math.cos(a))
        box((W + .1, .3, H + .1), frame, (x - inward[0] * .32, y - inward[1] * .32, z), rot, .06)
        if (col, row) in gone:
            continue
        box((W, .34, H), tile, (x, y, z), rot, .1)
        o = text(str((5 - row) * 100), .68, lit, (x + inward[0] * .19, y + inward[1] * .19, z), (math.pi / 2, 0, -a), .012, .004)

# Glossy dark floor that catches the glow.
bpy.ops.mesh.primitive_plane_add(size=80)
last(mat('floor', (.006, .010, .018), .16, 0, coat=.6), False)

# The buzzer: metal foot, glass dome, a hot core inside.
steel = mat('steel', (.30, .34, .40), .22, 1)
dark = mat('dark', (.010, .013, .020), .3, .2, coat=.8)
lathe([(0, 0), (3.02, 0), (3.12, .07), (3.12, .42), (3.0, .56), (2.62, .66), (0, .66)], dark)
lathe([(2.3, .62), (2.62, .64), (2.70, .74), (2.66, .88), (2.5, .95), (2.3, .93)], steel)
dome = [(2.42 * math.cos(t), .84 + 1.62 * math.sin(t)) for t in [i / 40 * math.pi / 2 for i in range(41)]]
lathe([(0, .80), (2.42, .80)] + dome, mat('dome', (1, .30, .07), .02, 0, 1, emit=(1, .07, .004), power=.22, ior=1.33))
core = [(1.45 * math.cos(t), .9 + 1.0 * math.sin(t)) for t in [i / 24 * math.pi / 2 for i in range(25)]]
hot = mat('core', (1, .3, .06), .5, emit=(1, .15, .012), power=1.25)
# Hot in the middle, deep red towards the rim, so it reads as light inside glass.
nodes, links = hot.node_tree.nodes, hot.node_tree.links
facing, ramp = nodes.new('ShaderNodeLayerWeight'), nodes.new('ShaderNodeMapRange')
ramp.inputs['From Max'].default_value = .8
links.new(facing.outputs['Facing'], ramp.inputs['Value'])
color = nodes.new('ShaderNodeValToRGB')
color.color_ramp.elements[0].color = (1, .50, .07, 1)
color.color_ramp.elements[1].color = (.55, .012, .0, 1)
color.color_ramp.elements.new(.45).color = (1, .13, .008, 1)
links.new(ramp.outputs['Result'], color.inputs['Fac'])
links.new(color.outputs['Color'], nodes['Principled BSDF'].inputs['Emission Color'])
lathe([(0, .9)] + core, hot)
lathe([(3.13, .19), (3.16, .22), (3.13, .25)], mat('ring', (1, .4, .1), .5, emit=(1, .20, .03), power=9))

# Title: solid letters hanging in front of the wall.
face = mat('title', (.92, .96, 1), .3, 0, coat=1, emit=(.75, .92, 1), power=.35)
deep = mat('depth', (.03, .22, .62), .3, 0, coat=1, emit=(.02, .25, .8), power=.25)
text('PUNKTE', 1.62, face, (0, 1.2, 8.62), (math.radians(84), 0, 0), .18, .02, .97, deep)
text('WAND', 2.30, face, (0, 1.2, 6.98), (math.radians(84), 0, 0), .18, .02, .97, deep)

area((-6, -5, 9), (0, 0, 2), 3, 900, (.45, .75, 1))
area((6, -3, 6), (0, 0, 1.5), 2, 500, (.35, .7, 1))
area((0, -7, 11), (0, 1, 8), 5, 500, (.9, .95, 1))
area((0, 3, 9.8), (0, 9, 2), 6, 700, (.25, .6, 1))

camera((0, -13.5, 5.2), (0, 0, 4.15), 43, 12.2, 1.6)
render()

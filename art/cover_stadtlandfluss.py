import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

random.seed(7)
setup()
world((.006, .020, .010), 1)

face = mat('title', (1, .99, .93), .3, 0, coat=1, emit=(1, .97, .85), power=.35)
deep = mat('depth', (.06, .30, .07), .3, 0, coat=1, emit=(.05, .32, .06), power=.25)
grass = mat('grass', (.05, .26, .07), .6)
dark = mat('dark', (.02, .11, .05), .7)
bpy.ops.mesh.primitive_plane_add(size=80)
last(mat('floor', (.008, .022, .012), .2, 0, coat=.5), False)

# A round piece of land with a town, trees and a river running out of it.
lathe([(0, 0), (4.05, 0), (4.2, .14), (4.2, .62), (4.05, .76), (0, .76)], grass)
water = mat('water', (.01, .22, .60), .06, 0, coat=1, emit=(.01, .28, .85), power=.55)
steps = 60
verts, faces = [], []
for i in range(steps + 1):
    t = i / steps
    y = 3.6 - t * 7.75
    x = .95 * math.sin(t * 5.2 + .5) + .25
    w = .30 + .50 * t
    verts += [(x - w, y, .785), (x + w, y, .785)]
    if i:
        k = 2 * i
        faces.append((k - 2, k - 1, k + 1, k))
me = bpy.data.meshes.new('river')
me.from_pydata(verts, [], faces)
add(me, 'river', water)

wall = mat('wall', (.72, .62, .48), .5)
window = mat('window', (1, .8, .4), .5, emit=(1, .62, .20), power=2.6)
roofs = [mat('red', (.60, .07, .04), .4, coat=.6), mat('blue', (.05, .16, .45), .4, coat=.6)]
for n, (x, y, w, h) in enumerate([(-2.9, .5, .8, 1.5), (-2.05, 1.3, .85, 2.7), (-1.15, .9, .7, 1.9), (-2.35, -.45, .75, 1.1), (-1.35, 2.2, .8, 3.3)]):
    box((w, w, h), wall, (x, y, .76 + h / 2), (0, 0, .1), .04)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=w * .82, depth=.6, location=(x, y, .76 + h + .3), rotation=(0, 0, math.pi / 4 + .1))
    last(roofs[n % 2], False)
    for z in range(int(h / .55)):
        for dx in (-.18, .18):
            box((.16, .04, .24), window, (x + dx * math.cos(.1) + (w / 2) * math.sin(.1), y - w / 2 + dx * math.sin(.1), 1.12 + z * .52), (0, 0, .1), .01)
for x, y, s in [(2.4, .9, 1.25), (3.2, .2, .95), (1.75, 1.9, 1.35), (2.9, 1.8, 1.1), (2.35, -.45, .8), (-3.3, -.9, .7)]:
    rod((x, y, .76), (x, y, .76 + .4 * s), .09 * s, mat('trunk', (.20, .09, .04), .7))
    for k in range(3):
        bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=(.62 - k * .14) * s, depth=.75 * s, location=(x, y, .76 + (.65 + k * .42) * s))
        last(dark if k % 2 else grass)

# The letter of the round, as a fat tile on the shore.
tile = mat('tile', (1, .50, .03), .2, 0, coat=1, emit=(1, .36, .01), power=.5)
box((1.9, .55, 1.9), tile, (1.95, -2.55, 1.72), (0, 0, -.18), .22)
text('S', 1.55, face, (1.95 - .30 * math.sin(.18), -2.55 - .32, 1.72), (math.pi / 2, 0, -.18), .06, .015)

text('STADT', 1.62, face, (0, .8, 9.35), (math.radians(84), 0, 0), .18, .02, .97, deep)
text('LAND', 1.62, face, (0, .8, 7.80), (math.radians(84), 0, 0), .18, .02, .97, deep)
text('FLUSS', 1.62, face, (0, .8, 6.25), (math.radians(84), 0, 0), .18, .02, .97, deep)

area((-6, -5, 9), (-1, 0, 2), 3, 1100, (1, .92, .75))
area((6, -5, 6), (1, 0, 2), 3, 700, (.65, .95, 1))
area((0, -7, 11), (0, 1, 8), 5, 500, (1, .98, .9))

camera((0, -13.5, 5.4), (0, 0, 4.80), 41, 13.2, 2.8)
render()

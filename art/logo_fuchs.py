"""Logo concept: the fox looks out between the curtains before the show.
art/run.sh logo_fuchs <out.png> <width> <samples> icon|klein"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from figures import *

small = MODE == 'klein'  # 32 pixels and less: only the face, closer, between two strips of curtain
setup()
world(rgb('#3a141c'), .5)
# Dark behind the curtain, so the face is the brightest thing.
box((9, .1, 9), mat('dark', rgb('#2a0c12'), .9), (0, 2.6, 0))
group(head('fuchs', rgb('#ff8a1f'), 'froh', (.3, .3)), 'head', Matrix.Translation((.02, .1, -.02)) @ Euler((.02, .11, 0)).to_matrix().to_4x4())
v = velvet()
for side in (-1, 1):
    c = curtain(-2.3, 2.3, 0, -3, 3, v, .95, .20)
    # Gathered at the height of the paw, wide open above and below it.
    for p in c.data.vertices:
        u = (p.co.x + 2.3) / 4.6
        edge = (1.0 if small else .74) + (.07 if p.co.z > -.85 else .28) * (p.co.z + .85) ** 2
        p.co.x = side * (edge + (2.9 - edge) * u)
        p.co.y -= .95 + .25 * (1 - u)
    c.data.update()
    if side < 0:
        c.data.flip_normals()
if not small:
    ball((.95, .5, 1.1), skin('cream', CREAM), (.02, .5, -2.05))
    sock = skin('sock', rgb('#3a2630'), .6)
    # The paws hold the curtain open.
    for side in (-1, 1):
        ball((.34, .16, .40), sock, (side * .98, -1.30, -1.02))
        for k in range(3):
            ball((.25, .17, .155), sock, (side * (.80 + .04 * abs(k - 1)), -1.42, -.78 - k * .24), (0, side * .15, 0))
camera((0, -14, .1 if small else 0), (0, 0, .1 if small else 0), 172 if small else 150)
area((-3, -9, 4), (0, 0, 0), 4, 1000, (1, .93, .84))
area((4, -8, 0), (0, 0, 0), 3, 420, rgb('#ffc98a'))
area((0, 1.9, 4), (0, 0, 0), 2, 260, rgb('#ffb04a'))
render()

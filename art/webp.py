"""Turns a render into what the app loads: art/webp.py <in.png> <out.webp> [max KB]. Needs Pillow."""
import io
import sys

from PIL import Image

source, target = sys.argv[1:3]
limit = int(sys.argv[3]) * 1024 if len(sys.argv) > 3 else 10 ** 9
image = Image.open(source)
for quality in range(92, 30, -4):
    data = io.BytesIO()
    image.save(data, 'WEBP', quality=quality, method=6)
    if data.tell() <= limit:
        break
open(target, 'wb').write(data.getvalue())
print(target, image.size, data.tell() // 1024, 'KB, quality', quality)

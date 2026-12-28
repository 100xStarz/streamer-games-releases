"""Prepares the pictures of Farbtreffer: one colour of a real picture becomes grey.

Usage: uv run --no-project --with pillow --with numpy python art/color_pictures.py [file ...]

Every task stands in color_tasks.json:
  original   free: file name on Wikimedia Commons. Otherwise a file in the private folder "Farbtreffer/Originale".
  target     the missing colour, or null for the median of the area
  area       colours that belong to the area, for example its light and its dark tone. Without it, the target.
  tolerance  how far (Oklab) a pixel may be from them, 0.08 if missing
  hue        instead of area: every pixel with a hue from .. to in degrees, for shaded pictures
  strong     with hue: how colourful (Oklab) a pixel has to be, 0.03 if missing
  chequer    the picture has a painted transparency pattern as background, make it white
  base       the main colour of a drawn area, instead of the median. It has to cover at least 12 % of it
  crop       only this rectangle of the original, like boxes
  side       a smaller longest side than 640, so a detailed picture needs no lossy compression
  large      the area may cover more than 72 % of the subject, because it is still easy to recognise
  boxes      only inside these rectangles [left, top, right, bottom], from 0 to 1
  keep       other colours of the picture with nearly the same hue, like a cream belly next to orange. The check skips them,
             so look at the sheet before you add one
  apart      with hue: like keep, and they are also cut out of the area, like skin next to an orange suit
  logo       cut to its content and put on a white card

Per task it writes three WebP files: "grau" without the colour, "maske" and "voll". The mask holds in red
how much of a pixel belongs to the area, and in green how light the area is there.
"""
import io
import json
import re
import subprocess
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
GAME = ROOT / 'src/games/punktewand'
CACHE = ROOT / 'test-output/farbtreffer'
SIDE, MAX_BYTES = 640, 120 * 1024
CREDIT_FILE = GAME / 'colors/credits.json'

# The same Oklab as in color.ts.
TO_LMS = np.array([[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566], [.0883024619, .2817188376, .6299787005]])
TO_LAB = np.array([[.2104542553, .793617785, -.0040720468], [1.9779984951, -2.428592205, .4505937099], [.0259040371, .7827717662, -.808675766]])


def lab(rgb):
    c = np.asarray(rgb, float) / 255
    c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    return np.cbrt(c @ TO_LMS.T) @ TO_LAB.T


def rgb(x):
    c = np.clip((x @ np.linalg.inv(TO_LAB).T) ** 3 @ np.linalg.inv(TO_LMS).T, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055) * 255


def hexes(text):
    return [int(text[i:i + 2], 16) for i in (1, 3, 5)]


MID = lab([128, 128, 128])[0]


def windows(a, r):
    """Every neighbour within r pixels, one shifted copy after the other."""
    p = np.pad(a, [(r, r), (r, r)] + [(0, 0)] * (a.ndim - 2), mode='edge')
    h, w = a.shape[:2]
    for y in range(2 * r + 1):
        for x in range(2 * r + 1):
            yield p[y:y + h, x:x + w]


def grow(m, r):
    return np.any(list(windows(m, r)), axis=0)


def shrink(m, r):
    return np.all(list(windows(m, r)), axis=0)


def colorize(grey, cover, level, target):
    """The function of the app (colorize in color.ts), for the sheet and the check."""
    d = lab(np.repeat(level[..., None], 3, 2))[..., 0] - MID
    p = lab(target)
    light = np.clip(p[0] + d, 0, 1)
    k = np.where(d < 0, light / max(p[0], 1e-6), (1 - light) / max(1 - p[0], 1e-6))
    out = rgb(np.stack([light, p[1] * np.minimum(k, 1), p[2] * np.minimum(k, 1)], -1))
    return np.clip(np.rint(grey + cover[..., None] / 255 * (out - level[..., None])), 0, 255)


def split(pixels, task):
    """How much of every pixel belongs to the area, and the colour of the area and of its neighbour there."""
    x = lab(pixels)
    if 'hue' in task:
        first, last = task['hue']
        angle = np.degrees(np.arctan2(x[..., 2], x[..., 1])) - first
        core = (angle % 360 <= (last - first) % 360) & (np.hypot(x[..., 1], x[..., 2]) > task.get('strong', .03))
        for k in task.get('apart', ()):
            core &= np.linalg.norm(x - lab(hexes(k)), axis=-1) > .04
    else:
        seeds = lab(np.array([hexes(c) for c in task.get('area') or [task['target']]]))
        core = np.min([np.linalg.norm(x - s, axis=-1) for s in seeds], axis=0) < task.get('tolerance', .08)
    inside = np.ones(core.shape, bool)
    if 'boxes' in task:
        inside[:] = False
        for l, t, r, b in task['boxes']:
            h, w = core.shape
            inside[int(t * h):int(np.ceil(b * h)), int(l * w):int(np.ceil(r * w))] = True
    core &= inside
    if not core.any():
        raise SystemExit(f"{task['file']}: no pixel has the wanted colour")
    ring = grow(core, 2) & ~core & inside
    # In the ring a pixel is a mix of the area next to it and of its most different neighbour.
    total, n = np.zeros_like(pixels), np.zeros(core.shape)
    for p, c in zip(windows(pixels, 2), windows(core, 2)):
        total += p * c[..., None]
        n += c
    own = total / np.maximum(n, 1)[..., None]
    other, far = pixels.copy(), np.zeros(core.shape)
    for p in windows(pixels, 2):
        d = np.linalg.norm(p - own, axis=-1)
        other = np.where((d > far)[..., None], p, other)
        far = np.maximum(d, far)
    span = other - own
    cover = 1 - np.clip(np.sum((pixels - own) * span, -1) / np.maximum(np.sum(span ** 2, -1), 1), 0, 1)
    cover = np.where(core, 1, np.where(ring & (cover > .03), cover, 0))
    return cover, np.where(core[..., None], pixels, own), other, core


def leaks(grey, cover, target, keep=()):
    """Pixels that still show the target colour: a spot of it or of a darker or lighter tone, or a fringe next to the area."""
    x, t = lab(grey), lab(target)
    hue = t[1:] / np.linalg.norm(t[1:])
    toward = x[..., 1:] @ hue
    # The same hue within 12 degrees, however dark it is.
    tone = (toward > .04) & (toward > np.cos(np.radians(12)) * np.linalg.norm(x[..., 1:], axis=-1))
    # A muted target is close to grey and to other muted colours. Without its tint they give nothing away.
    trace = tone | (np.linalg.norm(x - t, axis=-1) < .1) & (toward > .02)
    for k in keep:
        # Only what is clearly another colour. A kept colour that comes near the target would hide a leak.
        if np.linalg.norm(lab(hexes(k)) - t) < .05:
            raise SystemExit(f'{k} is too close to the target to be kept')
        trace &= np.linalg.norm(x - lab(hexes(k)), axis=-1) > .04
    # Beside the area a pixel may only be as colourful in that hue as a neighbour that has nothing of the area.
    clean = np.where(cover == 0, toward, 0)
    fringe = (cover > 0) & (toward > np.max(list(windows(clean, 3)), axis=0) + .04)
    return trace, fringe


def webp(pixels):
    im = Image.fromarray(np.rint(pixels).astype(np.uint8), 'RGB')
    for options in [dict(lossless=True, quality=100, method=6)] + [dict(quality=q, method=6, use_sharp_yuv=True) for q in (95, 90, 84, 76, 68)]:
        out = io.BytesIO()
        im.save(out, 'WEBP', **options)
        if out.tell() <= MAX_BYTES:
            return out.getvalue()
    raise SystemExit('a picture stays above 120 KB')


def fetch(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'picture-prep/1.0'})).read()


def original(task, private):
    if not task.get('free'):
        return private / 'Originale' / task['original']
    file = CACHE / 'originals' / f"{re.sub(r'[^a-z0-9]+', '-', task['original'].lower())}.png"
    if not file.exists():
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(fetch('https://commons.wikimedia.org/w/index.php?' + urllib.parse.urlencode({'title': f"Special:Redirect/file/{task['original']}", 'width': 1280})))
    return file


def licences(tasks):
    """Asks for all of them at once, because Commons refuses many requests in a row."""
    query = {'action': 'query', 'format': 'json', 'prop': 'imageinfo', 'iiprop': 'extmetadata', 'titles': '|'.join(f"File:{t['original']}" for t in tasks)}
    pages = json.loads(fetch('https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(query)))['query']['pages'].values()
    return {p['title'].removeprefix('File:'): p for p in pages}


def credit(task, page):
    meta = {k: re.sub(r'\s+', ' ', re.sub('<[^>]+>', '', str(v['value']))).strip() for k, v in page['imageinfo'][0]['extmetadata'].items()}
    name = {'Public domain': 'Public Domain', 'CC0': 'CC0'}.get(meta['LicenseShortName'], meta['LicenseShortName'])
    if not re.fullmatch(r'CC0|Public Domain|CC BY(-SA)? \d\.\d', name):
        raise SystemExit(f"{task['file']}: licence {name}")
    # Some authors come with a whole paragraph. credits.json is kept, so it can be shortened by hand.
    return {'author': meta.get('Artist') or 'unbekannt', 'license': name, 'licenseUrl': meta.get('LicenseUrl', ''), 'source': task['source']}


def load(task, file):
    im = Image.open(file).convert('RGBA')
    if task.get('logo'):
        im = im.crop(im.getchannel('A').getbbox())
        pad = round(max(im.size) * .07)
        card = Image.new('RGBA', (im.width + 2 * pad, im.height + 2 * pad), 'white')
        card.alpha_composite(im, (pad, pad))
        im = card
    flat = Image.new('RGBA', im.size, 'white')
    flat.alpha_composite(im)
    if 'crop' in task:
        flat = flat.crop([round(v * flat.size[i % 2]) for i, v in enumerate(task['crop'])])
    if task.get('chequer'):
        pixels = np.array(flat.convert('RGB'))
        pixels[pixels.min(-1) > 200] = 255
        flat = Image.fromarray(pixels)
    if not task.get('free'):
        # Without a wide empty margin.
        l, t, r, b = Image.fromarray(np.min(np.asarray(flat.convert('RGB')), -1) < 225).getbbox()
        pad = round(max(r - l, b - t) * .04)
        flat = flat.crop((max(l - pad, 0), max(t - pad, 0), min(r + pad, flat.width), min(b + pad, flat.height)))
    scale = min(1, task.get('side', SIDE) / max(flat.size))
    # Box has no overshoot, so no edge gets a colour that was never there.
    return np.asarray(flat.convert('RGB').resize([max(1, round(s * scale)) for s in flat.size], Image.BOX), float)


def prepare(task, private):
    pixels = load(task, original(task, private))
    cover, own, other, core = split(pixels, task)
    x = lab(own)
    seen = x[core]
    # Without highlights and shadows.
    light = np.percentile(seen[:, 0], [15, 85])
    middle = np.median(seen[(seen[:, 0] >= light[0]) & (seen[:, 0] <= light[1])], axis=0)
    if 'base' in task:
        middle = lab(hexes(task['base']))
        if (np.linalg.norm(seen - middle, axis=-1) < .04).mean() < .12:
            raise SystemExit(f"{task['file']}: the base colour is hardly in the area")
    target = np.array(hexes(task['target'])) if task['target'] else np.rint(rgb(middle))
    shift = lab(target) - middle
    problems = []
    if np.linalg.norm(shift) > .06:
        problems.append(f'the target is {np.linalg.norm(shift):.3f} away from the picture')
    if np.linalg.norm(lab(target)[1:]) < .04:
        problems.append('the target is almost grey itself')
    # Mid grey outside, so a smaller copy of the mask stays right at the edge.
    level = np.where(cover > 0, np.rint(rgb(np.stack([MID + x[..., 0] - middle[0], 0 * x[..., 0], 0 * x[..., 0]], -1))[..., 0]), 128)
    m = cover[..., None]
    outside = np.where(core[..., None], 0, other)
    grey = np.where(m > 0, outside * (1 - m) + level[..., None] * m, pixels)
    if not task.get('free'):
        # Shaded pictures keep a thin tint around the area. It loses its colour, not its lightness.
        tint = np.logical_or(*leaks(grey, cover, target, task.get('keep', []) + task.get('apart', []))) & grow(core, 3) & ~core
        plain = lab(np.where(m > 0, outside, pixels))
        plain[..., 1:] = 0
        outside = np.where(tint[..., None], rgb(plain), outside)
        pixels = np.where(tint[..., None], outside, pixels)
        grey = np.where(m > 0, outside * (1 - m) + level[..., None] * m, pixels)
    full = np.where(m > 0, outside * (1 - m) + np.clip(rgb(x + shift), 0, 255) * m, pixels)
    mask = np.stack([np.rint(cover * 255), level, 0 * level], -1)
    files = {'grau': webp(grey), 'maske': webp(mask), 'voll': webp(full)}
    # The checks look at what the players get, after the compression.
    grey, mask, full = [np.asarray(Image.open(io.BytesIO(files[k])).convert('RGB'), float) for k in ('grau', 'maske', 'voll')]
    cover, level = mask[..., 0], mask[..., 1]
    trace, fringe = leaks(grey, cover, target, task.get('keep', []) + task.get('apart', []))
    spot, fringe = int(grow(shrink(trace, 1), 1).sum()), int(fringe.sum())
    if spot:
        problems.append(f'{spot} pixels in the greyed picture still look like the target')
    if fringe > 8:
        problems.append(f'{fringe} pixels at the edge still have a tint of the target')
    solid = cover == 255
    off = np.linalg.norm(lab(colorize(grey, cover, level, target)) - lab(full), axis=-1)[solid].mean()
    if off > .03:
        problems.append(f'coloured with the target it is {off:.3f} away from the full picture')
    if task.get('free'):
        subject = (np.min(full, -1) < 250).sum() if task.get('logo') or not task.get('free') else full.shape[0] * full.shape[1]
    else:
        # Everything but the white around the figure.
        around = Image.fromarray(np.pad((np.min(full, -1) < 235).astype(np.uint8), 1)).copy()
        ImageDraw.floodfill(around, (0, 0), 2)
        subject = (np.asarray(around)[1:-1, 1:-1] != 2).sum()
    share = (cover / 255).sum() / subject
    if not .08 <= share <= (.95 if task.get('large') else .72):
        problems.append(f'the colour covers {share:.0%} of the subject')
    hexed = '#%02X%02X%02X' % tuple(int(c) for c in target)
    print(f"{task['file']} {task['name']}: {hexed}, {share:.0%}, {full.shape[1]}x{full.shape[0]}, {[len(f) // 1024 for f in files.values()]} KB, off {off:.4f}, spots {spot}, fringe {fringe}")
    if problems:
        raise SystemExit(f"REFUSED {task['file']}: {'; '.join(problems)}")
    return hexed, files, (grey, full, colorize(grey, cover, level, np.array([255, 255, 255]) - target))


def sheet(rows, file):
    w, h, gap = 400, 260, 16
    page = Image.new('RGB', (3 * w + 4 * gap, len(rows) * (h + gap) + gap), (16, 26, 43))
    for r, row in enumerate(rows):
        for c, pixels in enumerate(row):
            im = Image.fromarray(pixels.astype(np.uint8))
            im.thumbnail((w, h))
            page.paste(im, (gap + c * (w + gap) + (w - im.width) // 2, gap + r * (h + gap) + (h - im.height) // 2))
    file.parent.mkdir(parents=True, exist_ok=True)
    page.save(file)


def main():
    tasks = json.loads((ROOT / 'art/color_tasks.json').read_text('utf8'))
    wanted = [t for t in tasks if len(sys.argv) < 2 or t['file'] in sys.argv[1:]]
    documents = subprocess.run(['powershell', '-NoProfile', '-Command', "[Environment]::GetFolderPath('MyDocuments')"], capture_output=True, text=True).stdout.strip()
    private = Path(documents) / 'Streamer Games Bilder/Farbtreffer'
    bank_file = GAME / 'colors.json'
    bank = {t['id']: t for t in json.loads(bank_file.read_text('utf8'))['tasks'] if 'file' in t}
    credits = json.loads(CREDIT_FILE.read_text('utf8')) if CREDIT_FILE.exists() else {}
    missing = [t for t in wanted if t.get('free') and credits.get(t['file'], {}).get('source') != t['source']]
    pages = licences(missing) if missing else {}
    rows = []
    with ProcessPoolExecutor(6) as pool:
        done = list(pool.map(prepare, wanted, [private] * len(wanted)))
    for task, (target, files, row) in zip(wanted, done):
        free = bool(task.get('free'))
        folder = GAME / 'colors' if free else private
        folder.mkdir(parents=True, exist_ok=True)
        for kind, data in files.items():
            (folder / f"{task['file']}-{kind}.webp").write_bytes(data)
        if task in missing:
            credits[task['file']] = credit(task, pages[task['original']])
        bank[task['id']] = {**{k: task[k] for k in ('id', 'value', 'name')}, 'target': target, 'file': task['file'], 'source': task['source'], 'measured': task['measured'], 'free': free}
        rows.append(row)
    listed = [bank[t['id']] for t in tasks if t['id'] in bank]
    lines = ',\n'.join('    ' + json.dumps(t, ensure_ascii=False) for t in listed)
    bank_file.write_text(f'{{\n  "tasks": [\n{lines}\n  ]\n}}\n', 'utf8', newline='\n')
    CREDIT_FILE.write_text(json.dumps(credits, ensure_ascii=False, indent=2) + '\n', 'utf8', newline='\n')
    for value in sorted({t['value'] for t in wanted}):
        sheet([row for t, row in zip(wanted, rows) if t['value'] == value], CACHE / f'sheet-{value}.png')


if __name__ == '__main__':
    main()

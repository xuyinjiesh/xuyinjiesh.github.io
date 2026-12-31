"""Rebuild the transparent planes of 冬夜围炉 from the poster (Pillow, numpy, scipy).

    python3 .github/scripts/generate_hearth.py

Art coordinates are in the 1672 x 941 poster. Keep the crop origins in sync with
js/hearth.js. Only the exported WebPs are needed at runtime, not this script.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import (distance_transform_edt, gaussian_filter, map_coordinates,
                           maximum_filter, minimum_filter)


ROOT = Path(__file__).resolve().parents[2] / 'assets/wallpapers'
OUT = ROOT / 'hearth'
OUT.mkdir(exist_ok=True)
src = np.asarray(Image.open(ROOT / 'hearth.webp').convert('RGB'), dtype=np.float32)
H, W = src.shape[:2]
assert (W, H) == (1672, 941)
y, x = np.indices((H, W))
r, g, b = src.transpose(2, 0, 1)
rng = np.random.default_rng(87)


def unit(a):
    return np.clip(a, 0, 1)


def mix(a, b, mask):
    weight = mask[..., None]
    return a * (1 - weight) + b * weight


def polygon(points):
    m = Image.new('L', (W * 3, H * 3))
    ImageDraw.Draw(m).polygon([(round(u * 3), round(v * 3)) for u, v in points], 255)
    return np.array(m.resize((W, H), Image.Resampling.LANCZOS), np.float32) / 255


def plane(name, box, pixels, mask=None):
    left, top, right, bottom = box
    crop = np.s_[top:bottom, left:right]
    im = Image.fromarray(np.clip(pixels[crop], 0, 255).astype('uint8'))
    if mask is not None:
        im.putalpha(Image.fromarray((unit(mask[crop]) * 255).astype('uint8')))
    im.save(OUT / (name + '.webp'), quality=93, method=6)


def sample(pixels, u, v):
    return np.stack([map_coordinates(c, [v, u], order=1, mode='nearest')
                     for c in pixels.transpose(2, 0, 1)], axis=2)


# Close the holes behind the spout, handle and painted steam. Clone adjacent
# horizontal strips of the sill to preserve the perspective and grain.
clean = src.copy()
for a, z, offset in [(185, 420, 575), (449, 590, 363)]:
    weight = unit(np.minimum(x-a, z-x) / 15) * (y > 614) * (y < 690)
    patch = sample(src, x+offset, y - offset * .0038)
    patch += np.array([9, 4, 2]) * (y > 650)[..., None]
    clean = mix(clean, patch, weight)
fill = mix(src[:, 174:175], src[:, 423:424], unit((x-174)/249))
clean = mix(clean, fill, unit(np.minimum(x-175, 423-x)/32) * unit((y-505)/21) * (y < 615))
clean = mix(clean, src[:, 444:445], unit(np.minimum(x-444, 580-x)/32) * unit((y-550)/44) * (y < 615))

# Keep the valley and moon visible to the left of the chat. Displace the
# painted skyline inside the opening only, never the architecture or utensils.
u = np.interp(x, [0, 95, 250, 495, 720, 946, W], [116, 120, 354, 695, 950, 1180, 1424])
v = np.minimum(y, 613)
land = sample(clean, u, v)
# Recede the eastern slopes into the haze behind the right-hand pines.
east_x = np.interp(x, [845, 975, 1100, 1270, 1440], [1080, 965, 820, 679, 444])
east_y = (v-331)*1.22 + 275 + 17*np.sin(x*.024) + 9*np.cos(x*.043)
east = sample(clean, east_x, np.clip(east_y, 233, 612))
land = mix(land, .78*east + np.array([7, 14, 23]), unit((x-840)/122))
box = (48, 184, 1504, 676)

# Clean sky, with the original moon, halo and cloud filaments on a new axis.
sky = mix(np.array([8, 29, 53]), np.array([35, 76, 119]), unit(y / 371)**1.6)
sky *= (1 - .28 * unit((540-x)/370))[..., None]
sky += rng.normal(0, 1, (H, W, 1))
moon = sample(src, x+392, y-18)
sky = mix(sky, moon, unit((y-73)/42) * unit((260-y)/40) * unit((935-x)/104) * unit((x-325)/235))
plane('sky', (48, 0, 1612, 592), sky)

# Matte along the ridges. In the tree line use the painted colour separation
# instead of cutting a straight line across the pine needles.
def ridge(points):
    xs, ys = zip(*points)
    return y - np.interp(u, xs, ys)


summit = ridge([(110, 352), (225, 342), (306, 309), (339, 311), (410, 336), (457, 313), (533, 286), (583, 292),
                (643, 276), (674, 257), (698, 264), (716, 260), (740, 274),
                (759, 298), (907, 286), (989, 267), (1044, 261), (1174, 282), (1426, 280)])
cliff_x = np.interp(x, [660, 720, 947, 1168, 1425], [890, 954, 1082, 1168, 1425])
cliff = sample(src, cliff_x, v)
edge = y-np.interp(cliff_x, [899, 934, 962, 982, 1024, 1075, 1124, 1197, 1240, 1260,
    1310, 1351, 1394, 1430], [650, 589, 579, 551, 521, 503, 471, 489, 476, 429, 381, 288, 239, 249])
grove = mix(land, cliff, unit((x-660)/31))
blue = grove[:, :, 2]
needles = ((x > 1178) & (y > 200) & (edge > -194)) | ((u > 590) & (u < 894) & (y > 552))
woods = np.maximum(unit(.5 + edge / 6), unit((68-blue)/22) * needles)

# Extend under the silhouette, so moving the near plane cannot uncover a
# second copy of the same tree on the far plane.
holes = ((maximum_filter(woods, 7) > .08) | (ridge([(899, 640), (950, 566), (1000, 525),
    (1060, 482), (1124, 460), (1199, 467)]) > 0)) & (x < 946)
iy, ix = distance_transform_edt(holes, return_distances=False, return_indices=True)
fill = gaussian_filter(land[iy, ix], (4, 4, 0))
# Continue the water around the bend, rather than stretching the highlights
# at the edge of the old cliff when seen from an oblique angle.
river = sample(src, 903 + (x-720)*.34, np.minimum(611, 534 + (y-488)*.69))
fill = mix(fill, river, unit((x-710)/75) * unit((y-450)/34))
mountains = mix(land, fill, gaussian_filter(holes.astype(float), 1.8) * unit((946-x)/96))
plane('ranges', box, mountains, unit(.5 + summit / 11))
plane('woods', box, grove, woods)

# Snow settles on upward edges, never in front of the indoor woodwork.
snow = np.full_like(src, [176, 214, 241])
grain = rng.random((H, W))
light = gaussian_filter(blue, 1)
ledges = unit((light - np.roll(light, 3, 0)) / 13) * unit((light-39)/30)
caps = unit(woods - np.roll(woods, 3, 0))
powder = (ledges * woods * .52 + caps * needles * .78) * (.25 + .75 * grain)
plane('powder', box, snow, np.round(gaussian_filter(powder, .6)*16)/16)

# The opening cuts all outdoor layers, including snow and rain. Leave the
# lantern, carved corners, sill and side screen in the interior plate.
opening = polygon([(111, 86), (143, 74), (151, 51), (199, 49), (204, 22),
    (1350, 55), (1355, 78), (1397, 84), (1404, 117), (1427, 122),
    (1428, 614), (110, 620), (111, 275), (124, 253), (126, 130), (111, 105)])
plum = unit((31 - (b-r))/15) * (x < 640) * (x >= 106) * (y < 240)
plum *= (y > 22 + .026*x) & ((x > 211) | (y > 55)) & ((x > 140) | (y > 110))
plum *= (x >= 128) | (y < 175)
plane('plum', (96, 0, 656, 248), src, plum)
frost = unit(plum - np.roll(plum, 3, 0)) * unit(maximum_filter(plum, 4) - minimum_filter(plum, 5))
plane('frost', (96, 0, 656, 248), snow, gaussian_filter(frost*(.44+.55*grain), .6))

# Behind the tea tray, extend the wall downwards and patch out the tangerines.
panel = sample(src, 844 + (x % 282), y) + np.array([30, 14, 6]) * unit((887-x)/550)[..., None]
wall = mix(clean, panel, unit(np.minimum(x-115, 840-x)/55) * unit((y-674)/14))
wall = mix(wall, sample(wall, x, np.minimum(y, 760)), (y > 759) & (x < 1042))
plane('room', (0, 0, W, H), wall, 1 - opening)

# Contact points stay fixed when the kettle leans in perspective. Its handle
# has a real transparent centre: weather and the wood rail show through it.
pot = polygon([(205,700),(209,680),(216,664),(225,655),(222,650),(225,642),
    (217,602),(217,582),(220,570),(225,560),(232,553),(245,544),(265,535),
    (288,532),(308,533),(326,539),(341,548),(342,552),(350,561),(356,577),
    (358,596),(352,627),(352,635),(356,641),(354,650),(365,664),(370,660),
    (380,643),(385,640),(399,642),(398,646),(392,649),(387,662),(385,684),
    (380,695),(371,702),(364,720),(354,730),(335,735),(289,737),(249,736),
    (227,733),(216,721)])
pot -= polygon([(235,644),(230,623),(226,602),(226,581),(232,567),(244,558),
    (258,551),(275,547),(293,546),(311,548),(326,554),(336,560),(344,570),
    (349,587),(349,602),(345,627),(345,646),(340,644),(340,637),(329,633),
    (300,628),(299,624),(302,619),(302,612),(297,606),(290,605),(283,609),
    (280,616),(282,622),(286,626),(283,628),(257,632),(244,636),(243,642)])
plane('kettle', (200, 526, 408, 742), src, pot)

cup = polygon([(442,814),(446,810),(468,806),(461,788),(457,768),(460,764),
    (475,761),(496,760),(520,761),(535,764),(538,768),(532,793),(526,806),
    (547,811),(551,815),(545,823),(528,830),(517,835),(472,835),(464,832),(448,824)])
plane('cup', (436, 754, 558, 842), src, cup)
desk = polygon([(0,724),(37,726),(73,740),(88,771),(583,781),(593,773),(609,750),
    (631,741),(608,743),(628,724),(658,717),(665,702),(667,715),(701,717),
    (720,741),(724,753),(753,754),(766,761),(774,779),(1027,780),(1118,896),
    (1116,941),(0,941)])
desk = np.maximum(desk, polygon([(180,726),(191,719),(213,714),(365,714),(389,718),
    (401,723),(401,743),(399,747),(403,767),(397,794),(184,796),(179,768),(182,746)]))
table = mix(src, sample(src, x, np.maximum(y, 840)), maximum_filter(cup, 5))
# Fill the iron ring below the kettle, preserving both original lit rims.
table = mix(table, sample(src, x, np.maximum(y, 732)), (pot > .01) & (y < 732))
plane('table', (0, 696, 1136, 941), table, desk)

# A translucent, edge-free noise bank for the travelling valley mist.
yy, xx = np.mgrid[-1:1:156j, -1:1:640j]
mist = np.zeros_like(xx)
for size in (4, 9, 20, 48, 106):
    grid = rng.normal(size=(size+4, size+4))
    mist += map_coordinates(grid, [(yy+1)*size/2+1, (xx+1)*size/2+1], order=3) / size**.35
im = Image.new('RGBA', (640, 156), (190, 216, 237, 0))
im.putalpha(Image.fromarray((unit(.43 + .34*mist) * (1-xx**2)**2 * (1-yy**2)**2 * 255).astype('uint8')))
im.save(OUT / 'mist.webp', method=6)

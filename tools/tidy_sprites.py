"""Tidies the owl, dog, beaver, duck and fox sprites: same pixels, a small keyed palette.

Each color of the original art is snapped to the nearest key of its character, so
card states can recolor the body. The originals are read from git.

Run: python tools/tidy_sprites.py
"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "tools"))
from align_sprites import align_all  # noqa: E402
from shading import light  # noqa: E402
ORIGINAL = "2f8feff"  # Last commit with the untouched art.

# file prefix -> palette key -> color. Mirrored in BASE_PALETTES (src/shared/sprites.ts).
PALETTES = {
    "owl": {
        "outline": "#06091c", "primary": "#2f6158", "secondary": "#283f68", "highlight": "#4f8f7e",
        "accent1": "#25ffe2", "accent1Shade": "#0ac5ac", "glow": "#9dfff8", "accent2": "#e8a62c",
        "iris": "#fcf67e", "eye": "#ffffff", "shell": "#ede4d3", "shellShade": "#d4c6ac",
    },
    "dog": {
        "outline": "#070403", "primary": "#ee9a38", "secondary": "#b86d31", "accent2": "#623327",
        "accent1": "#8fc0e6", "eye": "#f6f1e7", "red": "#ae3a32",
    },
    "beaver": {
        "outline": "#0a0403", "primary": "#8c4827", "secondary": "#6c381c", "stripe": "#472515", "wood": "#b67d3c",
        "apron": "#bb905b", "accent1": "#f7cb2b", "accent2": "#b3b2b2", "metalShade": "#6f6d6e", "eye": "#f6f1e7",
    },
    "duck": {
        "outline": "#060503", "primary": "#faeb84", "secondary": "#e6cf5c", "comb": "#fbe02a",
        "accent2": "#f98e3e", "accent1": "#7dcea0", "glow": "#a4f0c2", "accent1Shade": "#476853",
        "red": "#ae3a39", "eye": "#fefefe",
    },
    "fox": {
        "outline": "#050503", "primary": "#fbd800", "secondary": "#b99d16", "accent1": "#00f4f6",
        "accent1Shade": "#10b8b7", "glow": "#a6f5f4", "accent2": "#1c433f", "eye": "#ffffff",
    },
}
BODY = ("primary", "secondary")


def rgb(color):
    return tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))


def nearest(palette, color):
    return min(palette, key=lambda k: sum((a - b) ** 2 for a, b in zip(rgb(palette[k]), rgb(color))))


def despeckle(grid):
    """Smooths a lone body pixel surrounded by the other body tone."""
    out = [row[:] for row in grid]
    for y in range(1, len(grid) - 1):
        for x in range(1, len(grid[y]) - 1):
            if grid[y][x] in BODY:
                other = BODY[1 - BODY.index(grid[y][x])]
                around = [grid[y - 1][x], grid[y + 1][x], grid[y][x - 1], grid[y][x + 1]]
                if around.count(other) >= 3:
                    out[y][x] = other
    return out


# Detail fixes on top of the tidied art, in the original art's coordinates.
CHARS = {
    "#": "outline", "p": "primary", "s": "secondary", "t": "stripe", "w": "wood", "y": "accent1", "d": "accent2", "r": "red", "c": "comb", "i": "iris", "h": "highlight", "o": "accent2",
    "C": "accent1", "D": "accent1Shade", "G": "glow",
    "a": "apron", "m": "accent2", "M": "metalShade", "e": "eye",
}


def stamp(grid, x, y, *lines):
    """Paints a small character patch; a space keeps what is underneath."""
    for dy, line in enumerate(lines):
        for dx, char in enumerate(line):
            if char != " ":
                grid[y + dy][x + dx] = CHARS[char]


def hatch_tail(grid, xs, ys):
    for y in ys:
        for x in xs:
            if grid[y][x] in ("secondary", "stripe"):
                grid[y][x] = "stripe" if (x + y) % 4 == 0 else "secondary"


def repaint(grid, xs, ys, old, new):
    for y in ys:
        for x in xs:
            if grid[y][x] in old:
                grid[y][x] = new


def detail_dog2(grid):
    """Same sitting pose: matching eyes, a neat nose and mouth."""
    repaint(grid, range(14, 27), range(10, 15), ("outline", "eye"), "primary")
    stamp(grid, 15, 11, "#e#", "###", "###")
    stamp(grid, 23, 10, "#e#", "###", "###")
    repaint(grid, range(16, 27), range(14, 19), ("accent2",), "primary")
    stamp(grid, 20, 14, "ddd", " d ")
    stamp(grid, 19, 16, "d d d", " d d ")
    grid[18][26] = "outline"  # Gap in the outline.


def detail_dog3(grid):
    """Same walk and letter: matching eyes, a neat nose, a sealed envelope."""
    repaint(grid, range(6, 16), range(9, 15), ("outline", "eye", "accent2"), "primary")
    stamp(grid, 7, 9, "e#", "##", "##")
    stamp(grid, 12, 9, "e#", "##", "##")
    stamp(grid, 8, 12, "ddd", " d ")
    repaint(grid, range(5, 12), range(16, 19), ("red",), "eye")
    stamp(grid, 5, 16, "s     s", " s   s ", "  srs  ")


def detail_dog4(grid):
    """Same stance: clearer face and a tidy saddle bag."""
    repaint(grid, range(21, 28), range(7, 11), ("accent2", "eye"), "primary")
    stamp(grid, 22, 7, "e#", "##")
    stamp(grid, 26, 7, "e#", "##")
    stamp(grid, 23, 9, "ddd", " d ")
    stamp(grid, 11, 13, "#ssss#", "#ssss#", "#dddd#", "#sees#", "#ssss#")


CYAN = ("accent1", "accent1Shade", "glow", "accent2")


def drop_loose_effects(grid):
    """Removes scattered sparks: cyan pixels on the silhouette with no outline around them."""
    loose = []
    for y in range(1, len(grid) - 1):
        for x in range(1, len(grid[y]) - 1):
            around = (grid[y - 1][x], grid[y + 1][x], grid[y][x - 1], grid[y][x + 1])
            if grid[y][x] in CYAN and None in around:
                loose.append((x, y))
    for x, y in loose:
        grid[y][x] = None


def goggles(grid):
    """One clean visor with two diagonal glints."""
    stamp(grid, 9, 15, "##########", "CCGCCCCGCC", "CGCCCCGCCC", "DDDDDDDDDD", "##########")
    stamp(grid, 12, 20, "##")


def detail_fox2(grid):
    """Same crouch: matching eyes, a clear nose, two speed lines."""
    drop_loose_effects(grid)
    for x in (10, 16):
        repaint(grid, range(x, x + 2), range(17, 20), ("outline", "eye"), "primary")
        stamp(grid, x, 17, "e#", "##", "##")
    grid[19][13] = "primary"
    stamp(grid, 13, 20, "##")
    stamp(grid, 3, 22, "GGCC")
    stamp(grid, 2, 25, "GGGCC")


def detail_fox3(grid):
    drop_loose_effects(grid)
    goggles(grid)
    stamp(grid, 3, 22, "GGCC")
    stamp(grid, 2, 25, "GGCC")


def detail_fox4(grid):
    drop_loose_effects(grid)
    goggles(grid)
    repaint(grid, range(6, 9), range(23, 28), ("accent1Shade", "glow"), None)  # Flame scraps.
    stamp(grid, 3, 24, "GGCC")
    stamp(grid, 1, 26, "GGGCC")


def owl_face(grid, face_x, face_y, eye, eyes, beak_at, beak):
    """Two matching round eyes and a tidy beak on a clean face."""
    repaint(grid, face_x, face_y, ("outline", "iris", "eye", "accent2", "secondary"), "primary")
    for x, y in eyes:
        stamp(grid, x, y, *eye)
    stamp(grid, *beak_at, *beak)


def chest_feathers(grid, spots):
    for x, y in spots:
        stamp(grid, x, y, "h h", " h ")


SMALL_EYE = (" ii ", "ie#i", "i##i", " ii ")
BIG_EYE = (" iii ", "ie##i", "i###i", "i###i", " iii ")


def detail_owl2(grid):
    """Same shell and pose: clearer eyes, a beak, feathers lit from the upper left."""
    owl_face(grid, range(10, 23), range(10, 16), SMALL_EYE, ((11, 11), (19, 11)), (17, 14), ("o", "o"))
    grid[16][17] = "primary"  # Stray dot under the beak.
    chest_feathers(grid, ((14, 19), (18, 21)))


def detail_owl3(grid):
    owl_face(grid, range(7, 21), range(13, 20), BIG_EYE, ((7, 14), (15, 14)), (12, 18), ("ooo", " o "))
    chest_feathers(grid, ((12, 23), (16, 23), (14, 26)))


def detail_owl4(grid):
    """Same headphones: the loose glow blocks become two framed screens."""
    owl_face(grid, range(8, 19), range(13, 20), SMALL_EYE, ((8, 14), (14, 14)), (12, 17), ("oo", "oo"))
    chest_feathers(grid, ((11, 23), (15, 23), (13, 26)))
    # Left screen, clear of the headphone band it used to hide.
    repaint(grid, range(0, 11), range(1, 11), ("glow", "shell", "accent1", "outline"), None)
    for x, y, line in ((10, 3, "##CC"), (8, 4, "##CCCC"), (7, 5, "#CCCCC###"), (7, 6, "#CC###"),
                       (6, 7, "#CC#"), (5, 8, "#CD#"), (5, 9, "#CD#"), (5, 10, "#CD#")):
        stamp(grid, x, y, line)
    stamp(grid, 0, 1, "######", "#GGGG#", "#CCGG#", "#GGGG#", "#CCCG#", "######")
    # Right screen.
    repaint(grid, range(19, 23), range(19, 23), ("shell", "glow"), "outline")
    for y in range(14, 23):
        for x in range(23, 32):
            grid[y][x] = None
    stamp(grid, 23, 14, "########", "#GGGGGG#", "#GCCCCG#", "#GGGGGG#", "#GCCGGG#", "#GGGGGG#", "########")


def detail_duck(grid, old_eyes, eyes, mouth):
    """Same pose and props: matching eyes, a beak line, soft volume."""
    for xs, ys in old_eyes:
        repaint(grid, xs, ys, ("outline", "eye"), "primary")
    for x, y in eyes:
        stamp(grid, x, y, "e#", "##", "##")
    stamp(grid, *mouth)
    # Stray dark green pixels left on the body by the palette snap.
    for y, row in enumerate(grid):
        for x, key in enumerate(row):
            if key == "accent1Shade" and "primary" in (row[x - 1], grid[y - 1][x]):
                row[x] = "secondary"


def detail_duck2(grid):
    repaint(grid, range(25, 32), range(13, 21), ("accent1Shade",), "secondary")
    old = ((range(5, 8), range(8, 11)), (range(13, 16), range(9, 12)))
    detail_duck(grid, old, ((6, 8), (13, 9)), (6, 14, "####"))


def detail_duck3(grid):
    old = ((range(5, 8), range(14, 17)), (range(13, 17), range(15, 18)))
    detail_duck(grid, old, ((6, 14), (13, 15)), (5, 21, "####"))


def detail_duck4(grid):
    old = ((range(4, 7), range(10, 13)), (range(9, 13), range(10, 14)))
    detail_duck(grid, old, ((5, 10), (10, 10)), (4, 16, "###"))


def detail_beaver2(grid):
    """Same pose and branch: a clearer eye, nose and teeth, a lit branch."""
    # One eye with a glint, without the muddy ring around it.
    repaint(grid, range(14, 19), range(10, 15), ("stripe", "secondary"), "primary")
    stamp(grid, 16, 11, "e#", "##", "##")
    # Nose and two front teeth.
    stamp(grid, 9, 12, "p##p", "pp##")
    stamp(grid, 11, 14, "ee")
    # Inner ears.
    stamp(grid, 10, 4, "s", "s")
    stamp(grid, 21, 7, "ss", " s")
    # Branch lit from the left.
    for row in grid:
        for x in range(1, len(row) - 1):
            if row[x - 1] == "outline" and row[x] == row[x + 1] == "wood":
                row[x] = "apron"
    hatch_tail(grid, range(22, 31), range(21, 28))


def detail_beaver4(grid):
    """Same pose and props: clearer face, a helmet lamp, a chisel and a tool pocket."""
    # Helmet lamp instead of the stray marks.
    repaint(grid, range(8, 17), range(3, 8), ("stripe", "wood"), "accent1")
    stamp(grid, 9, 4, " ## ", "#em#", "#mM#", " ## ")
    # Eyes, nose and two front teeth.
    repaint(grid, range(7, 19), range(10, 14), ("stripe", "outline", "accent2", "eye"), "primary")
    stamp(grid, 8, 10, "e#", "##", "##")
    stamp(grid, 14, 10, "e#", "##", "##")
    stamp(grid, 10, 13, "###", "p#p")
    grid[14][9] = "primary"  # The old single tooth.
    stamp(grid, 10, 15, "ee")
    # Chisel blade with a lit edge.
    stamp(grid, 1, 13, "####", "#eM#", "#eM#", " #eM#", " #mM#")
    # One pocket with two tools instead of loose marks on the apron.
    repaint(grid, range(8, 17), range(20, 27), ("stripe", "secondary", "accent2", "primary"), "apron")
    stamp(grid, 9, 20, "m mm", "M MM")
    stamp(grid, 8, 22, "wwwwwww", "w     w", "w     w", " wwwww ")
    hatch_tail(grid, range(22, 31), range(10, 26))


def detail_beaver3(grid):
    """Same pose and shapes: clearer eyes, nose and teeth, a real wrench, a tidy apron."""
    # Eyes with one glint each.
    stamp(grid, 8, 8, "e#", "##", "##")
    stamp(grid, 15, 9, "e#", "##", "##")
    # Nose, mouth and two front teeth.
    stamp(grid, 10, 12, "###p", "p#pp", "###p")
    stamp(grid, 10, 15, "ee")
    # Inner ears.
    stamp(grid, 10, 4, "s", "s")
    stamp(grid, 21, 7, "ss", " s")
    # Wrench: open jaw and a lit shaft.
    stamp(grid, 0, 10,
          " ## ## ",
          "#em#mM#",
          "#emmmM#",
          " #emM# ")
    stamp(grid, 1, 14, "#eM#", "#eM#", "#eM#", "#eM#")
    # One clean pocket and a hem instead of loose stripes on the apron.
    for y in range(20, 29):
        for x in range(8, 19):
            if grid[y][x] == "wood":
                grid[y][x] = "apron"
    stamp(grid, 10, 22, "wwwwwww", "w     w", "w     w", " wwwww ")
    stamp(grid, 9, 28, "wwwwwwwww")
    # Cross-hatched tail.
    for y in range(21, 27):
        for x in range(23, 31):
            if grid[y][x] == "secondary" and (x + y) % 4 == 0:
                grid[y][x] = "stripe"


DETAILS = {"owl2": detail_owl2, "owl3": detail_owl3, "owl4": detail_owl4, "fox2": detail_fox2, "fox3": detail_fox3, "fox4": detail_fox4, "duck2": detail_duck2, "duck3": detail_duck3, "duck4": detail_duck4, "dog2": detail_dog2, "dog3": detail_dog3, "dog4": detail_dog4, "beaver2": detail_beaver2, "beaver3": detail_beaver3, "beaver4": detail_beaver4}


for prefix, palette in PALETTES.items():
    for stage in (2, 3, 4):
        path = f"src/sprites/traits/{prefix}{stage}.json"
        data = json.loads(subprocess.check_output(["git", "show", f"{ORIGINAL}:{path}"], cwd=ROOT))

        def key_of(index):
            color = data["palette"].get(str(index))
            return nearest(palette, color) if index and color else None

        grid = despeckle([[key_of(v) for v in row] for row in data["frames"]["default"]])
        if f"{prefix}{stage}" in DETAILS:
            DETAILS[f"{prefix}{stage}"](grid)
        grid = light(grid)
        used = sorted({k for row in grid for k in row if k}, key=lambda k: (k != "outline", k))
        index = {k: n for n, k in enumerate(used, 1)}
        head = {k: v for k, v in data.items() if k != "frames"}
        head["palette"] = {"0": None, **{str(n): k for k, n in index.items()}}
        rows = ",\n".join("            " + json.dumps([index.get(k, 0) for k in row], separators=(",", ":")) for row in grid)
        text = json.dumps(head, indent=4)[:-2] + ',\n    "frames": {\n        "default": [\n' + rows + "\n        ]\n    }\n}\n"
        (ROOT / path).write_text(text, encoding="utf-8", newline="\n")
        print(f"{prefix}{stage}: {len(used)} colors")

# Same spot and size on the card for every sprite.
align_all()

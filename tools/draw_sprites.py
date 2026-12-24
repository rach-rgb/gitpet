"""Draws the egg and hatchling sprites and writes them to src/sprites.

Uses the pixel-art-studio skill (.claude/skills/pixel-art-studio) and Pillow.
Every pixel is a palette key, so card states (hungry, dormant, ...) recolor them.

Run: python tools/draw_sprites.py
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / ".claude/skills/pixel-art-studio/scripts"))
from pixelstudio import Sprite  # noqa: E402
sys.path.insert(0, str(ROOT / "tools"))
from align_sprites import align_all  # noqa: E402
from shading import light  # noqa: E402

SIZE, SCALE = 32, 5

# Drawing colors only mark which palette key a pixel gets. The real colors are in
# BASE_PALETTES (src/shared/sprites.ts).
KEYS = ["outline", "primary", "secondary", "highlight", "accent1", "accent2", "eye", "shell", "shellShade"]
INK = {
    "outline": "#000000", "primary": "#ff0000", "secondary": "#00ff00", "highlight": "#0000ff",
    "accent1": "#ffff00", "accent2": "#ff00ff", "eye": "#00ffff", "shell": "#808080", "shellShade": "#404040",
}
O, P, S, H, A1, A2, E, SH, SS = (INK[k] for k in KEYS)


def canvas():
    return Sprite(SIZE, SIZE, snap=False)


def dots(s, color, *points):
    for x, y in points:
        s.px(x, y, color)


def rows(s, color, *spans):
    """Horizontal runs given as (y, x0, x1)."""
    for y, x0, x1 in spans:
        s.line(x0, y, x1, y, color)


# Half width of each egg row, top to bottom: narrow crown, wide belly.
EGG_ROWS = [3, 4, 5, 6, 7, 7, 8, 8, 9, 9, 10, 10, 10, 10, 10, 10, 9, 9, 8, 7, 5, 3]


def egg():
    s = canvas()
    top = 8
    for i, half in enumerate(EGG_ROWS):
        rows(s, S, (top + i, 16 - half, 15 + half))
    # Lit side: the same shape, narrower on the right and at the bottom.
    for i, half in enumerate(EGG_ROWS[:-3]):
        rows(s, P, (top + i, 16 - half, 15 + half - (2 if i < 6 else 3)))
    rows(s, H, (11, 12, 13), (12, 11, 12), (13, 10, 11), (14, 10, 11), (15, 10, 10))
    # Speckles.
    rows(s, S, (13, 18, 19), (14, 17, 20), (15, 18, 19), (21, 10, 11), (22, 9, 12), (23, 10, 11), (25, 17, 18), (19, 21, 22))
    s.outline(O)
    return s


def hatchling():
    s = canvas()
    # Head and tuft.
    s.ellipse(7, 7, 24, 23, S)
    s.ellipse(7, 7, 22, 22, P)
    dots(s, P, (15, 6), (15, 5), (16, 4), (17, 4), (13, 6), (18, 6), (19, 5))
    rows(s, H, (9, 11, 13), (10, 10, 11), (11, 9, 10))
    # Face.
    for x in (10, 19):
        s.rect(x, 13, x + 2, 16, O, fill=True)
        s.px(x, 13, E)
    rows(s, A2, (17, 14, 17), (18, 15, 16))
    rows(s, A1, (17, 8, 9), (17, 22, 23))
    # Lower half of the shell, with a zigzag crack.
    teeth = [20, 21, 22, 21, 20, 21, 22, 21]
    widths = {20: 11, 21: 11, 22: 11, 23: 11, 24: 11, 25: 10, 26: 10, 27: 9, 28: 8, 29: 6}
    for y, half in widths.items():
        for x in range(16 - half, 16 + half):
            if y >= teeth[(x - 5) % len(teeth)]:
                s.px(x, y, SH if x < 16 + half - 3 and y < 28 else S)
    rows(s, H, (23, 8, 9), (24, 7, 8), (25, 7, 7))
    s.outline(O)
    # Outline the crack where the shell overlaps the head.
    for x in range(5, 27):
        y = teeth[(x - 5) % len(teeth)] - 1
        if s.get(x, y) not in (None, (0, 0, 0, 0)):
            s.px(x, y, O)
    return s


def keyframes(lift):
    return ("0% { transform: translateY(0); } 50% { transform: translateY(-" + str(lift) + "px); } "
            "100% { transform: translateY(0); }")


def write(path, sprite, lift, duration):
    index = {tuple(int(INK[k][i:i + 2], 16) for i in (1, 3, 5)): n for n, k in enumerate(KEYS, 1)}

    def cell(x, y):
        color = sprite.get(x, y)
        return index[tuple(color[:3])] if color and (len(color) < 4 or color[3]) else 0

    keys = [[KEYS[cell(x, y) - 1] if cell(x, y) else None for x in range(SIZE)] for y in range(SIZE)]
    # The egg colors change per pet, so no extra tones beyond the ones it already has.
    keys = light(keys, lit={"primary": "highlight"}, shade={"primary": "secondary", "shell": "shellShade"})
    frame = [[KEYS.index(k) + 1 if k else 0 for k in row] for row in keys]
    used = sorted({v for row in frame for v in row if v})
    head = {
        "width": SIZE,
        "height": SIZE,
        "scale": SCALE,
        "palette": {"0": None, **{str(n): KEYS[n - 1] for n in used}},
        "groups": {"body": []},
        "animations": {"idle": {"group": "body", "keyframes": keyframes(lift), "duration": duration}},
    }
    grid = ",\n".join("            " + json.dumps(row, separators=(",", ":")) for row in frame)
    text = json.dumps(head, indent=4)[:-2] + ',\n    "frames": {\n        "default": [\n' + grid + "\n        ]\n    }\n}\n"
    (ROOT / "src/sprites" / path).write_text(text, encoding="utf-8", newline="\n")
    print(f"{path}: {len(used)} colors")


write("shared/egg.json", egg(), 5, "2s")
write("shared/hatchling.json", hatchling(), 3, "1.5s")

# Same spot and size on the card for every sprite.
align_all()

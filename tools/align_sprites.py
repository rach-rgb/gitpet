"""Puts every sprite on the same spot of the card, at a similar size.

No pixel is resampled: only the empty margin around the art and the scale change.
Running it again changes nothing. draw_sprites.py and tidy_sprites.py run it last.

Run: python tools/align_sprites.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CENTER_X, BOTTOM_Y = 85, 155  # Card pixels, measured from the sprite origin.
SCALE = 5
# The foxes are drawn smaller than the others; the second duck is much taller.
SCALES = {"fox2": 6, "fox3": 6, "fox4": 6, "duck3": 4}


def align(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    frame = data["frames"]["default"]
    ys = [y for y, row in enumerate(frame) if any(row)]
    xs = [x for row in frame for x, value in enumerate(row) if value]
    left, right, top, bottom = min(xs), max(xs) + 1, ys[0], ys[-1] + 1
    art = [(row + [0] * right)[left:right] for row in frame[top:bottom]]

    scale = SCALES.get(path.stem, SCALE)
    width, height = right - left, bottom - top
    pad_left = max(0, int(CENTER_X / scale - width / 2 + 0.5))
    pad_top = max(0, int(BOTTOM_Y / scale + 0.5) - height)
    rows = [[0] * (pad_left + width) for _ in range(pad_top)] + [[0] * pad_left + row for row in art]

    head = {k: v for k, v in data.items() if k != "frames"}
    head.update(width=pad_left + width, height=len(rows), scale=scale)
    body = ",\n".join("            " + json.dumps(row, separators=(",", ":")) for row in rows)
    text = json.dumps(head, indent=4)[:-2] + ',\n    "frames": {\n        "default": [\n' + body + "\n        ]\n    }\n}\n"
    path.write_text(text, encoding="utf-8", newline="\n")
    size = f"{width * scale}x{height * scale}px"
    print(f"{path.stem:10} {size:10} center {(pad_left + width / 2) * scale:.0f} bottom {len(rows) * scale}")


def align_all():
    for path in sorted((ROOT / "src/sprites").glob("*/*.json")):
        align(path)


if __name__ == "__main__":
    align_all()

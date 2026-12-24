"""One light for every sprite: from the upper left.

Works on a grid of palette keys. Only shapes closed by the silhouette outline are
touched, so eyes, mouths and free effects (speed lines) keep their colors.
tidy_sprites.py and draw_sprites.py use it.
"""
LIT = {
    "primary": "highlight", "wood": "woodLight", "apron": "apronLight", "comb": "combLight",
    "accent1": "accent1Light", "accent2": "accent2Light",
}
SHADE = {
    "primary": "secondary", "secondary": "secondaryShade", "highlight": "primary",
    "wood": "woodShade", "apron": "apronShade", "comb": "combShade",
    "accent1": "accent1Shade", "accent2": "accent2Shade", "shell": "shellShade",
}


def light(grid, lit=LIT, shade=SHADE):
    height, width = len(grid), len(grid[0])

    def at(x, y):
        return grid[y][x] if 0 <= x < width and 0 <= y < height else None

    # Outline pixels that touch the empty background.
    silhouette = {
        (x, y)
        for y in range(height) for x in range(width)
        if grid[y][x] == "outline"
        and any(at(x + dx, y + dy) is None for dx in (-1, 0, 1) for dy in (-1, 0, 1))
    }
    out = [row[:] for row in grid]
    for y in range(height):
        for x in range(width):
            key = grid[y][x]
            top, left = (x, y - 1) in silhouette, (x - 1, y) in silhouette
            bottom, right = (x, y + 1) in silhouette, (x + 1, y) in silhouette
            # The shadow side of the body is two pixels deep where the shape is wide.
            deep = key == "primary" and at(x + 1, y) == "primary" and (x + 2, y) in silhouette and at(x - 1, y) == "primary"
            if (bottom or right or deep) and not (top or left):
                out[y][x] = shade.get(key, key)
            elif (top or left) and not (bottom or right):
                out[y][x] = lit.get(key, key)
    return out

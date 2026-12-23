"""
Two small questions about the smoke test's screenshots, for the settings check in
android-smoke.sh.

  touch-check.py where <shot.png>        prints "x y", the middle of the Today bar, and
                                         fails if there is none, or if it runs off the
                                         right edge (the page is wider than the screen)
  touch-check.py shaded <shot.png>       exits 0 if a sheet's shade is over the page

The Today bar is found by its fill, emerald-50, which nothing else on the first day uses
in a block that size. Tapping it opens the day sheet, which changes most of the screen,
so a page that still takes a tap is told apart from one that only still shows. Found on
every screenshot rather than at a fixed place, because a new screen size moves it.
"""
import sys
from PIL import Image, ImageChops

STATUS_BAR = 80
TODAY_FILL = (0xEC, 0xFD, 0xF5)
TOLERANCE = 8
# A tap that opens the sheet repaints hundreds of thousands of pixels. A clock that ticks
# in the status bar is cut off anyway; this only has to be above noise.
MIN_CHANGED = 20000


def where(path: str) -> int:
    image = Image.open(path).convert("RGB")
    width, height = image.size
    pixels = image.load()
    xs, ys = [], []
    for y in range(STATUS_BAR, height, 4):
        for x in range(0, width, 4):
            p = pixels[x, y]
            if all(abs(p[i] - TODAY_FILL[i]) <= TOLERANCE for i in range(3)):
                xs.append(x)
                ys.append(y)
    if len(xs) < 200:
        print("no Today bar on the screen")
        return 1
    # The bar sits inside the month's card with a margin on both sides. Running to the
    # last column means the page is laid out wider than the screen and cut off.
    if max(xs) >= width - 8:
        print(f"the Today bar runs off the right edge at x={max(xs)} of {width}: the page is wider than the screen")
        return 1
    xs.sort()
    ys.sort()
    print(xs[len(xs) // 2], ys[len(ys) // 2])
    return 0


def shaded(path: str) -> int:
    """The header under the status bar is white; under a sheet's shade it is grey."""
    image = Image.open(path).convert("L")
    width, _ = image.size
    band = image.crop((0, STATUS_BAR + 20, width, STATUS_BAR + 120))
    histogram = band.histogram()
    total = sum(histogram)
    mean = sum(value * count for value, count in enumerate(histogram)) / total
    print(f"header brightness {mean:.0f}")
    return 0 if mean < 200 else 1


def moved(before: str, after: str) -> int:
    a = Image.open(before).convert("RGB")
    b = Image.open(after).convert("RGB")
    if a.size != b.size:
        print("the screen changed size")
        return 0
    width, height = a.size
    box = (0, STATUS_BAR, width, height)
    diff = ImageChops.difference(a.crop(box), b.crop(box)).convert("L")
    changed = sum(count for value, count in enumerate(diff.histogram()) if value > 16)
    print(f"{changed} pixels changed below the status bar")
    return 0 if changed >= MIN_CHANGED else 1


if __name__ == "__main__":
    if sys.argv[1] == "where":
        sys.exit(where(sys.argv[2]))
    if sys.argv[1] == "shaded":
        sys.exit(shaded(sys.argv[2]))
    if sys.argv[1] == "moved":
        sys.exit(moved(sys.argv[2], sys.argv[3]))
    sys.exit(2)

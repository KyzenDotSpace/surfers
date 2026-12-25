import sys
from pathlib import Path

import cv2
import numpy as np

source = Path(sys.argv[1])
target = Path(sys.argv[2])
target.mkdir(parents=True, exist_ok=True)

SKIES = {"dusk": "industrial_sunset_puresky", "night": "qwantani_night_puresky"}
SUN_COLUMN = 0.2979
SURFACES = {
    "steel": ("container_side", 1024),
    "peeling": ("rusty_painted_metal", 1024),
    "asphalt": ("asphalt_02", 1024),
    "concrete": ("concrete_floor", 1024),
    "slab": ("damaged_concrete_floor_02", 1024),
    "tread": ("metal_plate", 1024),
    "rust": ("rusty_metal_02", 1024),
}


def save(name, image, quality):
    path = target / f"{name}.webp"
    cv2.imwrite(str(path), image, [cv2.IMWRITE_WEBP_QUALITY, quality])
    print(f"{path.name} {image.shape[1]}x{image.shape[0]} {path.stat().st_size // 1024}KB")


for name, sky in SKIES.items():
    hdr = cv2.imread(str(source / "skies" / f"{sky}.hdr"), cv2.IMREAD_UNCHANGED)
    height, width = hdr.shape[:2]
    luma = hdr @ np.array([0.0722, 0.7152, 0.2126], np.float32)
    row, column = np.unravel_index(np.argmax(cv2.GaussianBlur(luma, (0, 0), 6)), luma.shape)
    print(
        f"{name}: brightest u={column / width:.4f} elevation={90 - 180 * row / height:.2f} "
        f"peak={luma.max():.1f} mean={luma[: height // 2].mean():.4f}"
    )
    shift = int(round((SUN_COLUMN - column / width) * width))
    hdr = np.roll(hdr, shift, axis=1)
    light = cv2.resize(hdr, (512, 256), interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(target / f"{name}.hdr"), light)
    exposure = 0.35 / np.median(luma[: height // 2])
    visible = hdr[: height // 2 + height // 32] * exposure
    encoded = np.sqrt(visible / (1 + visible))
    save(f"sky-{name}", np.clip(encoded * 255 + 0.5, 0, 255).astype(np.uint8), 88)
    print(f"{name}: exposure={exposure:.4f}")

for name, (surface, size) in SURFACES.items():
    for map_name, suffix, quality in (("Diffuse", "color", 82), ("nor_gl", "normal", 88), ("arm", "arm", 80)):
        image = cv2.imread(str(source / "surfaces" / surface / f"{map_name}.jpg"))
        save(f"{name}-{suffix}", cv2.resize(image, (size, size), interpolation=cv2.INTER_AREA), quality)

#!/usr/bin/env python3
"""生成 PWA 专用的 maskable 图标与 iOS apple-touch-icon（不覆盖原有 any 图标）。

几何图形沿用 icon.svg：深绿底 + 米白卦象 + 朱红太极点。
- maskable：全出血方形底，中心图形收进 80% 安全区，不声明透明圆角；
- apple-touch-icon：不透明方形底，供 iOS 添加到主屏幕时自动裁圆角。
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BG = "#1a4d40"
GOLD = "#a97d3f"
CREAM = "#f3e9d6"
CINNABAR = "#b34b36"

# icon.svg 里的 8 组横画（原始 512 画布坐标）
BARS = [
    (232, 122, 280), (217, 145, 295), (232, 168, 280),
    (352, 201, 400), (352, 224, 430), (352, 247, 400),
    (376, 288, 424), (349, 311, 427), (376, 334, 424),
    (352, 365, 400), (352, 388, 430), (352, 411, 400),
    (232, 390, 280), (217, 367, 295), (232, 344, 280),
    (112, 365, 160), (82, 342, 160), (112, 319, 160),
    (88, 288, 136), (85, 265, 163), (88, 242, 136),
    (112, 211, 160), (82, 188, 160), (112, 165, 160),
]


def render(path: Path, size: int, scale: float = 0.70):
    ss = 4
    canvas = size * ss
    k = canvas / 512.0

    def pt(v):
        return (256 + (v - 256) * scale) * k

    def rad(v):
        return v * scale * k

    img = Image.new("RGBA", (canvas, canvas), BG)
    draw = ImageDraw.Draw(img)

    # 外框（内收后仍在安全区内）
    draw.rounded_rectangle(
        [pt(30), pt(30), pt(482), pt(482)],
        radius=rad(88), outline=GOLD, width=max(1, round(6 * scale * k))
    )

    # 米白卦象横画
    bar_w = max(1, round(11 * scale * k))
    for x1, y, x2 in BARS:
        draw.rounded_rectangle(
            [pt(x1), pt(y) - bar_w / 2, pt(x2), pt(y) + bar_w / 2],
            radius=bar_w / 2, fill=CREAM
        )

    # 中央朱红圆与双点
    draw.ellipse([pt(256) - rad(82), pt(256) - rad(82), pt(256) + rad(82), pt(256) + rad(82)],
                 fill=CINNABAR, outline=CREAM, width=max(1, round(8 * scale * k)))
    for cx in (236, 276):
        fill = CREAM if cx == 236 else BG
        draw.ellipse([pt(cx) - rad(28), pt(256) - rad(28), pt(cx) + rad(28), pt(256) + rad(28)], fill=fill)

    out = img.resize((size, size), Image.Resampling.LANCZOS)
    out.save(path, format="PNG", optimize=True)
    print(f"wrote {path.relative_to(ROOT)} ({size}×{size}, {path.stat().st_size:,} bytes)")


def main():
    render(ROOT / "icon-maskable-512.png", 512, scale=0.70)
    render(ROOT / "icon-maskable-192.png", 192, scale=0.70)
    render(ROOT / "apple-touch-icon.png", 180, scale=0.74)


if __name__ == "__main__":
    main()

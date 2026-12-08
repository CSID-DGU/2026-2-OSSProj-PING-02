FONT = "'Pretendard','Apple SD Gothic Neo','Malgun Gothic','맑은 고딕',sans-serif"
INK = "#222222"
MUTED = "#6B7280"
LINE = "#555B66"
TEAL = "#1E5B52"
TEAL_L = "#E6F2EF"
TEAL_M = "#5E9C90"
GREY_F = "#F4F5F7"
GREY_S = "#A3A9B3"
AMBER = "#B7791F"
AMBER_L = "#FFF4DD"
PURP = "#5B3F96"
PURP_L = "#F1ECF9"
BLUE = "#2C5E9E"
BLUE_L = "#EEF4FB"


def esc(s):
    return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


class Svg:
    def __init__(self, w, h, bg="#ffffff"):
        self.w, self.h = w, h
        self.items = []
        self.markers = {}
        if bg:
            self.items.append(f'<rect width="{w}" height="{h}" fill="{bg}"/>')

    def marker(self, color, kind="solid"):
        key = f"{kind}{color.replace('#', '')}"
        if key not in self.markers:
            if kind == "solid":
                body = f'<path d="M0,0 L10,5 L0,10 Z" fill="{color}"/>'
            else:
                body = f'<path d="M1,1 L9,5 L1,9" fill="none" stroke="{color}" stroke-width="1.6"/>'
            self.markers[key] = (
                f'<marker id="{key}" viewBox="0 0 10 10" refX="9.5" refY="5" markerWidth="10" '
                f'markerHeight="10" markerUnits="userSpaceOnUse" orient="auto">{body}</marker>'
            )
        return key

    def add(self, s):
        self.items.append(s)

    def rect(self, x, y, w, h, fill="#fff", stroke=GREY_S, sw=1.2, rx=6, dash=None, extra=""):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d} {extra}/>')

    def text(self, x, y, s, size=14, weight="normal", color=INK, anchor="middle", halo=None, italic=False):
        h = f' stroke="{halo}" stroke-width="5" stroke-linejoin="round" paint-order="stroke"' if halo else ""
        it = ' font-style="italic"' if italic else ""
        self.add(f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" font-weight="{weight}" text-anchor="{anchor}" fill="{color}"{h}{it}>{esc(s)}</text>')

    def lines(self, x, y, lines, size=14, weight="normal", color=INK, anchor="middle", lh=None, halo=None):
        """lines: list of str or (str, dict). y = baseline of first line."""
        lh = lh or size * 1.35
        for i, ln in enumerate(lines):
            if isinstance(ln, tuple):
                s, o = ln
                self.text(x, y + i * lh, s, o.get("size", size), o.get("weight", weight), o.get("color", color), anchor, halo)
            else:
                self.text(x, y + i * lh, ln, size, weight, color, anchor, halo)

    def block(self, cx, cy, lines, size=14, lh=None, **kw):
        """vertically centered text block"""
        lh = lh or size * 1.35
        n = len(lines)
        y0 = cy - (n - 1) * lh / 2 + size * 0.35
        self.lines(cx, y0, lines, size=size, lh=lh, **kw)

    def path(self, pts, color=LINE, sw=1.5, arrow=True, dash=None, kind="solid", rounded=True):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        m = f' marker-end="url(#{self.marker(color, kind)})"' if arrow else ""
        p = "M" + " L".join(f"{x},{y}" for x, y in pts)
        self.add(f'<path d="{p}" fill="none" stroke="{color}" stroke-width="{sw}" stroke-linejoin="round"{d}{m}/>')

    def line(self, x1, y1, x2, y2, **kw):
        self.path([(x1, y1), (x2, y2)], **kw)

    def ellipse(self, cx, cy, rx, ry, fill="#fff", stroke=INK, sw=1.3):
        self.add(f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')

    def circle(self, cx, cy, r, fill, stroke="none", sw=1):
        self.add(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')

    def diamond(self, cx, cy, w, h, fill="#fff", stroke=TEAL, sw=1.5):
        pts = f"{cx},{cy - h / 2} {cx + w / 2},{cy} {cx},{cy + h / 2} {cx - w / 2},{cy}"
        self.add(f'<polygon points="{pts}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')

    def cylinder(self, x, y, w, h, fill="#fff", stroke=INK, sw=1.3, ry=12):
        cx = x + w / 2
        self.add(
            f'<path d="M{x},{y + ry} L{x},{y + h - ry} A{w / 2},{ry} 0 0 0 {x + w},{y + h - ry} L{x + w},{y + ry}" '
            f'fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>'
        )
        self.add(f'<ellipse cx="{cx}" cy="{y + ry}" rx="{w / 2}" ry="{ry}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')

    def svg(self):
        defs = "<defs>" + "".join(self.markers.values()) + "</defs>"
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" height="{self.h}" viewBox="0 0 {self.w} {self.h}">'
            + defs + "".join(self.items) + "</svg>"
        )

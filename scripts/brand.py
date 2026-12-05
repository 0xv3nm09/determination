#!/usr/bin/env python3
"""
Determination — shared brand primitives for the generated SVGs.

One place for the palette and the type scale, so the posters, the diagrams and
the app cannot drift apart. The values are the app's own Tailwind tokens
(web/tailwind.config.js) — chip-lab dark: deep blue-black wafer, cyan and lime
accents, neon edges.

Design rules, inherited from the house diagram generator and kept here:
  - VERTICAL layout only. Horizontal flows squeeze text.
  - Full-width nodes with wrapped lines; side panels carry the per-step
    detail instead of cramming it into the node.
  - Exact row-height accounting, so nothing ever clips.
  - Every number in a generated image comes from the registry or an evidence
    artifact, never from a literal typed into the drawing.
"""
import html

# ---- palette: web/tailwind.config.js ----
BG = "#0a0f14"
SURFACE = "#0f1720"
RAISED = "#131d28"
EDGE = "#223140"
INK = "#e8f1f8"
BODY = "#c3d3e0"
MUTED = "#8ba3b7"
DIM = "#647d92"
ACCENT = "#22d3ee"
BRIGHT = "#67e8f9"
BLUE = "#3b82f6"
LIME = "#a3e635"
AMBER = "#fbbf24"
DANGER = "#f87171"
OK = "#34d399"

SANS = "DM Sans, Inter, system-ui, sans-serif"
MONO = "DejaVu Sans Mono, ui-monospace, monospace"


def esc(s):
    return html.escape(str(s), quote=False)


def wrap(text, width):
    """Greedy wrap by character count — good enough at these sizes, and keeps
    the generator dependency-free."""
    words, lines, cur = str(text).split(), [], ""
    for w in words:
        trial = f"{cur} {w}".strip()
        if len(trial) <= width:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


class Canvas:
    """An SVG under construction. Width is fixed; height grows as you add."""

    def __init__(self, width, font=SANS, bg=BG):
        self.w = width
        self.font = font
        self.bg = bg
        self.parts = []
        self.h = 0

    def at(self, y):
        self.h = max(self.h, y)
        return y

    def raw(self, s):
        self.parts.append(s)

    def rect(self, x, y, w, h, *, fill=RAISED, stroke=EDGE, sw=1.4, r=10, dash=None, op=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        o = f' opacity="{op}"' if op else ""
        self.raw(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}{o}/>')
        self.at(y + h)

    def text(self, x, y, s, *, size=13, fill=INK, weight=400, anchor="start", font=None, ls=None, op=None):
        a = f' text-anchor="{anchor}"' if anchor != "start" else ""
        f = f' font-family="{font}"' if font else ""
        l = f' letter-spacing="{ls}"' if ls else ""
        o = f' opacity="{op}"' if op else ""
        self.raw(f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}" fill="{fill}"{a}{f}{l}{o}>{esc(s)}</text>')
        self.at(y)

    def kicker(self, x, y, s, *, fill=ACCENT, size=10.5):
        self.text(x, y, str(s).upper(), size=size, fill=fill, weight=800, ls="1.6")

    def line(self, x1, y1, x2, y2, *, stroke="#5e7489", sw=1.8, arrow=True, dash=None):
        m = ' marker-end="url(#arr)"' if arrow else ""
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.raw(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{stroke}" stroke-width="{sw}"{d}{m}/>')
        self.at(max(y1, y2))

    def poly(self, points, *, stroke="#5e7489", sw=1.8, arrow=True, dash=None):
        m = ' marker-end="url(#arr)"' if arrow else ""
        d = f' stroke-dasharray="{dash}"' if dash else ""
        pts = " ".join(f"{x},{y}" for x, y in points)
        self.raw(f'<polyline points="{pts}" fill="none" stroke="{stroke}" stroke-width="{sw}"{d}{m}/>')
        self.at(max(y for _, y in points))

    def pill(self, x, y, s, *, fill=ACCENT, size=11, pad=9, h=22):
        w = len(str(s)) * size * 0.62 + pad * 2
        self.raw(f'<rect x="{x}" y="{y}" width="{w:.0f}" height="{h}" rx="{h/2}" fill="{fill}" opacity="0.14"/>')
        self.raw(f'<rect x="{x}" y="{y}" width="{w:.0f}" height="{h}" rx="{h/2}" fill="none" stroke="{fill}" stroke-width="1.1" opacity="0.5"/>')
        self.text(x + pad, y + h / 2 + size * 0.36, s, size=size, fill=fill, weight=700)
        self.at(y + h)
        return w

    def node(self, x, y, w, kicker, title, lines, *, accent=ACCENT, title_size=15.5, pad=14, lead=15.5):
        """A card: kicker, title, then detail lines. Returns its height."""
        h = pad + 12 + 20 + len(lines) * lead + pad - 4
        self.rect(x, y, w, h, stroke=accent)
        self.kicker(x + pad, y + pad + 8, kicker, fill=accent)
        self.text(x + pad, y + pad + 30, title, size=title_size, weight=700)
        for i, ln in enumerate(lines):
            self.text(x + pad, y + pad + 30 + 18 + i * lead, ln, size=11.5, fill=BODY)
        return h

    def done(self, pad_bottom=28, extra_defs=""):
        height = int(self.h + pad_bottom)
        defs = (
            '<defs>'
            '<marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
            f'<path d="M0,0 L10,5 L0,10 z" fill="#5e7489"/></marker>'
            f'{extra_defs}'
            '</defs>'
        )
        body = "".join(self.parts)
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" height="{height}" '
            f'viewBox="0 0 {self.w} {height}" font-family="{self.font}">'
            f'{defs}<rect width="{self.w}" height="{height}" fill="{self.bg}"/>{body}</svg>'
        )


def header(c, title, subtitle, *, x=40, y=46):
    c.text(x, y, title, size=23, weight=800)
    c.text(x, y + 25, subtitle, size=12.5, fill=MUTED)
    return y + 46

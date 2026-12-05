#!/usr/bin/env python3
"""
Poster primitives — the house grammar, in Determination's palette.

The reference posters (mandate, seance, loci) share one structure and differ
only in whether the ground is light or dark, which follows each project's own
brand. Determination is the chip-lab dark theme, so these are dark.

Grammar, in order down the page:
    header bar      wordmark + tagline, status pill and event badge on the right
    snapshot line   mono, accent: where the numbers were read from, and when
    headline        two display lines, the second in accent
    standfirst      3-5 lines of body with key phrases emphasised
    stat tiles      a grid, each with a coloured top rule, a big number, two labels
    sections        NN TITLE + a muted tail + a hairline rule
    cards           bordered, with mono identifiers and proportion bars
    chip row        short labelled chips
    footer rule     facts on the left, the repository on the right

Authored at 1600px wide and rasterised to 4800 (3x), which keeps the
coordinates readable and the output print-sharp.
"""
import html

BG = "#0a0f14"
PANEL = "#0f1720"
CARD = "#111c26"
EDGE = "#223140"
HAIR = "#1b2836"
INK = "#e8f1f8"
BODY = "#b9cbd9"
MUTED = "#8ba3b7"
DIM = "#5f7policy"  # placeholder, replaced below
DIM = "#5f7589"
ACCENT = "#22d3ee"
BRIGHT = "#67e8f9"
LIME = "#a3e635"
AMBER = "#fbbf24"
DANGER = "#f87171"
OK = "#34d399"
BLUE = "#3b82f6"
VIOLET = "#a78bfa"

DISPLAY = "DM Sans, Inter Display, Inter, sans-serif"
SANS = "DM Sans, Inter, sans-serif"
MONO = "DejaVu Sans Mono, monospace"


def esc(s):
    return html.escape(str(s), quote=False)


def wrap(text, width):
    words, lines, cur = str(text).split(), [], ""
    for w in words:
        t = f"{cur} {w}".strip()
        if len(t) <= width:
            cur = t
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


class Poster:
    def __init__(self, w=1600, h=1130, bg=BG):
        self.w, self.h, self.bg = w, h, bg
        self.p = []

    # ---- primitives -------------------------------------------------
    def raw(self, s):
        self.p.append(s)

    def rect(self, x, y, w, h, *, fill=CARD, stroke=None, sw=1.1, r=7, op=None):
        s = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ""
        o = f' opacity="{op}"' if op is not None else ""
        self.raw(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{r}" fill="{fill}"{s}{o}/>')

    def txt(self, x, y, s, *, size=13, fill=INK, weight=400, font=SANS, anchor="start", ls=None, op=None):
        a = f' text-anchor="{anchor}"' if anchor != "start" else ""
        l = f' letter-spacing="{ls}"' if ls else ""
        o = f' opacity="{op}"' if op is not None else ""
        self.raw(f'<text x="{x:.1f}" y="{y:.1f}" font-family="{font}" font-size="{size}" font-weight="{weight}" fill="{fill}"{a}{l}{o}>{esc(s)}</text>')

    def tspan_line(self, x, y, parts, *, size=13, fill=BODY, font=SANS, weight=400):
        """One line built from (text, colour|None, weight|None) parts."""
        out = []
        for t, c, w in parts:
            attrs = ""
            if c:
                attrs += f' fill="{c}"'
            if w:
                attrs += f' font-weight="{w}"'
            out.append(f"<tspan{attrs}>{esc(t)}</tspan>")
        self.raw(f'<text x="{x:.1f}" y="{y:.1f}" font-family="{font}" font-size="{size}" font-weight="{weight}" fill="{fill}">{"".join(out)}</text>')

    def hair(self, x, y, w, *, col=HAIR, sw=1.0):
        self.raw(f'<line x1="{x:.1f}" y1="{y:.1f}" x2="{x+w:.1f}" y2="{y:.1f}" stroke="{col}" stroke-width="{sw}"/>')

    def vhair(self, x, y, h, *, col=HAIR, sw=1.0):
        self.raw(f'<line x1="{x:.1f}" y1="{y:.1f}" x2="{x:.1f}" y2="{y+h:.1f}" stroke="{col}" stroke-width="{sw}"/>')

    def bar(self, x, y, w, frac, *, col=ACCENT, h=4, track="#1a2733"):
        self.rect(x, y, w, h, fill=track, r=h / 2)
        if frac > 0:
            self.rect(x, y, max(w * min(frac, 1.0), 5), h, fill=col, r=h / 2)

    def pill(self, x, y, s, *, col=ACCENT, size=11, h=24, mono=True, dot=False, solid=False):
        pad = 11
        cw = size * (0.60 if mono else 0.54)
        w = len(str(s)) * cw + pad * 2 + (12 if dot else 0)
        if solid:
            self.rect(x, y, w, h, fill=col, r=h / 2)
            tc = BG
        else:
            self.rect(x, y, w, h, fill=col, r=h / 2, op=0.13)
            self.rect(x, y, w, h, fill="none", stroke=col, sw=1.0, r=h / 2, op=0.55)
            tc = col
        tx = x + pad
        if dot:
            self.raw(f'<circle cx="{tx+3:.1f}" cy="{y+h/2:.1f}" r="3.4" fill="{col}"/>')
            tx += 12
        self.txt(tx, y + h / 2 + size * 0.36, s, size=size, fill=tc, weight=700,
                 font=MONO if mono else SANS, ls="0.6" if mono else None)
        return w

    # ---- composites -------------------------------------------------
    def header(self, *, wordmark, tagline, status=None, badge=None, h=76, bar=PANEL):
        self.rect(0, 0, self.w, h, fill=bar, r=0)
        self.hair(0, h, self.w, col=EDGE)
        self.txt(40, h / 2 + 11, wordmark, size=33, weight=800, font=DISPLAY, ls="-0.5")
        wmw = len(wordmark) * 20.5
        self.txt(40 + wmw + 20, h / 2 + 7, tagline, size=17, fill=MUTED, weight=400)
        x = self.w - 40
        if badge:
            bw = len(badge) * 8.4 + 30
            self.rect(x - bw, h / 2 - 15, bw, 30, fill=ACCENT, r=15)
            self.txt(x - bw / 2, h / 2 + 5.5, badge, size=13.5, fill=BG, weight=700, anchor="middle")
            x -= bw + 14
        if status:
            sw_ = len(status) * 8.0 + 44
            self.rect(x - sw_, h / 2 - 15, sw_, 30, fill="none", stroke=OK, sw=1.2, r=15)
            self.raw(f'<circle cx="{x-sw_+19:.1f}" cy="{h/2:.1f}" r="4.2" fill="{OK}"/>')
            self.txt(x - sw_ + 32, h / 2 + 5, status, size=13, fill=OK, weight=700, font=MONO, ls="0.8")
        return h

    def snapshot(self, x, y, s, *, col=ACCENT):
        self.txt(x, y, s.upper(), size=14, fill=col, weight=700, font=MONO, ls="1.8")
        return y

    def headline(self, x, y, l1, l2, *, size=46, col2=ACCENT, lead=54):
        self.txt(x, y, l1, size=size, weight=800, font=DISPLAY, ls="-1.1")
        self.txt(x, y + lead, l2, size=size, weight=800, font=DISPLAY, fill=col2, ls="-1.1")
        return y + lead

    def standfirst(self, x, y, lines, *, size=15.5, lead=23, width=None):
        for i, ln in enumerate(lines):
            if isinstance(ln, list):
                self.tspan_line(x, y + i * lead, ln, size=size, fill=BODY)
            else:
                self.txt(x, y + i * lead, ln, size=size, fill=BODY)
        return y + (len(lines) - 1) * lead

    def stat(self, x, y, w, h, *, value, label, sub=None, col=ACCENT, vsize=36, suffix=None):
        self.rect(x, y, w, h, fill=CARD, stroke=EDGE, sw=1.0, r=8)
        self.rect(x + 1, y, w - 2, 3.4, fill=col, r=1.7)
        self.txt(x + 16, y + 48, value, size=vsize, weight=800, fill=col, font=DISPLAY, ls="-0.8")
        if suffix:
            self.txt(x + 16 + len(str(value)) * vsize * 0.58 + 7, y + 48, suffix, size=15, weight=700, fill=MUTED, font=DISPLAY)
        self.txt(x + 16, y + 70, label.upper(), size=11, fill=INK, weight=700, font=MONO, ls="0.8")
        if sub:
            self.txt(x + 16, y + 88, sub, size=11.5, fill=MUTED)
        return h

    def section(self, x, y, w, n, title, tail=None, *, col=ACCENT, size=25):
        self.txt(x, y, n, size=19, fill=col, weight=800, font=MONO, ls="0.5")
        self.txt(x + 40, y, title, size=size, weight=800, font=DISPLAY, ls="-0.4")
        if tail:
            tw = measure(title, size, 800)
            self.txt(x + 40 + tw + 18, y - 1, tail, size=15, fill=MUTED)
        self.hair(x, y + 15, w, col=EDGE)
        return y + 15

    def chip(self, x, y, code, label, *, col=ACCENT, h=26, size=11.5):
        w = len(code) * size * 0.62 + len(label) * size * 0.50 + 32
        self.rect(x, y, w, h, fill=CARD, stroke=EDGE, sw=1.0, r=h / 2)
        self.txt(x + 13, y + h / 2 + size * 0.36, code, size=size, fill=col, weight=700, font=MONO)
        self.txt(x + 13 + len(code) * size * 0.62 + 7, y + h / 2 + size * 0.36, label, size=size, fill=BODY)
        return w

    def footer(self, y, left, right, *, x=40):
        self.hair(x, y, self.w - 2 * x, col=EDGE)
        self.txt(x, y + 24, left, size=12.5, fill=MUTED, font=MONO, ls="0.9")
        self.txt(self.w - x, y + 24, right, size=12.5, fill=DIM, font=MONO, anchor="end", ls="0.9")

    def done(self, defs=""):
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" height="{self.h}" '
            f'viewBox="0 0 {self.w} {self.h}">'
            f'<defs>{defs}</defs>'
            f'<rect width="{self.w}" height="{self.h}" fill="{self.bg}"/>'
            + "".join(self.p) + "</svg>"
        )


WAFER = (
    '<radialGradient id="wafer" cx="50%" cy="50%" r="50%">'
    '<stop offset="0%" stop-color="#22d3ee" stop-opacity="0.16"/>'
    '<stop offset="60%" stop-color="#22d3ee" stop-opacity="0.04"/>'
    '<stop offset="100%" stop-color="#22d3ee" stop-opacity="0"/>'
    '</radialGradient>'
    '<pattern id="grid" width="26" height="26" patternUnits="userSpaceOnUse">'
    '<circle cx="1" cy="1" r="1" fill="#e8f1f8" opacity="0.055"/>'
    '</pattern>'
)


def profile_matrix(p, x, y, cw, ch, gx, gy, states, *, cols=101, rows=16,
                   col_none="#1b2a36", col_cut=None, col_both=None):
    """
    The complete input space, one cell per household profile.

    101 PMT scores across, 2**4 flag combinations down: every cell is a real
    profile, coloured by what each version of the rule says about it. This is
    not an illustration of the data -- it IS the data, all 1,616 of them,
    which is why the eligible region is a solid block on the left: low PMT
    scores qualify, and within each score the flag combinations that carry an
    exclusion drop out.
    """
    col_cut = col_cut or "#34d399"
    col_both = col_both or "#67e8f9"
    sx, sy = cw + gx, ch + gy
    rx = min(cw, ch) * 0.3
    for i, s_ in enumerate(states):
        c, r = divmod(i, rows)
        cx, cy = x + c * sx, y + r * sy
        fill = col_both if s_ == 2 else col_cut if s_ == 1 else col_none
        op = "" if s_ else ' opacity="0.55"'
        p.raw('<rect x="%.2f" y="%.2f" width="%.2f" height="%.2f" rx="%.2f" fill="%s"%s/>'
              % (cx, cy, cw, ch, rx, fill, op))
    return x + cols * sx, y + rows * sy


# ---------------------------------------------------------------- measuring
# Laying rich text out by guessing character widths is how runs end up on top
# of each other. These measure the real glyphs, so a line of mixed weights and
# colours lands exactly where it should.
_DM = "/usr/share/fonts/truetype/google-fonts/ofl/dmsans/DMSans[opsz,wght].ttf"
_MONO_R = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
_MONO_B = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
_cache = {}
REF = 256   # measure at this size, then scale


def _font(weight, mono):
    """One face per (weight, mono), always at REF px. Widths are measured there
    and scaled, because PIL only takes integer sizes while the SVG is drawn at
    fractional ones — measuring at 14 and drawing at 14.5 drifts about 3.5% per
    line, which is enough to run words together by the end of a sentence."""
    key = (weight, mono)
    if key in _cache:
        return _cache[key]
    try:
        from PIL import ImageFont
        if mono:
            f = ImageFont.truetype(_MONO_B if weight >= 600 else _MONO_R, REF)
        else:
            f = ImageFont.truetype(_DM, REF)
            names = {b"Thin": 100, b"ExtraLight": 200, b"Light": 300, b"Regular": 400,
                     b"Medium": 500, b"SemiBold": 600, b"Bold": 700, b"ExtraBold": 800, b"Black": 900}
            pick = min(names.items(), key=lambda kv: abs(kv[1] - weight))[0]
            try:
                f.set_variation_by_name(pick)
            except Exception:
                pass
    except Exception:
        f = None
    _cache[key] = f
    return f


def measure(text, size=13, weight=400, mono=False, ls=0.0):
    """Width of `text` in px at `size`, letter-spacing included."""
    f = _font(weight, mono)
    t = str(text)
    if f is None:                      # no PIL: fall back to a ratio
        return len(t) * size * (0.60 if mono else 0.52) + ls * len(t)
    return f.getlength(t) * size / REF + ls * max(len(t) - 1, 0)


def flow(p, x, y, parts, *, size=14.5, lead=21, maxw=760, fill=BODY, weight=400,
         font=SANS, mono=False, align="left"):
    """
    Lay out a line of mixed-weight, mixed-colour runs, wrapping on real glyph
    widths. `parts` is [(text, colour|None, weight|None), ...]; a run keeps its
    emphasis across a line break. Returns the y of the last baseline.
    """
    words = []
    for text, col, w in parts:
        for i, tok in enumerate(str(text).split(" ")):
            if tok == "":
                continue
            words.append([tok, col, w or weight])
    lines, cur, curw = [], [], 0.0
    space = measure(" ", size, weight, mono)
    for tok, col, w in words:
        tw = measure(tok, size, w, mono)
        add = tw if not cur else space + tw
        if cur and curw + add > maxw:
            lines.append(cur)
            cur, curw = [[tok, col, w]], tw
        else:
            cur.append([tok, col, w])
            curw += add
    if cur:
        lines.append(cur)
    for li, line in enumerate(lines):
        total = sum(measure(t, size, w, mono) for t, _, w in line) + space * (len(line) - 1)
        cx = x if align == "left" else x - total if align == "right" else x - total / 2
        yy = y + li * lead
        for tok, col, w in line:
            p.txt(cx, yy, tok, size=size, fill=col or fill, weight=w, font=font)
            cx += measure(tok, size, w, mono) + space
    return y + (len(lines) - 1) * lead

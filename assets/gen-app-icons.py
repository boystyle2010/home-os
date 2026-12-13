# Generates the Home OS app icons in frontend/public/icons/apps (run: python3 assets/gen-app-icons.py,
# then node assets/render-app-icons.js for the .webp files the home screen shows).
#
# Style (0.7): like iOS app icons — an opaque, vivid gradient that fills the
# whole squircle (no glass, no inner frame or badge ring), a soft light from the
# top, and bold white artwork so it stays crisp at 60 px. No SVG filters: Safari
# draws a filtered SVG image at low resolution (blurry on Retina screens).
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'frontend', 'public', 'icons', 'apps')


def icon(top, bottom, body, defs='', accent=None):
    # accent: an optional second glow in the lower right for depth.
    acc = (
        f'<radialGradient id="acc" cx="0.9" cy="1" r="0.75"><stop offset="0" stop-color="{accent}" stop-opacity="0.75"/>'
        f'<stop offset="1" stop-color="{accent}" stop-opacity="0"/></radialGradient>'
        if accent else ''
    )
    acc_rect = '<rect width="512" height="512" fill="url(#acc)"/>' if accent else ''
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><defs>'
        f'<linearGradient id="bg" x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stop-color="{top}"/><stop offset="1" stop-color="{bottom}"/></linearGradient>'
        '<radialGradient id="sky" cx="0.3" cy="0" r="0.9"><stop offset="0" stop-color="#fff" stop-opacity="0.34"/><stop offset="0.6" stop-color="#fff" stop-opacity="0"/></radialGradient>'
        f'{acc}'
        '<linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#eef2ff"/></linearGradient>'
        f'{defs}</defs>'
        '<rect width="512" height="512" fill="url(#bg)"/>'
        f'{acc_rect}'
        '<rect width="512" height="512" fill="url(#sky)"/>'
        f'<g>{body}</g></svg>'
    )


def gear(cx, cy, r_out, r_in, teeth, fill, hole_r, hole_fill):
    import math
    pts = []
    n = teeth * 4
    for i in range(n):
        a = (i / n) * 2 * math.pi - math.pi / 2
        r = r_out if (i % 4) in (1, 2) else r_in
        pts.append(f'{cx + r * math.cos(a):.1f},{cy + r * math.sin(a):.1f}')
    return f'<polygon points="{" ".join(pts)}" fill="{fill}" stroke="{fill}" stroke-width="6" stroke-linejoin="round"/><circle cx="{cx}" cy="{cy}" r="{hole_r}" fill="{hole_fill}"/>'


icons = {}

# Every drawing stays inside the iOS "safe area" (about 104..408 of 512) so the
# squircle corner never cuts it, and parts never overlap at odd angles.

# 1. AppManager Pro — a package (lid + box) with a gear on its front.
icons['appmanager'] = icon(
    '#ff5ca8', '#7b2ff7',
    '<rect x="120" y="128" width="272" height="76" rx="22" fill="#ffffff"/>'
    '<path d="M140 220 H372 V352 q0 32 -32 32 H172 q-32 0 -32 -32 Z" fill="url(#w)"/>'
    + gear(256, 300, 60, 46, 8, '#8b3dff', 18, '#ffffff'),
    accent='#3b82f6',
)

# 2. OmniDrive Pro — a white folder with an orbit (ring + planet) on its front.
icons['omnidrive'] = icon(
    '#2bb8ff', '#1d4ed8',
    '<path d="M136 128 h78 q16 0 27 11 l20 21 h115 q30 0 30 30 v30 H106 v-62 q0 -30 30 -30 Z" fill="#cdeeff"/>'
    '<path d="M106 226 q0 -28 28 -28 h244 q28 0 28 28 v128 q0 30 -30 30 H136 q-30 0 -30 -30 Z" fill="url(#w)"/>'
    '<circle cx="256" cy="292" r="34" fill="#1d4ed8"/>'
    '<ellipse cx="256" cy="292" rx="88" ry="30" fill="none" stroke="#38bdf8" stroke-width="16" transform="rotate(-14 256 292)"/>'
    '<path d="M222 270 a34 34 0 0 1 68 0" fill="#1d4ed8"/>',
    accent='#22d3ee',
)

# 3. CasaOS Backup Manager — a clock with a turn-back (restore) arrow.
#    Geometry from the ISC-licensed Lucide "history" glyph, scaled to 512.
icons['backup-manager'] = icon(
    '#3ee39a', '#047857',
    '<g transform="translate(256 256) scale(12) translate(-12 -12)" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">'
    '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></g>',
    accent='#0ea5e9',
)

# 4. Home Assistant — a house with a control dial (original design, not the brand logo).
icons['home-assistant'] = icon(
    '#4cc3ff', '#0b5fd6',
    '<g transform="translate(256 262) scale(0.84) translate(-256 -258)">'
    '<path d="M256 92 Q272 92 285 103 L418 214 Q430 225 430 242 V392 Q430 424 398 424 H114 Q82 424 82 392 V242 Q82 225 94 214 L227 103 Q240 92 256 92 Z" fill="url(#w)"/>'
    '<circle cx="256" cy="302" r="84" fill="#0b5fd6" fill-opacity="0.12"/>'
    '<path d="M196 362 A84 84 0 1 1 316 362" fill="none" stroke="#0b5fd6" stroke-opacity="0.2" stroke-width="18" stroke-linecap="round"/>'
    '<path d="M196 362 A84 84 0 0 1 256 218" fill="none" stroke="#0ea5e9" stroke-width="18" stroke-linecap="round"/>'
    '<circle cx="256" cy="218" r="16" fill="#0b5fd6"/>'
    '<circle cx="256" cy="302" r="30" fill="#0b5fd6"/><circle cx="256" cy="302" r="12" fill="#ffffff"/></g>',
    accent='#7c3aed',
)

# 5. Z-Wave JS UI — four mesh nodes linked in a Z.
icons['zwave-js-ui'] = icon(
    '#8b7bff', '#4338ca',
    '<path d="M156 164 H356 L156 348 H356" fill="none" stroke="#ffffff" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>'
    + ''.join(f'<circle cx="{x}" cy="{y}" r="40" fill="#ffffff"/><circle cx="{x}" cy="{y}" r="16" fill="{c}"/>'
              for x, y, c in [(156, 164, '#6366f1'), (356, 164, '#a855f7'), (156, 348, '#8b5cf6'), (356, 348, '#6366f1')]),
    accent='#ec4899',
)

# 6. Ubuntu Update — a server window with a terminal prompt and an update arrow
# (original design, not the Ubuntu logo).
icons['ubuntu-update'] = icon(
    '#ff8a3d', '#c2410c',
    '<rect x="96" y="112" width="320" height="252" rx="40" fill="url(#w)"/>'
    '<rect x="96" y="112" width="320" height="64" rx="32" fill="#ffffff"/>'
    '<circle cx="138" cy="144" r="11" fill="#f97316"/><circle cx="172" cy="144" r="11" fill="#fdba74"/><circle cx="206" cy="144" r="11" fill="#fed7aa"/>'
    '<path d="M138 222 L182 254 L138 286" fill="none" stroke="#c2410c" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>'
    '<path d="M204 300 H262" stroke="#c2410c" stroke-width="22" stroke-linecap="round"/>'
    '<circle cx="356" cy="356" r="78" fill="#ffffff"/>'
    '<path d="M356 312 V392 M322 360 L356 394 L390 360" fill="none" stroke="#ea580c" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>',
    accent='#facc15',
)

os.makedirs(OUT, exist_ok=True)
for k, v in icons.items():
    with open(os.path.join(OUT, f'{k}.svg'), 'w') as f:
        f.write(v)
    print('wrote', k)

# Generates the Home OS app icons in frontend/public/icons/apps (run: python3 assets/gen-app-icons.py).
#
# Style (0.7): like iOS app icons — an opaque, vivid gradient that fills the
# whole squircle (no glass, no inner frame or badge ring), a soft light from the
# top, and bold white artwork with a gentle shadow so it stays crisp at 60 px.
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
        '<filter id="sh" x="-25%" y="-25%" width="150%" height="150%"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000" flood-opacity="0.28"/></filter>'
        '<linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#eef2ff"/></linearGradient>'
        f'{defs}</defs>'
        '<rect width="512" height="512" fill="url(#bg)"/>'
        f'{acc_rect}'
        '<rect width="512" height="512" fill="url(#sky)"/>'
        f'<g filter="url(#sh)">{body}</g></svg>'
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

# 1. AppManager Pro — a white container box (isometric) with a gear cut into its corner.
icons['appmanager'] = icon(
    '#ff5ca8', '#7b2ff7',
    '<path d="M256 92 L416 182 L256 272 L96 182 Z" fill="#ffffff"/>'
    '<path d="M96 182 L256 272 V440 L96 350 Z" fill="#ffe4f1"/>'
    '<path d="M416 182 L256 272 V440 L416 350 Z" fill="#f3d4ff"/>'
    '<path d="M176 137 L336 227" stroke="#ff5ca8" stroke-opacity="0.55" stroke-width="12" stroke-linecap="round"/>'
    + gear(372, 372, 82, 64, 9, '#ffffff', 26, '#8b3dff'),
    accent='#3b82f6',
)

# 2. OmniDrive Pro — a white folder circled by an orbit.
icons['omnidrive'] = icon(
    '#2bb8ff', '#1d4ed8',
    '<ellipse cx="256" cy="290" rx="212" ry="72" fill="none" stroke="#bfefff" stroke-opacity="0.55" stroke-width="14" transform="rotate(-14 256 290)"/>'
    '<path d="M132 150 h92 q18 0 30 12 l22 22 h104 q30 0 30 30 v168 q0 30 -30 30 H132 q-30 0 -30 -30 V180 q0 -30 30 -30 Z" fill="#dff4ff"/>'
    '<path d="M102 240 q0 -28 28 -28 h252 q28 0 28 28 v152 q0 30 -30 30 H132 q-30 0 -30 -30 Z" fill="url(#w)"/>'
    '<path d="M54 336 A212 72 -14 0 0 466 236" fill="none" stroke="#ffffff" stroke-width="14" stroke-linecap="round"/>'
    '<circle cx="452" cy="226" r="20" fill="#ffffff"/><circle cx="452" cy="226" r="9" fill="#22d3ee"/>',
    accent='#22d3ee',
)

# 3. CasaOS Backup Manager — a roof over a clock with a restore arrow.
icons['backup-manager'] = icon(
    '#3ee39a', '#047857',
    '<path d="M100 232 L256 106 L412 232" fill="none" stroke="#ffffff" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/>'
    '<circle cx="256" cy="330" r="100" fill="#ffffff"/>'
    '<path d="M188 286 A80 80 0 1 1 176 352" fill="none" stroke="#10b981" stroke-width="22" stroke-linecap="round"/>'
    '<path d="M154 258 L210 270 L178 314 Z" fill="#10b981" stroke="#10b981" stroke-width="10" stroke-linejoin="round"/>'
    '<path d="M256 288 V334 L288 354" fill="none" stroke="#065f46" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>'
    '<circle cx="256" cy="334" r="11" fill="#065f46"/>',
    accent='#0ea5e9',
)

# 4. Home Assistant — a house with a control dial (original design, not the brand logo).
icons['home-assistant'] = icon(
    '#4cc3ff', '#0b5fd6',
    '<path d="M256 92 Q272 92 285 103 L418 214 Q430 225 430 242 V392 Q430 424 398 424 H114 Q82 424 82 392 V242 Q82 225 94 214 L227 103 Q240 92 256 92 Z" fill="url(#w)"/>'
    '<circle cx="256" cy="302" r="84" fill="#0b5fd6" fill-opacity="0.12"/>'
    '<path d="M196 362 A84 84 0 1 1 316 362" fill="none" stroke="#0b5fd6" stroke-opacity="0.2" stroke-width="18" stroke-linecap="round"/>'
    '<path d="M196 362 A84 84 0 0 1 256 218" fill="none" stroke="#0ea5e9" stroke-width="18" stroke-linecap="round"/>'
    '<circle cx="256" cy="218" r="16" fill="#0b5fd6"/>'
    '<circle cx="256" cy="302" r="30" fill="#0b5fd6"/><circle cx="256" cy="302" r="12" fill="#ffffff"/>',
    accent='#7c3aed',
)

# 5. Z-Wave JS UI — four mesh nodes linked in a Z, with radio waves.
icons['zwave-js-ui'] = icon(
    '#8b7bff', '#4338ca',
    '<path d="M146 186 H366 L146 354 H366" fill="none" stroke="#ffffff" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>'
    + ''.join(f'<circle cx="{x}" cy="{y}" r="38" fill="#ffffff"/><circle cx="{x}" cy="{y}" r="15" fill="{c}"/>'
              for x, y, c in [(146, 186, '#6366f1'), (366, 186, '#a855f7'), (146, 354, '#8b5cf6'), (366, 354, '#6366f1')]) +
    '<path d="M378 122 A64 64 0 0 1 430 174" fill="none" stroke="#ffffff" stroke-width="14" stroke-linecap="round"/>'
    '<path d="M384 86 A100 100 0 0 1 466 168" fill="none" stroke="#ffffff" stroke-opacity="0.6" stroke-width="14" stroke-linecap="round"/>',
    accent='#ec4899',
)

os.makedirs(OUT, exist_ok=True)
for k, v in icons.items():
    with open(os.path.join(OUT, f'{k}.svg'), 'w') as f:
        f.write(v)
    print('wrote', k)

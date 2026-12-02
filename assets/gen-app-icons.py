# Generates the Home OS app icons in frontend/public/icons/apps (run: python3 assets/gen-app-icons.py).
import os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'frontend', 'public', 'icons', 'apps')

def base(glow, extra_defs, body, glow2=None):
    # Full-bleed icon whose background is *tinted glass*: semi-transparent so the
    # tile's backdrop blur shows the wallpaper through it (Home OS adds the rim
    # light and sheen on top, see .hos-gloss). The artwork is drawn ~12% larger
    # than the original grid so it reads clearly at home-screen size.
    g2 = f'<radialGradient id="glow2" cx="0.85" cy="0.95" r="0.6"><stop offset="0" stop-color="{glow2}" stop-opacity="0.45"/><stop offset="1" stop-color="{glow2}" stop-opacity="0"/></radialGradient>' if glow2 else ''
    g2r = '<rect width="512" height="512" fill="url(#glow2)"/>' if glow2 else ''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{glow}" stop-opacity="0.55"/><stop offset="1" stop-color="{glow}" stop-opacity="0.28"/></linearGradient><radialGradient id="glow" cx="0.5" cy="0.35" r="0.65"><stop offset="0" stop-color="{glow}" stop-opacity="0.55"/><stop offset="1" stop-color="{glow}" stop-opacity="0"/></radialGradient>{g2}<filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="8" stdDeviation="7" flood-color="#000" flood-opacity="0.35"/></filter>{extra_defs}</defs><rect width="512" height="512" fill="url(#bg)"/><rect width="512" height="512" fill="url(#glow)"/>{g2r}<g filter="url(#sh)" transform="translate(256 262) scale(1.12) translate(-256 -262)">{body}</g></svg>'''

def lg(id, a, b, x1=0, y1=0, x2=1, y2=1):
    return f'<linearGradient id="{id}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient>'

icons = {}

# 1. OmniDrive Pro — a folder circled by an orbit ("omni": everywhere).
icons['omnidrive'] = base('#06b6d4',
    lg('back', '#0e7490', '#164e63') + lg('front', '#67e8f9', '#0284c7') +
    '<linearGradient id="orb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a78bfa"/><stop offset="0.5" stop-color="#f0abfc"/><stop offset="1" stop-color="#67e8f9"/></linearGradient>',
    '<ellipse cx="256" cy="292" rx="206" ry="70" fill="none" stroke="url(#orb)" stroke-opacity="0.45" stroke-width="12" transform="rotate(-16 256 292)"/>'
    '<path d="M150 150 h78 q16 0 27 11 l21 21 h86 q26 0 26 26 v164 q0 26 -26 26 H150 q-26 0 -26 -26 V176 q0 -26 26 -26 Z" fill="url(#back)"/>'
    '<path d="M124 236 q0 -24 24 -24 h216 q24 0 24 24 v150 q0 26 -26 26 H150 q-26 0 -26 -26 Z" fill="url(#front)"/>'
    '<path d="M148 222 h216" stroke="#fff" stroke-opacity="0.45" stroke-width="6" stroke-linecap="round"/>'
    # front half of the orbit passes over the folder
    '<path d="M60 340 A206 70 -16 0 0 452 244" fill="none" stroke="url(#orb)" stroke-width="12" stroke-linecap="round" transform="rotate(0)"/>'
    '<circle cx="438" cy="236" r="18" fill="#fff"/><circle cx="438" cy="236" r="9" fill="#22d3ee"/>',
    glow2='#8b5cf6')

# 2. CasaOS Backup Manager — the Home OS roof over a restore clock.
icons['backup-manager'] = base('#10b981',
    '<linearGradient id="roof" x1="112" y1="0" x2="400" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#5eead4"/><stop offset="1" stop-color="#34d399"/></linearGradient>' +
    lg('arc', '#6ee7b7', '#059669') + lg('face', '#134e4a', '#0b2f2c'),
    '<path d="M104 236 L256 112 L408 236" fill="none" stroke="url(#roof)" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>'
    '<circle cx="256" cy="330" r="92" fill="url(#face)"/>'
    # restore arrow: 300° arc, gap at top-left, arrowhead pointing counter-clockwise
    '<path d="M186 282 A92 92 0 1 1 168 352" fill="none" stroke="url(#arc)" stroke-width="26" stroke-linecap="round"/>'
    '<path d="M150 252 L206 262 L176 308 Z" fill="#6ee7b7" stroke="#6ee7b7" stroke-width="10" stroke-linejoin="round"/>'
    '<path d="M256 284 V334 L290 356" fill="none" stroke="#fff" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>'
    '<circle cx="256" cy="334" r="12" fill="#fff"/>')

# 3. App Manager Pro — an isometric container box with a gear badge.
icons['appmanager'] = base('#ec4899',
    lg('top', '#fbcfe8', '#f472b6') + lg('left', '#ec4899', '#9d174d') + lg('right', '#be185d', '#581c87') + lg('gear', '#c4b5fd', '#7c3aed'),
    '<path d="M256 96 L408 180 L256 264 L104 180 Z" fill="url(#top)"/>'
    '<path d="M104 180 L256 264 V432 L104 348 Z" fill="url(#left)"/>'
    '<path d="M408 180 L256 264 V432 L408 348 Z" fill="url(#right)"/>'
    '<path d="M180 138 L332 222" stroke="#fff" stroke-opacity="0.55" stroke-width="10" stroke-linecap="round"/>'
    '<path d="M256 264 V432" stroke="#fff" stroke-opacity="0.18" stroke-width="4"/>'
    # gear: dashed ring = teeth, solid ring, hub
    '<g transform="translate(370 380)"><circle r="70" fill="#0b1020"/>'
    '<circle r="44" fill="none" stroke="url(#gear)" stroke-width="22" stroke-dasharray="17.3 17.3" transform="rotate(10)"/>'
    '<circle r="34" fill="url(#gear)"/><circle r="14" fill="#0b1020"/></g>')

# 4. Home Assistant — a house with a smart-home control dial (original design).
icons['home-assistant'] = base('#0ea5e9',
    lg('house', '#7dd3fc', '#0369a1') + lg('ring', '#e0f2fe', '#7dd3fc'),
    '<path d="M256 96 Q270 96 282 106 L412 214 Q424 224 424 240 V390 Q424 420 394 420 H118 Q88 420 88 390 V240 Q88 224 100 214 L230 106 Q242 96 256 96 Z" fill="url(#house)"/>'
    '<path d="M120 222 L256 112 L392 222" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>'
    '<circle cx="256" cy="300" r="86" fill="#0b2540" fill-opacity="0.55"/>'
    # 270° dial ring with a progress arc and knob
    '<path d="M195 361 A86 86 0 1 1 317 361" fill="none" stroke="#fff" stroke-opacity="0.25" stroke-width="18" stroke-linecap="round"/>'
    '<path d="M195 361 A86 86 0 0 1 256 214" fill="none" stroke="url(#ring)" stroke-width="18" stroke-linecap="round"/>'
    '<circle cx="256" cy="214" r="17" fill="#fff"/>'
    '<circle cx="256" cy="300" r="30" fill="#fff"/><circle cx="256" cy="300" r="12" fill="#0ea5e9"/>')

# 5. Z-Wave JS UI — four mesh nodes linked in a Z, with radio waves.
icons['zwave-js-ui'] = base('#6366f1',
    '<linearGradient id="z" x1="140" y1="160" x2="372" y2="352" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#a5b4fc"/><stop offset="1" stop-color="#c084fc"/></linearGradient>' +
    lg('node', '#ffffff', '#c7d2fe'),
    '<path d="M150 186 H362 L150 352 H362" fill="none" stroke="url(#z)" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>'
    '<path d="M150 186 L150 352 M362 186 L362 352" stroke="#a5b4fc" stroke-opacity="0.25" stroke-width="10" stroke-dasharray="4 18" stroke-linecap="round"/>'
    + ''.join(f'<circle cx="{x}" cy="{y}" r="36" fill="url(#node)"/><circle cx="{x}" cy="{y}" r="15" fill="{c}"/>' for x, y, c in [(150,186,'#6366f1'),(362,186,'#a855f7'),(150,352,'#8b5cf6'),(362,352,'#6366f1')]) +
    '<path d="M372.8 125 A62 62 0 0 1 423 175.2" fill="none" stroke="#c4b5fd" stroke-width="12" stroke-linecap="round"/>'
    '<path d="M378.7 91.5 A96 96 0 0 1 456.5 169.3" fill="none" stroke="#c4b5fd" stroke-opacity="0.55" stroke-width="12" stroke-linecap="round"/>',
    glow2='#a855f7')

for k, v in icons.items():
    open(os.path.join(OUT, f'{k}.svg'), 'w').write(v)
print('ok', list(icons))

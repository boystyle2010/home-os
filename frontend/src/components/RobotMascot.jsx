import { memo } from 'react';

// Home OS mascot robot for the "Robot" lock screen. Pure SVG; its pose comes from
// the `mood` class (rise / wave / point / watch / poke / sad / happy) and CSS in index.css.
// It enters by rising out of a glowing hole at its feet (clipped at the hole's rim).
// `mini`: the Hologram style's little robot (no hole; it drops in). `sit`: sitting legs.
// The Home OS server box from the promo (76×96 units, handle on top), drawn at (x, y) with scale k.
function ServerBox({ x, y, k = 1, className = '' }) {
  return (
    <g className={className} transform={`translate(${x} ${y}) scale(${k})`}>
      <path d="M24 20 V9 a6 6 0 0 1 6 -6 h16 a6 6 0 0 1 6 6 V20" stroke="#64748b" strokeWidth="5" fill="none" />
      <rect x="2" y="16" width="72" height="78" rx="12" fill="url(#hr-boxG)" />
      <rect x="2" y="16" width="72" height="6" rx="3" fill="url(#hr-roof)" />
      {[30, 49, 68].map((sy, i) => (
        <g key={sy}>
          <rect x="10" y={sy} width="56" height="13" rx="4" fill="#0f172a" />
          <rect x="16" y={sy + 5} width="28" height="3" rx="1.5" fill="#334155" />
          <circle className={`hr-led hr-led-${i}`} cx="58" cy={sy + 6.5} r="2.6" fill={i === 1 ? '#38bdf8' : '#22c55e'} />
        </g>
      ))}
    </g>
  );
}

// `box`: 'hand' (carried in its right hand, the one on the viewer's left), 'floor' (set down by its foot) or none.
const HEART = 'M0 6 C-3 -1 -12 0 -12 7 C-12 13 -4 17 0 22 C4 17 12 13 12 7 C12 0 3 -1 0 6 Z';

// `react`: a short reaction to a tap (love / surprise / giggle / wink / dizzy); only the face and head change.
// `parts`: 'all' (one SVG), or one layer of three stacked by the lock screen so the robot can rise on its
// own HTML layer: 'back' (shadow, hole, beam, sparks), 'robot', 'front' (the hole's front rim).
function RobotMascot({ mood = 'watch', className = '', sit = false, mini = false, box = null, react = null, parts = 'all', style, onClick }) {
  const back = parts === 'all' || parts === 'back';
  const robot = parts === 'all' || parts === 'robot';
  const front = parts === 'all' || parts === 'front';
  return (
    <svg className={`hr-robot m-${mood} ${react ? `r-${react}` : ''} ${mini ? 'hr-mini' : ''} ${className}`} style={style} onClick={onClick} viewBox="0 0 300 580" aria-hidden="true" overflow="visible">
      <defs>
        <radialGradient id="hr-shell" cx=".35" cy=".3" r=".85">
          <stop offset="0" stopColor="#ffffff" /><stop offset=".55" stopColor="#e2e8f0" /><stop offset="1" stopColor="#94a3b8" />
        </radialGradient>
        <linearGradient id="hr-limb" x1="0" x2="1">
          <stop offset="0" stopColor="#f8fafc" /><stop offset=".6" stopColor="#cbd5e1" /><stop offset="1" stopColor="#94a3b8" />
        </linearGradient>
        <linearGradient id="hr-joint" x1="0" x2="1"><stop offset="0" stopColor="#475569" /><stop offset="1" stopColor="#1e293b" /></linearGradient>
        <linearGradient id="hr-visor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1e1b4b" /><stop offset="1" stopColor="#070a1c" /></linearGradient>
        <linearGradient id="hr-roof" x1="0" x2="1">
          <stop offset="0" stopColor="#38bdf8" /><stop offset=".5" stopColor="#a78bfa" /><stop offset="1" stopColor="#f472b6" />
        </linearGradient>
        <linearGradient id="hr-shoe" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4338ca" /><stop offset="1" stopColor="#1e1b4b" /></linearGradient>
        <linearGradient id="hr-boxG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#475569" /><stop offset=".55" stopColor="#334155" /><stop offset="1" stopColor="#1e293b" />
        </linearGradient>
        <clipPath id="hr-above-hole"><rect x="-400" y="-500" width="1100" height="1048" /></clipPath>
        <radialGradient id="hr-hole" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#020617" /><stop offset=".7" stopColor="#0b1024" /><stop offset="1" stopColor="#312e81" />
        </radialGradient>
        <filter id="hr-glow" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>

      {back && (<>
      <ellipse className="hr-shadow" cx="150" cy="547" rx="78" ry="11" fill="#000" opacity=".45" />
      <g className="hr-portal">
        <ellipse cx="150" cy="548" rx="104" ry="20" fill="url(#hr-hole)" stroke="url(#hr-roof)" strokeWidth="5" filter="url(#hr-glow)" />
        <path className="hr-beam" d="M58 548 L242 548 L210 220 L90 220 Z" fill="url(#hr-roof)" opacity=".3" />
      </g>
      {/* burst of light when the hole opens, then sparks rising out of it */}
      <ellipse className="hr-flash" cx="150" cy="540" rx="120" ry="40" fill="#c4b5fd" filter="url(#hr-glow)" />
      <g className="hr-sparks" fill="#e0e7ff" filter="url(#hr-glow)">
        {[[78, 0.45, 4], [112, 0.7, 3], [150, 0.5, 5], [186, 0.85, 3], [222, 0.6, 4], [132, 1.05, 3], [170, 1.2, 4]].map(([x, d, r]) => (
          <circle key={x} className="hr-spark" cx={x} cy="540" r={r} style={{ '--d': `${d}s` }} />
        ))}
      </g>
      </>)}
      {robot && (<>
      <g clipPath={parts === 'all' ? 'url(#hr-above-hole)' : undefined}>
      <g className={parts === 'all' ? 'hr-rise' : undefined}>
      <g className="hr-body">
        <g className="hr-hop">
          {sit ? (
            <>
              {/* sitting on the card's top edge (y = 418): short thighs toward the viewer,
                  shins hanging over the edge and swinging */}
              <rect x="102" y="384" width="42" height="42" rx="18" fill="url(#hr-limb)" />
              <rect x="156" y="384" width="42" height="42" rx="18" fill="url(#hr-limb)" />
              <g className="hr-shin hr-shinL">
                <rect x="109" y="414" width="28" height="96" rx="14" fill="url(#hr-limb)" />
                <rect x="98" y="498" width="50" height="30" rx="15" fill="url(#hr-shoe)" />
                <rect x="98" y="520" width="50" height="6" rx="3" fill="#f472b6" />
              </g>
              <g className="hr-shin hr-shinR">
                <rect x="163" y="414" width="28" height="96" rx="14" fill="url(#hr-limb)" />
                <rect x="152" y="498" width="50" height="30" rx="15" fill="url(#hr-shoe)" />
                <rect x="152" y="520" width="50" height="6" rx="3" fill="#f472b6" />
              </g>
              <circle cx="123" cy="418" r="12" fill="url(#hr-joint)" />
              <circle cx="177" cy="418" r="12" fill="url(#hr-joint)" />
            </>
          ) : (
            <>
          {/* legs */}
              <rect x="106" y="386" width="32" height="82" rx="16" fill="url(#hr-limb)" />
              <rect x="108" y="458" width="28" height="74" rx="14" fill="url(#hr-limb)" />
              <circle cx="122" cy="462" r="11" fill="url(#hr-joint)" />
              <rect x="100" y="516" width="50" height="30" rx="15" fill="url(#hr-shoe)" />
              <rect x="100" y="538" width="50" height="6" rx="3" fill="#f472b6" />
              <rect x="162" y="386" width="32" height="82" rx="16" fill="url(#hr-limb)" />
              <rect x="164" y="458" width="28" height="74" rx="14" fill="url(#hr-limb)" />
              <circle cx="178" cy="462" r="11" fill="url(#hr-joint)" />
              <rect x="156" y="516" width="50" height="30" rx="15" fill="url(#hr-shoe)" />
              <rect x="156" y="538" width="50" height="6" rx="3" fill="#f472b6" />
            </>
          )}

          {/* back arm */}
          <g className="hr-armB">
            <rect x="64" y="252" width="28" height="76" rx="14" fill="url(#hr-limb)" />
            <g className="hr-foreB">
              <rect x="65" y="316" width="26" height="66" rx="13" fill="url(#hr-limb)" />
              <circle cx="78" cy="322" r="10" fill="url(#hr-joint)" />
              {box === 'hand' && <ServerBox x={30} y={381} k={1.25} className="hr-box-hand" />}
              <circle cx="78" cy="388" r="19" fill="url(#hr-shell)" />
            </g>
            <circle cx="78" cy="262" r="15" fill="url(#hr-joint)" />
          </g>

          {/* torso */}
          <rect x="92" y="378" width="116" height="30" rx="15" fill="url(#hr-joint)" />
          <rect x="76" y="236" width="148" height="156" rx="58" fill="url(#hr-shell)" />
          <rect x="104" y="278" width="92" height="62" rx="18" fill="#0b1024" />
          <g transform="translate(150 309) scale(.115) translate(-256 -275)">
            <path d="M104 236 L256 112 L408 236" fill="none" stroke="url(#hr-roof)" strokeWidth="40" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="150" y="226" width="96" height="96" rx="26" fill="#38bdf8" />
            <rect x="266" y="226" width="96" height="96" rx="26" fill="#a78bfa" />
            <rect x="150" y="342" width="96" height="96" rx="26" fill="#f472b6" />
            <rect x="266" y="342" width="96" height="96" rx="26" fill="#fbbf24" />
          </g>
          <rect x="114" y="352" width="72" height="5" rx="2.5" fill="url(#hr-roof)" opacity=".8" />
          <rect x="134" y="216" width="32" height="28" rx="9" fill="url(#hr-joint)" />

          {/* head */}
          <g className="hr-head">
            <circle cx="50" cy="158" r="19" fill="url(#hr-joint)" />
            <circle cx="50" cy="158" r="9" fill="#38bdf8" filter="url(#hr-glow)" />
            <circle cx="250" cy="158" r="19" fill="url(#hr-joint)" />
            <circle cx="250" cy="158" r="9" fill="#f472b6" filter="url(#hr-glow)" />
            <rect x="52" y="82" width="196" height="148" rx="62" fill="url(#hr-shell)" />
            <path d="M62 100 L150 32 L238 100" fill="none" stroke="url(#hr-roof)" strokeWidth="17" strokeLinecap="round" strokeLinejoin="round" />
            <circle className="hr-antenna" cx="150" cy="24" r="8" fill="#fde68a" filter="url(#hr-glow)" />
            {/* little hearts / stars that float up beside the head */}
            <g className="hr-x hr-x-love hr-float" fill="#f472b6">
              <path d={HEART} transform="translate(262 52) scale(.9)" /><path d={HEART} transform="translate(236 20) scale(.6)" />
            </g>
            <g className="hr-x hr-x-dizzy hr-float" fill="#fde68a">
              <path d="M262 40 l5 10 11 2 -8 8 2 11 -10 -5 -10 5 2 -11 -8 -8 11 -2 Z" />
              <path d="M36 50 l4 8 9 1.5 -6.5 6.5 1.5 9 -8 -4 -8 4 1.5 -9 -6.5 -6.5 9 -1.5 Z" />
            </g>
            <g className="hr-x hr-x-surprise hr-float" fill="#fde68a">
              <rect x="258" y="18" width="10" height="34" rx="5" /><circle cx="263" cy="64" r="6" />
            </g>
            <rect x="72" y="110" width="156" height="98" rx="42" fill="url(#hr-visor)" />
            <path d="M92 124 Q150 108 208 124" stroke="#fff" strokeOpacity=".18" strokeWidth="5" fill="none" strokeLinecap="round" />
            <g className="hr-face">
              <ellipse cx="96" cy="182" rx="11" ry="6" fill="#f472b6" opacity=".45" />
              <ellipse cx="204" cy="182" rx="11" ry="6" fill="#f472b6" opacity=".45" />
              <g filter="url(#hr-glow)">
                <g className="hr-eyes">
                  <rect className="hr-eye" x="104" y="134" width="22" height="34" rx="11" fill="#67e8f9" />
                  <rect className="hr-eye hr-eyeR" x="174" y="134" width="22" height="34" rx="11" fill="#67e8f9" />
                </g>
                {/* tap reactions */}
                <g className="hr-x hr-x-love" fill="#f472b6">
                  <path d={HEART} transform="translate(115 140) scale(1.25)" /><path d={HEART} transform="translate(185 140) scale(1.25)" />
                </g>
                <path className="hr-x hr-x-wink" d="M173 154 Q185 146 197 154" stroke="#67e8f9" strokeWidth="6" fill="none" strokeLinecap="round" />
                <g className="hr-x hr-x-dizzy" fill="none" stroke="#67e8f9" strokeWidth="4" strokeLinecap="round">
                  <path className="hr-spin" d="M115 151 m-3 0 a3 3 0 1 1 6 0 a6 6 0 1 1 -12 0 a9 9 0 1 1 18 0 a12 12 0 1 1 -24 0" />
                  <path className="hr-spin" d="M185 151 m-3 0 a3 3 0 1 1 6 0 a6 6 0 1 1 -12 0 a9 9 0 1 1 18 0 a12 12 0 1 1 -24 0" />
                </g>
                <ellipse className="hr-x hr-x-o" cx="150" cy="190" rx="8" ry="10" fill="#67e8f9" />
                <g className="hr-happy" fill="none" stroke="#67e8f9" strokeWidth="6" strokeLinecap="round">
                  <path d="M103 158 Q115 140 127 158" /><path d="M173 158 Q185 140 197 158" />
                </g>
                <path className="hr-mouth" d="M139 186 Q150 194 161 186" stroke="#67e8f9" strokeWidth="4" fill="none" strokeLinecap="round" />
                <path className="hr-frown" d="M139 192 Q150 184 161 192" stroke="#67e8f9" strokeWidth="4" fill="none" strokeLinecap="round" />
                <path className="hr-grin" d="M134 182 Q150 202 166 182 Z" fill="#67e8f9" />
              </g>
            </g>
          </g>

          {/* front arm (points at the card, pokes keys, thumbs up) */}
          <g className="hr-armF">
            <rect x="208" y="252" width="28" height="76" rx="14" fill="url(#hr-limb)" />
            <g className="hr-foreF">
              <rect x="209" y="316" width="26" height="66" rx="13" fill="url(#hr-limb)" />
              <circle cx="222" cy="322" r="10" fill="url(#hr-joint)" />
              <rect className="hr-thumb" x="215" y="390" width="14" height="28" rx="7" fill="url(#hr-limb)" />
              <circle cx="222" cy="388" r="19" fill="url(#hr-shell)" />
            </g>
            <circle cx="222" cy="262" r="15" fill="url(#hr-joint)" />
          </g>
        </g>
      </g>
      </g>
      </g>
      {/* the server box, set down in front of its left foot */}
      {box === 'floor' && (
        <g className="hr-box-floor">
          <ellipse cx="74" cy="547" rx="50" ry="6" fill="#000" opacity=".45" />
          <g className="hr-box-drop"><ServerBox x={26} y={427} k={1.25} /></g>
        </g>
      )}
      </>)}
      {/* front rim of the hole, over the robot's feet while it climbs out */}
      {front && <path className="hr-portal hr-portal-rim" d="M46 548 A104 20 0 0 0 254 548" fill="none" stroke="url(#hr-roof)" strokeWidth="5" filter="url(#hr-glow)"  />}
    </svg>
  );
}

// Memoised: the lock screen re-renders on every key press; the robot only redraws when its props change.
export default memo(RobotMascot);

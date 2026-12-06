// Rich text for Notes (0.11.0), stored as light Markdown so the body stays plain text
// (widgets, search, backups and older versions keep working):
//   # Heading   ## Subheading   - bullet   1. numbered   - [ ] / - [x] checklist   > quote
//   **bold**   *italic*   ~~strikethrough~~   `code`   http(s) links
// Rendered with React elements only (never HTML strings).
import { Fragment } from 'react';
import { Check } from 'lucide-react';

const RE_HEAD = /^(#{1,3})\s+(.*)$/;
const RE_CHECK = /^(\s*)[-*]\s\[( |x|X)\]\s?(.*)$/;
const RE_BULLET = /^(\s*)[-*•]\s+(.*)$/;
const RE_NUM = /^(\s*)(\d{1,3})[.)]\s+(.*)$/;
const RE_QUOTE = /^>\s?(.*)$/;

// Markup removed (titles / previews / search).
export function plainText(line) {
  let s = line || '';
  s = s.replace(RE_HEAD, '$2').replace(RE_CHECK, '$3').replace(RE_QUOTE, '$1');
  s = s.replace(RE_NUM, '$3').replace(RE_BULLET, '$2');
  return s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/~~(.+?)~~/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, '$1$2');
}

// Inline formatting → React nodes.
const RE_INLINE = /(\*\*(.+?)\*\*|~~(.+?)~~|`([^`]+)`|(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)|https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;
export function inline(text, key = 'i') {
  const out = [];
  let last = 0;
  let m;
  let n = 0;
  const re = new RegExp(RE_INLINE.source, 'g'); // own copy: nested calls must not share lastIndex
  while ((m = re.exec(text))) {
    let start = m.index;
    if (m[6] != null) start += m[5].length; // keep the character before *italic*
    if (start > last) out.push(text.slice(last, start));
    const k = `${key}${n++}`;
    if (m[2] != null) out.push(<strong key={k}>{inline(m[2], `${k}b`)}</strong>);
    else if (m[3] != null) out.push(<s key={k} className="opacity-70">{inline(m[3], `${k}s`)}</s>);
    else if (m[4] != null) out.push(<code key={k} className="px-1 rounded-[5px] bg-current/10 text-[0.92em] font-mono" style={{ backgroundColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}>{m[4]}</code>);
    else if (m[6] != null) out.push(<em key={k}>{inline(m[6], `${k}e`)}</em>);
    else
      out.push(
        <a key={k} href={m[0]} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2" style={{ color: 'var(--note-link, #0a84ff)' }} onClick={(e) => e.stopPropagation()}>
          {m[0]}
        </a>
      );
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// The rendered note. onToggle(lineIndex) flips a checklist item.
export function NoteRender({ body, onToggle, accent = '#ffd60a', isLight }) {
  const lines = (body || '').split('\n');
  const blocks = [];
  lines.forEach((line, i) => {
    let m;
    if ((m = line.match(RE_HEAD))) {
      const lvl = m[1].length;
      blocks.push(
        <div key={i} className={`font-bold leading-tight ${lvl === 1 ? 'text-[26px] mt-2 mb-1' : lvl === 2 ? 'text-[21px] mt-2 mb-0.5' : 'text-[18px] mt-1.5'}`} data-note-heading={lvl}>
          {inline(m[2], `h${i}`)}
        </div>
      );
    } else if ((m = line.match(RE_CHECK))) {
      const done = m[2] !== ' ';
      blocks.push(
        <div key={i} className="flex items-start gap-2.5 py-[3px]" style={{ paddingLeft: Math.min(4, Math.floor(m[1].length / 2)) * 20 }}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggle?.(i);
            }}
            role="checkbox"
            aria-checked={done}
            aria-label={plainText(m[3]) || '—'}
            className="mt-[2px] w-[22px] h-[22px] rounded-full shrink-0 grid place-items-center border-[1.5px] transition-colors"
            style={done ? { backgroundColor: accent, borderColor: accent, color: '#000' } : { borderColor: isLight ? 'rgba(15,23,42,0.35)' : 'rgba(255,255,255,0.4)' }}
            data-note-check={i}
          >
            {done && <Check size={14} strokeWidth={3} />}
          </button>
          <span className={`flex-1 min-w-0 ${done ? 'line-through opacity-50' : ''}`}>{inline(m[3], `c${i}`)}</span>
        </div>
      );
    } else if ((m = line.match(RE_NUM))) {
      blocks.push(
        <div key={i} className="flex gap-2 py-[1px]" style={{ paddingLeft: Math.min(4, Math.floor(m[1].length / 2)) * 20 }}>
          <span className="tabular-nums opacity-70 shrink-0 min-w-[1.3em] text-right">{m[2]}.</span>
          <span className="flex-1 min-w-0">{inline(m[3], `n${i}`)}</span>
        </div>
      );
    } else if ((m = line.match(RE_BULLET))) {
      blocks.push(
        <div key={i} className="flex gap-2 py-[1px]" style={{ paddingLeft: Math.min(4, Math.floor(m[1].length / 2)) * 20 }}>
          <span className="shrink-0 w-[1.1em] text-center" style={{ color: accent }}>
            •
          </span>
          <span className="flex-1 min-w-0">{inline(m[2], `b${i}`)}</span>
        </div>
      );
    } else if ((m = line.match(RE_QUOTE))) {
      blocks.push(
        <div key={i} className="border-l-[3px] pl-3 opacity-80 italic" style={{ borderColor: accent }}>
          {inline(m[1], `q${i}`) }
        </div>
      );
    } else if (!line.trim()) {
      blocks.push(<div key={i} className="h-[0.9em]" />);
    } else {
      blocks.push(<div key={i}>{inline(line, `p${i}`)}</div>);
    }
  });
  return <div className="whitespace-pre-wrap break-words">{blocks.map((b, i) => <Fragment key={i}>{b}</Fragment>)}</div>;
}

export function toggleCheck(body, index) {
  const lines = body.split('\n');
  const m = lines[index]?.match(RE_CHECK);
  if (!m) return body;
  lines[index] = lines[index].replace(/\[( |x|X)\]/, m[2] === ' ' ? '[x]' : '[ ]');
  return lines.join('\n');
}

// ── Editing helpers for the format bar (work on a textarea's value + selection) ──
const lineRange = (v, a, b) => {
  const start = v.lastIndexOf('\n', a - 1) + 1;
  let end = v.indexOf('\n', b > a && v[b - 1] === '\n' ? b - 1 : b);
  if (end < 0) end = v.length;
  return [start, end];
};
const PREFIX = {
  h1: '# ',
  h2: '## ',
  bullet: '- ',
  number: '1. ',
  check: '- [ ] ',
  quote: '> ',
};
const stripPrefix = (l) => l.replace(RE_HEAD, '$2').replace(RE_CHECK, '$1$3').replace(RE_NUM, '$1$3').replace(RE_BULLET, '$1$2').replace(RE_QUOTE, '$1');
const hasPrefix = (l, kind) =>
  kind === 'h1' ? /^#\s/.test(l) : kind === 'h2' ? /^##\s/.test(l) : kind === 'check' ? RE_CHECK.test(l) : kind === 'number' ? RE_NUM.test(l) : kind === 'quote' ? RE_QUOTE.test(l) : RE_BULLET.test(l) && !RE_CHECK.test(l);

// Turn the selected lines into (or back from) a heading / list / checklist / quote.
export function applyLineFormat(v, a, b, kind) {
  const [s, e] = lineRange(v, a, b);
  const lines = v.slice(s, e).split('\n');
  const all = lines.every((l) => !l.trim() || hasPrefix(l, kind));
  let n = 0;
  const next = lines
    .map((l) => {
      if (!l.trim() && lines.length > 1) return l;
      const bare = stripPrefix(l);
      if (all) return bare;
      n += 1;
      return (kind === 'number' ? `${n}. ` : PREFIX[kind]) + bare;
    })
    .join('\n');
  const value = v.slice(0, s) + next + v.slice(e);
  const caret = s + next.length;
  return { value, start: lines.length > 1 ? s : caret, end: caret };
}

// Wrap the selection in ** / * / ~~ / ` (or unwrap it); no selection = insert the pair.
export function applyInline(v, a, b, mark) {
  const sel = v.slice(a, b);
  if (sel.startsWith(mark) && sel.endsWith(mark) && sel.length >= mark.length * 2) {
    const inner = sel.slice(mark.length, sel.length - mark.length);
    return { value: v.slice(0, a) + inner + v.slice(b), start: a, end: a + inner.length };
  }
  if (v.slice(a - mark.length, a) === mark && v.slice(b, b + mark.length) === mark) {
    return { value: v.slice(0, a - mark.length) + sel + v.slice(b + mark.length), start: a - mark.length, end: b - mark.length };
  }
  return { value: v.slice(0, a) + mark + sel + mark + v.slice(b), start: a + mark.length, end: b + mark.length };
}

// Enter inside a list continues it (an empty item ends the list), like Apple Notes.
export function continueList(v, pos) {
  const s = v.lastIndexOf('\n', pos - 1) + 1;
  const line = v.slice(s, pos);
  let m;
  let prefix = null;
  if ((m = line.match(RE_CHECK))) prefix = `${m[1]}- [ ] `;
  else if ((m = line.match(RE_NUM))) prefix = `${m[1]}${Number(m[2]) + 1}. `;
  else if ((m = line.match(RE_BULLET))) prefix = `${m[1]}- `;
  if (prefix == null) return null;
  const body = stripPrefix(line).trim();
  if (!body) {
    // Empty item: remove the marker instead of adding another one.
    return { value: v.slice(0, s) + v.slice(pos), start: s, end: s };
  }
  const ins = `\n${prefix}`;
  return { value: v.slice(0, pos) + ins + v.slice(pos), start: pos + ins.length, end: pos + ins.length };
}

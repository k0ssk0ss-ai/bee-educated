// Video block: local/direct file (<video>, fragment start..end enforced,
// watched seconds tracked), YouTube (start/end embed params), Rutube
// (t/stopTime params + postMessage seek), any other player (plain iframe).
import { el, esc, renderMd } from './md.js';

export function parseTime(t) {
  if (t == null || t === '') return null;
  if (typeof t === 'number') return t;
  return String(t).split(':').map(Number).reduce((a, b) => a * 60 + b, 0);
}
export const fmt = s => (s == null ? '' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);
const ROLE = { intro: 'Вводное видео', explain: 'Объяснение', other: 'Видео' };

export function detect(src) {
  if (/(youtube\.com|youtu\.be)\//i.test(src)) return 'youtube';
  if (/rutube\.ru\//i.test(src)) return 'rutube';
  if (/^https?:/i.test(src) && !/\.(mp4|webm|ogv|ogg|m4v|mov)(\?|#|$)/i.test(src)) return 'iframe';
  return 'file';
}
const ytId = s => s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/)?.[1];
function rtId(s) {
  const id = s.match(/rutube\.ru\/(?:video|play\/embed|shorts)\/(?:private\/)?([0-9a-f]{32})/i)?.[1];
  return id && { id, p: s.match(/[?&]p=([\w-]+)/)?.[1] };
}

export function embedUrl(b) {
  const kind = b.kind || detect(b.src), start = parseTime(b.start), end = parseTime(b.end);
  if (kind === 'youtube') {
    const id = ytId(b.src);
    if (!id) return null;
    const q = new URLSearchParams({ rel: '0' });
    if (start != null) q.set('start', Math.floor(start));
    if (end != null) q.set('end', Math.ceil(end));
    return `https://www.youtube-nocookie.com/embed/${id}?${q}`;
  }
  if (kind === 'rutube') {
    const r = rtId(b.src);
    if (!r) return null;
    const q = new URLSearchParams();
    if (r.p) q.set('p', r.p);
    if (start != null) q.set('t', Math.floor(start));
    if (end != null) q.set('stopTime', Math.ceil(end));
    return `https://rutube.ru/play/embed/${r.id}${q.size ? `?${q}` : ''}`;
  }
  return b.src;
}

// ctx: { pkg, key, getMedia(key), setMedia(key, value) }
export function renderVideo(b, ctx) {
  const kind = b.kind || detect(b.src), start = parseTime(b.start), end = parseTime(b.end);
  const fig = el('figure', `block video role-${b.role || 'other'}`);
  const range = start != null || end != null ? ` · фрагмент ${fmt(start ?? 0)}–${end != null ? fmt(end) : 'конец'}` : '';
  fig.append(el('div', 'video-head', `<b>${ROLE[b.role] || ROLE.other}</b>${esc(range)}`));
  const frame = el('div', 'video-frame');
  const bar = el('div', 'pdf-bar');
  fig.append(frame, bar);

  if (kind === 'file') {
    const v = el('video');
    v.controls = true; v.preload = 'metadata'; v.playsInline = true;
    v.src = /^https?:/i.test(b.src) ? b.src : `${ctx.pkg}/${b.src}`;
    const s0 = start ?? 0;
    v.addEventListener('loadedmetadata', () => { if (s0) v.currentTime = s0; });
    // watched seconds inside the fragment (each second counted once)
    const seen = new Set(ctx.getMedia(ctx.key)?.seen || []);
    let saveT = 0;
    v.addEventListener('timeupdate', () => {
      if (end != null && v.currentTime >= end) { v.pause(); v.currentTime = end; }
      if (!v.paused && v.currentTime >= s0) {
        seen.add(Math.floor(v.currentTime));
        clearTimeout(saveT);
        saveT = setTimeout(() => ctx.setMedia(ctx.key, { seen: [...seen], fragment_s: Math.round((end ?? v.duration) - s0) }), 400);
      }
    });
    v.addEventListener('play', () => { if (v.currentTime < s0 - 0.5 || (end != null && v.currentTime >= end - 0.2)) v.currentTime = s0; });
    const again = el('button', 'ghost', 'С начала фрагмента');
    again.onclick = () => { v.currentTime = s0; v.play(); };
    bar.append(again);
    frame.append(v);
  } else {
    const url = embedUrl(b);
    if (!url) { frame.append(el('p', 'error', `Не разобрал ссылку на видео: ${esc(b.src)}`)); return fig; }
    const f = el('iframe');
    f.src = url;
    f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write';
    f.allowFullscreen = true;
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.append(f);
    if (kind === 'rutube' && start != null) {
      const seek = el('button', 'ghost', 'К началу фрагмента');
      seek.onclick = () => f.contentWindow?.postMessage(JSON.stringify({ type: 'player:setCurrentTime', data: { time: start } }), '*');
      bar.append(seek);
    }
    if (kind === 'iframe' && (start != null || end != null)) bar.append(el('span', null, `Промотайте на ${fmt(start ?? 0)} — этот плеер не умеет начинать с нужного места сам.`));
    const a = el('a', null, 'открыть в источнике');
    a.href = b.src; a.target = '_blank'; a.rel = 'noopener';
    bar.append(a);
  }
  if (b.caption) fig.append(el('figcaption', null, renderMd(b.caption, { inline: true })));
  return fig;
}

export function describeVideo(b, media) {
  const start = parseTime(b.start), end = parseTime(b.end);
  const range = start != null || end != null ? `, ${fmt(start ?? 0)}–${end != null ? fmt(end) : 'конец'}` : '';
  const watched = media?.seen ? ` · просмотрено ~${media.seen.length} с из ${media.fragment_s ?? '?'}` : (b.kind || detect(b.src)) === 'file' ? ' · не запускал' : '';
  return `[${ROLE[b.role] || ROLE.other}: ${b.src}${range}${b.caption ? ` — ${b.caption}` : ''}${b.about ? ` · о чём: ${b.about}` : ''}${watched}]`;
}

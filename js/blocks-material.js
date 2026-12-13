// Material blocks: text, image, pdf, note. Video comes in phase 3.
import { el, esc, renderMd } from './md.js';
import { renderPdfBlock } from './pdfview.js';
import { renderVideo, describeVideo } from './video.js';
import { overlay, describeOverlay } from './overlay.js';
import { axesSvg, describeGiven } from './templates.js';
import { renderDiagram, describeDiagram } from './diagram.js';
import { chartSvg, describeChart } from './chart.js';

export const MATERIAL_TYPES = ['text', 'image', 'pdf', 'note', 'video', 'graph', 'diagram', 'chart', 'quote'];

export function renderMaterial(b, ctx) {
  switch (b.type) {
    case 'text': return el('div', 'block md', renderMd(b.md));
    case 'image': {
      const fig = el('figure', 'block image');
      const img = el('img');
      img.src = `${ctx.pkg}/${b.src}`;
      img.alt = b.alt || b.caption || '';
      const pic = el('div', 'pic');
      if (b.width) pic.style.maxWidth = `${b.width * 100}%`;
      pic.append(img);
      const ov = overlay(b, ctx);
      if (ov) pic.append(ov);
      fig.append(pic);
      if (b.caption) fig.append(el('figcaption', null, renderMd(b.caption, { inline: true })));
      return fig;
    }
    case 'graph': {
      const fig = el('figure', 'block graph');
      const pic = el('div', 'pic');
      pic.style.width = `min(100%, ${Math.round((b.width || 0.8) * 640)}px)`; pic.style.margin = '0 auto';
      pic.innerHTML = axesSvg(b);
      const svg = pic.querySelector('svg');
      svg.removeAttribute('width'); svg.removeAttribute('height');
      svg.style.width = '100%'; svg.style.height = 'auto'; svg.style.display = 'block';
      svg.setAttribute('role', 'img');
      fig.append(pic);
      if (b.caption) fig.append(el('figcaption', null, renderMd(b.caption, { inline: true })));
      return fig;
    }
    case 'diagram': case 'chart': {
      const fig = el('figure', `block ${b.type}`);
      if (b.type === 'chart') fig.innerHTML = chartSvg(b); else fig.append(renderDiagram(b));
      if (b.caption) fig.append(el('figcaption', null, renderMd(b.caption, { inline: true })));
      return fig;
    }
    case 'quote': {
      const q = el('blockquote', 'block quote');
      q.append(el('div', 'md', renderMd(b.md || '')));
      if (b.source) q.append(el('footer', null, renderMd(`— ${b.source}`, { inline: true })));
      return q;
    }
    case 'pdf': return renderPdfBlock(b, ctx);
    case 'video': return renderVideo(b, ctx);
    case 'note': {
      const d = el('details', 'block note');
      d.append(el('summary', null, esc(b.title || 'Подсказка')), el('div', 'md', renderMd(b.md)));
      return d;
    }
    default: return el('p', 'error', `Неизвестный блок: ${esc(b.type)}`);
  }
}

// one-line description of a material block for for_ai.md
export function describeMaterial(b, media) {
  switch (b.type) {
    case 'video': return describeVideo(b, media);
    case 'text': return b.md;
    case 'image': return `[Картинка: ${b.src}${b.caption ? ` — ${b.caption}` : ''}${describeOverlay(b)}]`;
    case 'pdf': return `[Фрагмент PDF: ${b.file}, стр. ${b.page}, rect [${b.rect.join(', ')}]${b.caption ? ` — ${b.caption}` : ''}${describeOverlay(b)}]`;
    case 'graph': return `[График: x от ${b.x[0]} до ${b.x[1]}, y от ${b.y[0]} до ${b.y[1]}${describeGiven(b)}${b.caption ? ` — ${b.caption}` : ''}]`;
    case 'diagram': return `[${describeDiagram(b)}${b.caption ? ` — ${b.caption}` : ''}]`;
    case 'chart': return describeChart(b);
    case 'quote': return `[Цитата${b.source ? ` (${b.source})` : ''}]\n> ${String(b.md || '').split('\n').join('\n> ')}`;
    case 'note': return `[Подсказка «${b.title || 'Подсказка'}»: ${b.md}]`;
    default: return `[${b.type}]`;
  }
}

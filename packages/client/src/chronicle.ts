import { html, type TemplateResult } from 'lit-html';
import { modeOf, type View } from '@worldwar/sim';
import { nameOf, nation } from './app.ts';

const HOUR = 3_600_000, date = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const TITLES = ['Las primeras horas', 'Se abren los frentes', 'El mundo toma partido', 'La guerra cambia de manos', 'Sin vuelta atrás', 'El desenlace'];
export type Chapter = { title: string; when: string; lines: string[] };

/** Historia de la partida: reparte los sucesos públicos en capítulos y cuenta lo que cambió en el mapa. */
export function chapters(v: View): Chapter[] {
  const x = v.history!, end = x.samples.at(-1)?.h ?? 0, n = Math.max(1, Math.min(TITLES.length, Math.ceil(end / 24))), size = end / n || 1;
  return Array.from({ length: n }, (_, i) => {
    const from = i * size, to = i === n - 1 ? Infinity : from + size, inside = (e: { h: number }) => e.h >= from && e.h < to;
    const taken = ([0, 1] as const).map(k => [...new Set(x.moves.filter(m => inside(m) && m.h > 0 && m.owner === k).map(m => nation[m.id]!.name))]);
    const lines = ([0, 1] as const).flatMap(k => { const t = taken[k]!; return t.length ? [`${nameOf(v, k)} se hace con ${t.length > 4 ? `${t.slice(0, 3).join(', ')} y ${t.length - 3} países más` : t.join(', ').replace(/, ([^,]*)$/, ' y $1')}.`] : []; });
    const log = (x.log ?? []).filter(inside), keep = Math.max(1, Math.ceil(log.length / 7));
    lines.push(...log.filter((_, j) => j % keep === 0).map(e => `${e.text.split(/\. (?=Preparad|Hay |Pon |Tenéis)/)[0]!.replace(/\.$/, '')}.`));
    return { title: n === 1 ? 'Una guerra corta' : TITLES[i === n - 1 ? TITLES.length - 1 : i]!, when: date.format(v.startedAt + from * HOUR), lines: lines.length ? lines : ['Calma tensa. Nadie da el primer paso.'] };
  });
}
const plain = (v: View, c: Chapter[]) => `# ${v.me.name} contra ${v.rival!.name}\n\n${modeOf(v).name}, partida ${v.code}\n\n${c.map((x, i) => `## ${i + 1}. ${x.title}\n\n_${x.when}_\n\n${x.lines.join(' ')}`).join('\n\n')}\n`;
export function chronicle(v: View): TemplateResult {
  const c = chapters(v);
  return html`<details class="chronicle"><summary>Crónica de la partida</summary>${c.map((x, i) => html`<article><h3>${i + 1}. ${x.title}</h3><small>${x.when}</small><p>${x.lines.join(' ')}</p></article>`)}
    <a class="button" download=${`worldwar-${v.code}.md`} href=${`data:text/markdown;charset=utf-8,${encodeURIComponent(plain(v, c))}`}>Descargar la crónica</a></details>`;
}

/** Построитель схем SVG. Цвета — через CSS-классы (.s-exc, .s-inh, .s-rew), поэтому схема следует теме. */
export type Tone = 'ink' | 'exc' | 'inh' | 'rew' | 'mut';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export class Sch {
  private parts: string[] = [];
  constructor(private w: number, private h: number, private label: string) {}
  box(x: number, y: number, w: number, h: number, lines: string | string[], tone: Tone = 'ink', o: { fill?: boolean; dash?: boolean } = {}) {
    const L = Array.isArray(lines) ? lines : [lines];
    this.parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" class="s-box s-${tone}${o.fill ? ' s-fill' : ''}${o.dash ? ' s-dash' : ''}"/>`);
    L.forEach((t, i) => this.parts.push(`<text x="${x + w / 2}" y="${y + h / 2 + (i - (L.length - 1) / 2) * 15 + 4.5}" class="s-t${i ? ' s-sub' : ''}">${esc(t)}</text>`));
    return this;
  }
  circle(x: number, y: number, r: number, tone: Tone = 'ink', label?: string) {
    this.parts.push(`<circle cx="${x}" cy="${y}" r="${r}" class="s-box s-${tone}"/>`);
    if (label) this.parts.push(`<text x="${x}" y="${y + 4.5}" class="s-t">${esc(label)}</text>`);
    return this;
  }
  /** Стрелка: exc — заострённая (возбуждение), inh — с перекладиной (торможение). */
  arrow(pts: [number, number][], tone: Tone = 'ink', o: { label?: string; at?: number; dx?: number; dy?: number; dash?: boolean; head?: 'arrow' | 'bar' | 'none' } = {}) {
    const head = o.head ?? (tone === 'inh' ? 'bar' : 'arrow');
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ');
    this.parts.push(`<path d="${d}" class="s-ln s-${tone}${o.dash ? ' s-dash' : ''}"${head === 'none' ? '' : ` marker-end="url(#m-${head}-${tone})"`}/>`);
    if (o.label) {
      const k = o.at ?? 0.5, i = Math.min(pts.length - 2, Math.floor(k * (pts.length - 1))), f = k * (pts.length - 1) - i;
      const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f + (o.dx ?? 0), y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f + (o.dy ?? -6);
      this.parts.push(`<text x="${x}" y="${y}" class="s-l s-${tone}" text-anchor="middle">${esc(o.label)}</text>`);
    }
    return this;
  }
  text(x: number, y: number, s: string, o: { tone?: Tone; anchor?: 'start' | 'middle' | 'end'; small?: boolean; italic?: boolean } = {}) {
    this.parts.push(`<text x="${x}" y="${y}" class="s-l s-${o.tone ?? 'mut'}${o.small ? ' s-small' : ''}${o.italic ? ' s-it' : ''}" text-anchor="${o.anchor ?? 'middle'}">${esc(s)}</text>`);
    return this;
  }
  raw(svg: string) { this.parts.push(svg); return this; }
  toString() {
    const tones: Tone[] = ['ink', 'exc', 'inh', 'rew', 'mut'];
    const defs = tones.map(t => `<marker id="m-arrow-${t}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="s-head s-${t}"/></marker><marker id="m-bar-${t}" viewBox="0 0 4 12" refX="2" refY="6" markerWidth="4" markerHeight="12" orient="auto"><rect x="0" y="0" width="3" height="12" class="s-head s-${t}"/></marker>`).join('');
    return `<svg viewBox="0 0 ${this.w} ${this.h}" role="img" aria-label="${esc(this.label)}" class="schematic"><defs>${defs}</defs>${this.parts.join('')}</svg>`;
  }
}

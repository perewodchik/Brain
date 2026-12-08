/** Общие помощники отрисовки на Canvas. */
export function rrect(x: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number, r: number) {
  x.beginPath();
  if ((x as any).roundRect) (x as any).roundRect(X, Y, w, h, r); else x.rect(X, Y, w, h);
}
export function label(x: CanvasRenderingContext2D, t: string, X: number, Y: number, color: string, size = 12, weight = 400, align: CanvasTextAlign = 'left') {
  x.fillStyle = color; x.font = `${weight} ${size}px "Golos Text", system-ui, sans-serif`; x.textAlign = align; x.textBaseline = 'alphabetic'; x.fillText(t, X, Y);
}
export function bar(x: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number, frac: number, fg: string, bg: string) {
  rrect(x, X, Y, w, h, h / 2); x.fillStyle = bg; x.fill();
  const f = Math.max(0, Math.min(1, frac)); if (f > 0) { rrect(x, X, Y, Math.max(h, w * f), h, h / 2); x.fillStyle = fg; x.fill(); }
}

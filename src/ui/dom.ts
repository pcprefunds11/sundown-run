type Child = Node | string | null | false | undefined;
/** Builds elements. Text always goes in as text, never as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Record<string, unknown>> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'style') e.style.cssText = String(v);
    else if (typeof v === 'boolean' && !k.startsWith('aria')) e.toggleAttribute(k, v);
    else if (v != null) e.setAttribute(k, String(v));
  }
  e.append(...kids.filter((k): k is Node | string => k != null && k !== false)); return e;
}
export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
export const secs = (t: number) => t.toFixed(1);
/** 95.34 -> "1:35.3" */
export const clock = (t: number, digits = 1) => { const f = 10 ** digits, n = Math.round(t * f), m = Math.floor(n / f / 60), r = ((n - m * 60 * f) / f).toFixed(digits); return m ? `${m}:${r.padStart(3 + digits, '0')}` : r; };

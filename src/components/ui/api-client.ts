"use client";
/** Cliente HTTP para la API interna: maneja JSON, errores y sesión expirada. */
export async function llamarApi<T = unknown>(url: string, opciones: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const res = await fetch(url, {
    method: opciones.method ?? (opciones.body || opciones.form ? "POST" : "GET"),
    headers: opciones.form ? undefined : { "Content-Type": "application/json" },
    body: opciones.form ?? (opciones.body !== undefined ? JSON.stringify(opciones.body) : undefined),
    credentials: "same-origin",
  });
  if (res.status === 401) {
    window.location.href = "/login?expirada=1";
    throw new Error("Sesión expirada");
  }
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("application/json") ? await res.json() : null;
  if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
  return data as T;
}

/** Asigna "lineas.0.campo" como estructura anidada (segmentos numéricos = arreglos). */
function asignarRuta(o: Record<string, unknown>, ruta: string[], v: unknown) {
  let cur: Record<string, unknown> | unknown[] = o;
  ruta.forEach((seg, i) => {
    const ultimo = i === ruta.length - 1;
    const key = /^\d+$/.test(seg) ? Number(seg) : seg;
    const c = cur as Record<string | number, unknown>;
    if (ultimo) { c[key] = v; return; }
    if (c[key] === undefined) c[key] = /^\d+$/.test(ruta[i + 1]) ? [] : {};
    cur = c[key] as Record<string, unknown>;
  });
}

/** Convierte un formulario a objeto: campos repetidos o terminados en [] se vuelven arreglos. */
export function formAObjeto(form: HTMLFormElement): Record<string, unknown> {
  const fd = new FormData(form);
  const o: Record<string, unknown> = {};
  for (const [k0, v] of fd.entries()) {
    if (v instanceof File) continue;
    const esArr = k0.endsWith("[]");
    const k = esArr ? k0.slice(0, -2) : k0;
    if (!esArr && k.includes(".")) { asignarRuta(o, k.split("."), v); continue; }
    if (esArr) o[k] = [...((o[k] as unknown[]) ?? []), v];
    else if (k in o) o[k] = Array.isArray(o[k]) ? [...(o[k] as unknown[]), v] : [o[k], v];
    else o[k] = v;
  }
  form.querySelectorAll<HTMLInputElement>('input[type="checkbox"][name]').forEach((cb) => {
    if (!cb.name.endsWith("[]") && !(cb.name in o)) o[cb.name] = false;
    if (cb.name.endsWith("[]") && !(cb.name.slice(0, -2) in o)) o[cb.name.slice(0, -2)] = [];
  });
  return o;
}

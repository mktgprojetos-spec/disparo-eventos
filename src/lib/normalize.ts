/** Remove acentos, pontuação e caixa: "Empresa:" → "empresa", "Obs." → "obs". */
export function normKey(s: unknown): string {
  return String(s ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function limpar(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).replace(/\s+/g, " ").trim();
}

export function normEmail(v: unknown): string {
  const e = limpar(v).toLowerCase().replace(/^mailto:/, "").replace(/\s/g, "");
  return e;
}
export function emailValido(e: string) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
}

/**
 * Normaliza telefone brasileiro para 55 + DDD + número.
 * Aceita "(11) 98212-1014", "+55 11 98212-1014", "11982121014", "5511982121014", "982121014" (sem DDD → inválido).
 * Retorna { tel, valido }.
 */
export function normTelefone(v: unknown): { tel: string; valido: boolean } {
  let d = limpar(v).replace(/\D/g, "");
  if (!d) return { tel: "", valido: false };
  d = d.replace(/^0+/, ""); // 011 98... → 11 98...
  if (d.length === 13 || d.length === 12) {
    if (!d.startsWith("55")) return { tel: d, valido: false };
  } else if (d.length === 11 || d.length === 10) {
    d = "55" + d;
  } else {
    return { tel: d, valido: false };
  }
  const ddd = Number(d.slice(2, 4));
  const num = d.slice(4);
  // celular: 9 dígitos começando com 9; fixo: 8 dígitos começando com 2-5
  const ok = ddd >= 11 && ddd <= 99 && ((num.length === 9 && num[0] === "9") || (num.length === 8 && /[2-5]/.test(num[0])));
  return { tel: d, valido: ok };
}

export function formatarTelefone(t: string | null | undefined) {
  if (!t) return "";
  const m = t.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : t;
}

export function chaveNomeEmpresa(nome: unknown, empresa: unknown) {
  const n = normKey(nome), e = normKey(empresa);
  return n && e ? `${n}|${e}` : "";
}

export function fmtData(iso: string | null | undefined, comHora = false) {
  if (!iso) return "";
  // data sem hora ("2026-09-04") é dia local, não meia-noite UTC — evita mostrar um dia antes
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`) : new Date(iso);
  if (isNaN(d.getTime())) return "";
  return comHora
    ? d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("pt-BR");
}

export function pct(n: number, d: number) {
  if (!d) return "—";
  return `${Math.round((n / d) * 1000) / 10}%`.replace(".", ",");
}

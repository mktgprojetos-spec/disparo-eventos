import type { Contato, Regra } from "./types";
import { normKey } from "./normalize";

export const CAMPOS_FILTRO: { campo: string; rotulo: string }[] = [
  { campo: "nome", rotulo: "Nome" },
  { campo: "empresa", rotulo: "Empresa" },
  { campo: "cargo", rotulo: "Cargo" },
  { campo: "email", rotulo: "E-mail" },
  { campo: "telefone", rotulo: "Telefone" },
  { campo: "origem", rotulo: "Origem (eventos anteriores)" },
  { campo: "eventos", rotulo: "Origens / eventos" },
  { campo: "qtd_eventos", rotulo: "Nº de eventos (recorrência)" },
  { campo: "funcionarios", rotulo: "Funcionários" },
  { campo: "faturamento", rotulo: "Faturamento" },
  { campo: "equipe_vendas", rotulo: "Equipe de vendas" },
  { campo: "como_soube", rotulo: "Como soube" },
  { campo: "linkedin", rotulo: "LinkedIn" },
  { campo: "observacoes", rotulo: "Observações" },
];

export const OPERADORES = [
  { op: "contem", rotulo: "contém" },
  { op: "igual", rotulo: "é igual a" },
  { op: "diferente", rotulo: "é diferente de" },
  { op: "lista", rotulo: "está na lista (separe por ;)" },
  { op: "vazio", rotulo: "está vazio" },
  { op: "preenchido", rotulo: "está preenchido" },
  { op: "maior_igual", rotulo: "é maior ou igual a (número)" },
] as const;

export function valorCampo(c: Contato, campo: string, eventosDoContato?: Map<string, string>) {
  if (campo === "eventos") return eventosDoContato?.get(c.id) ?? "";
  if (campo === "qtd_eventos") return String((eventosDoContato?.get(c.id) ?? "").split(" / ").filter(Boolean).length);
  if (campo.startsWith("extra:")) return c.extras?.[campo.slice(6)] ?? "";
  return (c as any)[campo] ?? "";
}

export function aplicarRegras(cs: Contato[], regras: Regra[], eventosDoContato?: Map<string, string>) {
  const validas = regras.filter((r) => r.campo && r.op);
  if (!validas.length) return cs;
  return cs.filter((c) =>
    validas.every((r) => {
      const v = normKey(valorCampo(c, r.campo, eventosDoContato));
      const alvo = normKey(r.valor ?? "");
      switch (r.op) {
        case "vazio": return !v;
        case "preenchido": return !!v;
        case "igual": return v === alvo;
        case "diferente": return v !== alvo;
        case "contem": return v.includes(alvo);
        case "maior_igual": return Number(v || 0) >= Number(alvo || 0);
        case "lista": return String(r.valor ?? "").split(/[;\n]/).map(normKey).filter(Boolean).some((x) => v === x || v.includes(x));
      }
    }),
  );
}

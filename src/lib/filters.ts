import type { Contato, Regra } from "./types";
import { normKey } from "./normalize";

export const CAMPOS_FILTRO: { campo: string; rotulo: string }[] = [
  { campo: "nome", rotulo: "Nome" },
  { campo: "empresa", rotulo: "Empresa" },
  { campo: "cargo", rotulo: "Cargo" },
  { campo: "email", rotulo: "E-mail" },
  { campo: "telefone", rotulo: "Telefone" },
  { campo: "origem", rotulo: "Origem (eventos anteriores)" },
  { campo: "eventos", rotulo: "Participou de (eventos no app)" },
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
] as const;

export function valorCampo(c: Contato, campo: string, eventosDoContato?: Map<string, string>) {
  if (campo === "eventos") return eventosDoContato?.get(c.id) ?? "";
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
        case "lista": return String(r.valor ?? "").split(/[;\n]/).map(normKey).filter(Boolean).some((x) => v === x || v.includes(x));
      }
    }),
  );
}

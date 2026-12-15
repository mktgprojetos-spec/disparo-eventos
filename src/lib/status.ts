import type { Participacao, Status } from "./types";

export const STATUS: Status[] = [
  "Pendente", "Enviada", "Não recebida", "Clicou", "Respondeu", "Inscrito",
  "Aprovado", "Lista de espera", "Cancelou", "Opt-out", "Compareceu", "Faltou",
];

/** Nome mostrado na tela (o valor gravado continua "Opt-out"). */
export const rotuloStatus = (s: string) => (s === "Opt-out" ? "Não enviar" : s);

export const STATUS_COR: Record<Status, string> = {
  Pendente: "bg-slate-100 text-slate-600",
  Enviada: "bg-sky-100 text-sky-700",
  "Não recebida": "bg-orange-100 text-orange-700",
  Clicou: "bg-indigo-100 text-indigo-700",
  Respondeu: "bg-violet-100 text-violet-700",
  Inscrito: "bg-blue-100 text-blue-700",
  Aprovado: "bg-emerald-100 text-emerald-700",
  "Lista de espera": "bg-amber-100 text-amber-700",
  Cancelou: "bg-rose-100 text-rose-700",
  "Opt-out": "bg-zinc-800 text-white",
  Compareceu: "bg-green-600 text-white",
  Faltou: "bg-red-100 text-red-700",
};

/** "Peso" de cada status: importação nunca rebaixa um status (ex.: Aprovado não volta para Inscrito). */
export const STATUS_RANK: Record<Status, number> = {
  Pendente: 0, Enviada: 1, "Não recebida": 1, Clicou: 2, Respondeu: 3, Inscrito: 4,
  "Lista de espera": 5, Aprovado: 6, Cancelou: 6, Compareceu: 7, Faltou: 7, "Opt-out": 99,
};

export const ETAPAS = [
  { n: 1, nome: "Convite", campo: "enviada1_em" },
  { n: 2, nome: "Lembrete 1", campo: "enviada2_em" },
  { n: 3, nome: "Lembrete 2", campo: "enviada3_em" },
  { n: 4, nome: "Pós-evento", campo: "pos_enviada_em" },
] as const;

export function campoEnvio(etapa: number): keyof Participacao {
  return (ETAPAS.find((e) => e.n === etapa)?.campo ?? "enviada1_em") as keyof Participacao;
}

/** Status que tiram o contato dos lembretes 2 e 3. */
export const SAI_DOS_LEMBRETES: Status[] = [
  "Inscrito", "Aprovado", "Lista de espera", "Cancelou", "Opt-out", "Não recebida", "Compareceu", "Faltou",
];

/** Contato elegível para a fila de uma etapa? */
export function elegivel(p: Participacao, etapa: number): boolean {
  const c = p.contato;
  if (!c || c.opt_out || p.status === "Opt-out") return false;
  if (!c.telefone) return false;
  if (c.revisao) return false; // possível duplicado ou dado pendente: resolva em Revisão antes de enviar
  if (etapa === 1) return !p.enviada1_em;
  if (etapa === 2) return !!p.enviada1_em && !p.enviada2_em && !SAI_DOS_LEMBRETES.includes(p.status);
  if (etapa === 3) return !!p.enviada1_em && !p.enviada3_em && !SAI_DOS_LEMBRETES.includes(p.status);
  if (etapa === 4) return p.status === "Compareceu" && !p.pos_enviada_em;
  return false;
}

/** Mapeia valores de status vindos de planilhas/formulários (Luma, Sympla, Google Forms, etc.). */
export function mapearStatus(valor: unknown): Status | null {
  const v = String(valor ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  if (!v) return null;
  if (/^(inscrito|inscrita|interessad[oa]|registered|registrado|invited)$/.test(v)) return "Inscrito";
  if (/^(aprovad[oa]|approved|going|confirmad[oa]|confirmed|accepted)$/.test(v)) return "Aprovado";
  if (/^(pendente|pending|pending_approval|aguardando)$/.test(v)) return "Pendente";
  if (/(lista de espera|waitlist|wait list|waiting)/.test(v)) return "Lista de espera";
  if (/^(recusad[oa]|cancelad[oa]|cancelou|declined|rejected|not going|nao vai)$/.test(v)) return "Cancelou";
  if (/^(sim|s|yes|y|compareceu|presente|x|checked in|checked_in|1|true)$/.test(v)) return "Compareceu";
  if (/^(nao|n|no|faltou|ausente|0|false)$/.test(v)) return "Faltou";
  if (/^opt.?out|^sair$|^nao enviar|^pediu para sair|^bloquead/.test(v)) return "Opt-out";
  const direto = (["Enviada", "Não recebida", "Clicou", "Respondeu"] as Status[]).find(
    (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase() === v,
  );
  return direto ?? null;
}

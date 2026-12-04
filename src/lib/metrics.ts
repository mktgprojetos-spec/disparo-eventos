import type { Participacao, Resposta } from "./types";
import { normKey } from "./normalize";

export interface Metricas {
  lista: number;
  enviadas: [number, number, number];
  enviadasPos: number;
  naoRecebidas: number;
  clicaram: number;
  responderam: number;
  inscritos: number;
  aprovados: number;
  listaEspera: number;
  cancelaram: number;
  semResposta: number;
  optouts: number;
  compareceram: number;
  faltaram: number;
  naoListados: number;
  taxas: {
    entrega: number | null; clique: number | null; resposta: number | null; inscricao: number | null;
    aprovacao: number | null; comparecimento: number | null; cancelamento: number | null;
  };
}

const r = (n: number, d: number) => (d ? n / d : null);

export function calcularMetricas(ps: Participacao[]): Metricas {
  const c = (f: (p: Participacao) => boolean) => ps.filter(f).length;
  const env1 = c((p) => !!p.enviada1_em);
  const naoRec = c((p) => p.status === "Não recebida");
  const clic = c((p) => !!p.clicou_em);
  const resp = c((p) => !!p.respondeu_em || p.status === "Respondeu");
  const insc = c((p) => !!p.inscrito_em || ["Inscrito", "Aprovado", "Lista de espera"].includes(p.status));
  const aprov = c((p) => !!p.aprovado_em || p.status === "Aprovado");
  const canc = c((p) => p.status === "Cancelou");
  const opt = c((p) => p.status === "Opt-out" || !!p.contato?.opt_out);
  const comp = c((p) => p.status === "Compareceu");
  const falt = c((p) => p.status === "Faltou");
  const semResp = c(
    (p) => !!p.enviada1_em && !p.clicou_em && !p.respondeu_em && !p.inscrito_em &&
      ["Enviada"].includes(p.status),
  );
  return {
    lista: ps.length,
    enviadas: [env1, c((p) => !!p.enviada2_em), c((p) => !!p.enviada3_em)],
    enviadasPos: c((p) => !!p.pos_enviada_em),
    naoRecebidas: naoRec,
    clicaram: clic,
    responderam: resp,
    inscritos: insc,
    aprovados: aprov,
    listaEspera: c((p) => p.status === "Lista de espera"),
    cancelaram: canc,
    semResposta: semResp,
    optouts: opt,
    compareceram: comp,
    faltaram: falt,
    naoListados: c((p) => p.nao_listado),
    taxas: {
      entrega: r(env1 - naoRec, env1),
      clique: r(clic, env1),
      resposta: r(resp, env1),
      inscricao: r(insc, env1 || ps.length),
      aprovacao: r(aprov, insc),
      comparecimento: r(comp, aprov),
      cancelamento: r(canc, insc),
    },
  };
}

export function fmtTaxa(t: number | null) {
  if (t === null || !isFinite(t)) return "—";
  return `${(Math.round(t * 1000) / 10).toLocaleString("pt-BR")}%`;
}

export function inscricoesPorDia(ps: Participacao[]) {
  const mapa = new Map<string, number>();
  for (const p of ps) {
    if (!p.inscrito_em) continue;
    const d = p.inscrito_em.slice(0, 10);
    mapa.set(d, (mapa.get(d) ?? 0) + 1);
  }
  const dias = [...mapa.keys()].sort();
  let acum = 0;
  return dias.map((d) => {
    acum += mapa.get(d)!;
    return { dia: d.split("-").reverse().slice(0, 2).join("/"), inscricoes: mapa.get(d)!, acumulado: acum };
  });
}

export interface MetricasPesquisa {
  respondentes: number;
  taxaSobreEnviadas: number | null;
  taxaSobrePresentes: number | null;
  notaMedia: number | null;
  nps: number | null;
  promotores: number; neutros: number; detratores: number;
  distribuicao: { nota: number; qtd: number }[];
  prioridades: { item: string; qtd: number }[];
  comentarios: { nome: string; texto: string }[];
  interessados: Resposta[];
}

export function calcularPesquisa(rs: Resposta[], enviadasPos: number, presentes: number): MetricasPesquisa {
  const notas = rs.map((r) => r.nota).filter((n): n is number => n !== null && n !== undefined);
  const prom = notas.filter((n) => n >= 9).length;
  const det = notas.filter((n) => n <= 6).length;
  const neu = notas.length - prom - det;
  const dist = Array.from({ length: 11 }, (_, i) => ({ nota: i, qtd: notas.filter((n) => n === i).length }));

  const cont = new Map<string, { item: string; qtd: number }>();
  for (const r of rs) {
    for (const parte of String(r.prioridades ?? "").split(/[,;\n/]| e /)) {
      const t = parte.trim();
      if (t.length < 3) continue;
      const k = normKey(t);
      const atual = cont.get(k) ?? { item: t.charAt(0).toUpperCase() + t.slice(1), qtd: 0 };
      atual.qtd++;
      cont.set(k, atual);
    }
  }
  return {
    respondentes: rs.length,
    taxaSobreEnviadas: enviadasPos ? rs.length / enviadasPos : null,
    taxaSobrePresentes: presentes ? rs.length / presentes : null,
    notaMedia: notas.length ? notas.reduce((a, b) => a + b, 0) / notas.length : null,
    nps: notas.length ? Math.round(((prom - det) / notas.length) * 100) : null,
    promotores: prom, neutros: neu, detratores: det,
    distribuicao: dist,
    prioridades: [...cont.values()].sort((a, b) => b.qtd - a.qtd).slice(0, 12),
    comentarios: rs.filter((r) => r.aprendizado?.trim()).map((r) => ({ nome: r.nome ?? "", texto: r.aprendizado!.trim() })),
    interessados: rs.filter((r) => r.interessado),
  };
}

import { supabase } from "@/integrations/supabase/client";
import type { ContatoOrigem, Origem, Participacao } from "./types";
import { buscarTodos } from "./db";
import { normKey } from "./normalize";

/** Divide "Evolution 1 / Evolution 2; Imersão" em nomes de origem. */
export function dividirOrigens(texto: unknown): string[] {
  // "/" entre dígitos faz parte de datas (ex.: "Crescimento Exponencial 08/10") e não separa origens
  return String(texto ?? "").split(/(?<!\d)\s*\/\s*|\s*\/\s*(?!\d)|\s*[;|]\s*/).map((s) => s.trim()).filter(Boolean);
}

/** Lista sem repetidos (compara sem acento/caixa/pontuação). */
export function unicas(nomes: string[]): string[] {
  const vistos = new Set<string>();
  return nomes.filter((n) => { const k = normKey(n); if (!k || vistos.has(k)) return false; vistos.add(k); return true; });
}

export async function carregarOrigens() {
  const [origens, vinculos] = await Promise.all([
    buscarTodos<Origem>("origens", "*", (q) => q.order("data", { ascending: true, nullsFirst: false })),
    buscarTodos<ContatoOrigem>("contato_origens", "*"),
  ]);
  return { origens, vinculos };
}

export interface IndiceOrigens {
  origens: Origem[];
  porId: Map<string, Origem>;
  porChave: Map<string, Origem>;
  /** contato_id → (chave → nome) */
  doContato: Map<string, Map<string, string>>;
}

export function indexarOrigens(origens: Origem[], vinculos: ContatoOrigem[]): IndiceOrigens {
  const porId = new Map(origens.map((o) => [o.id, o]));
  const porChave = new Map(origens.map((o) => [o.chave || normKey(o.nome), o]));
  const doContato = new Map<string, Map<string, string>>();
  for (const v of vinculos) {
    const o = porId.get(v.origem_id);
    if (!o) continue;
    const m = doContato.get(v.contato_id) ?? new Map<string, string>();
    m.set(o.chave || normKey(o.nome), o.nome);
    doContato.set(v.contato_id, m);
  }
  return { origens, porId, porChave, doContato };
}

/** Garante que as origens existam (cria as que faltam) e devolve chave → Origem. */
export async function garantirOrigens(itens: { nome: string; data?: string | null; evento_id?: string | null }[]) {
  const unicos = new Map<string, { nome: string; data?: string | null; evento_id?: string | null }>();
  for (const i of itens) { const k = normKey(i.nome); if (k && !unicos.has(k)) unicos.set(k, i); }
  if (!unicos.size) return new Map<string, Origem>();
  const linhas = [...unicos.values()].map((i) => ({ nome: i.nome.trim(), data: i.data || null, evento_id: i.evento_id || null }));
  const { error } = await supabase.from("origens").upsert(linhas, { onConflict: "chave", ignoreDuplicates: true });
  if (error) throw error;
  const todas = await buscarTodos<Origem>("origens", "*");
  const mapa = new Map<string, Origem>();
  for (const o of todas) { const k = o.chave || normKey(o.nome); if (unicos.has(k)) mapa.set(k, o); }
  // completa data/evento em origens antigas que ainda não tinham
  for (const [k, i] of unicos) {
    const o = mapa.get(k);
    if (o && ((!o.data && i.data) || (!o.evento_id && i.evento_id))) {
      const patch: Partial<Origem> = {};
      if (!o.data && i.data) patch.data = i.data;
      if (!o.evento_id && i.evento_id) patch.evento_id = i.evento_id;
      await supabase.from("origens").update(patch).eq("id", o.id);
      Object.assign(o, patch);
    }
  }
  return mapa;
}

/** Data usada para ordenar origens no tempo (data informada; senão, quando foi criada). */
export const dataOrigem = (o: Origem) => (o.data ?? o.criado_em?.slice(0, 10) ?? "9999-12-31");

export interface LinhaOrigem {
  origem: Origem;
  total: number;
  novos: number;
  recorrentes: number;
  compareceram: number;
}

export interface MetricasOrigens {
  totalContatos: number;
  comOrigem: number;
  recorrentes: number;               // contatos com 2+ origens
  mediaOrigens: number;
  distribuicao: { faixa: string; qtd: number }[];
  porOrigem: LinhaOrigem[];
  primeira: Map<string, string>;     // contato_id → origem_id da primeira origem
  qtdPorContato: Map<string, number>;
}

export function calcularMetricasOrigens(origens: Origem[], vinculos: ContatoOrigem[], totalContatos: number, parts: Pick<Participacao, "contato_id" | "evento_id" | "status">[] = []): MetricasOrigens {
  const porId = new Map(origens.map((o) => [o.id, o]));
  const porContato = new Map<string, ContatoOrigem[]>();
  for (const v of vinculos) if (porId.has(v.origem_id)) porContato.set(v.contato_id, [...(porContato.get(v.contato_id) ?? []), v]);

  const primeira = new Map<string, string>();
  const qtdPorContato = new Map<string, number>();
  for (const [cid, vs] of porContato) {
    qtdPorContato.set(cid, vs.length);
    const ord = [...vs].sort((a, b) => {
      const da = dataOrigem(porId.get(a.origem_id)!), db = dataOrigem(porId.get(b.origem_id)!);
      return da === db ? a.criado_em.localeCompare(b.criado_em) : da.localeCompare(db);
    });
    primeira.set(cid, ord[0].origem_id);
  }

  const presentes = new Set(parts.filter((p) => p.status === "Compareceu").map((p) => `${p.evento_id}|${p.contato_id}`));
  const linhas = new Map<string, LinhaOrigem>(origens.map((o) => [o.id, { origem: o, total: 0, novos: 0, recorrentes: 0, compareceram: 0 }]));
  for (const v of vinculos) {
    const l = linhas.get(v.origem_id);
    if (!l) continue;
    l.total++;
    if (primeira.get(v.contato_id) === v.origem_id) l.novos++; else l.recorrentes++;
    if (l.origem.evento_id && presentes.has(`${l.origem.evento_id}|${v.contato_id}`)) l.compareceram++;
  }

  const qtds = [...qtdPorContato.values()];
  const faixa = (n: number) => qtds.filter((q) => (n === 4 ? q >= 4 : q === n)).length;
  return {
    totalContatos,
    comOrigem: qtds.length,
    recorrentes: qtds.filter((q) => q >= 2).length,
    mediaOrigens: qtds.length ? qtds.reduce((a, b) => a + b, 0) / qtds.length : 0,
    distribuicao: [
      { faixa: "Sem origem", qtd: Math.max(0, totalContatos - qtds.length) },
      { faixa: "1 evento", qtd: faixa(1) },
      { faixa: "2 eventos", qtd: faixa(2) },
      { faixa: "3 eventos", qtd: faixa(3) },
      { faixa: "4 ou mais", qtd: faixa(4) },
    ],
    porOrigem: [...linhas.values()].sort((a, b) => dataOrigem(a.origem).localeCompare(dataOrigem(b.origem))),
    primeira,
    qtdPorContato,
  };
}

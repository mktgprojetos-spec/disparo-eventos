import { supabase } from "@/integrations/supabase/client";
import type { Config, Contato, Etapa, Evento, Participacao, Resposta, Status } from "./types";

/** Busca todas as linhas (o Supabase limita a 1000 por chamada). */
export async function buscarTodos<T>(tabela: string, select = "*", filtro?: (q: any) => any): Promise<T[]> {
  const tam = 1000;
  let de = 0;
  const out: T[] = [];
  for (;;) {
    let q = supabase.from(tabela).select(select).range(de, de + tam - 1);
    if (filtro) q = filtro(q);
    const { data, error } = await q;
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < tam) break;
    de += tam;
  }
  return out;
}

export async function carregarEventos() {
  const { data, error } = await supabase.from("eventos").select("*").order("data_hora", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Evento[];
}

export async function carregarEvento(id: string) {
  const { data, error } = await supabase.from("eventos").select("*").eq("id", id).single();
  if (error) throw error;
  return data as Evento;
}

export async function carregarEtapas(eventoId: string): Promise<Etapa[]> {
  const { data, error } = await supabase.from("etapas").select("*").eq("evento_id", eventoId);
  if (error) throw error;
  const porN = new Map((data ?? []).map((e: Etapa) => [e.etapa, e]));
  return [1, 2, 3, 4].map((n) => porN.get(n) ?? { evento_id: eventoId, etapa: n, data_planejada: null, variacoes: [] });
}

export async function salvarEtapa(e: Etapa) {
  const { error } = await supabase.from("etapas").upsert(e);
  if (error) throw error;
}

export async function carregarParticipacoes(eventoId?: string): Promise<Participacao[]> {
  return buscarTodos<Participacao>("participacoes", "*, contato:contatos(*)", (q) =>
    eventoId ? q.eq("evento_id", eventoId).order("criado_em") : q.order("criado_em"),
  );
}

export async function carregarContatos(): Promise<Contato[]> {
  return buscarTodos<Contato>("contatos", "*", (q) => q.order("nome"));
}

export async function carregarRespostas(eventoId: string): Promise<Resposta[]> {
  return buscarTodos<Resposta>("respostas", "*", (q) => q.eq("evento_id", eventoId));
}

export async function carregarConfig(): Promise<Config> {
  const { data } = await supabase.from("config").select("*").eq("id", 1).maybeSingle();
  return (data as Config) ?? { limite_diario: 50, rodape: "Para não receber mais, responda SAIR", whatsapp_api_ativa: false };
}

export async function enviadosHoje(): Promise<number> {
  const ini = new Date(); ini.setHours(0, 0, 0, 0);
  const { count } = await supabase.from("envios").select("id", { count: "exact", head: true }).gte("enviado_em", ini.toISOString());
  return count ?? 0;
}

/** Atualiza status (individual ou em lote) gravando origem e observação no histórico. */
export async function atualizarStatus(ids: string[], status: Status, origem: "manual" | "lote" | "importação" | "envio", obs?: string) {
  if (!ids.length) return;
  for (let i = 0; i < ids.length; i += 200) {
    const parte = ids.slice(i, i + 200);
    const { error } = await supabase
      .from("participacoes")
      .update({ status, origem_alteracao: origem, obs_alteracao: obs || null })
      .in("id", parte);
    if (error) throw error;
  }
  if (status === "Opt-out") {
    const { data } = await supabase.from("participacoes").select("contato_id").in("id", ids);
    const cids = [...new Set((data ?? []).map((d: any) => d.contato_id))];
    if (cids.length) await supabase.from("contatos").update({ opt_out: true }).in("id", cids);
  }
}

export async function historicoDe(participacaoId: string) {
  const { data } = await supabase.from("historico").select("*").eq("participacao_id", participacaoId).order("em", { ascending: false });
  return data ?? [];
}

export async function carregarExternos(): Promise<import("./types").EventoExterno[]> {
  const { data, error } = await supabase.from("eventos_externos").select("*").order("inicio");
  if (error) throw error;
  return (data ?? []) as any;
}

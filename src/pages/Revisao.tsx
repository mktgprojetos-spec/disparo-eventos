import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Contato } from "@/lib/types";
import { carregarContatos } from "@/lib/db";
import { normTelefone, formatarTelefone } from "@/lib/normalize";
import { Botao, Cartao, Carregando, Selo, Vazio, msgErro, useToast } from "@/components/ui";

export default function Revisao() {
  const toast = useToast();
  const [cs, setCs] = useState<Contato[] | null>(null);
  const [tels, setTels] = useState<Record<string, string>>({});
  const [imps, setImps] = useState<any[]>([]);

  const carregar = async () => {
    const todos = await carregarContatos();
    setCs(todos);
    const { data } = await supabase.from("importacoes").select("id,criado_em,arquivo,tipo,resumo").eq("desfeita", false).order("criado_em", { ascending: false }).limit(10);
    setImps((data ?? []).filter((i: any) => i.resumo?.nao_encontrados?.length));
  };
  useEffect(() => { carregar().catch((e) => toast(msgErro(e), "erro")); }, []);

  const porId = useMemo(() => new Map((cs ?? []).map((c) => [c.id, c])), [cs]);
  const pend = (cs ?? []).filter((c) => c.revisao);

  const salvarTel = async (c: Contato) => {
    const t = normTelefone(tels[c.id]);
    if (!t.valido) return toast("Telefone ainda inválido. Use DDD + número.", "aviso");
    const { error } = await supabase.from("contatos").update({ telefone: t.tel, telefone_original: tels[c.id], revisao: null }).eq("id", c.id);
    if (error) return toast(msgErro(error), "erro");
    toast("Telefone corrigido"); carregar();
  };
  const resolver = async (c: Contato) => { await supabase.from("contatos").update({ revisao: null, revisao_ref: null }).eq("id", c.id); carregar(); };

  /** Mescla o duplicado no principal: completa campos vazios, move participações e apaga o duplicado. */
  const mesclar = async (dup: Contato, principal: Contato) => {
    if (!confirm(`Mesclar "${dup.nome}" em "${principal.nome}"? Campos vazios do principal serão completados.`)) return;
    try {
      const patch: any = {};
      for (const k of ["empresa", "cargo", "email", "telefone", "linkedin", "linkedin_empresa", "funcionarios", "faturamento", "equipe_vendas", "como_soube", "origem", "observacoes"] as const)
        if (!principal[k] && dup[k]) patch[k] = dup[k];
      patch.extras = { ...(dup.extras ?? {}), ...(principal.extras ?? {}) };
      if (dup.opt_out) patch.opt_out = true;
      await supabase.from("contatos").update(patch).eq("id", principal.id);
      const { data: ps } = await supabase.from("participacoes").select("id,evento_id").eq("contato_id", dup.id);
      const { data: jaTem } = await supabase.from("participacoes").select("evento_id").eq("contato_id", principal.id);
      const evs = new Set((jaTem ?? []).map((p: any) => p.evento_id));
      for (const p of ps ?? []) if (!evs.has(p.evento_id)) await supabase.from("participacoes").update({ contato_id: principal.id }).eq("id", p.id);
      await supabase.from("respostas").update({ contato_id: principal.id }).eq("contato_id", dup.id);
      await supabase.from("contatos").delete().eq("id", dup.id);
      toast("Contatos mesclados"); carregar();
    } catch (e) { toast(msgErro(e), "erro"); }
  };

  if (!cs) return <Carregando />;
  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-semibold">Revisão</h1><p className="text-sm text-slate-500">Contatos sem telefone, com telefone inválido ou possíveis duplicados. Eles não entram nas filas de WhatsApp até serem corrigidos.</p></div>
      {!pend.length ? <Vazio titulo="Nada para revisar 🎉" /> : (
        <Cartao titulo={`${pend.length} contato(s) para revisar`}>
          <ul className="divide-y divide-slate-100">
            {pend.map((c) => {
              const ref = c.revisao_ref ? porId.get(c.revisao_ref) : undefined;
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-[200px] flex-1">
                    <div className="font-medium">{c.nome} <Selo cor="bg-amber-100 text-amber-700">{c.revisao}</Selo></div>
                    <div className="text-xs text-slate-500">{[c.empresa, c.email, c.telefone_original].filter(Boolean).join(" · ")}</div>
                    {ref && <div className="mt-1 text-xs text-slate-600">Parece com: <b>{ref.nome}</b> · {ref.email} · {formatarTelefone(ref.telefone)}</div>}
                  </div>
                  {c.revisao?.match(/telefone/i) && (
                    <div className="flex gap-2">
                      <input className="input w-44 py-1.5" placeholder="(11) 99999-0000" value={tels[c.id] ?? ""} onChange={(e) => setTels({ ...tels, [c.id]: e.target.value })} />
                      <Botao tamanho="sm" onClick={() => salvarTel(c)}>Salvar</Botao>
                    </div>
                  )}
                  {ref && <Botao tamanho="sm" onClick={() => mesclar(c, ref)}>Mesclar</Botao>}
                  <Botao tamanho="sm" variante="fantasma" onClick={() => resolver(c)}>{ref ? "São pessoas diferentes" : "Marcar como resolvido"}</Botao>
                </li>
              );
            })}
          </ul>
        </Cartao>
      )}
      {imps.map((i) => (
        <Cartao key={i.id} titulo={`Não encontrados — ${i.arquivo} (${new Date(i.criado_em).toLocaleDateString("pt-BR")})`}>
          <p className="mb-2 text-xs text-slate-500">Linhas do arquivo que não cruzaram com ninguém da base/lista do evento. Corrija a planilha ou cadastre manualmente.</p>
          <ul className="list-inside list-disc text-sm">{i.resumo.nao_encontrados.map((n: string, k: number) => <li key={k}>{n}</li>)}</ul>
        </Cartao>
      ))}
    </div>
  );
}

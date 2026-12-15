import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Filter, Plus, Save, Trash2, Upload, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Contato, Regra } from "@/lib/types";
import { buscarTodos, carregarContatos } from "@/lib/db";
import { CAMPOS_FILTRO, OPERADORES, aplicarRegras } from "@/lib/filters";
import { normKey } from "@/lib/normalize";
import { carregarOrigens } from "@/lib/origens";
import { Botao, Cartao, Carregando, msgErro, useToast } from "@/components/ui";
import Participantes from "./Participantes";
import type { Ctx } from "../EventoPainel";

export default function Lista({ ctx }: { ctx: Ctx }) {
  const toast = useToast();
  const { evento, parts } = ctx;
  const [contatos, setContatos] = useState<Contato[] | null>(null);
  const [eventosDe, setEventosDe] = useState<Map<string, string>>(new Map());
  const [regras, setRegras] = useState<Regra[]>(evento.filtro_lista ?? [{ campo: "origem", op: "contem", valor: "" }]);
  const [salvos, setSalvos] = useState<{ id: string; nome: string; regras: Regra[] }[]>([]);
  const [adicionando, setAdicionando] = useState(false);
  const [busca, setBusca] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [cs, ps, evs, fs, og] = await Promise.all([
          carregarContatos(),
          buscarTodos<{ contato_id: string; evento_id: string }>("participacoes", "contato_id,evento_id"),
          supabase.from("eventos").select("id,nome"),
          supabase.from("filtros").select("*").order("nome"),
          carregarOrigens(),
        ]);
        const nomes = new Map((evs.data ?? []).map((e: any) => [e.id, e.nome]));
        const conj = new Map<string, Map<string, string>>();
        const add = (cid: string, nome?: string) => { if (!nome) return; const mm = conj.get(cid) ?? new Map(); mm.set(normKey(nome), nome); conj.set(cid, mm); };
        for (const p of ps) add(p.contato_id, nomes.get(p.evento_id));
        const oNome = new Map(og.origens.map((o) => [o.id, o.nome]));
        for (const v of og.vinculos) add(v.contato_id, oNome.get(v.origem_id));
        const m = new Map<string, string>([...conj].map(([k, mm]) => [k, [...mm.values()].join(" / ")]));
        setContatos(cs); setEventosDe(m); setSalvos((fs.data ?? []) as any);
      } catch (e) { toast(msgErro(e), "erro"); setContatos([]); }
    })();
  }, []);

  const extras = useMemo(() => [...new Set((contatos ?? []).flatMap((c) => Object.keys(c.extras ?? {})))].sort(), [contatos]);
  const jaNaLista = useMemo(() => new Set(parts.map((p) => p.contato_id)), [parts]);
  const resultado = useMemo(() => aplicarRegras(contatos ?? [], regras, eventosDe), [contatos, regras, eventosDe]);
  const prev = useMemo(() => {
    const novos = resultado.filter((c) => !jaNaLista.has(c.id));
    return {
      total: resultado.length,
      ja: resultado.length - novos.length,
      opt: novos.filter((c) => c.opt_out).length,
      semTel: novos.filter((c) => !c.opt_out && !c.telefone).length,
      adicionar: novos.filter((c) => !c.opt_out),
    };
  }, [resultado, jaNaLista]);

  const setRegra = (i: number, r: Partial<Regra>) => setRegras((rs) => rs.map((x, j) => (j === i ? { ...x, ...r } : x)));

  const adicionar = async (cs: Contato[]) => {
    if (!cs.length) return;
    setAdicionando(true);
    try {
      for (let i = 0; i < cs.length; i += 300) {
        const { error } = await supabase.from("participacoes").insert(
          cs.slice(i, i + 300).map((c) => ({ evento_id: evento.id, contato_id: c.id, origem_alteracao: "lista" })),
        );
        if (error) throw error;
      }
      await supabase.from("eventos").update({ filtro_lista: regras }).eq("id", evento.id);
      toast(`${cs.length} contato(s) adicionados à lista`);
      await ctx.recarregar();
    } catch (e) { toast(msgErro(e), "erro"); }
    setAdicionando(false);
  };

  const salvarFiltro = async () => {
    const nome = prompt("Nome do filtro (ex.: Evolution 2 — sócios)");
    if (!nome) return;
    const { data, error } = await supabase.from("filtros").insert({ nome, regras }).select().single();
    if (error) return toast(msgErro(error), "erro");
    setSalvos((s) => [...s, data as any]); toast("Filtro salvo");
  };

  const encontrados = useMemo(() => {
    const b = normKey(busca);
    if (b.length < 2 || !contatos) return [];
    return contatos.filter((c) => !jaNaLista.has(c.id) && normKey(`${c.nome} ${c.empresa} ${c.email}`).includes(b)).slice(0, 6);
  }, [busca, contatos, jaNaLista]);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Cartao className="lg:col-span-2" titulo={<span className="flex items-center gap-2"><Filter className="h-4 w-4 text-brand-600" />Montar lista pela base geral</span>}
          acoes={<>
            {salvos.length > 0 && (
              <select className="input w-auto py-1.5" defaultValue="" onChange={(e) => { const f = salvos.find((x) => x.id === e.target.value); if (f) setRegras(f.regras); }}>
                <option value="" disabled>Filtros salvos…</option>
                {salvos.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
              </select>
            )}
            <Botao tamanho="sm" variante="secundario" onClick={salvarFiltro}><Save className="h-3.5 w-3.5" />Salvar filtro</Botao>
          </>}>
          {!contatos ? <Carregando /> : (<>
            <div className="space-y-2">
              {regras.map((r, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <span className="w-6 text-xs text-slate-400">{i === 0 ? "Se" : "e"}</span>
                  <select className="input w-auto flex-1" value={r.campo} onChange={(e) => setRegra(i, { campo: e.target.value })}>
                    {CAMPOS_FILTRO.map((c) => <option key={c.campo} value={c.campo}>{c.rotulo}</option>)}
                    {extras.map((k) => <option key={k} value={`extra:${k}`}>Extra: {k}</option>)}
                  </select>
                  <select className="input w-auto" value={r.op} onChange={(e) => setRegra(i, { op: e.target.value as Regra["op"] })}>
                    {OPERADORES.map((o) => <option key={o.op} value={o.op}>{o.rotulo}</option>)}
                  </select>
                  {!["vazio", "preenchido"].includes(r.op) && (
                    <input className="input min-w-[160px] flex-1" value={r.valor ?? ""} placeholder={r.op === "lista" ? "valor1; valor2" : "valor"} onChange={(e) => setRegra(i, { valor: e.target.value })} />
                  )}
                  <button className="rounded p-1.5 text-slate-400 hover:bg-slate-100" onClick={() => setRegras((rs) => rs.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
              <Botao tamanho="sm" variante="fantasma" onClick={() => setRegras((rs) => [...rs, { campo: "empresa", op: "contem", valor: "" }])}><Plus className="h-3.5 w-3.5" />Adicionar condição</Botao>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3">
              <div className="text-sm">
                <b>{prev.total}</b> na base atendem ao filtro · {prev.ja} já na lista ·{" "}
                <span className="text-zinc-700">{prev.opt} marcados como "Não enviar" (bloqueados)</span> ·{" "}
                <span className="text-rose-600">{prev.semTel} sem telefone</span>
              </div>
              <Botao onClick={() => adicionar(prev.adicionar)} disabled={!prev.adicionar.length} carregando={adicionando}>
                <UserPlus className="h-4 w-4" />Adicionar {prev.adicionar.length} à lista
              </Botao>
            </div>
          </>)}
        </Cartao>

        <Cartao titulo="Adicionar manualmente">
          <input className="input" placeholder="Buscar contato na base…" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <ul className="mt-2 divide-y divide-slate-100">
            {encontrados.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <div className="min-w-0"><div className="truncate font-medium">{c.nome}</div><div className="truncate text-xs text-slate-500">{c.empresa}</div></div>
                {c.opt_out ? <span className="text-xs text-zinc-500">não enviar</span> :
                  <Botao tamanho="sm" variante="secundario" onClick={() => { adicionar([c]); setBusca(""); }}>Adicionar</Botao>}
              </li>
            ))}
          </ul>
          <div className="mt-4 border-t pt-4 text-sm text-slate-500">
            Tem uma planilha só deste evento?
            <Link to={`/importar?evento=${evento.id}`} className="mt-2 block"><Botao variante="secundario" className="w-full"><Upload className="h-4 w-4" />Importar para este evento</Botao></Link>
          </div>
        </Cartao>
      </div>
      <Participantes ctx={ctx} />
    </div>
  );
}

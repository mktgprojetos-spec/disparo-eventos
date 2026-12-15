import { useMemo, useState, type ReactNode } from "react";
import { History, Search, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Participacao, Status } from "@/lib/types";
import { STATUS, STATUS_COR, rotuloStatus } from "@/lib/status";
import { atualizarStatus, historicoDe } from "@/lib/db";
import { fmtData, formatarTelefone, normKey } from "@/lib/normalize";
import { Botao, Cartao, Modal, msgErro, useToast } from "@/components/ui";
import type { Ctx } from "../EventoPainel";
import { linkCurto } from "@/lib/messages";

const GRUPO_INSCRICOES: Status[] = ["Clicou", "Respondeu", "Inscrito", "Aprovado", "Lista de espera", "Cancelou"];

export default function Participantes({ ctx, filtroInicial = "todos", acoes }: { ctx: Ctx; filtroInicial?: "todos" | "inscricoes"; acoes?: ReactNode }) {
  const toast = useToast();
  const { parts, setParts } = ctx;
  const [filtro, setFiltro] = useState<Status[]>(filtroInicial === "inscricoes" ? GRUPO_INSCRICOES : []);
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [loteStatus, setLoteStatus] = useState<Status | "">("");
  const [loteObs, setLoteObs] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [hist, setHist] = useState<{ p: Participacao; itens: any[] } | null>(null);

  const contagem = useMemo(() => {
    const c = new Map<Status, number>();
    for (const p of parts) c.set(p.status, (c.get(p.status) ?? 0) + 1);
    return c;
  }, [parts]);

  const visiveis = useMemo(() => {
    const b = normKey(busca);
    return parts
      .filter((p) => !filtro.length || filtro.includes(p.status))
      .filter((p) => !b || normKey(`${p.contato?.nome} ${p.contato?.empresa} ${p.contato?.email} ${p.contato?.telefone}`).includes(b))
      .sort((a, b) => (a.contato?.nome ?? "").localeCompare(b.contato?.nome ?? "", "pt-BR"));
  }, [parts, filtro, busca]);

  const aplicarLocal = (ids: string[], status: Status) =>
    setParts((ps) => ps.map((p) => (ids.includes(p.id) ? { ...p, status, contato: status === "Opt-out" && p.contato ? { ...p.contato, opt_out: true } : p.contato } : p)));

  const mudar = async (ids: string[], status: Status, origem: "manual" | "lote", obs?: string) => {
    if (status === "Opt-out" && !confirm(`Marcar ${ids.length} contato(s) como "Não enviar"? Eles deixam de receber mensagens em TODOS os eventos.`)) return;
    setSalvando(true);
    try {
      await atualizarStatus(ids, status, origem, obs);
      aplicarLocal(ids, status);
      toast(`${ids.length} contato(s) → ${status}`);
      setSel(new Set()); setLoteObs("");
      ctx.recarregar();
    } catch (e) { toast(msgErro(e), "erro"); }
    setSalvando(false);
  };

  const remover = async () => {
    const ids = [...sel].filter((id) => { const p = parts.find((x) => x.id === id); return p && !p.enviada1_em && p.status === "Pendente"; });
    if (!ids.length) return toast("Só é possível remover contatos Pendentes que ainda não receberam mensagem", "aviso");
    if (!confirm(`Remover ${ids.length} contato(s) da lista deste evento? (Eles continuam na base geral.)`)) return;
    const { error } = await supabase.from("participacoes").delete().in("id", ids);
    if (error) return toast(msgErro(error), "erro");
    setParts((ps) => ps.filter((p) => !ids.includes(p.id))); setSel(new Set());
  };

  const abrirHist = async (p: Participacao) => setHist({ p, itens: await historicoDe(p.id) });
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const todos = visiveis.length > 0 && visiveis.every((p) => sel.has(p.id));

  return (
    <Cartao titulo={`Contatos do evento (${visiveis.length})`} acoes={acoes}>
      <div className="mb-3 flex flex-wrap gap-1.5">
        <button onClick={() => setFiltro([])} className={`rounded-full px-2.5 py-1 text-xs font-medium ${!filtro.length ? "bg-brand-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>Todos {parts.length}</button>
        {STATUS.filter((s) => contagem.get(s)).map((s) => {
          const ativo = filtro.includes(s);
          return (
            <button key={s} onClick={() => setFiltro((f) => (ativo ? f.filter((x) => x !== s) : [...f, s]))}
              className={`rounded-full px-2.5 py-1 text-xs font-medium ${ativo ? "bg-brand-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>{s} {contagem.get(s)}</button>
          );
        })}
      </div>
      <div className="relative mb-3">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input className="input pl-9" placeholder="Buscar por nome, empresa, e-mail ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>

      {sel.size > 0 && (
        <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-brand-200 bg-brand-50 p-2">
          <span className="text-sm font-medium text-brand-800">{sel.size} selecionado(s)</span>
          <select className="input w-auto py-1.5" value={loteStatus} onChange={(e) => setLoteStatus(e.target.value as Status)}>
            <option value="">Mudar status para…</option>
            {STATUS.map((s) => <option key={s} value={s}>{rotuloStatus(s)}</option>)}
          </select>
          <input className="input w-48 py-1.5" placeholder="Observação (opcional)" value={loteObs} onChange={(e) => setLoteObs(e.target.value)} />
          <Botao tamanho="sm" disabled={!loteStatus} carregando={salvando} onClick={() => loteStatus && mudar([...sel], loteStatus, "lote", loteObs)}>Aplicar</Botao>
          <Botao tamanho="sm" variante="fantasma" onClick={remover}><Trash2 className="h-3.5 w-3.5" />Remover da lista</Botao>
          <Botao tamanho="sm" variante="fantasma" onClick={() => setSel(new Set())}>Limpar</Botao>
        </div>
      )}

      <div className="-mx-4 overflow-x-auto">
        <table className="w-full min-w-[760px]">
          <thead className="border-y border-slate-100 bg-slate-50">
            <tr>
              <th className="th w-8"><input type="checkbox" checked={todos} onChange={() => setSel(todos ? new Set() : new Set(visiveis.map((p) => p.id)))} /></th>
              <th className="th">Contato</th><th className="th">WhatsApp</th><th className="th">Status</th>
              <th className="th text-center">Conv.</th><th className="th text-center">L1</th><th className="th text-center">L2</th>
              <th className="th">Clique</th><th className="th"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visiveis.map((p) => (
              <tr key={p.id} className={sel.has(p.id) ? "bg-brand-50/50" : "hover:bg-slate-50"}>
                <td className="td"><input type="checkbox" checked={sel.has(p.id)} onChange={() => toggle(p.id)} /></td>
                <td className="td">
                  <div className="font-medium">{p.contato?.nome}{p.nao_listado && <span className="ml-1 text-[10px] text-amber-600">(não listado)</span>}</div>
                  <div className="text-xs text-slate-500">{[p.contato?.empresa, p.contato?.cargo].filter(Boolean).join(" · ")}</div>
                </td>
                <td className="td whitespace-nowrap text-xs">{formatarTelefone(p.contato?.telefone) || <span className="text-rose-500">sem telefone</span>}</td>
                <td className="td">
                  <select value={p.status} onChange={(e) => mudar([p.id], e.target.value as Status, "manual")} title="Clique para mudar o status"
                    className={`cursor-pointer rounded-full border-0 py-0.5 pl-2 pr-6 text-xs font-medium focus:ring-2 focus:ring-brand-200 ${STATUS_COR[p.status]}`}>
                    {STATUS.map((s) => <option key={s} value={s} className="bg-white text-slate-800">{rotuloStatus(s)}</option>)}
                  </select>
                </td>
                {[p.enviada1_em, p.enviada2_em, p.enviada3_em].map((d, i) => (
                  <td key={i} className="td text-center" title={d ? fmtData(d, true) : "não enviada"}>
                    <span className={`inline-block h-2.5 w-2.5 rounded-full ${d ? "bg-brand-600" : "bg-slate-200"}`} />
                  </td>
                ))}
                <td className="td whitespace-nowrap text-xs text-slate-500">{p.clicou_em ? `${fmtData(p.clicou_em, true)}${p.cliques > 1 ? ` (${p.cliques}x)` : ""}` : "—"}</td>
                <td className="td"><button className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-brand-700" title="Histórico" onClick={() => abrirHist(p)}><History className="h-4 w-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visiveis.length && <div className="p-6 text-center text-sm text-slate-500">Nenhum contato neste filtro.</div>}
      </div>

      <Modal aberto={!!hist} onFechar={() => setHist(null)} titulo={`Histórico — ${hist?.p.contato?.nome ?? ""}`}>
        <ul className="space-y-2">
          {hist?.itens.map((h) => (
            <li key={h.id} className="rounded-lg border border-slate-100 p-2 text-sm">
              <div className="flex items-center justify-between"><span>{h.de ? `${h.de} → ` : ""}<b>{h.para}</b></span><span className="text-xs text-slate-400">{fmtData(h.em, true)}</span></div>
              <div className="text-xs text-slate-500">{h.origem}{h.observacao ? ` · ${h.observacao}` : ""}</div>
            </li>
          ))}
          {hist && !hist.itens.length && <li className="text-sm text-slate-500">Sem alterações registradas.</li>}
        </ul>
        {hist && (
          <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-slate-500">
            <div>Convite: {fmtData(hist.p.enviada1_em, true) || "—"}</div>
            <div>Lembrete 1: {fmtData(hist.p.enviada2_em, true) || "—"}</div>
            <div>Lembrete 2: {fmtData(hist.p.enviada3_em, true) || "—"}</div>
            <div>Pós-evento: {fmtData(hist.p.pos_enviada_em, true) || "—"}</div>
            <div className="col-span-2">Link curto: <code>{linkCurto(hist.p.codigo)}</code></div>
          </div>
        )}
      </Modal>
    </Cartao>
  );
}

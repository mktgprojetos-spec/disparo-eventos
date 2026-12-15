import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Search, Upload, FileSpreadsheet, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Contato, Evento, Participacao } from "@/lib/types";
import { buscarTodos, carregarContatos, carregarEventos } from "@/lib/db";
import { baixarModelo, exportarBase } from "@/lib/exports";
import { fmtData, formatarTelefone, normKey, normTelefone, normEmail } from "@/lib/normalize";
import { Botao, Cartao, Carregando, Modal, Selo, StatusBadge, msgErro, useToast } from "@/components/ui";
import { carregarOrigens, indexarOrigens, type IndiceOrigens } from "@/lib/origens";

const CAMPOS_EDIT: [keyof Contato, string][] = [
  ["nome", "Nome"], ["empresa", "Empresa"], ["cargo", "Cargo"], ["email", "E-mail"], ["telefone", "WhatsApp"],
  ["linkedin", "LinkedIn"], ["linkedin_empresa", "LinkedIn Empresa"], ["funcionarios", "Funcionários"], ["faturamento", "Faturamento"],
  ["equipe_vendas", "Equipe de vendas"], ["como_soube", "Como soube"], ["observacoes", "Observações"],
];

export default function Contatos() {
  const toast = useToast();
  const [cs, setCs] = useState<Contato[] | null>(null);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<"todos" | "revisao" | "optout" | "semtel" | "rec1" | "rec2" | "rec3">("todos");
  const [io, setIo] = useState<IndiceOrigens | null>(null);
  const [pag, setPag] = useState(0);
  const [aberto, setAberto] = useState<Contato | null>(null);
  const [hist, setHist] = useState<Participacao[]>([]);
  const [exportando, setExportando] = useState(false);

  const carregar = () => {
    carregarContatos().then(setCs).catch((e) => toast(msgErro(e), "erro"));
    carregarOrigens().then(({ origens, vinculos }) => setIo(indexarOrigens(origens, vinculos))).catch(() => {});
  };
  const nOrig = (id: string) => io?.doContato.get(id)?.size ?? 0;
  useEffect(() => { carregar(); carregarEventos().then(setEventos); }, []);

  const vis = useMemo(() => {
    const b = normKey(busca);
    return (cs ?? []).filter((c) =>
      (filtro === "todos" || (filtro === "revisao" && c.revisao) || (filtro === "optout" && c.opt_out) || (filtro === "semtel" && !c.telefone)
        || (filtro === "rec1" && nOrig(c.id) === 1) || (filtro === "rec2" && nOrig(c.id) >= 2) || (filtro === "rec3" && nOrig(c.id) >= 3)) &&
      (!b || normKey(`${c.nome} ${c.empresa} ${c.email} ${c.telefone} ${c.cargo} ${c.origem}`).includes(b)));
  }, [cs, busca, filtro, io]);

  const abrir = async (c: Contato) => {
    setAberto({ ...c });
    const { data } = await supabase.from("participacoes").select("*").eq("contato_id", c.id);
    setHist((data ?? []) as Participacao[]);
  };

  const salvar = async () => {
    if (!aberto) return;
    const original = cs?.find((c) => c.id === aberto.id);
    if (original?.opt_out && !aberto.opt_out && !confirm("Voltar a enviar mensagens? Só faça isso se a pessoa pediu para voltar a receber.")) return;
    if (!original?.opt_out && aberto.opt_out && !confirm("Marcar como Não enviar mensagens? O contato fica bloqueado em todos os disparos e eventos.")) return;
    const t = normTelefone(aberto.telefone);
    const patch: any = { ...aberto, email: normEmail(aberto.email) || null, telefone: t.valido ? t.tel : null };
    if (aberto.telefone && !t.valido) { patch.telefone_original = aberto.telefone; patch.revisao = "Telefone inválido"; }
    else if (t.valido && original?.revisao?.match(/telefone/i)) patch.revisao = null;
    delete patch.criado_em; delete patch.atualizado_em;
    const { error } = await supabase.from("contatos").update(patch).eq("id", aberto.id);
    if (error) return toast(msgErro(error), "erro");
    toast("Contato salvo"); setAberto(null); carregar();
  };

  const excluir = async () => {
    if (!aberto) return;
    if (!confirm(`Excluir ${aberto.nome || "este contato"} da base? Saem também as participações e origens dele. Não dá para desfazer.`)) return;
    const { error } = await supabase.from("contatos").delete().eq("id", aberto.id);
    if (error) return toast(msgErro(error), "erro");
    toast("Contato excluído"); setAberto(null); carregar();
  };

  const exportar = async () => {
    setExportando(true);
    try {
      const [parts, resp] = await Promise.all([buscarTodos<Participacao>("participacoes"), buscarTodos<any>("respostas")]);
      const nomes = new Map(eventos.map((e) => [e.id, e.nome]));
      exportarBase((cs ?? []).map((c) => ({ ...c, origem: [...(io?.doContato.get(c.id)?.values() ?? [])].join(" / ") || c.origem })), parts, eventos, resp.map((r) => ({ ...r, evento: nomes.get(r.evento_id) })));
    } catch (e) { toast(msgErro(e), "erro"); }
    setExportando(false);
  };

  const POR = 100;
  const nomeEv = (id: string) => eventos.find((e) => e.id === id)?.nome ?? "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Base de contatos</h1>
          <p className="text-sm text-slate-500">{cs?.length ?? "…"} contatos reaproveitáveis entre eventos.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Botao variante="secundario" onClick={baixarModelo}><Download className="h-4 w-4" />Baixar modelo</Botao>
          <Botao variante="secundario" onClick={exportar} carregando={exportando}><FileSpreadsheet className="h-4 w-4" />Exportar base no modelo</Botao>
          <Link to="/importar"><Botao><Upload className="h-4 w-4" />Importar arquivo</Botao></Link>
        </div>
      </div>
      <Cartao>
        <div className="mb-3 flex flex-wrap gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input className="input pl-9" placeholder="Buscar em todos os campos" value={busca} onChange={(e) => { setBusca(e.target.value); setPag(0); }} />
          </div>
          {([["todos", "Todos"], ["rec1", "1 evento"], ["rec2", "2+ eventos"], ["rec3", "3+ eventos"], ["revisao", "Em revisão"], ["semtel", "Sem telefone"], ["optout", "Não enviar"]] as const).map(([k, r]) => (
            <button key={k} onClick={() => { setFiltro(k); setPag(0); }} className={`rounded-full px-3 py-1 text-xs font-medium ${filtro === k ? "bg-brand-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>{r}</button>
          ))}
        </div>
        {!cs ? <Carregando /> : (
          <div className="-mx-4 overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead className="border-y border-slate-100 bg-slate-50"><tr><th className="th">Nome</th><th className="th">Empresa / cargo</th><th className="th">E-mail</th><th className="th">WhatsApp</th><th className="th">Origens</th><th className="th"></th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {vis.slice(pag * POR, (pag + 1) * POR).map((c) => (
                  <tr key={c.id} className="cursor-pointer hover:bg-slate-50" onClick={() => abrir(c)}>
                    <td className="td font-medium">{c.nome}</td>
                    <td className="td text-xs">{c.empresa}<div className="text-slate-500">{c.cargo}</div></td>
                    <td className="td text-xs">{c.email}</td>
                    <td className="td whitespace-nowrap text-xs">{formatarTelefone(c.telefone) || <span className="text-rose-500">{c.telefone_original || "—"}</span>}</td>
                    <td className="td max-w-[240px] text-xs text-slate-500">
                      {nOrig(c.id) > 0 && <span className={`mr-1 inline-flex rounded-full px-1.5 text-[10px] font-semibold ${nOrig(c.id) >= 2 ? "bg-brand-600 text-white" : "bg-slate-200 text-slate-700"}`}>{nOrig(c.id)}</span>}
                      <span className="truncate">{[...(io?.doContato.get(c.id)?.values() ?? [])].join(" · ") || c.origem}</span>
                    </td>
                    <td className="td space-x-1 text-right">
                      {c.opt_out && <Selo cor="bg-zinc-800 text-white">não enviar</Selo>}
                      {c.revisao && <Selo cor="bg-amber-100 text-amber-700">{c.revisao}</Selo>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {vis.length > POR && (
              <div className="mt-3 flex items-center justify-center gap-2 text-sm">
                <Botao tamanho="sm" variante="secundario" disabled={!pag} onClick={() => setPag(pag - 1)}>Anterior</Botao>
                <span>{pag + 1} / {Math.ceil(vis.length / POR)}</span>
                <Botao tamanho="sm" variante="secundario" disabled={(pag + 1) * POR >= vis.length} onClick={() => setPag(pag + 1)}>Próxima</Botao>
              </div>
            )}
          </div>
        )}
      </Cartao>

      <Modal aberto={!!aberto} onFechar={() => setAberto(null)} titulo={aberto?.nome ?? ""} largura="max-w-2xl"
        rodape={<><Botao variante="secundario" onClick={() => setAberto(null)}>Cancelar</Botao><Botao onClick={salvar}>Salvar</Botao></>}>
        {aberto && (<>
          <div className="grid gap-3 sm:grid-cols-2">
            {CAMPOS_EDIT.map(([k, r]) => (
              <label key={k} className={k === "observacoes" ? "sm:col-span-2" : ""}><span className="label">{r}</span>
                <input className="input" value={(k === "telefone" ? formatarTelefone(aberto.telefone) || aberto.telefone_original : (aberto as any)[k]) ?? ""}
                  onChange={(e) => setAberto({ ...aberto, [k]: e.target.value })} /></label>
            ))}
          </div>
          {Object.keys(aberto.extras ?? {}).length > 0 && (
            <div className="mt-4"><div className="label">Campos extras</div>
              <div className="grid gap-1 text-sm sm:grid-cols-2">{Object.entries(aberto.extras).map(([k, v]) => <div key={k}><span className="text-slate-500">{k}:</span> {v}</div>)}</div>
            </div>
          )}
          <label className="mt-4 flex items-center gap-2 rounded-lg bg-zinc-50 p-3 text-sm">
            <input type="checkbox" checked={aberto.opt_out} onChange={(e) => setAberto({ ...aberto, opt_out: e.target.checked })} />
            <b>Não enviar mensagens</b> — pediu para sair; bloqueado em todos os disparos e eventos {aberto.opt_out_em && <span className="text-xs text-slate-500">(desde {fmtData(aberto.opt_out_em)})</span>}
          </label>
          <div className="mt-4"><div className="label">Origens ({nOrig(aberto.id)})</div>
            <div className="flex flex-wrap gap-1">{[...(io?.doContato.get(aberto.id)?.values() ?? [])].map((n) => <Selo key={n} cor="bg-brand-50 text-brand-700">{n}</Selo>)}
              {!nOrig(aberto.id) && <span className="text-sm text-slate-500">Nenhuma origem registrada.</span>}</div>
          </div>
          <div className="mt-4"><div className="label">Histórico por evento</div>
            {!hist.length ? <p className="text-sm text-slate-500">Ainda não participou de eventos no app.</p> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {hist.map((p) => <li key={p.id} className="flex items-center justify-between py-1.5"><span>{nomeEv(p.evento_id)}</span><StatusBadge status={p.status} /></li>)}
              </ul>
            )}
          </div>
          <div className="mt-6 border-t border-slate-100 pt-3 text-right">
            <button className="inline-flex items-center gap-1 text-sm text-red-600 hover:underline" onClick={excluir}><Trash2 className="h-4 w-4" />Excluir contato</button>
          </div>
        </>)}
      </Modal>
    </div>
  );
}

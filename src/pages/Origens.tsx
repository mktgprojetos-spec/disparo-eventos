import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Check, Pencil, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Contato, ContatoOrigem, Evento, Origem, Participacao } from "@/lib/types";
import { buscarTodos, carregarContatos, carregarEventos } from "@/lib/db";
import { calcularMetricasOrigens, carregarOrigens } from "@/lib/origens";
import { fmtData, normKey } from "@/lib/normalize";
import { fmtTaxa } from "@/lib/metrics";
import { Botao, Cartao, Carregando, Numero, Vazio, msgErro, useToast } from "@/components/ui";

export default function Origens({ embutido = false, aoAlterar }: { embutido?: boolean; aoAlterar?: () => void } = {}) {
  const toast = useToast();
  const [dados, setDados] = useState<{ origens: Origem[]; vinculos: ContatoOrigem[]; contatos: Contato[]; eventos: Evento[]; parts: Participacao[] } | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [form, setForm] = useState({ nome: "", data: "", evento_id: "" });
  const [busca, setBusca] = useState("");
  const [todos, setTodos] = useState(false);

  const carregar = async () => {
    try {
      const [{ origens, vinculos }, contatos, eventos, parts] = await Promise.all([
        carregarOrigens(), carregarContatos(), carregarEventos(),
        buscarTodos<Participacao>("participacoes", "contato_id,evento_id,status"),
      ]);
      setDados({ origens, vinculos, contatos, eventos, parts });
    } catch (e) { toast(msgErro(e), "erro"); }
  };
  useEffect(() => { carregar(); }, []);

  const m = useMemo(() => dados && calcularMetricasOrigens(dados.origens, dados.vinculos, dados.contatos.length, dados.parts), [dados]);

  const recorrentes = useMemo(() => {
    if (!dados || !m) return [];
    const porId = new Map(dados.origens.map((o) => [o.id, o]));
    const origensDe = new Map<string, string[]>();
    for (const v of dados.vinculos) origensDe.set(v.contato_id, [...(origensDe.get(v.contato_id) ?? []), porId.get(v.origem_id)?.nome ?? ""]);
    const presencas = new Map<string, number>();
    for (const p of dados.parts) if (p.status === "Compareceu") presencas.set(p.contato_id, (presencas.get(p.contato_id) ?? 0) + 1);
    const b = normKey(busca);
    return dados.contatos
      .map((c) => ({ c, n: m.qtdPorContato.get(c.id) ?? 0, origens: origensDe.get(c.id) ?? [], presencas: presencas.get(c.id) ?? 0 }))
      .filter((x) => x.n >= 2 && (!b || normKey(`${x.c.nome} ${x.c.empresa}`).includes(b)))
      .sort((a, b) => b.n - a.n || b.presencas - a.presencas || a.c.nome.localeCompare(b.c.nome, "pt-BR"));
  }, [dados, m, busca]);

  if (!dados || !m) return <Carregando />;

  const grafico = m.porOrigem.filter((l) => l.total > 0).map((l) => ({
    origem: l.origem.nome.length > 22 ? l.origem.nome.slice(0, 21) + "…" : l.origem.nome,
    Novos: l.novos, Recorrentes: l.recorrentes,
  }));

  const salvar = async (o: Origem) => {
    const { error } = await supabase.from("origens").update({ nome: form.nome.trim() || o.nome, data: form.data || null, evento_id: form.evento_id || null }).eq("id", o.id);
    if (error) return toast(error.code === "23505" ? "Já existe uma origem com esse nome" : msgErro(error), "erro");
    setEditando(null); carregar(); aoAlterar?.();
  };
  const excluir = async (o: Origem, total: number) => {
    if (total > 0) return toast("Só dá para excluir origens sem contatos vinculados", "aviso");
    await supabase.from("origens").delete().eq("id", o.id); carregar(); aoAlterar?.();
  };

  return (
    <div className="space-y-4">
      {!embutido && (<>
      <div>
        <h1 className="text-xl font-semibold">Origens e recorrência</h1>
        <p className="text-sm text-slate-500">De onde vêm os contatos, quantos são novos em cada evento e quem volta.</p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Numero rotulo="Contatos na base" valor={m.totalContatos} sub={`${m.comOrigem} com origem registrada`} />
        <Numero rotulo="Recorrentes (2+ eventos)" valor={m.recorrentes} sub={`${fmtTaxa(m.comOrigem ? m.recorrentes / m.comOrigem : null)} dos que têm origem`} destaque />
        <Numero rotulo="Média de eventos por contato" valor={m.mediaOrigens.toFixed(2).replace(".", ",")} />
        <Numero rotulo="Origens cadastradas" valor={dados.origens.length} />
      </div>

      {!m.comOrigem ? (
        <Vazio titulo="Ainda não há origens registradas">Importe uma lista de leads informando a origem (o evento) e os números aparecem aqui.</Vazio>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Cartao className="lg:col-span-2" titulo="Novos × recorrentes por evento (em ordem de data)">
            <div className="h-72">
              <ResponsiveContainer>
                <BarChart data={grafico}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="origem" tick={{ fontSize: 11 }} interval={0} angle={grafico.length > 5 ? -20 : 0} textAnchor={grafico.length > 5 ? "end" : "middle"} height={grafico.length > 5 ? 60 : 30} />
                  <YAxis allowDecimals={false} width={32} tick={{ fontSize: 12 }} />
                  <Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Novos" stackId="a" fill="#2563eb" isAnimationActive={false} />
                  <Bar dataKey="Recorrentes" stackId="a" fill="#93c5fd" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Cartao>
          <Cartao titulo="Em quantos eventos cada contato esteve">
            <div className="h-72">
              <ResponsiveContainer>
                <BarChart data={m.distribuicao} layout="vertical" margin={{ left: 10, right: 30 }}>
                  <XAxis type="number" hide /><YAxis type="category" dataKey="faixa" width={80} tick={{ fontSize: 12 }} />
                  <Tooltip /><Bar dataKey="qtd" name="Contatos" fill="#2563eb" radius={[0, 4, 4, 0]} label={{ position: "right", fontSize: 12 }} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Cartao>
        </div>
      )}

      </>)}

      <Cartao titulo="Origens">
        <p className="mb-3 text-xs text-slate-500">“Novos” são contatos cuja primeira origem é esta (pela data da origem). Ajuste a data e ligue a origem ao evento do app para o comparativo ficar correto.</p>
        <div className="-mx-4 overflow-x-auto">
          <table className="w-full min-w-[820px]">
            <thead className="border-y border-slate-100 bg-slate-50">
              <tr><th className="th">Origem</th><th className="th">Data</th><th className="th">Evento no app</th><th className="th text-right">Contatos</th><th className="th text-right">Novos</th><th className="th text-right">Recorrentes</th><th className="th text-right">% novos</th><th className="th text-right">Presentes</th><th className="th"></th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {m.porOrigem.map((l) => {
                const o = l.origem;
                const ed = editando === o.id;
                return (
                  <tr key={o.id}>
                    <td className="td font-medium">{ed ? <input className="input py-1" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} /> : o.nome}</td>
                    <td className="td text-xs">{ed ? <input type="date" className="input py-1" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} /> : fmtData(o.data) || <span className="text-slate-400">sem data</span>}</td>
                    <td className="td text-xs">{ed ? (
                      <select className="input py-1" value={form.evento_id} onChange={(e) => setForm({ ...form, evento_id: e.target.value })}>
                        <option value="">—</option>{dados.eventos.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                      </select>) : dados.eventos.find((e) => e.id === o.evento_id)?.nome ?? "—"}</td>
                    <td className="td text-right">{l.total}</td>
                    <td className="td text-right font-semibold text-brand-700">{l.novos}</td>
                    <td className="td text-right">{l.recorrentes}</td>
                    <td className="td text-right">{fmtTaxa(l.total ? l.novos / l.total : null)}</td>
                    <td className="td text-right">{o.evento_id ? l.compareceram : "—"}</td>
                    <td className="td whitespace-nowrap text-right">
                      {ed ? (<>
                        <button className="rounded p-1 text-emerald-600 hover:bg-emerald-50" onClick={() => salvar(o)}><Check className="h-4 w-4" /></button>
                        <button className="rounded p-1 text-slate-400 hover:bg-slate-100" onClick={() => setEditando(null)}><X className="h-4 w-4" /></button>
                      </>) : (<>
                        <button className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-brand-700" title="Editar" onClick={() => { setEditando(o.id); setForm({ nome: o.nome, data: o.data ?? "", evento_id: o.evento_id ?? "" }); }}><Pencil className="h-4 w-4" /></button>
                        {l.total === 0 && <button className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title="Excluir" onClick={() => excluir(o, l.total)}><Trash2 className="h-4 w-4" /></button>}
                      </>)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!m.porOrigem.length && <p className="p-4 text-sm text-slate-500">Nenhuma origem ainda.</p>}
        </div>
      </Cartao>

      <Cartao titulo={`Contatos recorrentes (${recorrentes.length})`} acoes={<input className="input w-56 py-1.5" placeholder="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} />}>
        <div className="-mx-4 overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead className="border-y border-slate-100 bg-slate-50"><tr><th className="th">Contato</th><th className="th text-right">Eventos</th><th className="th text-right">Presenças</th><th className="th">Origens</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {recorrentes.slice(0, todos ? 2000 : 30).map(({ c, n, origens, presencas }) => (
                <tr key={c.id}>
                  <td className="td"><div className="font-medium">{c.nome}</div><div className="text-xs text-slate-500">{[c.empresa, c.cargo].filter(Boolean).join(" · ")}</div></td>
                  <td className="td text-right font-semibold">{n}</td>
                  <td className="td text-right">{presencas}</td>
                  <td className="td text-xs text-slate-600">{origens.join(" · ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!recorrentes.length && <p className="p-4 text-sm text-slate-500">Ninguém com mais de uma origem ainda.</p>}
        </div>
        {recorrentes.length > 0 && <div className="mt-3 flex gap-2">{recorrentes.length > 30 && <Botao variante="fantasma" tamanho="sm" onClick={() => setTodos(!todos)}>{todos ? "Mostrar menos" : `Mostrar todos (${recorrentes.length})`}</Botao>}<Botao variante="secundario" tamanho="sm" onClick={() => exportar(recorrentes)}>Exportar lista (Excel)</Botao></div>}
      </Cartao>
    </div>
  );
}

async function exportar(lista: { c: Contato; n: number; origens: string[]; presencas: number }[]) {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.aoa_to_sheet([["Nome", "Empresa", "Cargo", "E-mail", "WhatsApp", "Nº de eventos", "Presenças", "Origens"],
    ...lista.map(({ c, n, origens, presencas }) => [c.nome, c.empresa, c.cargo, c.email, c.telefone, n, presencas, origens.join(" / ")])]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Recorrentes");
  XLSX.writeFile(wb, "contatos-recorrentes.xlsx");
}

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import { Download, FileSpreadsheet, CalendarCheck2, CalendarClock, Flame, MessageCircle, Repeat, Star, Users, UserCheck } from "lucide-react";
import type { Contato, ContatoOrigem, Evento, Origem, Participacao, Resposta } from "@/lib/types";
import { buscarTodos, carregarContatos, carregarEventos } from "@/lib/db";
import { calcularMetricasOrigens, carregarOrigens } from "@/lib/origens";
import { fmtData, normKey } from "@/lib/normalize";
import { Botao, Cartao, Carregando, msgErro, useToast } from "@/components/ui";
import * as XLSX from "xlsx";

// Cores por função (paleta categórica validada: slot 1 azul, slot 2 laranja; magnitudes em um só tom de azul)
const COR = { s1: "#257de0", s2: "#f47230", grade: "#e2e8f0", eixo: "#64748b", vazio: "#cbd5e1" };
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
const curto = (s: string, n = 18) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** Faixa de faturamento a partir do maior valor citado no texto (em milhões). */
function faixaFaturamento(t: string | null): string {
  if (!t || /n[aã]o inform/i.test(t)) return "Não informado";
  const nums = (t.replace(/\./g, "").match(/\d+(?:,\d+)?/g) ?? []).map((x) => parseFloat(x.replace(",", ".")));
  if (!nums.length) return "Não informado";
  const v = Math.max(...nums);
  if (/mais de/i.test(t) && v >= 100) return "Acima de R$ 50 mi";
  if (v <= 2) return "Até R$ 2 mi";
  if (v <= 15) return "R$ 2 a 15 mi";
  if (v <= 50) return "R$ 15 a 50 mi";
  return "Acima de R$ 50 mi";
}
const FAIXAS = ["Até R$ 2 mi", "R$ 2 a 15 mi", "R$ 15 a 50 mi", "Acima de R$ 50 mi", "Não informado"];

function nivelCargo(c: string | null): string {
  const k = normKey(c ?? "");
  if (!k) return "Não informado";
  if (/\b(ceo|cfo|coo|cto|cmo|c level|fundador|founder|co founder|socio|owner|presidente|proprietari|dono|partner|diretor|director|head)\b/.test(k)) return "Decisores (C-level, sócios, diretores)";
  if (/\b(gerente|manager|coordenador|supervisor|lider|gestor)\b/.test(k)) return "Gestão (gerentes, coordenadores)";
  return "Outros cargos";
}
const NIVEIS = ["Decisores (C-level, sócios, diretores)", "Gestão (gerentes, coordenadores)", "Outros cargos", "Não informado"];

function Kpi({ icone: I, rotulo, valor, sub, destaque }: { icone: any; rotulo: string; valor: React.ReactNode; sub?: React.ReactNode; destaque?: boolean }) {
  return (
    <div className={`rounded-xl border p-4 ${destaque ? "border-brand-200 bg-brand-50" : "border-slate-200 bg-white"}`}>
      <div className="flex items-center gap-2 text-xs font-medium text-slate-500"><I className={`h-4 w-4 ${destaque ? "text-brand-600" : "text-slate-400"}`} />{rotulo}</div>
      <div className={`mt-1.5 text-3xl font-semibold tabular-nums ${destaque ? "text-brand-700" : "text-slate-800"}`}>{valor}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

function Barras({ itens, total }: { itens: { rotulo: string; qtd: number; fraco?: boolean }[]; total: number }) {
  const max = Math.max(1, ...itens.map((i) => i.qtd));
  return (
    <ul className="space-y-2.5">
      {itens.map((i) => (
        <li key={i.rotulo} title={`${i.rotulo}: ${i.qtd} (${pct(i.qtd, total)}%)`}>
          <div className="mb-1 flex justify-between gap-2 text-xs"><span className="text-slate-600">{i.rotulo}</span><span className="tabular-nums text-slate-800"><b>{i.qtd}</b> <span className="text-slate-500">· {pct(i.qtd, total)}%</span></span></div>
          <div className="h-2.5 rounded-full bg-slate-100"><div className="h-2.5 rounded-full" style={{ width: `${(i.qtd / max) * 100}%`, background: i.fraco ? COR.vazio : COR.s1 }} /></div>
        </li>
      ))}
    </ul>
  );
}

const DicaGrafico = ({ active, payload, label, extra }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-semibold text-slate-800">{payload[0]?.payload?.nomeCompleto ?? label}</div>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="flex items-center gap-2 text-slate-600"><span className="h-2 w-2 rounded-sm" style={{ background: p.color ?? p.fill }} />{p.name}: <b className="text-slate-800">{p.value}</b></div>
      ))}
      {extra?.(payload[0]?.payload)}
    </div>
  );
};

export default function Painel() {
  const toast = useToast();
  const [d, setD] = useState<{ eventos: Evento[]; contatos: Contato[]; parts: Participacao[]; origens: Origem[]; vinculos: ContatoOrigem[]; resp: Resposta[] } | null>(null);

  useEffect(() => {
    Promise.all([carregarEventos(), carregarContatos(), buscarTodos<Participacao>("participacoes", "contato_id,evento_id,status"), carregarOrigens(), buscarTodos<Resposta>("respostas")])
      .then(([eventos, contatos, parts, { origens, vinculos }, resp]) => setD({ eventos, contatos, parts, origens, vinculos, resp }))
      .catch((e) => toast(msgErro(e), "erro"));
  }, []);

  const a = useMemo(() => {
    if (!d) return null;
    const hoje = new Date().toISOString();
    const realizados = d.eventos.filter((e) => e.status === "realizado" || e.status === "encerrado");
    const andamento = d.eventos.filter((e) => e.status === "rascunho" || e.status === "convidando");
    const proximos = andamento.filter((e) => e.data_hora && e.data_hora >= hoje).sort((x, y) => x.data_hora!.localeCompare(y.data_hora!));
    const mo = calcularMetricasOrigens(d.origens, d.vinculos, d.contatos.length, d.parts);

    // por evento (ordem de data)
    const porEv = new Map<string, Participacao[]>();
    for (const p of d.parts) porEv.set(p.evento_id, [...(porEv.get(p.evento_id) ?? []), p]);
    const novosPorEvento = new Map(mo.porOrigem.filter((l) => l.origem.evento_id).map((l) => [l.origem.evento_id!, l]));
    const evs = [...d.eventos].sort((x, y) => (x.data_hora ?? "9").localeCompare(y.data_hora ?? "9")).map((e) => {
      const ps = porEv.get(e.id) ?? [];
      const presentes = ps.filter((p) => p.status === "Compareceu").length;
      const faltou = ps.filter((p) => p.status === "Faltou").length;
      const cancelou = ps.filter((p) => p.status === "Cancelou").length;
      const lo = novosPorEvento.get(e.id);
      return { id: e.id, nome: curto(e.nome, 18), nomeCompleto: `${e.nome}${e.data_hora ? ` · ${fmtData(e.data_hora).slice(0, 10)}` : ""}`,
        lista: ps.length, presentes, faltou, cancelou,
        // lista só de presentes (sem quem faltou) não serve para medir comparecimento
        comPresenca: presentes > 0 && presentes < ps.length, taxa: pct(presentes, ps.length),
        Novos: lo?.novos ?? 0, Recorrentes: lo?.recorrentes ?? 0 };
    });
    const comPres = evs.filter((e) => e.comPresenca);
    const totPres = comPres.reduce((s, e) => s + e.presentes, 0), totLista = comPres.reduce((s, e) => s + e.lista, 0);

    // contatos
    const presencasC = new Map<string, number>();
    for (const p of d.parts) if (p.status === "Compareceu") presencasC.set(p.contato_id, (presencasC.get(p.contato_id) ?? 0) + 1);
    const ativos = d.contatos.filter((c) => !c.opt_out);
    const acionaveis = ativos.filter((c) => c.telefone).length;
    const jaFoi = d.contatos.filter((c) => (presencasC.get(c.id) ?? 0) > 0).length;
    const fieis = d.contatos.filter((c) => (presencasC.get(c.id) ?? 0) >= 2).length;
    const top = d.contatos.map((c) => ({ c, eventos: mo.qtdPorContato.get(c.id) ?? 0, presencas: presencasC.get(c.id) ?? 0 }))
      .filter((x) => x.eventos >= 2).sort((x, y) => y.presencas - x.presencas || y.eventos - x.eventos || x.c.nome.localeCompare(y.c.nome, "pt-BR")).slice(0, 10);

    const qualidade = [
      { rotulo: "Com WhatsApp válido", qtd: d.contatos.filter((c) => c.telefone).length },
      { rotulo: "Com e-mail", qtd: d.contatos.filter((c) => c.email).length },
      { rotulo: "Com empresa e cargo", qtd: d.contatos.filter((c) => c.empresa && c.cargo).length },
      { rotulo: "Sem e-mail e sem WhatsApp", qtd: d.contatos.filter((c) => !c.email && !c.telefone).length, fraco: true },
      { rotulo: "Pendentes de revisão", qtd: d.contatos.filter((c) => c.revisao).length, fraco: true },
      { rotulo: "Não enviar mensagens", qtd: d.contatos.filter((c) => c.opt_out).length, fraco: true },
    ];
    const contar = (f: (c: Contato) => string, ordem: string[]) => {
      const m = new Map<string, number>(); for (const c of d.contatos) m.set(f(c), (m.get(f(c)) ?? 0) + 1);
      return ordem.map((r) => ({ rotulo: r, qtd: m.get(r) ?? 0, fraco: r === "Não informado" }));
    };

    // pesquisa (NPS)
    const notas = d.resp.map((r) => r.nota).filter((n): n is number => n != null);
    const prom = notas.filter((n) => n >= 9).length, detr = notas.filter((n) => n <= 6).length;
    const nps = notas.length ? Math.round(((prom - detr) / notas.length) * 100) : null;
    const media = notas.length ? notas.reduce((s, n) => s + n, 0) / notas.length : null;
    const interessados = d.resp.filter((r) => r.interessado || /^sim/i.test(r.interesse ?? "")).length;

    // destaques automáticos
    // matriz de eventos: atração de público novo × comparecimento
    const matrizEv = comPres.filter((e) => e.Novos + e.Recorrentes > 0).map((e) => ({ ...e, pNovos: pct(e.Novos, e.Novos + e.Recorrentes) }));
    const mediaNovos = matrizEv.length ? Math.round(matrizEv.reduce((s, e) => s + e.pNovos, 0) / matrizEv.length) : 50;
    // matriz de contatos: presenças × pode receber WhatsApp
    const seg = (min: number, max: number, pode: boolean) => d.contatos.filter((c) => {
      const n = presencasC.get(c.id) ?? 0; return n >= min && n <= max && (!!c.telefone && !c.opt_out) === pode; }).length;
    const segmentos = [
      { faixa: "Nunca compareceu", pode: seg(0, 0, true), naoPode: seg(0, 0, false), acao: "Reativar com convite", acaoSem: "Completar dados ou descartar" },
      { faixa: "Compareceu 1 vez", pode: seg(1, 1, true), naoPode: seg(1, 1, false), acao: "Nutrir e convidar de novo", acaoSem: "Completar WhatsApp" },
      { faixa: "Compareceu 2+ vezes", pode: seg(2, 999, true), naoPode: seg(2, 999, false), acao: "Embaixadores: depoimento e indicação", acaoSem: "Completar WhatsApp (prioridade)" },
    ];

    return { realizados, andamento, proximos, mo, evs, comPres, totPres, totLista, acionaveis, jaFoi, fieis, top, qualidade,
      fat: contar((c) => faixaFaturamento(c.faturamento), FAIXAS), cargo: contar((c) => nivelCargo(c.cargo), NIVEIS),
      notas, prom, detr, nps, media, interessados, matrizEv, mediaNovos, segmentos };
  }, [d]);

  if (!d || !a) return <Carregando />;
  const total = d.contatos.length;

  const exportarExcel = () => {
    const wb = XLSX.utils.book_new();
    const aba = (nome: string, linhas: (string | number | null)[][]) => {
      const ws = XLSX.utils.aoa_to_sheet(linhas);
      ws["!cols"] = linhas[0].map((_, i) => ({ wch: Math.min(50, Math.max(12, ...linhas.map((l) => String(l[i] ?? "").length + 2))) }));
      XLSX.utils.book_append_sheet(wb, ws, nome);
    };
    aba("Indicadores", [["Indicador", "Valor", "Detalhe"],
      ["Eventos realizados", a.realizados.length, `${d.eventos.length} cadastrados`],
      ["Eventos em andamento", a.andamento.length, ""],
      ["Contatos na base", total, `${a.acionaveis} com WhatsApp e liberados para envio`],
      ["Contatos recorrentes (2+ eventos)", a.mo.recorrentes, `${pct(a.mo.recorrentes, a.mo.comOrigem)}% dos contatos com origem`],
      ["Já compareceram a algum evento", a.jaFoi, `${pct(a.jaFoi, total)}% da base`],
      ["Presentes em 2+ eventos", a.fieis, ""],
      ["Comparecimento médio (%)", pct(a.totPres, a.totLista), `${a.totPres} presentes de ${a.totLista} na lista`],
      ["NPS da pesquisa", a.nps, a.notas.length ? `${a.notas.length} respostas · nota média ${a.media!.toFixed(1)}` : "sem respostas"],
      ["Interessados na próxima etapa", a.interessados, ""],
      ["Gerado em", new Date().toLocaleString("pt-BR"), ""]]);
    aba("Eventos", [["Evento", "Na lista", "Presentes", "Faltaram", "Cancelaram", "Comparecimento (%)", "Contatos novos", "Recorrentes", "% novos"],
      ...a.evs.filter((e) => e.lista > 0).map((e) => [e.nomeCompleto, e.lista, e.presentes, e.faltou, e.cancelou, e.comPresenca ? e.taxa : null, e.Novos, e.Recorrentes, pct(e.Novos, e.Novos + e.Recorrentes)])]);
    aba("Matriz de contatos", [["Engajamento", "Pode receber WhatsApp", "Ação", "Sem WhatsApp ou não enviar", "Ação"],
      ...a.segmentos.map((g) => [g.faixa, g.pode, g.acao, g.naoPode, g.acaoSem])]);
    aba("Recorrência", [["Em quantos eventos", "Contatos"], ...a.mo.distribuicao.map((x) => [x.faixa, x.qtd])]);
    aba("Qualidade e perfil", [["Grupo", "Item", "Contatos", "% da base"],
      ...a.qualidade.map((x) => ["Qualidade da base", x.rotulo, x.qtd, pct(x.qtd, total)]),
      ...a.fat.map((x) => ["Faixa de faturamento", x.rotulo, x.qtd, pct(x.qtd, total)]),
      ...a.cargo.map((x) => ["Nível do cargo", x.rotulo, x.qtd, pct(x.qtd, total)])]);
    aba("Mais engajados", [["Contato", "Empresa", "Cargo", "E-mail", "WhatsApp", "Eventos", "Presenças"],
      ...a.top.map(({ c, eventos, presencas }) => [c.nome, c.empresa, c.cargo, c.email, c.telefone, eventos, presencas])]);
    XLSX.writeFile(wb, `Painel_Disparo_Eventos_${new Date().toISOString().slice(0, 10)}.xlsx`, { compression: true });
  };
  const evComDados = a.evs.filter((e) => e.lista > 0);

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Painel geral</h1>
            <p className="text-sm text-slate-500">Visão de todos os eventos e da base de contatos, atualizada a cada acesso. <span className="hidden print:inline">Gerado em {new Date().toLocaleString("pt-BR")}.</span></p>
          </div>
          <div className="no-print flex gap-2">
            <Botao variante="secundario" onClick={() => window.print()}><Download className="h-4 w-4" />Exportar PDF</Botao>
            <Botao variante="secundario" onClick={exportarExcel}><FileSpreadsheet className="h-4 w-4" />Exportar Excel</Botao>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icone={CalendarCheck2} rotulo="Eventos realizados" valor={a.realizados.length} sub={`${d.eventos.length} cadastrados no total`} />
        <Kpi icone={CalendarClock} rotulo="Em andamento" valor={a.andamento.length}
          sub={a.proximos[0] ? `Próximo: ${a.proximos[0].nome} · ${fmtData(a.proximos[0].data_hora).slice(0, 10)}` : "Nenhum evento em rascunho ou convidando"} />
        <Kpi icone={Users} rotulo="Contatos na base" valor={total} sub={`${a.acionaveis} com WhatsApp e liberados para envio`} destaque />
        <Kpi icone={Repeat} rotulo="Contatos recorrentes" valor={a.mo.recorrentes} sub={`${pct(a.mo.recorrentes, a.mo.comOrigem)}% estiveram em 2 ou mais eventos`} destaque />
        <Kpi icone={UserCheck} rotulo="Já compareceram a algum evento" valor={a.jaFoi} sub={`${pct(a.jaFoi, total)}% da base`} />
        <Kpi icone={Flame} rotulo="Presentes em 2+ eventos" valor={a.fieis} sub="público mais engajado" />
        <Kpi icone={CalendarCheck2} rotulo="Comparecimento médio" valor={`${pct(a.totPres, a.totLista)}%`} sub={`${a.totPres} presentes de ${a.totLista} na lista (${a.comPres.length} eventos com presença)`} />
        <Kpi icone={Star} rotulo="NPS da pesquisa" valor={a.nps ?? "—"} sub={a.notas.length ? `nota média ${a.media!.toFixed(1).replace(".", ",")} · ${a.notas.length} respostas` : "sem respostas importadas"} />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Cartao titulo="Matriz dos eventos: público novo × comparecimento" acoes={<span className="text-xs text-slate-500">linhas = médias</span>}>
          <div className="relative">
            <ResponsiveContainer width="100%" height={300}>
              <ScatterChart margin={{ top: 16, right: 24, left: -6, bottom: 8 }}>
                <CartesianGrid stroke={COR.grade} />
                <XAxis type="number" dataKey="pNovos" name="Contatos novos" unit="%" domain={[0, 100]} tick={{ fontSize: 11, fill: COR.eixo }}
                  label={{ value: "% de contatos novos no evento →", position: "insideBottom", offset: -4, fontSize: 11, fill: COR.eixo }} />
                <YAxis type="number" dataKey="taxa" name="Comparecimento" unit="%" domain={[0, 100]} tick={{ fontSize: 11, fill: COR.eixo }}
                  label={{ value: "comparecimento →", angle: -90, position: "insideLeft", offset: 16, fontSize: 11, fill: COR.eixo }} />
                <ReferenceLine x={a.mediaNovos} stroke="#94a3b8" strokeDasharray="4 4" />
                <ReferenceLine y={pct(a.totPres, a.totLista)} stroke="#94a3b8" strokeDasharray="4 4" />
                <Tooltip cursor={{ strokeDasharray: "3 3" }} content={({ active, payload }: any) => active && payload?.length ? (
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
                    <div className="mb-1 font-semibold text-slate-800">{payload[0].payload.nomeCompleto}</div>
                    <div className="text-slate-600">Contatos novos: <b className="text-slate-800">{payload[0].payload.pNovos}%</b> ({payload[0].payload.Novos})</div>
                    <div className="text-slate-600">Comparecimento: <b className="text-slate-800">{payload[0].payload.taxa}%</b> ({payload[0].payload.presentes} de {payload[0].payload.lista})</div>
                  </div>) : null} />
                <Scatter data={a.matrizEv} fill={COR.s1} stroke="#fff" strokeWidth={2}>
                  <LabelList dataKey="nome" position="top" style={{ fontSize: 10, fill: "#334155" }} />
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-slate-50 p-2"><b className="text-slate-800">↖ Fideliza</b><div className="text-slate-500">público conhecido e presente: bom para vender a próxima etapa</div></div>
            <div className="rounded-lg bg-brand-50 p-2"><b className="text-brand-700">↗ Atrai e engaja</b><div className="text-slate-500">formato a repetir e escalar</div></div>
            <div className="rounded-lg bg-slate-50 p-2"><b className="text-slate-800">↙ Revisar</b><div className="text-slate-500">pouco público novo e baixa presença</div></div>
            <div className="rounded-lg bg-slate-50 p-2"><b className="text-slate-800">↘ Atrai, mas não converte</b><div className="text-slate-500">reforçar confirmação e lembretes</div></div>
          </div>
        </Cartao>

        <Cartao titulo="Matriz dos contatos: engajamento × alcance" acoes={<span className="text-xs text-slate-500">o que fazer com cada grupo</span>}>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-1.5 text-sm">
              <thead><tr className="text-xs text-slate-500"><th></th><th className="font-medium">Pode receber WhatsApp</th><th className="font-medium">Sem WhatsApp ou não enviar</th></tr></thead>
              <tbody>
                {a.segmentos.map((g) => {
                  const max = Math.max(1, ...a.segmentos.flatMap((x) => [x.pode, x.naoPode]));
                  const cel = (n: number, acao: string, forte: boolean) => (
                    <td className="rounded-lg p-3 align-top" style={{ background: forte ? `rgba(37,125,224,${0.08 + 0.5 * (n / max)})` : `rgba(148,163,184,${0.08 + 0.35 * (n / max)})` }}
                      title={`${g.faixa}: ${n} contatos (${pct(n, total)}% da base)`}>
                      <div className="text-2xl font-semibold tabular-nums text-slate-800">{n}</div>
                      <div className="text-xs text-slate-600">{pct(n, total)}% da base</div>
                      <div className="mt-1 text-xs font-medium text-slate-800">{acao}</div>
                    </td>
                  );
                  return (
                    <tr key={g.faixa}>
                      <th className="w-28 pr-1 text-left text-xs font-medium text-slate-600">{g.faixa}</th>
                      {cel(g.pode, g.acao, true)}
                      {cel(g.naoPode, g.acaoSem, false)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">Quanto mais escura a célula, maior o grupo. Passe o mouse para ver o percentual.</p>
        </Cartao>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Cartao titulo="Lista × presentes por evento" acoes={<span className="text-xs text-slate-500">em ordem de data</span>}>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={evComDados} margin={{ top: 16, right: 8, left: -18, bottom: 0 }} barGap={2}>
              <CartesianGrid vertical={false} stroke={COR.grade} />
              <XAxis dataKey="nome" tick={{ fontSize: 10, fill: COR.eixo }} interval={0} angle={-30} textAnchor="end" height={70} />
              <YAxis tick={{ fontSize: 11, fill: COR.eixo }} allowDecimals={false} />
              <Tooltip cursor={{ fill: "#f1f5f9" }} content={<DicaGrafico extra={(p: any) => p && <div className="mt-1 text-slate-600">Comparecimento: <b className="text-slate-800">{p.comPresenca ? `${p.taxa}%` : "sem lista de presença"}</b></div>} />} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="lista" name="Na lista" fill={COR.vazio} radius={[4, 4, 0, 0]} />
              <Bar dataKey="presentes" name="Presentes" fill={COR.s1} radius={[4, 4, 0, 0]}>
                <LabelList dataKey="presentes" position="top" style={{ fontSize: 10, fill: "#334155" }} formatter={(v: number) => (v ? v : "")} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Cartao>

        <Cartao titulo="Contatos novos × recorrentes por evento" acoes={<Link to="/origens" className="text-xs text-brand-700 hover:underline">Ver origens</Link>}>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={evComDados} margin={{ top: 16, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={COR.grade} />
              <XAxis dataKey="nome" tick={{ fontSize: 10, fill: COR.eixo }} interval={0} angle={-30} textAnchor="end" height={70} />
              <YAxis tick={{ fontSize: 11, fill: COR.eixo }} allowDecimals={false} />
              <Tooltip cursor={{ fill: "#f1f5f9" }} content={<DicaGrafico />} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Novos" stackId="a" fill={COR.s1} stroke="#fff" strokeWidth={1} />
              <Bar dataKey="Recorrentes" stackId="a" fill={COR.s2} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Cartao>

        <Cartao titulo="Comparecimento por evento (% da lista)" acoes={<span className="text-xs text-slate-500">só eventos com lista de presença</span>}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={a.comPres} layout="vertical" margin={{ top: 0, right: 40, left: 8, bottom: 0 }}>
              <CartesianGrid horizontal={false} stroke={COR.grade} />
              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: COR.eixo }} unit="%" />
              <YAxis type="category" dataKey="nome" tick={{ fontSize: 11, fill: COR.eixo }} width={120} />
              <Tooltip cursor={{ fill: "#f1f5f9" }} content={<DicaGrafico extra={(p: any) => p && <div className="mt-1 text-slate-600">{p.presentes} presentes · {p.faltou} faltaram · {p.cancelou} cancelaram</div>} />} />
              <Bar dataKey="taxa" name="Comparecimento (%)" radius={[0, 4, 4, 0]}>
                {a.comPres.map((e) => <Cell key={e.id} fill={e.taxa >= pct(a.totPres, a.totLista) ? COR.s1 : "#93c5fd"} />)}
                <LabelList dataKey="taxa" position="right" style={{ fontSize: 11, fill: "#334155" }} formatter={(v: number) => `${v}%`} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <p className="mt-2 text-xs text-slate-500">Azul forte: acima da média geral ({pct(a.totPres, a.totLista)}%). Azul claro: abaixo da média. Ficam de fora eventos sem lista de presença e aqueles cuja lista só tem quem compareceu (ex.: Evolution 1).</p>
        </Cartao>

        <Cartao titulo="Em quantos eventos cada contato esteve">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={a.mo.distribuicao.filter((x) => x.faixa !== "Sem origem" || x.qtd > 0)} margin={{ top: 20, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={COR.grade} />
              <XAxis dataKey="faixa" tick={{ fontSize: 11, fill: COR.eixo }} />
              <YAxis tick={{ fontSize: 11, fill: COR.eixo }} allowDecimals={false} />
              <Tooltip cursor={{ fill: "#f1f5f9" }} content={<DicaGrafico />} />
              <Bar dataKey="qtd" name="Contatos" fill={COR.s1} radius={[4, 4, 0, 0]}>
                <LabelList dataKey="qtd" position="top" style={{ fontSize: 11, fill: "#334155" }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <p className="mt-2 text-xs text-slate-500">Média de {a.mo.mediaOrigens.toFixed(2).replace(".", ",")} eventos por contato.</p>
        </Cartao>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Cartao titulo="Qualidade da base"><Barras itens={a.qualidade} total={total} /></Cartao>
        <Cartao titulo="Perfil: faixa de faturamento"><Barras itens={a.fat} total={total} />
          <p className="mt-3 text-xs text-slate-500">Pedir faturamento no formulário de inscrição melhora a qualificação dos leads.</p></Cartao>
        <Cartao titulo="Perfil: nível do cargo"><Barras itens={a.cargo} total={total} /></Cartao>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Cartao titulo="Contatos mais engajados" className="lg:col-span-2" acoes={<Link to="/contatos" className="text-xs text-brand-700 hover:underline">Ver todos</Link>}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-slate-100 text-left text-xs text-slate-500"><th className="py-2 pr-2">Contato</th><th className="py-2 pr-2">Empresa</th><th className="py-2 pr-2 text-right">Eventos</th><th className="py-2 text-right">Presenças</th><th className="py-2 pl-2 text-center">WhatsApp</th></tr></thead>
              <tbody>
                {a.top.map(({ c, eventos, presencas }) => (
                  <tr key={c.id} className="border-b border-slate-50">
                    <td className="py-1.5 pr-2 font-medium text-slate-800">{c.nome}</td>
                    <td className="py-1.5 pr-2 text-slate-600">{curto(c.empresa ?? "—", 28)}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{eventos}</td>
                    <td className="py-1.5 text-right tabular-nums font-semibold text-brand-700">{presencas}</td>
                    <td className="py-1.5 pl-2 text-center">{c.telefone ? <MessageCircle className="mx-auto h-4 w-4 text-brand-600" /> : <span className="text-xs text-slate-400">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">Candidatos naturais a embaixadores, depoimentos e indicações.</p>
        </Cartao>

        <Cartao titulo="Pesquisa de satisfação">
          {!a.notas.length ? <p className="text-sm text-slate-500">Nenhuma resposta importada ainda.</p> : (<>
            <div className="text-center"><div className="text-4xl font-semibold text-brand-700">{a.nps}</div><div className="text-xs text-slate-500">NPS ({a.notas.length} respostas)</div></div>
            <div className="mt-4"><Barras total={a.notas.length} itens={[
              { rotulo: "Promotores (9–10)", qtd: a.prom },
              { rotulo: "Neutros (7–8)", qtd: a.notas.length - a.prom - a.detr, fraco: true },
              { rotulo: "Detratores (0–6)", qtd: a.detr, fraco: true },
            ]} /></div>
            <p className="mt-3 text-sm text-slate-700"><b>{a.interessados}</b> querem conversar sobre a próxima etapa.</p>
          </>)}
        </Cartao>
      </div>
    </div>
  );
}

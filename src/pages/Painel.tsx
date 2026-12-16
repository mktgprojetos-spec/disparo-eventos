import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Origens from "./Origens";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import { Download, FileSpreadsheet, X, ExternalLink, CalendarCheck2, CalendarClock, Flame, MessageCircle, Repeat, Star, Users, UserCheck } from "lucide-react";
import type { Contato, ContatoOrigem, Evento, Origem, Participacao, Resposta } from "@/lib/types";
import { buscarTodos, carregarContatos, carregarEventos } from "@/lib/db";
import { calcularMetricasOrigens, carregarOrigens } from "@/lib/origens";
import { fmtData, formatarTelefone, normKey } from "@/lib/normalize";
import { Botao, Cartao, Carregando, Modal, msgErro, useToast } from "@/components/ui";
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
const ROT_PERIODO = { todos: "Todos", ano: "Este ano", "6m": "Últimos 6 meses", "3m": "Últimos 3 meses" } as const;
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
  const [params, setParams] = useSearchParams();
  const aba = params.get("aba") === "origens" ? "origens" : "analise";
  const [periodo, setPeriodo] = useState<"todos" | "ano" | "6m" | "3m">("todos");
  const [sel, setSel] = useState<string | null>(null);
  const [modoLista, setModoLista] = useState<"qtd" | "pct">("qtd");
  const [modoNovos, setModoNovos] = useState<"qtd" | "pct">("qtd");
  const [grupo, setGrupo] = useState<{ titulo: string; lista: Contato[] } | null>(null);
  const [d, setD] = useState<{ eventos: Evento[]; contatos: Contato[]; parts: Participacao[]; origens: Origem[]; vinculos: ContatoOrigem[]; resp: Resposta[] } | null>(null);

  const carregar = () => {
    Promise.all([carregarEventos(), carregarContatos(), buscarTodos<Participacao>("participacoes", "contato_id,evento_id,status"), carregarOrigens(), buscarTodos<Resposta>("respostas")])
      .then(([eventos, contatos, parts, { origens, vinculos }, resp]) => setD({ eventos, contatos, parts, origens, vinculos, resp }))
      .catch((e) => toast(msgErro(e), "erro"));
  };
  useEffect(() => { carregar(); }, []);

  const a = useMemo(() => {
    if (!d) return null;
    const hoje = new Date().toISOString();
    const realizados = d.eventos.filter((e) => (e.status === "realizado" || e.status === "encerrado"));
    const andamento = d.eventos.filter((e) => e.status === "rascunho" || e.status === "convidando");
    const proximos = andamento.filter((e) => e.data_hora && e.data_hora >= hoje).sort((x, y) => x.data_hora!.localeCompare(y.data_hora!));
    const mo = calcularMetricasOrigens(d.origens, d.vinculos, d.contatos.length, d.parts);

    // por evento (ordem de data)
    const porEv = new Map<string, Participacao[]>();
    for (const p of d.parts) porEv.set(p.evento_id, [...(porEv.get(p.evento_id) ?? []), p]);
    const novosPorEvento = new Map(mo.porOrigem.filter((l) => l.origem.evento_id).map((l) => [l.origem.evento_id!, l]));
    const agora = new Date();
    const limite = periodo === "3m" ? new Date(agora.getFullYear(), agora.getMonth() - 3, agora.getDate())
      : periodo === "6m" ? new Date(agora.getFullYear(), agora.getMonth() - 6, agora.getDate())
      : periodo === "ano" ? new Date(agora.getFullYear(), 0, 1) : null;
    const noPeriodo = (e: Evento) => !limite || (!!e.data_hora && new Date(e.data_hora) >= limite);
    const evs = [...d.eventos].filter(noPeriodo).sort((x, y) => (x.data_hora ?? "9").localeCompare(y.data_hora ?? "9")).map((e) => {
      const ps = porEv.get(e.id) ?? [];
      const presentes = ps.filter((p) => p.status === "Compareceu").length;
      const faltou = ps.filter((p) => p.status === "Faltou").length;
      const cancelou = ps.filter((p) => p.status === "Cancelou").length;
      const lo = novosPorEvento.get(e.id);
      return { id: e.id, nome: curto(e.nome, 18), ev: e, nomeCompleto: `${e.nome}${e.data_hora ? ` · ${fmtData(e.data_hora).slice(0, 10)}` : ""}`,
        lista: ps.length, presentes, faltou, cancelou,
        // lista só de presentes (sem quem faltou) não serve para medir comparecimento
        comPresenca: presentes > 0 && presentes < ps.length, taxa: pct(presentes, ps.length),
        Novos: lo?.novos ?? 0, Recorrentes: lo?.recorrentes ?? 0,
        pctNovos: pct(lo?.novos ?? 0, (lo?.novos ?? 0) + (lo?.recorrentes ?? 0)), pctRec: pct(lo?.recorrentes ?? 0, (lo?.novos ?? 0) + (lo?.recorrentes ?? 0)) };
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
      const n = presencasC.get(c.id) ?? 0; return n >= min && n <= max && (!!c.telefone && !c.opt_out) === pode; });
    const segmentos = [
      { faixa: "Nunca compareceu", pode: seg(0, 0, true), naoPode: seg(0, 0, false), acao: "Reativar com convite", acaoSem: "Completar dados ou descartar" },
      { faixa: "Compareceu 1 vez", pode: seg(1, 1, true), naoPode: seg(1, 1, false), acao: "Nutrir e convidar de novo", acaoSem: "Completar WhatsApp" },
      { faixa: "Compareceu 2+ vezes", pode: seg(2, 999, true), naoPode: seg(2, 999, false), acao: "Embaixadores: depoimento e indicação", acaoSem: "Completar WhatsApp (prioridade)" },
    ];

    const realizadosPer = realizados.filter(noPeriodo);
    return { realizadosPer, presencasC, realizados, andamento, proximos, mo, evs, comPres, totPres, totLista, acionaveis, jaFoi, fieis, top, qualidade,
      fat: contar((c) => faixaFaturamento(c.faturamento), FAIXAS), cargo: contar((c) => nivelCargo(c.cargo), NIVEIS),
      notas, prom, detr, nps, media, interessados, matrizEv, mediaNovos, segmentos };
  }, [d, periodo]);

  if (!d || !a) return <Carregando />;
  const total = d.contatos.length;

  const exportarExcel = () => {
    const wb = XLSX.utils.book_new();
    const folha = (nome: string, linhas: (string | number | null)[][]) => {
      const ws = XLSX.utils.aoa_to_sheet(linhas);
      ws["!cols"] = linhas[0].map((_, i) => ({ wch: Math.min(50, Math.max(12, ...linhas.map((l) => String(l[i] ?? "").length + 2))) }));
      XLSX.utils.book_append_sheet(wb, ws, nome);
    };
    folha("Indicadores", [["Indicador", "Valor", "Detalhe"],
      ["Eventos realizados", a.realizados.length, `${d.eventos.length} cadastrados`],
      ["Período dos gráficos", ROT_PERIODO[periodo], ""],
      ["Eventos em andamento", a.andamento.length, ""],
      ["Contatos na base", total, `${a.acionaveis} com WhatsApp e liberados para envio`],
      ["Contatos recorrentes (2+ eventos)", a.mo.recorrentes, `${pct(a.mo.recorrentes, a.mo.comOrigem)}% dos contatos com origem`],
      ["Já compareceram a algum evento", a.jaFoi, `${pct(a.jaFoi, total)}% da base`],
      ["Presentes em 2+ eventos", a.fieis, ""],
      ["Comparecimento médio (%)", pct(a.totPres, a.totLista), `${a.totPres} presentes de ${a.totLista} na lista`],
      ["NPS da pesquisa", a.nps, a.notas.length ? `${a.notas.length} respostas · nota média ${a.media!.toFixed(1)}` : "sem respostas"],
      ["Interessados na próxima etapa", a.interessados, ""],
      ["Gerado em", new Date().toLocaleString("pt-BR"), ""]]);
    folha("Eventos", [["Evento", "Na lista", "Presentes", "Faltaram", "Cancelaram", "Comparecimento (%)", "Contatos novos", "Recorrentes", "% novos"],
      ...a.evs.filter((e) => e.lista > 0).map((e) => [e.nomeCompleto, e.lista, e.presentes, e.faltou, e.cancelou, e.comPresenca ? e.taxa : null, e.Novos, e.Recorrentes, pct(e.Novos, e.Novos + e.Recorrentes)])]);
    folha("Matriz de contatos", [["Engajamento", "Pode receber WhatsApp", "Ação", "Sem WhatsApp ou não enviar", "Ação"],
      ...a.segmentos.map((g) => [g.faixa, g.pode.length, g.acao, g.naoPode.length, g.acaoSem])]);
    folha("Recorrência", [["Em quantos eventos", "Contatos"], ...a.mo.distribuicao.map((x) => [x.faixa, x.qtd])]);
    folha("Qualidade e perfil", [["Grupo", "Item", "Contatos", "% da base"],
      ...a.qualidade.map((x) => ["Qualidade da base", x.rotulo, x.qtd, pct(x.qtd, total)]),
      ...a.fat.map((x) => ["Faixa de faturamento", x.rotulo, x.qtd, pct(x.qtd, total)]),
      ...a.cargo.map((x) => ["Nível do cargo", x.rotulo, x.qtd, pct(x.qtd, total)])]);
    folha("Mais engajados", [["Contato", "Empresa", "Cargo", "E-mail", "WhatsApp", "Eventos", "Presenças"],
      ...a.top.map(({ c, eventos, presencas }) => [c.nome, c.empresa, c.cargo, c.email, c.telefone, eventos, presencas])]);
    XLSX.writeFile(wb, `Painel_Disparo_Eventos_${new Date().toISOString().slice(0, 10)}.xlsx`, { compression: true });
  };
  const evComDados = a.evs.filter((e) => e.lista > 0);
  const evSel = a.evs.find((e) => e.id === sel) ?? null;
  const media = pct(a.totPres, a.totLista);
  // quadrantes da matriz de eventos (cores categóricas fixas)
  const QUAD = {
    atrai: { rotulo: "↗ Atrai e engaja", dica: "formato a repetir e escalar", cor: "#257de0", fundo: "#eaf2fc" },
    fideliza: { rotulo: "↖ Fideliza", dica: "público conhecido e presente: bom para vender a próxima etapa", cor: "#00b894", fundo: "#e6f8f4" },
    converte: { rotulo: "↘ Atrai, mas não converte", dica: "reforçar confirmação e lembretes", cor: "#f2a600", fundo: "#fef6e6" },
    revisar: { rotulo: "↙ Revisar", dica: "pouco público novo e baixa presença", cor: "#ec4647", fundo: "#fdeced" },
  } as const;
  const quad = (e: { pNovos: number; taxa: number }) => e.taxa >= media ? (e.pNovos >= a.mediaNovos ? "atrai" : "fideliza") : (e.pNovos >= a.mediaNovos ? "converte" : "revisar");
  const opac = (id: string) => (!sel || sel === id ? 1 : 0.3);
  const clicar = (x: any) => { const id = x?.id ?? x?.payload?.id ?? x?.activePayload?.[0]?.payload?.id; if (id) setSel(sel === id ? null : id); };
  const abrirGrupo = (titulo: string, lista: Contato[]) => setGrupo({ titulo, lista: [...lista].sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR")) });
  const exportarGrupo = () => {
    if (!grupo) return;
    const ws = XLSX.utils.aoa_to_sheet([["Nome", "Empresa", "Cargo", "E-mail", "WhatsApp", "Presenças", "Origem"],
      ...grupo.lista.map((c) => [c.nome, c.empresa, c.cargo, c.email, c.telefone, a.presencasC.get(c.id) ?? 0, c.origem])]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Contatos");
    XLSX.writeFile(wb, `${grupo.titulo.replace(/[^\w\-]+/g, "_")}.xlsx`);
  };
  const Seg = ({ valor, set }: { valor: "qtd" | "pct"; set: (v: "qtd" | "pct") => void }) => (
    <div className="no-print inline-flex rounded-lg border border-slate-200 p-0.5 text-xs">
      {(["qtd", "pct"] as const).map((v) => (
        <button key={v} onClick={() => set(v)} className={`rounded-md px-2 py-0.5 ${valor === v ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{v === "qtd" ? "Quantidade" : "%"}</button>
      ))}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Painel geral</h1>
          <p className="text-sm text-slate-500">Eventos, base de contatos e origens em um só lugar. <span className="hidden print:inline">Gerado em {new Date().toLocaleString("pt-BR")} · período: {ROT_PERIODO[periodo]}.</span></p>
        </div>
        <div className="no-print flex gap-2">
          <Botao variante="secundario" onClick={() => window.print()}><Download className="h-4 w-4" />Exportar PDF</Botao>
          <Botao variante="secundario" onClick={exportarExcel}><FileSpreadsheet className="h-4 w-4" />Exportar Excel</Botao>
        </div>
      </div>

      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
        <div className="flex gap-1">
          {([["analise", "Análise"], ["origens", "Origens e recorrentes"]] as const).map(([k, r]) => (
            <button key={k} onClick={() => setParams(k === "origens" ? { aba: "origens" } : {})}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${aba === k ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>{r}</button>
          ))}
        </div>
        {aba === "analise" && (
          <div className="flex flex-wrap items-center gap-1 pb-1.5 text-xs">
            <span className="mr-1 text-slate-500">Período dos eventos:</span>
            {(Object.keys(ROT_PERIODO) as (keyof typeof ROT_PERIODO)[]).map((k) => (
              <button key={k} onClick={() => { setPeriodo(k); setSel(null); }}
                className={`rounded-full border px-2.5 py-1 ${periodo === k ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-brand-300"}`}>{ROT_PERIODO[k]}</button>
            ))}
          </div>
        )}
      </div>

      {aba === "origens" ? <Origens embutido aoAlterar={carregar} /> : (<>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icone={CalendarCheck2} rotulo="Eventos realizados" valor={a.realizadosPer.length} sub={periodo === "todos" ? `${d.eventos.length} cadastrados no total` : `no período · ${a.realizados.length} no total`} />
        <Kpi icone={CalendarClock} rotulo="Em andamento" valor={a.andamento.length}
          sub={a.proximos[0] ? `Próximo: ${a.proximos[0].nome} · ${fmtData(a.proximos[0].data_hora).slice(0, 10)}` : "Nenhum evento em rascunho ou convidando"} />
        <Kpi icone={Users} rotulo="Contatos na base" valor={total} sub={`${a.acionaveis} com WhatsApp e liberados para envio`} destaque />
        <Kpi icone={Repeat} rotulo="Contatos recorrentes" valor={a.mo.recorrentes} sub={`${pct(a.mo.recorrentes, a.mo.comOrigem)}% estiveram em 2 ou mais eventos`} destaque />
        <Kpi icone={UserCheck} rotulo="Já compareceram a algum evento" valor={a.jaFoi} sub={`${pct(a.jaFoi, total)}% da base`} />
        <Kpi icone={Flame} rotulo="Presentes em 2+ eventos" valor={a.fieis} sub="público mais engajado" />
        <Kpi icone={CalendarCheck2} rotulo="Comparecimento médio" valor={`${media}%`} sub={`${a.totPres} presentes de ${a.totLista} na lista (${a.comPres.length} eventos)`} />
        <Kpi icone={Star} rotulo="NPS da pesquisa" valor={a.nps ?? "—"} sub={a.notas.length ? `nota média ${a.media!.toFixed(1).replace(".", ",")} · ${a.notas.length} respostas` : "sem respostas importadas"} />
      </div>

      <p className="no-print -mt-2 text-xs text-slate-500">Dica: clique em um evento em qualquer gráfico para ver os detalhes dele e destacá-lo nos demais.</p>

      {evSel && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm">
          <div className="font-semibold text-brand-800">{evSel.nomeCompleto}</div>
          <div>Na lista <b>{evSel.lista}</b></div>
          <div>Presentes <b>{evSel.presentes}</b>{evSel.comPresenca && <span className="text-slate-500"> ({evSel.taxa}%)</span>}</div>
          <div>Faltaram <b>{evSel.faltou}</b></div>
          <div>Cancelaram <b>{evSel.cancelou}</b></div>
          <div>Novos <b>{evSel.Novos}</b> · Recorrentes <b>{evSel.Recorrentes}</b></div>
          <div className="ml-auto flex items-center gap-3">
            <Link to={`/eventos/${evSel.id}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline"><ExternalLink className="h-4 w-4" />Abrir evento</Link>
            <button onClick={() => setSel(null)} className="rounded p-1 text-slate-500 hover:bg-white" title="Limpar seleção"><X className="h-4 w-4" /></button>
          </div>
        </div>
      )}

      {!evComDados.length ? <Cartao><p className="text-sm text-slate-500">Nenhum evento com dados neste período.</p></Cartao> : (
      <div className="grid gap-5 xl:grid-cols-2">
        <Cartao titulo={modoLista === "qtd" ? "Lista × presentes por evento" : "Comparecimento por evento (% da lista)"} acoes={<Seg valor={modoLista} set={setModoLista} />}>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={modoLista === "qtd" ? evComDados : a.comPres} margin={{ top: 18, right: 8, left: -18, bottom: 0 }} barGap={2} onClick={clicar} style={{ cursor: "pointer" }}>
              <CartesianGrid vertical={false} stroke={COR.grade} />
              <XAxis dataKey="nome" tick={{ fontSize: 10, fill: COR.eixo }} interval={0} angle={-30} textAnchor="end" height={70} />
              <YAxis tick={{ fontSize: 11, fill: COR.eixo }} allowDecimals={false} domain={modoLista === "pct" ? [0, 100] : undefined} unit={modoLista === "pct" ? "%" : ""} />
              <Tooltip cursor={{ fill: "#f1f5f9" }} content={<DicaGrafico extra={(p: any) => p && <div className="mt-1 text-slate-600">{p.presentes} presentes · {p.faltou} faltaram · {p.cancelou} cancelaram{p.comPresenca ? ` · ${p.taxa}%` : ""}</div>} />} />
              {modoLista === "qtd" ? (<>
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="lista" name="Na lista" fill={COR.vazio} radius={[4, 4, 0, 0]}>
                  {evComDados.map((e) => <Cell key={e.id} fillOpacity={opac(e.id)} />)}
                </Bar>
                <Bar dataKey="presentes" name="Presentes" fill={COR.s1} radius={[4, 4, 0, 0]}>
                  {evComDados.map((e) => <Cell key={e.id} fillOpacity={opac(e.id)} />)}
                  <LabelList dataKey="presentes" position="top" style={{ fontSize: 10, fill: "#334155" }} formatter={(v: number) => (v ? v : "")} />
                </Bar>
              </>) : (<>
                <ReferenceLine y={media} stroke="#94a3b8" strokeDasharray="4 4" label={{ value: `média ${media}%`, position: "insideTopRight", fontSize: 10, fill: COR.eixo }} />
                <Bar dataKey="taxa" name="Comparecimento (%)" radius={[4, 4, 0, 0]}>
                  {a.comPres.map((e) => <Cell key={e.id} fill={e.taxa >= media ? COR.s1 : "#93c5fd"} fillOpacity={opac(e.id)} />)}
                  <LabelList dataKey="taxa" position="top" style={{ fontSize: 10, fill: "#334155" }} formatter={(v: number) => `${v}%`} />
                </Bar>
              </>)}
            </BarChart>
          </ResponsiveContainer>
          {modoLista === "pct" && <p className="mt-1 text-xs text-slate-500">Só eventos com lista de presença completa (o Evolution 1 só tem quem compareceu e fica de fora).</p>}
        </Cartao>

        <Cartao titulo="Contatos novos × recorrentes por evento" acoes={<Seg valor={modoNovos} set={setModoNovos} />}>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={evComDados} margin={{ top: 18, right: 8, left: -18, bottom: 0 }} onClick={clicar} style={{ cursor: "pointer" }}>
              <CartesianGrid vertical={false} stroke={COR.grade} />
              <XAxis dataKey="nome" tick={{ fontSize: 10, fill: COR.eixo }} interval={0} angle={-30} textAnchor="end" height={70} />
              <YAxis tick={{ fontSize: 11, fill: COR.eixo }} allowDecimals={false} domain={modoNovos === "pct" ? [0, 100] : undefined} unit={modoNovos === "pct" ? "%" : ""} />
              <Tooltip cursor={{ fill: "#f1f5f9" }} content={<DicaGrafico extra={(p: any) => p && <div className="mt-1 text-slate-600">{p.pctNovos}% novos · {p.pctRec}% já tinham vindo</div>} />} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey={modoNovos === "qtd" ? "Novos" : "pctNovos"} name="Novos" stackId="a" fill={COR.s1} stroke="#fff" strokeWidth={1}>
                {evComDados.map((e) => <Cell key={e.id} fillOpacity={opac(e.id)} />)}
              </Bar>
              <Bar dataKey={modoNovos === "qtd" ? "Recorrentes" : "pctRec"} name="Recorrentes" stackId="a" fill={COR.s2} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]}>
                {evComDados.map((e) => <Cell key={e.id} fillOpacity={opac(e.id)} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Cartao>

        <Cartao titulo="Matriz dos eventos: público novo × comparecimento" acoes={<span className="text-xs text-slate-500">passe o mouse ou clique nos pontos</span>}>
          <ResponsiveContainer width="100%" height={300}>
            <ScatterChart margin={{ top: 16, right: 24, left: -6, bottom: 8 }}>
              <ReferenceArea x1={0} x2={a.mediaNovos} y1={media} y2={100} fill={QUAD.fideliza.fundo} fillOpacity={1} stroke="none" />
              <ReferenceArea x1={a.mediaNovos} x2={100} y1={media} y2={100} fill={QUAD.atrai.fundo} fillOpacity={1} stroke="none" />
              <ReferenceArea x1={0} x2={a.mediaNovos} y1={0} y2={media} fill={QUAD.revisar.fundo} fillOpacity={1} stroke="none" />
              <ReferenceArea x1={a.mediaNovos} x2={100} y1={0} y2={media} fill={QUAD.converte.fundo} fillOpacity={1} stroke="none" />
              <CartesianGrid stroke={COR.grade} strokeOpacity={0.6} />
              <XAxis type="number" dataKey="pNovos" name="Contatos novos" unit="%" domain={[0, 100]} tick={{ fontSize: 11, fill: COR.eixo }}
                label={{ value: "% de contatos novos no evento →", position: "insideBottom", offset: -4, fontSize: 11, fill: COR.eixo }} />
              <YAxis type="number" dataKey="taxa" name="Comparecimento" unit="%" domain={[0, 100]} tick={{ fontSize: 11, fill: COR.eixo }}
                label={{ value: "comparecimento →", angle: -90, position: "insideLeft", offset: 16, fontSize: 11, fill: COR.eixo }} />
              <ReferenceLine x={a.mediaNovos} stroke="#94a3b8" strokeDasharray="4 4" />
              <ReferenceLine y={media} stroke="#94a3b8" strokeDasharray="4 4" />
              <Tooltip cursor={{ strokeDasharray: "3 3" }} content={({ active, payload }: any) => active && payload?.length ? (
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
                  <div className="mb-1 font-semibold text-slate-800">{payload[0].payload.nomeCompleto}</div>
                  <div className="text-slate-600">Contatos novos: <b className="text-slate-800">{payload[0].payload.pNovos}%</b> ({payload[0].payload.Novos})</div>
                  <div className="text-slate-600">Comparecimento: <b className="text-slate-800">{payload[0].payload.taxa}%</b> ({payload[0].payload.presentes} de {payload[0].payload.lista})</div>
                  <div className="mt-1 font-medium" style={{ color: QUAD[quad(payload[0].payload)].cor }}>{QUAD[quad(payload[0].payload)].rotulo}</div>
                </div>) : null} />
              <Scatter data={a.matrizEv} fill={COR.s1} stroke="#fff" strokeWidth={2} onClick={clicar} style={{ cursor: "pointer" }}>
                {a.matrizEv.map((e) => <Cell key={e.id} fill={QUAD[quad(e)].cor} fillOpacity={opac(e.id)} />)}
                <LabelList dataKey="nome" position="top" style={{ fontSize: 11, fontWeight: 600, fill: "#1e293b" }} formatter={(v: string) => (evSel && evSel.nome === v ? v : "")} />
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            {(["fideliza", "atrai", "revisar", "converte"] as const).map((k) => {
              const n = a.matrizEv.filter((e) => quad(e) === k);
              return (
                <div key={k} className="rounded-lg border-l-4 p-2" style={{ borderColor: QUAD[k].cor, background: QUAD[k].fundo }}>
                  <div className="flex items-center justify-between gap-2"><b className="text-slate-800">{QUAD[k].rotulo}</b><span className="tabular-nums text-slate-600">{n.length} {n.length === 1 ? "evento" : "eventos"}</span></div>
                  <div className="text-slate-600">{QUAD[k].dica}</div>
                  {n.length > 0 && <div className="mt-0.5 text-slate-500">{n.map((e) => e.nome).join(" · ")}</div>}
                </div>
              );
            })}
          </div>
        </Cartao>

        <Cartao titulo="Matriz dos contatos: engajamento × alcance" acoes={<span className="text-xs text-slate-500">clique para ver a lista</span>}>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-1.5 text-sm">
              <thead><tr className="text-xs text-slate-500"><th></th><th className="font-medium">Pode receber WhatsApp</th><th className="font-medium">Sem WhatsApp ou não enviar</th></tr></thead>
              <tbody>
                {a.segmentos.map((g) => {
                  const max = Math.max(1, ...a.segmentos.flatMap((x) => [x.pode.length, x.naoPode.length]));
                  const cel = (lista: Contato[], acao: string, forte: boolean) => (
                    <td className="cursor-pointer rounded-lg p-3 align-top transition hover:ring-2 hover:ring-brand-300"
                      style={{ background: forte ? `rgba(37,125,224,${0.08 + 0.5 * (lista.length / max)})` : `rgba(148,163,184,${0.08 + 0.35 * (lista.length / max)})` }}
                      onClick={() => abrirGrupo(`${g.faixa} · ${forte ? "com WhatsApp" : "sem WhatsApp"}`, lista)}>
                      <div className="text-2xl font-semibold tabular-nums text-slate-800">{lista.length}</div>
                      <div className="text-xs text-slate-600">{pct(lista.length, total)}% da base</div>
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
          <p className="mt-2 text-xs text-slate-500">Quanto mais escura a célula, maior o grupo. Considera a base inteira, independente do período.</p>
        </Cartao>
      </div>
      )}

      <div className="grid gap-5 lg:grid-cols-4">
        <Cartao titulo="Em quantos eventos cada contato esteve">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={a.mo.distribuicao.filter((x) => x.faixa !== "Sem origem" || x.qtd > 0)} layout="vertical" margin={{ top: 0, right: 36, left: 4, bottom: 0 }}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="faixa" tick={{ fontSize: 11, fill: COR.eixo }} width={72} />
              <Tooltip cursor={{ fill: "#f1f5f9" }} content={<DicaGrafico />} />
              <Bar dataKey="qtd" name="Contatos" fill={COR.s1} radius={[0, 4, 4, 0]}>
                <LabelList dataKey="qtd" position="right" style={{ fontSize: 11, fill: "#334155" }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <p className="mt-1 text-xs text-slate-500">Média de {a.mo.mediaOrigens.toFixed(2).replace(".", ",")} eventos por contato.</p>
        </Cartao>
        <Cartao titulo="Qualidade da base"><Barras itens={a.qualidade} total={total} /></Cartao>
        <Cartao titulo="Faixa de faturamento"><Barras itens={a.fat} total={total} />
          <p className="mt-3 text-xs text-slate-500">Pedir faturamento na inscrição melhora a qualificação dos leads.</p></Cartao>
        <Cartao titulo="Nível do cargo"><Barras itens={a.cargo} total={total} /></Cartao>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Cartao titulo="Contatos mais engajados" className="lg:col-span-2" acoes={<button className="no-print text-xs text-brand-700 hover:underline" onClick={() => setParams({ aba: "origens" })}>Ver lista completa</button>}>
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
      </>)}

      <Modal aberto={!!grupo} onFechar={() => setGrupo(null)} titulo={grupo ? `${grupo.titulo} (${grupo.lista.length})` : ""} largura="max-w-3xl"
        rodape={<Botao variante="secundario" onClick={exportarGrupo}><FileSpreadsheet className="h-4 w-4" />Exportar lista (Excel)</Botao>}>
        <div className="max-h-[60vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white"><tr className="border-b border-slate-100 text-left text-xs text-slate-500"><th className="py-2 pr-2">Contato</th><th className="py-2 pr-2">Empresa</th><th className="py-2 pr-2">WhatsApp</th><th className="py-2 text-right">Presenças</th></tr></thead>
            <tbody>
              {grupo?.lista.map((c) => (
                <tr key={c.id} className="border-b border-slate-50">
                  <td className="py-1.5 pr-2 font-medium text-slate-800">{c.nome}</td>
                  <td className="py-1.5 pr-2 text-slate-600">{curto(c.empresa ?? "—", 30)}</td>
                  <td className="py-1.5 pr-2 text-slate-600">{c.telefone ? formatarTelefone(c.telefone) : "—"}</td>
                  <td className="py-1.5 text-right tabular-nums">{a.presencasC.get(c.id) ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>
    </div>
  );
}

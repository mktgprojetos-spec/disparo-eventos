import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, FileDown, FileSpreadsheet, MapPin, Pencil, Users, Send, Bell, BellRing, UserCheck, ClipboardCheck, MessageSquareHeart, BarChart3, Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Config, Etapa, Evento, Participacao, Resposta } from "@/lib/types";
import { carregarConfig, carregarEtapas, carregarEvento, carregarParticipacoes, carregarRespostas, enviadosHoje } from "@/lib/db";
import { calcularMetricas, fmtTaxa } from "@/lib/metrics";
import { elegivel } from "@/lib/status";
import { fmtData } from "@/lib/normalize";
import { relatorioExcel, relatorioPDF } from "@/lib/exports";
import { Barra, Botao, Carregando, Numero, msgErro, useToast } from "@/components/ui";
import EventoForm, { STATUS_EVENTO } from "@/components/EventoForm";
import Lista from "./evento/Lista";
import EtapaEnvio from "./evento/EtapaEnvio";
import Participantes from "./evento/Participantes";
import Presenca from "./evento/Presenca";
import Pesquisa from "./evento/Pesquisa";
import Resultados from "./evento/Resultados";

export interface Ctx {
  evento: Evento;
  etapas: Etapa[];
  parts: Participacao[];
  respostas: Resposta[];
  config: Config;
  hoje: number;
  setParts: React.Dispatch<React.SetStateAction<Participacao[]>>;
  setHoje: React.Dispatch<React.SetStateAction<number>>;
  recarregar: () => Promise<void>;
}

type PassoId = "lista" | "e1" | "e2" | "e3" | "inscricoes" | "presenca" | "pesquisa" | "resultados";

export default function EventoPainel() {
  const { id } = useParams();
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const passo = (sp.get("etapa") as PassoId) || "lista";
  const [evento, setEvento] = useState<Evento | null>(null);
  const [etapas, setEtapas] = useState<Etapa[]>([]);
  const [parts, setParts] = useState<Participacao[]>([]);
  const [respostas, setRespostas] = useState<Resposta[]>([]);
  const [config, setConfig] = useState<Config | null>(null);
  const [hoje, setHoje] = useState(0);
  const [editar, setEditar] = useState(false);

  const recarregar = useCallback(async () => {
    if (!id) return;
    try {
      const [ev, et, ps, rs, cfg, h] = await Promise.all([carregarEvento(id), carregarEtapas(id), carregarParticipacoes(id), carregarRespostas(id), carregarConfig(), enviadosHoje()]);
      setEvento(ev); setEtapas(et); setParts(ps); setRespostas(rs); setConfig(cfg); setHoje(h);
    } catch (e) { toast(msgErro(e), "erro"); }
  }, [id]);
  useEffect(() => { recarregar(); }, [recarregar]);

  const m = useMemo(() => calcularMetricas(parts), [parts]);
  if (!evento || !config) return <Carregando />;

  const ctx: Ctx = { evento, etapas, parts, respostas, config, hoje, setParts, setHoje, recarregar };
  const pend = (n: number) => parts.filter((p) => elegivel(p, n)).length;
  const dataEt = (n: number) => etapas.find((e) => e.etapa === n)?.data_planejada;
  const hojeISO = new Date().toISOString().slice(0, 10);
  const situacao = (n: number) => {
    const d = dataEt(n), p = pend(n);
    if (!p) return { txt: "concluída", cor: "text-emerald-600" };
    if (!d) return { txt: `${p} na fila`, cor: "text-slate-500" };
    if (d < hojeISO) return { txt: `${p} na fila · atrasada`, cor: "text-rose-600" };
    if (d === hojeISO) return { txt: `${p} na fila · hoje`, cor: "text-brand-700 font-semibold" };
    return { txt: `${p} na fila · ${d.split("-").reverse().slice(0, 2).join("/")}`, cor: "text-slate-500" };
  };

  const passos: { id: PassoId; titulo: string; icone: any; principal: string; sub: string; prog?: [number, number]; cor?: string }[] = [
    { id: "lista", titulo: "Lista", icone: Users, principal: String(m.lista), sub: `${m.optouts} não enviar · ${parts.filter((p) => !p.contato?.telefone).length} sem tel.` },
    ...[1, 2, 3].map((n) => {
      const s = situacao(n);
      return { id: `e${n}` as PassoId, titulo: ["Convite", "Lembrete 1", "Lembrete 2"][n - 1], icone: [Send, Bell, BellRing][n - 1],
        principal: String(m.enviadas[n - 1]), sub: s.txt, cor: s.cor, prog: [m.enviadas[n - 1], m.enviadas[n - 1] + pend(n)] as [number, number] };
    }),
    { id: "inscricoes", titulo: "Inscrições", icone: UserCheck, principal: `${m.inscritos}`, sub: `${m.aprovados} aprovados · ${fmtTaxa(m.taxas.inscricao)}`, prog: [m.inscritos, m.enviadas[0]] },
    { id: "presenca", titulo: "Presença", icone: ClipboardCheck, principal: `${m.compareceram}`, sub: `de ${m.aprovados} aprovados · ${fmtTaxa(m.taxas.comparecimento)}`, prog: [m.compareceram, m.aprovados] },
    { id: "pesquisa", titulo: "Pesquisa", icone: MessageSquareHeart, principal: `${respostas.length}`, sub: `${m.enviadasPos} enviadas · ${pend(4)} na fila`, prog: [respostas.length, m.compareceram] },
    { id: "resultados", titulo: "Resultados", icone: BarChart3, principal: fmtTaxa(m.taxas.inscricao), sub: "dashboard e relatório" },
  ];

  const mudarStatusEvento = async (status: string) => {
    const { error } = await supabase.from("eventos").update({ status }).eq("id", evento.id);
    if (error) return toast(msgErro(error), "erro");
    setEvento({ ...evento, status: status as Evento["status"] });
  };

  return (
    <div>
      <Link to="/" className="no-print mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand-700"><ArrowLeft className="h-4 w-4" />Eventos</Link>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{evento.nome}</h1>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
            <span className="flex items-center gap-1"><CalendarDays className="h-4 w-4" />{fmtData(evento.data_hora, true) || "Sem data"}</span>
            {evento.local && <span className="flex items-center gap-1"><MapPin className="h-4 w-4" />{evento.local}</span>}
          </div>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <select className="input w-auto py-1.5" value={evento.status} onChange={(e) => mudarStatusEvento(e.target.value)}>
            {STATUS_EVENTO.map((s) => <option key={s.v} value={s.v}>{s.rotulo}</option>)}
          </select>
          <Botao variante="secundario" onClick={() => setEditar(true)}><Pencil className="h-4 w-4" />Editar</Botao>
          <Botao variante="secundario" onClick={() => relatorioPDF(evento, parts, respostas)}><FileDown className="h-4 w-4" />PDF</Botao>
          <Botao variante="secundario" onClick={() => relatorioExcel(evento, parts, respostas)}><FileSpreadsheet className="h-4 w-4" />Excel</Botao>
        </div>
      </div>

      {/* Trilha da cadência: cada etapa mostra seu número e abre o painel de ação */}
      <div className="no-print mb-5">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 2xl:grid-cols-8">
          {passos.map((p, i) => {
            const ativo = p.id === passo;
            const concluida = p.prog && p.prog[1] > 0 && p.prog[0] >= p.prog[1] && ["e1", "e2", "e3"].includes(p.id);
            const I = p.icone;
            return (
              <button key={p.id} onClick={() => setSp({ etapa: p.id })}
                className={`relative rounded-xl border p-3 text-left transition ${ativo ? "border-brand-500 bg-brand-50 ring-2 ring-brand-100" : "border-slate-200 bg-white hover:border-brand-300"}`}>
                <div className="flex items-center justify-between">
                  <span className={`flex items-center gap-1.5 text-xs font-semibold ${ativo ? "text-brand-700" : "text-slate-600"}`}>
                    <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] ${concluida ? "bg-emerald-500 text-white" : ativo ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500"}`}>
                      {concluida ? <Check className="h-3 w-3" /> : i + 1}
                    </span>{p.titulo}
                  </span>
                  <I className={`h-4 w-4 ${ativo ? "text-brand-600" : "text-slate-300"}`} />
                </div>
                <div className="mt-2 text-xl font-semibold">{p.principal}</div>
                <div className={`truncate text-[11px] ${p.cor ?? "text-slate-500"}`}>{p.sub}</div>
                {p.prog && <div className="mt-2"><Barra valor={p.prog[0]} total={p.prog[1]} cor={concluida ? "bg-emerald-500" : "bg-brand-600"} /></div>}
              </button>
            );
          })}
        </div>
      </div>

      {passo === "lista" && <Lista ctx={ctx} />}
      {passo === "e1" && <EtapaEnvio ctx={ctx} etapa={1} />}
      {passo === "e2" && <EtapaEnvio ctx={ctx} etapa={2} />}
      {passo === "e3" && <EtapaEnvio ctx={ctx} etapa={3} />}
      {passo === "inscricoes" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Numero rotulo="Clicaram" valor={m.clicaram} sub={`${fmtTaxa(m.taxas.clique)} das enviadas`} />
            <Numero rotulo="Responderam" valor={m.responderam} sub={fmtTaxa(m.taxas.resposta)} />
            <Numero rotulo="Inscritos" valor={m.inscritos} sub={fmtTaxa(m.taxas.inscricao)} destaque />
            <Numero rotulo="Aprovados" valor={m.aprovados} sub={`${fmtTaxa(m.taxas.aprovacao)} dos inscritos`} destaque />
            <Numero rotulo="Lista de espera" valor={m.listaEspera} />
            <Numero rotulo="Cancelaram" valor={m.cancelaram} sub={fmtTaxa(m.taxas.cancelamento)} />
          </div>
          <Participantes ctx={ctx} filtroInicial="inscricoes"
            acoes={<Link to={`/importar?evento=${evento.id}&tipo=aprovados`}><Botao variante="secundario" tamanho="sm">Importar aprovados do formulário</Botao></Link>} />
        </div>
      )}
      {passo === "presenca" && <Presenca ctx={ctx} />}
      {passo === "pesquisa" && <Pesquisa ctx={ctx} />}
      {passo === "resultados" && <Resultados ctx={ctx} />}

      <EventoForm aberto={editar} evento={evento} onFechar={() => setEditar(false)} onSalvo={(e) => { setEvento(e); setEditar(false); }} />
    </div>
  );
}

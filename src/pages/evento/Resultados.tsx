import { useEffect, useMemo, useState } from "react";
import { FileDown, FileSpreadsheet } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell, LabelList } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import type { Participacao } from "@/lib/types";
import { calcularMetricas, fmtTaxa, inscricoesPorDia } from "@/lib/metrics";
import { CAMPOS_FILTRO, valorCampo } from "@/lib/filters";
import { normKey } from "@/lib/normalize";
import { relatorioExcel, relatorioPDF } from "@/lib/exports";
import { calcularMetricasOrigens, carregarOrigens, dataOrigem } from "@/lib/origens";
import type { ContatoOrigem, Origem } from "@/lib/types";
import { Botao, Cartao, Numero } from "@/components/ui";
import type { Ctx } from "../EventoPainel";

const AZUIS = ["#1e40af", "#1d4ed8", "#2563eb", "#3b82f6", "#60a5fa", "#93c5fd"];

export default function Resultados({ ctx }: { ctx: Ctx }) {
  const { evento, parts, respostas } = ctx;
  const [etapaF, setEtapaF] = useState("todas");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [campo, setCampo] = useState("empresa");
  const [valor, setValor] = useState("");
  const [comparacao, setComparacao] = useState<any[]>([]);
  const [og, setOg] = useState<{ origens: Origem[]; vinculos: ContatoOrigem[] } | null>(null);
  useEffect(() => { carregarOrigens().then(setOg).catch(() => {}); }, []);


  const filtrados = useMemo(() => parts.filter((p) => {
    if (etapaF === "1" && !p.enviada1_em) return false;
    if (etapaF === "2" && !p.enviada2_em) return false;
    if (etapaF === "3" && !p.enviada3_em) return false;
    if (etapaF === "0" && p.enviada1_em) return false;
    const ref = p.enviada1_em ?? p.criado_em;
    if (de && ref.slice(0, 10) < de) return false;
    if (ate && ref.slice(0, 10) > ate) return false;
    if (valor && p.contato && !normKey(valorCampo(p.contato, campo)).includes(normKey(valor))) return false;
    return true;
  }), [parts, etapaF, de, ate, campo, valor]);

  const m = useMemo(() => calcularMetricas(filtrados), [filtrados]);
  // Novos × recorrentes: recorrente = contato que já tinha origem anterior a este evento
  const nr = useMemo(() => {
    if (!og) return null;
    const mo = calcularMetricasOrigens(og.origens, og.vinculos, 0);
    const porId = new Map(og.origens.map((o) => [o.id, o]));
    const esta = og.origens.find((o) => o.evento_id === evento.id) ?? og.origens.find((o) => normKey(o.nome) === normKey(evento.nome));
    const ref = esta ? dataOrigem(esta) : (evento.data_hora ?? new Date().toISOString()).slice(0, 10);
    let novos = 0, rec = 0, novosPres = 0, recPres = 0;
    for (const p of filtrados) {
      const prim = mo.primeira.get(p.contato_id);
      const o = prim ? porId.get(prim) : undefined;
      const recorrente = !!o && o.id !== esta?.id && dataOrigem(o) <= ref;
      if (recorrente) { rec++; if (p.status === "Compareceu") recPres++; } else { novos++; if (p.status === "Compareceu") novosPres++; }
    }
    return { novos, rec, novosPres, recPres, esta };
  }, [og, filtrados, evento]);
  const funil = [
    { etapa: "Lista", v: m.lista }, { etapa: "Enviada", v: m.enviadas[0] }, { etapa: "Clicou", v: m.clicaram },
    { etapa: "Inscrito", v: m.inscritos }, { etapa: "Aprovado", v: m.aprovados }, { etapa: "Compareceu", v: m.compareceram },
  ];
  const porEtapa = [
    { etapa: "Convite", enviadas: m.enviadas[0] }, { etapa: "Lembrete 1", enviadas: m.enviadas[1] },
    { etapa: "Lembrete 2", enviadas: m.enviadas[2] }, { etapa: "Pós-evento", enviadas: m.enviadasPos },
  ];
  const linha = useMemo(() => inscricoesPorDia(filtrados), [filtrados]);

  useEffect(() => {
    (async () => {
      const [{ data: evs }, { data: ps }] = await Promise.all([
        supabase.from("eventos").select("id,nome,data_hora").order("data_hora", { ascending: true }),
        supabase.from("participacoes").select("evento_id,status,enviada1_em,inscrito_em,aprovado_em,clicou_em").limit(20000),
      ]);
      const por = new Map<string, Participacao[]>();
      for (const p of (ps ?? []) as any[]) por.set(p.evento_id, [...(por.get(p.evento_id) ?? []), p]);
      setComparacao((evs ?? []).slice(-8).map((e: any) => {
        const mm = calcularMetricas(por.get(e.id) ?? []);
        return { evento: e.nome.length > 18 ? e.nome.slice(0, 17) + "…" : e.nome, Enviadas: mm.enviadas[0], Inscritos: mm.inscritos, Aprovados: mm.aprovados, Presentes: mm.compareceram };
      }));
    })();
  }, []);

  const cards: [string, number, string?][] = [
    ["Lista", m.lista], ["Convites enviados", m.enviadas[0]], ["Lembrete 1", m.enviadas[1]], ["Lembrete 2", m.enviadas[2]],
    ["Não recebidas", m.naoRecebidas], ["Clicaram", m.clicaram], ["Responderam", m.responderam], ["Inscritos", m.inscritos],
    ["Aprovados", m.aprovados], ["Cancelaram", m.cancelaram], ["Sem resposta", m.semResposta], ["Não enviar", m.optouts],
    ["Compareceram", m.compareceram], ["Faltaram", m.faltaram],
  ];
  const taxas: [string, number | null][] = [
    ["Entrega", m.taxas.entrega], ["Clique", m.taxas.clique], ["Resposta", m.taxas.resposta], ["Inscrição", m.taxas.inscricao],
    ["Aprovação", m.taxas.aprovacao], ["Comparecimento", m.taxas.comparecimento], ["Cancelamento", m.taxas.cancelamento],
  ];

  return (
    <div className="space-y-4">
      <Cartao titulo="Filtros" acoes={<>
        <Botao tamanho="sm" variante="secundario" onClick={() => relatorioPDF(evento, filtrados, respostas)}><FileDown className="h-4 w-4" />Relatório PDF</Botao>
        <Botao tamanho="sm" variante="secundario" onClick={() => relatorioExcel(evento, filtrados, respostas)}><FileSpreadsheet className="h-4 w-4" />Relatório Excel</Botao>
      </>}>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <label><span className="label">Etapa</span>
            <select className="input" value={etapaF} onChange={(e) => setEtapaF(e.target.value)}>
              <option value="todas">Todas</option><option value="0">Ainda não convidados</option>
              <option value="1">Receberam convite</option><option value="2">Receberam lembrete 1</option><option value="3">Receberam lembrete 2</option>
            </select></label>
          <label><span className="label">Enviado de</span><input type="date" className="input" value={de} onChange={(e) => setDe(e.target.value)} /></label>
          <label><span className="label">até</span><input type="date" className="input" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
          <label><span className="label">Campo da base</span>
            <select className="input" value={campo} onChange={(e) => setCampo(e.target.value)}>
              {CAMPOS_FILTRO.filter((c) => c.campo !== "eventos").map((c) => <option key={c.campo} value={c.campo}>{c.rotulo}</option>)}
            </select></label>
          <label><span className="label">contém</span><input className="input" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="ex.: CEO" /></label>
        </div>
        {filtrados.length !== parts.length && <p className="mt-2 text-xs text-brand-700">Mostrando {filtrados.length} de {parts.length} contatos. Os relatórios seguem o filtro.</p>}
      </Cartao>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {cards.map(([r, v]) => <Numero key={r} rotulo={r} valor={v} />)}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {taxas.map(([r, v]) => <Numero key={r} rotulo={`Taxa de ${r.toLowerCase()}`} valor={fmtTaxa(v)} destaque />)}
      </div>

      {nr && (
        <Cartao titulo="Contatos novos × recorrentes neste evento">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Numero rotulo="Novos na lista" valor={nr.novos} sub={fmtTaxa(filtrados.length ? nr.novos / filtrados.length : null)} destaque />
            <Numero rotulo="Recorrentes na lista" valor={nr.rec} sub={fmtTaxa(filtrados.length ? nr.rec / filtrados.length : null)} />
            <Numero rotulo="Novos que compareceram" valor={nr.novosPres} />
            <Numero rotulo="Recorrentes que compareceram" valor={nr.recPres} />
          </div>
          <p className="mt-2 text-xs text-slate-500">Recorrente = contato que já vinha de uma origem anterior a {nr.esta ? `“${nr.esta.nome}”` : "este evento"}. Veja o comparativo entre todos os eventos em Origens e recorrência.</p>
        </Cartao>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Cartao titulo="Funil">
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={funil} layout="vertical" margin={{ left: 10, right: 40 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="etapa" width={80} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="v" name="Contatos" radius={[0, 4, 4, 0]} label={{ position: "right", fontSize: 12, fill: "#334155" }} isAnimationActive={false}>
                  {funil.map((_, i) => <Cell key={i} fill={AZUIS[i]} />)}
                  
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Cartao>
        <Cartao titulo="Enviadas por etapa">
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={porEtapa}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="etapa" tick={{ fontSize: 12 }} /><YAxis allowDecimals={false} width={30} tick={{ fontSize: 12 }} />
                <Tooltip /><Bar dataKey="enviadas" name="Enviadas" fill="#2563eb" radius={[4, 4, 0, 0]} label={{ position: "top", fontSize: 12 }} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Cartao>
        <Cartao titulo="Inscrições por dia">
          <div className="h-64">
            {!linha.length ? <p className="text-sm text-slate-500">Sem inscrições registradas.</p> : (
              <ResponsiveContainer>
                <LineChart data={linha}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="dia" tick={{ fontSize: 12 }} /><YAxis allowDecimals={false} width={30} tick={{ fontSize: 12 }} />
                  <Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="inscricoes" name="No dia" stroke="#93c5fd" strokeWidth={2} />
                  <Line type="monotone" dataKey="acumulado" name="Acumulado" stroke="#1d4ed8" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </Cartao>
        <Cartao titulo="Comparação entre eventos">
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={comparacao}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="evento" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} width={30} tick={{ fontSize: 12 }} />
                <Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Enviadas" fill="#bfdbfe" /><Bar dataKey="Inscritos" fill="#60a5fa" />
                <Bar dataKey="Aprovados" fill="#2563eb" /><Bar dataKey="Presentes" fill="#1e3a8a" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Cartao>
      </div>
    </div>
  );
}

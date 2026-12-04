import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, MapPin, Plus, Upload, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Evento } from "@/lib/types";
import { carregarEventos } from "@/lib/db";
import { fmtData } from "@/lib/normalize";
import { fmtTaxa } from "@/lib/metrics";
import { Barra, Botao, Carregando, Selo, Vazio, msgErro, useToast } from "@/components/ui";
import EventoForm, { STATUS_EVENTO } from "@/components/EventoForm";


type Resumo = { lista: number; enviadas: number; inscritos: number; aprovados: number; presentes: number };

export default function Eventos() {
  const toast = useToast();
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [resumos, setResumos] = useState<Record<string, Resumo>>({});
  const [filtro, setFiltro] = useState<string>("todos");
  const [novo, setNovo] = useState(false);

  const carregar = async () => {
    try {
      const evs = await carregarEventos();
      setEventos(evs);
      const { data } = await supabase.from("participacoes").select("evento_id,status,enviada1_em,inscrito_em,aprovado_em").limit(20000);
      const r: Record<string, Resumo> = {};
      for (const p of data ?? []) {
        const x = (r[p.evento_id] ??= { lista: 0, enviadas: 0, inscritos: 0, aprovados: 0, presentes: 0 });
        x.lista++;
        if (p.enviada1_em) x.enviadas++;
        if (p.inscrito_em || ["Inscrito", "Aprovado", "Lista de espera"].includes(p.status)) x.inscritos++;
        if (p.aprovado_em || p.status === "Aprovado") x.aprovados++;
        if (p.status === "Compareceu") x.presentes++;
      }
      setResumos(r);
    } catch (e) { toast(msgErro(e), "erro"); setEventos([]); }
  };
  useEffect(() => { carregar(); }, []);

  const lista = useMemo(() => (eventos ?? []).filter((e) => filtro === "todos" || e.status === filtro), [eventos, filtro]);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Eventos</h1>
          <p className="text-sm text-slate-500">Convites, cadência de mensagens, presença e pesquisa.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Botao variante="secundario" onClick={() => import("@/lib/exports").then((m) => m.baixarModelo())}><Download className="h-4 w-4" />Baixar modelo</Botao>
          <Link to="/importar"><Botao variante="secundario"><Upload className="h-4 w-4" />Importar arquivo</Botao></Link>
          <Botao onClick={() => setNovo(true)}><Plus className="h-4 w-4" />Novo evento</Botao>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5">
        {[{ v: "todos", rotulo: "Todos" }, ...STATUS_EVENTO].map((s) => (
          <button key={s.v} onClick={() => setFiltro(s.v)}
            className={`rounded-full px-3 py-1 text-xs font-medium ${filtro === s.v ? "bg-brand-600 text-white" : "bg-white text-slate-600 border border-slate-200"}`}>{s.rotulo}</button>
        ))}
      </div>

      {!eventos ? <Carregando /> : !lista.length ? (
        <Vazio titulo="Nenhum evento por aqui">Crie seu primeiro evento para montar a lista e iniciar a cadência.</Vazio>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {lista.map((e) => {
            const r = resumos[e.id] ?? { lista: 0, enviadas: 0, inscritos: 0, aprovados: 0, presentes: 0 };
            const st = STATUS_EVENTO.find((s) => s.v === e.status)!;
            return (
              <Link key={e.id} to={`/eventos/${e.id}`} className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-300 hover:shadow">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <h2 className="font-semibold group-hover:text-brand-700">{e.nome}</h2>
                  <Selo cor={st.cor}>{st.rotulo}</Selo>
                </div>
                <div className="space-y-1 text-xs text-slate-500">
                  <div className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" />{fmtData(e.data_hora, true) || "Sem data"}</div>
                  {e.local && <div className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{e.local}</div>}
                </div>
                <div className="mt-4 grid grid-cols-5 gap-1 text-center">
                  {[["Lista", r.lista], ["Enviadas", r.enviadas], ["Inscritos", r.inscritos], ["Aprov.", r.aprovados], ["Presentes", r.presentes]].map(([k, v]) => (
                    <div key={k as string}><div className="text-lg font-semibold">{v}</div><div className="text-[10px] uppercase text-slate-400">{k}</div></div>
                  ))}
                </div>
                <div className="mt-3"><Barra valor={r.enviadas} total={r.lista} /></div>
                <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                  <span>{fmtTaxa(r.lista ? r.enviadas / r.lista : null)} da lista convidada</span>
                  <span>{fmtTaxa(r.enviadas ? r.inscritos / r.enviadas : null)} inscrição</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
      <EventoForm aberto={novo} onFechar={() => setNovo(false)} onSalvo={() => { setNovo(false); carregar(); }} />
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, Plus, Trash2, Upload, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Evento, EventoExterno } from "@/lib/types";
import { carregarEventos, carregarExternos } from "@/lib/db";
import { conflitosDaData, feriados, isoData, lerICS, type Feriado } from "@/lib/calendario";
import { lerArquivo } from "@/lib/importer";
import { normKey } from "@/lib/normalize";
import { Botao, Cartao, Carregando, Modal, Selo, msgErro, useToast } from "@/components/ui";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const COR_REL: Record<string, string> = { alta: "bg-rose-100 text-rose-800 border-rose-200", media: "bg-amber-100 text-amber-800 border-amber-200", baixa: "bg-slate-100 text-slate-700 border-slate-200" };

type Item = { tipo: "meu"; ev: Evento } | { tipo: "externo"; ex: EventoExterno } | { tipo: "feriado"; f: Feriado };

export default function Calendario() {
  const toast = useToast();
  const hoje = new Date();
  const [ano, setAno] = useState(hoje.getFullYear());
  const [mes, setMes] = useState(hoje.getMonth());
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [externos, setExternos] = useState<EventoExterno[]>([]);
  const [dia, setDia] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);
  const [f, setF] = useState({ titulo: "", inicio: "", fim: "", local: "", categoria: "", relevancia: "media", url: "" });

  const carregar = async () => {
    try { const [e, x] = await Promise.all([carregarEventos(), carregarExternos()]); setEventos(e); setExternos(x); }
    catch (e) { toast(msgErro(e), "erro"); setEventos([]); }
  };
  useEffect(() => { carregar(); }, []);

  const fer = useMemo(() => [...feriados(ano - 1), ...feriados(ano), ...feriados(ano + 1)], [ano]);
  const itensDoDia = (d: string): Item[] => [
    ...fer.filter((x) => x.data === d).map((x) => ({ tipo: "feriado" as const, f: x })),
    ...(eventos ?? []).filter((e) => e.data_hora && isoData(new Date(e.data_hora)) === d).map((e) => ({ tipo: "meu" as const, ev: e })),
    ...externos.filter((x) => d >= x.inicio && d <= (x.fim || x.inicio)).map((x) => ({ tipo: "externo" as const, ex: x })),
  ];

  // grade do mês começando na segunda-feira
  const primeiro = new Date(ano, mes, 1);
  const offset = (primeiro.getDay() + 6) % 7;
  const dias = Array.from({ length: 42 }, (_, i) => new Date(ano, mes, 1 - offset + i));
  const mudarMes = (d: number) => { const n = new Date(ano, mes + d, 1); setAno(n.getFullYear()); setMes(n.getMonth()); };

  const proximos = useMemo(() => {
    const h = isoData(hoje);
    const lista: { data: string; item: Item }[] = [
      ...(eventos ?? []).filter((e) => e.data_hora && isoData(new Date(e.data_hora)) >= h).map((e) => ({ data: isoData(new Date(e.data_hora!)), item: { tipo: "meu", ev: e } as Item })),
      ...externos.filter((x) => (x.fim || x.inicio) >= h).map((x) => ({ data: x.inicio, item: { tipo: "externo", ex: x } as Item })),
    ];
    return lista.sort((a, b) => a.data.localeCompare(b.data)).slice(0, 15);
  }, [eventos, externos]);

  const salvar = async () => {
    if (!f.titulo.trim() || !f.inicio) return toast("Informe título e data de início", "aviso");
    const { error } = await supabase.from("eventos_externos").insert({ ...f, fim: f.fim || null, local: f.local || null, categoria: f.categoria || null, url: f.url || null, fonte: "manual" });
    if (error) return toast(msgErro(error), "erro");
    setNovo(false); setF({ titulo: "", inicio: "", fim: "", local: "", categoria: "", relevancia: "media", url: "" }); carregar();
  };
  const excluir = async (x: EventoExterno) => {
    if (!confirm(`Remover "${x.titulo}" do calendário?`)) return;
    await supabase.from("eventos_externos").delete().eq("id", x.id); carregar();
  };

  const importar = async (file: File) => {
    try {
      let itens: Omit<EventoExterno, "id">[] = [];
      if (/\.ics$/i.test(file.name)) itens = lerICS(await file.text());
      else {
        const [aba] = await lerArquivo(file);
        const [cab, ...linhas] = aba.linhas.filter((l) => l.some(Boolean));
        const idx = (...nomes: string[]) => cab.findIndex((c) => nomes.some((n) => normKey(c).includes(n)));
        const iT = idx("titulo", "evento", "nome"), iI = idx("inicio", "data"), iF = idx("fim", "termino"), iL = idx("local"), iC = idx("categoria", "tipo"), iR = idx("relevancia", "importancia"), iU = idx("url", "link", "site");
        const data = (v: string) => { const m = v?.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : v?.match(/^\d{4}-\d{2}-\d{2}/) ? v.slice(0, 10) : ""; };
        itens = linhas.map((l) => ({
          titulo: l[iT] ?? "", inicio: data(l[iI]), fim: iF >= 0 ? data(l[iF]) || null : null, local: iL >= 0 ? l[iL] || null : null,
          categoria: iC >= 0 ? l[iC] || null : null, relevancia: (["alta", "media", "baixa"].includes(normKey(l[iR] ?? "")) ? normKey(l[iR]) : "media") as any,
          url: iU >= 0 ? l[iU] || null : null, fonte: "importado",
        })).filter((x) => x.titulo && x.inicio);
      }
      const existentes = new Set(externos.map((x) => `${normKey(x.titulo)}|${x.inicio}`));
      const novos = itens.filter((x) => !existentes.has(`${normKey(x.titulo)}|${x.inicio}`));
      if (!novos.length) return toast("Nenhum evento novo no arquivo", "aviso");
      const { error } = await supabase.from("eventos_externos").insert(novos);
      if (error) throw error;
      toast(`${novos.length} evento(s) adicionados ao calendário`); carregar();
    } catch (e) { toast("Não consegui importar: " + msgErro(e), "erro"); }
  };

  if (!eventos) return <Carregando />;
  const conflDia = dia ? conflitosDaData(dia, externos, eventos) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Calendário</h1>
          <p className="text-sm text-slate-500">Seus eventos, grandes eventos de São Paulo e feriados, para escolher datas sem conflito.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <Upload className="h-4 w-4" />Importar .ics / planilha
            <input type="file" accept=".ics,.csv,.xlsx" className="hidden" onChange={(e) => e.target.files?.[0] && importar(e.target.files[0])} />
          </label>
          <Botao onClick={() => setNovo(true)}><Plus className="h-4 w-4" />Evento de SP</Botao>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        <Selo cor="bg-brand-600 text-white">Meus eventos</Selo>
        <Selo cor={COR_REL.alta}>SP — alta relevância</Selo>
        <Selo cor={COR_REL.media}>SP — média</Selo>
        <Selo cor="bg-emerald-100 text-emerald-800">Feriado</Selo>
      </div>

      <div className="grid gap-4 lg:grid-cols-4">
        <Cartao className="lg:col-span-3" titulo={
          <span className="flex items-center gap-2">
            <button className="rounded p-1 hover:bg-slate-100" onClick={() => mudarMes(-1)}><ChevronLeft className="h-4 w-4" /></button>
            <span className="w-36 text-center">{MESES[mes]} {ano}</span>
            <button className="rounded p-1 hover:bg-slate-100" onClick={() => mudarMes(1)}><ChevronRight className="h-4 w-4" /></button>
          </span>} acoes={<Botao tamanho="sm" variante="fantasma" onClick={() => { setAno(hoje.getFullYear()); setMes(hoje.getMonth()); }}>Hoje</Botao>}>
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 text-xs">
            {SEMANA.map((s) => <div key={s} className="bg-slate-50 px-2 py-1 text-center font-semibold text-slate-500">{s}</div>)}
            {dias.map((d) => {
              const iso = isoData(d);
              const itens = itensDoDia(iso);
              const fora = d.getMonth() !== mes;
              const ehHoje = iso === isoData(hoje);
              return (
                <button key={iso} onClick={() => setDia(iso)}
                  className={`min-h-[84px] bg-white p-1 text-left align-top transition hover:bg-brand-50 ${fora ? "opacity-40" : ""} ${dia === iso ? "ring-2 ring-inset ring-brand-500" : ""}`}>
                  <div className={`mb-0.5 text-right text-[11px] ${ehHoje ? "font-bold text-brand-700" : "text-slate-500"}`}>{d.getDate()}</div>
                  <div className="space-y-0.5">
                    {itens.slice(0, 3).map((it, i) => (
                      <div key={i} className={`truncate rounded px-1 py-0.5 text-[10px] leading-tight ${it.tipo === "meu" ? "bg-brand-600 text-white" : it.tipo === "feriado" ? "bg-emerald-100 text-emerald-800" : `border ${COR_REL[it.ex.relevancia]}`}`}>
                        {it.tipo === "meu" ? it.ev.nome : it.tipo === "feriado" ? it.f.nome : it.ex.titulo}
                      </div>
                    ))}
                    {itens.length > 3 && <div className="text-[10px] text-slate-400">+{itens.length - 3}</div>}
                  </div>
                </button>
              );
            })}
          </div>
        </Cartao>

        <div className="space-y-4">
          {dia && (
            <Cartao titulo={new Date(`${dia}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}>
              <ul className="space-y-2 text-sm">
                {itensDoDia(dia).map((it, i) => (
                  <li key={i} className="flex items-start justify-between gap-2">
                    {it.tipo === "meu" ? <Link to={`/eventos/${it.ev.id}`} className="font-medium text-brand-700 hover:underline">{it.ev.nome}</Link>
                      : it.tipo === "feriado" ? <span className="text-emerald-700">{it.f.nome}</span>
                      : <span><span className="font-medium">{it.ex.titulo}</span>{it.ex.local && <span className="block text-xs text-slate-500">{it.ex.local}</span>}</span>}
                    {it.tipo === "externo" && (
                      <span className="flex shrink-0 gap-1">
                        {it.ex.url && <a href={it.ex.url} target="_blank" rel="noreferrer" className="text-slate-400 hover:text-brand-700"><ExternalLink className="h-4 w-4" /></a>}
                        <button className="text-slate-400 hover:text-rose-600" onClick={() => excluir(it.ex)}><Trash2 className="h-4 w-4" /></button>
                      </span>
                    )}
                  </li>
                ))}
                {!itensDoDia(dia).length && <li className="text-slate-500">Nada marcado.</li>}
              </ul>
              <div className="mt-3 border-t pt-3">
                <div className="label">Para marcar um evento seu neste dia</div>
                {conflDia.filter((c) => c.nivel !== "info").length === 0
                  ? <p className="text-sm text-emerald-700">✓ Sem conflitos conhecidos.</p>
                  : <ul className="space-y-1 text-xs">{conflDia.filter((c) => c.nivel !== "info").map((c, i) => <li key={i} className={c.nivel === "alto" ? "text-rose-700" : "text-amber-700"}>⚠ {c.texto}</li>)}</ul>}
              </div>
            </Cartao>
          )}
          <Cartao titulo="Próximos">
            <ul className="space-y-2 text-sm">
              {proximos.map(({ data, item }, i) => (
                <li key={i} className="flex gap-2">
                  <span className="w-12 shrink-0 text-xs text-slate-500">{data.split("-").reverse().slice(0, 2).join("/")}</span>
                  {item.tipo === "meu" ? <Link to={`/eventos/${item.ev.id}`} className="font-medium text-brand-700">{item.ev.nome}</Link>
                    : item.tipo === "externo" ? <span className={item.ex.relevancia === "alta" ? "font-medium text-rose-700" : ""}>{item.ex.titulo}</span> : null}
                </li>
              ))}
              {!proximos.length && <li className="text-slate-500">Nada nos próximos meses.</li>}
            </ul>
          </Cartao>
        </div>
      </div>

      <Modal aberto={novo} onFechar={() => setNovo(false)} titulo="Adicionar evento de São Paulo"
        rodape={<><Botao variante="secundario" onClick={() => setNovo(false)}>Cancelar</Botao><Botao onClick={salvar}>Salvar</Botao></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="sm:col-span-2"><span className="label">Evento</span><input className="input" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} autoFocus /></label>
          <label><span className="label">Início</span><input type="date" className="input" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} /></label>
          <label><span className="label">Fim</span><input type="date" className="input" value={f.fim} onChange={(e) => setF({ ...f, fim: e.target.value })} /></label>
          <label><span className="label">Local</span><input className="input" value={f.local} onChange={(e) => setF({ ...f, local: e.target.value })} /></label>
          <label><span className="label">Categoria</span><input className="input" list="cats" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })} />
            <datalist id="cats">{["feira de negócios", "congresso", "festival", "esporte", "cultura", "concorrente"].map((c) => <option key={c} value={c} />)}</datalist></label>
          <label><span className="label">Relevância</span>
            <select className="input" value={f.relevancia} onChange={(e) => setF({ ...f, relevancia: e.target.value })}>
              <option value="alta">Alta (evitar a data)</option><option value="media">Média</option><option value="baixa">Baixa</option>
            </select></label>
          <label><span className="label">Link</span><input className="input" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://" /></label>
        </div>
        <p className="mt-3 text-xs text-slate-500">Planilha para importar: colunas Evento, Início, Fim, Local, Categoria, Relevância (alta/media/baixa), Link. Também aceita arquivos .ics do Google Agenda.</p>
      </Modal>
    </div>
  );
}

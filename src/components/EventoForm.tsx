import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Evento, EventoExterno, EventoStatus } from "@/lib/types";
import { carregarEventos, carregarExternos } from "@/lib/db";
import { conflitosDaData } from "@/lib/calendario";
import { Botao, Campo, Modal, msgErro, useToast } from "./ui";
import { MODELOS_PADRAO } from "@/lib/messages";

export const STATUS_EVENTO: { v: EventoStatus; rotulo: string; cor: string }[] = [
  { v: "rascunho", rotulo: "Rascunho", cor: "bg-slate-100 text-slate-600" },
  { v: "convidando", rotulo: "Convidando", cor: "bg-brand-100 text-brand-700" },
  { v: "realizado", rotulo: "Realizado", cor: "bg-emerald-100 text-emerald-700" },
  { v: "encerrado", rotulo: "Encerrado", cor: "bg-zinc-200 text-zinc-700" },
];

function paraInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}

export default function EventoForm({ aberto, evento, onFechar, onSalvo }:
  { aberto: boolean; evento?: Evento | null; onFechar: () => void; onSalvo: (e: Evento) => void }) {
  const toast = useToast();
  const [f, setF] = useState({ nome: "", data_hora: "", local: "", link_inscricao: "", link_pesquisa: "", status: "rascunho" as EventoStatus });
  const [salvando, setSalvando] = useState(false);
  const [externos, setExternos] = useState<EventoExterno[]>([]);
  const [outros, setOutros] = useState<Evento[]>([]);
  useEffect(() => {
    if (!aberto) return;
    carregarExternos().then(setExternos).catch(() => {});
    carregarEventos().then(setOutros).catch(() => {});
  }, [aberto]);
  const conflitos = f.data_hora ? conflitosDaData(f.data_hora.slice(0, 10), externos, outros, evento?.id).filter((c) => c.nivel !== "info") : [];
  useEffect(() => {
    if (aberto) setF({
      nome: evento?.nome ?? "", data_hora: paraInput(evento?.data_hora ?? null), local: evento?.local ?? "",
      link_inscricao: evento?.link_inscricao ?? "", link_pesquisa: evento?.link_pesquisa ?? "", status: evento?.status ?? "rascunho",
    });
  }, [aberto, evento]);

  const salvar = async () => {
    if (!f.nome.trim()) return toast("Informe o nome do evento", "erro");
    setSalvando(true);
    try {
      const dados = { ...f, data_hora: f.data_hora ? new Date(f.data_hora).toISOString() : null };
      if (evento) {
        const { data, error } = await supabase.from("eventos").update(dados).eq("id", evento.id).select().single();
        if (error) throw error;
        onSalvo(data as Evento);
      } else {
        const { data, error } = await supabase.from("eventos").insert(dados).select().single();
        if (error) throw error;
        const ev = data as Evento;
        const base = ev.data_hora ? new Date(ev.data_hora) : null;
        const dia = (delta: number) => base ? new Date(base.getTime() + delta * 864e5).toISOString().slice(0, 10) : null;
        await supabase.from("etapas").insert([1, 2, 3, 4].map((n) => ({
          evento_id: ev.id, etapa: n, variacoes: MODELOS_PADRAO[n],
          data_planejada: n === 1 ? new Date().toISOString().slice(0, 10) : n === 2 ? dia(-7) : n === 3 ? dia(-2) : dia(1),
        })));
        onSalvo(ev);
      }
      toast("Evento salvo");
    } catch (e) { toast(msgErro(e), "erro"); }
    setSalvando(false);
  };

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={evento ? "Editar evento" : "Novo evento"}
      rodape={<><Botao variante="secundario" onClick={onFechar}>Cancelar</Botao><Botao onClick={salvar} carregando={salvando}>Salvar</Botao></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Campo rotulo="Nome do evento"><input className="input" value={f.nome} onChange={set("nome")} autoFocus /></Campo></div>
        <Campo rotulo="Data e hora"><input className="input" type="datetime-local" value={f.data_hora} onChange={set("data_hora")} /></Campo>
        <Campo rotulo="Status">
          <select className="input" value={f.status} onChange={set("status")}>
            {STATUS_EVENTO.map((s) => <option key={s.v} value={s.v}>{s.rotulo}</option>)}
          </select>
        </Campo>
        {f.data_hora && (
          <div className={`sm:col-span-2 rounded-lg p-2 text-xs ${conflitos.length ? (conflitos.some((c) => c.nivel === "alto") ? "bg-rose-50 text-rose-800" : "bg-amber-50 text-amber-800") : "bg-emerald-50 text-emerald-800"}`}>
            {conflitos.length ? (<><b>Atenção a esta data:</b><ul className="mt-1 list-inside list-disc">{conflitos.map((c, i) => <li key={i}>{c.texto}</li>)}</ul></>) : "✓ Nenhum feriado ou grande evento de SP conhecido nesta data."}
          </div>
        )}
        <div className="sm:col-span-2"><Campo rotulo="Local"><input className="input" value={f.local} onChange={set("local")} /></Campo></div>
        <div className="sm:col-span-2"><Campo rotulo="Link de inscrição" dica="Para onde o link curto /r/… redireciona (Luma, Sympla, Google Forms…)"><input className="input" value={f.link_inscricao} onChange={set("link_inscricao")} placeholder="https://" /></Campo></div>
        <div className="sm:col-span-2"><Campo rotulo="Link da pesquisa (Google Forms)"><input className="input" value={f.link_pesquisa} onChange={set("link_pesquisa")} placeholder="https://forms.gle/…" /></Campo></div>
      </div>
    </Modal>
  );
}

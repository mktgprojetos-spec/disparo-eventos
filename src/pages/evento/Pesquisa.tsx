import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Upload } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import type { Resposta } from "@/lib/types";
import { calcularMetricas, calcularPesquisa, fmtTaxa } from "@/lib/metrics";
import { formatarTelefone, normKey } from "@/lib/normalize";
import { linkWhatsApp, primeiroNome } from "@/lib/messages";
import { Botao, Cartao, Numero, Vazio, msgErro, useToast } from "@/components/ui";
import EtapaEnvio from "./EtapaEnvio";
import type { Ctx } from "../EventoPainel";

const STATUS_INT = ["a contatar", "conversa agendada", "descartado"] as const;

export default function Pesquisa({ ctx }: { ctx: Ctx }) {
  const toast = useToast();
  const { evento, parts, respostas } = ctx;
  const [aba, setAba] = useState<"envio" | "resultados">(respostas.length ? "resultados" : "envio");
  const [rs, setRs] = useState<Resposta[]>(respostas);
  const m = useMemo(() => calcularMetricas(parts), [parts]);
  const pq = useMemo(() => calcularPesquisa(rs, m.enviadasPos, m.compareceram), [rs, m]);
  const presentesSemResposta = useMemo(() => {
    const resp = new Set(rs.map((r) => r.participacao_id).filter(Boolean));
    return parts.filter((p) => p.status === "Compareceu" && !resp.has(p.id)).length;
  }, [rs, parts]);

  const mudarInteressado = async (r: Resposta, status_contato: Resposta["status_contato"]) => {
    const { error } = await supabase.from("respostas").update({ status_contato }).eq("id", r.id);
    if (error) return toast(msgErro(error), "erro");
    setRs((x) => x.map((y) => (y.id === r.id ? { ...y, status_contato } : y)));
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm sm:w-fit">
        {[["envio", "1. Enviar pesquisa"], ["resultados", "2. Respostas e métricas"]].map(([k, r]) => (
          <button key={k} onClick={() => setAba(k as any)} className={`flex-1 rounded-md px-3 py-1.5 font-medium sm:flex-none ${aba === k ? "bg-white text-brand-700 shadow-sm" : "text-slate-500"}`}>{r}</button>
        ))}
      </div>

      {aba === "envio" ? (
        <>
          {!evento.link_pesquisa && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Cadastre o link da pesquisa (Google Forms) em “Editar” no topo da página.</div>}
          <EtapaEnvio ctx={ctx} etapa={4} />
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-500">No Google Forms: Respostas → ícone de planilha → Arquivo → Fazer download (.xlsx ou .csv).</p>
            <Link to={`/importar?evento=${evento.id}&tipo=pesquisa`}><Botao><Upload className="h-4 w-4" />Importar respostas do Forms</Botao></Link>
          </div>
          {!rs.length ? <Vazio titulo="Nenhuma resposta importada ainda" /> : (<>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <Numero rotulo="Respondentes" valor={pq.respondentes} sub={`${presentesSemResposta} presentes sem resposta`} />
              <Numero rotulo="Resposta ÷ enviadas" valor={fmtTaxa(pq.taxaSobreEnviadas)} sub={`${m.enviadasPos} enviadas`} />
              <Numero rotulo="Resposta ÷ presentes" valor={fmtTaxa(pq.taxaSobrePresentes)} sub={`${m.compareceram} presentes`} />
              <Numero rotulo="Nota média" valor={pq.notaMedia?.toFixed(1).replace(".", ",") ?? "—"} destaque />
              <Numero rotulo="NPS" valor={pq.nps ?? "—"} sub={`${pq.promotores} prom. · ${pq.neutros} neu. · ${pq.detratores} det.`} destaque />
              <Numero rotulo="Interessados" valor={pq.interessados.length} sub="na próxima etapa" />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <Cartao titulo="Distribuição das notas">
                <div className="h-56">
                  <ResponsiveContainer>
                    <BarChart data={pq.distribuicao}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="nota" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12 }} width={28} />
                      <Tooltip formatter={(v) => [v, "respostas"]} labelFormatter={(l) => `Nota ${l}`} />
                      <Bar dataKey="qtd" radius={[4, 4, 0, 0]}>
                        {pq.distribuicao.map((d) => <Cell key={d.nota} fill={d.nota >= 9 ? "#16a34a" : d.nota >= 7 ? "#94a3b8" : "#e11d48"} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Cartao>
              <Cartao titulo="Prioridades mais citadas">
                {!pq.prioridades.length ? <p className="text-sm text-slate-500">Sem prioridades nas respostas.</p> : (
                  <ul className="space-y-1.5">
                    {pq.prioridades.map((p) => (
                      <li key={p.item} className="text-sm">
                        <div className="flex justify-between"><span>{p.item}</span><b>{p.qtd}</b></div>
                        <div className="h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${(p.qtd / pq.prioridades[0].qtd) * 100}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>
            </div>
            <Cartao titulo={`Interessados na próxima etapa (${pq.interessados.length})`}>
              <div className="-mx-4 overflow-x-auto">
                <table className="w-full min-w-[640px]">
                  <thead className="border-y border-slate-100 bg-slate-50"><tr><th className="th">Nome</th><th className="th">Empresa</th><th className="th">Interesse</th><th className="th">Contato</th><th className="th">Status</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {pq.interessados.map((r) => (
                      <tr key={r.id}>
                        <td className="td font-medium">{r.nome}<div className="text-xs font-normal text-slate-500">{r.cargo}</div></td>
                        <td className="td">{r.empresa}</td>
                        <td className="td text-xs text-slate-600">{r.interesse}</td>
                        <td className="td text-xs">
                          {r.telefone ? <a className="text-brand-700 hover:underline" target="_blank" rel="noreferrer"
                            href={linkWhatsApp(r.telefone, `Oi, ${primeiroNome(r.nome ?? "")}! Vi seu interesse na próxima etapa após o ${evento.nome}. Podemos conversar esta semana?`)}>{formatarTelefone(r.telefone)}</a> : r.email}
                        </td>
                        <td className="td">
                          <select className="input w-auto py-1 text-xs" value={r.status_contato} onChange={(e) => mudarInteressado(r, e.target.value as any)}>
                            {STATUS_INT.map((s) => <option key={s}>{s}</option>)}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!pq.interessados.length && <p className="p-4 text-sm text-slate-500">Ninguém marcou interesse ainda.</p>}
              </div>
            </Cartao>
            <Cartao titulo={`Comentários e aprendizados (${pq.comentarios.length})`}>
              <ul className="space-y-2">
                {pq.comentarios.map((c, i) => <li key={i} className="rounded-lg bg-slate-50 p-3 text-sm">“{c.texto}” <span className="text-xs text-slate-500">— {c.nome}</span></li>)}
              </ul>
            </Cartao>
          </>)}
        </>
      )}
    </div>
  );
}

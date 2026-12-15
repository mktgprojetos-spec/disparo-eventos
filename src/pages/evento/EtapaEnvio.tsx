import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, MessageCircle, Plus, SkipForward, Trash2, Ban, PhoneOff, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Etapa, Participacao, Status } from "@/lib/types";
import { ETAPAS, campoEnvio, elegivel } from "@/lib/status";
import { salvarEtapa, atualizarStatus } from "@/lib/db";
import { VARIAVEIS, indiceVariacao, linkWhatsApp, montarMensagem } from "@/lib/messages";
import { fmtData, formatarTelefone } from "@/lib/normalize";
import { Barra, Botao, Cartao, StatusBadge, Vazio, msgErro, useToast } from "@/components/ui";
import type { Ctx } from "../EventoPainel";

const LETRA = ["A", "B", "C"];

export default function EtapaEnvio({ ctx, etapa }: { ctx: Ctx; etapa: number }) {
  const toast = useToast();
  const { evento, config, parts, setParts, hoje, setHoje } = ctx;
  const nomeEtapa = ETAPAS.find((e) => e.n === etapa)!.nome;
  const original = ctx.etapas.find((e) => e.etapa === etapa)!;
  const [et, setEt] = useState<Etapa>(original);
  const [editor, setEditor] = useState(!original.variacoes.length);
  const [salvando, setSalvando] = useState(false);
  const [pulados, setPulados] = useState<string[]>([]);
  const [texto, setTexto] = useState("");
  const [enviadoAgora, setEnviadoAgora] = useState<Participacao | null>(null);
  const [acimaLimiteOk, setAcimaLimiteOk] = useState(false);
  useEffect(() => setEt(original), [original]);

  const fila = useMemo(() => {
    const el = parts.filter((p) => elegivel(p, etapa)).sort((a, b) => (a.contato?.nome ?? "").localeCompare(b.contato?.nome ?? "", "pt-BR"));
    return [...el.filter((p) => !pulados.includes(p.id)), ...el.filter((p) => pulados.includes(p.id))];
  }, [parts, etapa, pulados]);
  const atual = fila[0];
  const vars = et.variacoes.filter((v) => v.trim());
  const vIdx = atual ? indiceVariacao(atual, vars.length) : 0;
  const enviadasEtapa = parts.filter((p) => p[campoEnvio(etapa)]).length;
  const excluidos = etapa === 2 || etapa === 3 ? parts.filter((p) => p.enviada1_em && !elegivel(p, etapa) && !p[campoEnvio(etapa)]).length : 0;
  const acimaLimite = hoje >= config.limite_diario;

  useEffect(() => {
    if (atual) setTexto(montarMensagem(vars[vIdx] ?? "", evento, atual, config.rodape, etapa));
  }, [atual?.id, vIdx, et.variacoes.join("|")]);

  const salvarModelo = async () => {
    setSalvando(true);
    try { await salvarEtapa({ ...et, variacoes: et.variacoes.filter((v) => v.trim()) }); toast("Modelo salvo"); await ctx.recarregar(); setEditor(false); }
    catch (e) { toast(msgErro(e), "erro"); }
    setSalvando(false);
  };

  const enviar = () => {
    if (!atual?.contato?.telefone) return;
    if (!vars.length) return toast("Escreva o texto da mensagem antes de enviar", "aviso");
    if (acimaLimite && !acimaLimiteOk) return toast(`Limite diário de ${config.limite_diario} atingido. Confirme para continuar.`, "aviso");
    // abre o WhatsApp de forma síncrona (evita bloqueio de pop-up)
    window.open(linkWhatsApp(atual.contato.telefone, texto), "_blank", "noopener");
    const agora = new Date().toISOString();
    const campo = campoEnvio(etapa);
    const novoStatus: Status = etapa === 4 ? atual.status : atual.status === "Pendente" ? "Enviada" : atual.status;
    const p = atual;
    setParts((ps) => ps.map((x) => (x.id === p.id ? { ...x, [campo]: agora, status: novoStatus } : x)));
    setHoje((h) => h + 1);
    setEnviadoAgora(p);
    (async () => {
      const { error } = await supabase.from("participacoes").update({ [campo]: agora, status: novoStatus, origem_alteracao: "envio", obs_alteracao: `${nomeEtapa} (${LETRA[vIdx]})` }).eq("id", p.id);
      const { error: e2 } = await supabase.from("envios").insert({ participacao_id: p.id, etapa, canal: "wa.me", variacao: vIdx, texto, enviado_em: agora });
      if (error || e2) toast("Falha ao registrar o envio: " + msgErro(error || e2), "erro");
    })();
  };

  const marcar = async (status: Status) => {
    if (!atual) return;
    if (status === "Opt-out" && !confirm(`${atual.contato?.nome} pediu para sair? Ele(a) fica bloqueado(a) em todos os eventos.`)) return;
    try {
      await atualizarStatus([atual.id], status, "manual", `marcado na fila (${nomeEtapa})`);
      setParts((ps) => ps.map((x) => (x.id === atual.id ? { ...x, status, contato: status === "Opt-out" && x.contato ? { ...x.contato, opt_out: true } : x.contato } : x)));
    } catch (e) { toast(msgErro(e), "erro"); }
  };

  const desfazerEnvio = async () => {
    if (!enviadoAgora) return;
    const campo = campoEnvio(etapa);
    const p = enviadoAgora;
    await supabase.from("participacoes").update({ [campo]: null, status: p.status, origem_alteracao: "desfazer" }).eq("id", p.id);
    const { data } = await supabase.from("envios").select("id").eq("participacao_id", p.id).eq("etapa", etapa).order("id", { ascending: false }).limit(1);
    if (data?.[0]) await supabase.from("envios").delete().eq("id", data[0].id);
    setParts((ps) => ps.map((x) => (x.id === p.id ? { ...x, [campo]: null, status: p.status } : x)));
    setHoje((h) => Math.max(0, h - 1));
    setEnviadoAgora(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName?.match(/INPUT|TEXTAREA|SELECT/)) return;
      if (e.key === "Enter") { e.preventDefault(); enviar(); }
      if (e.key === "ArrowRight") setPulados((p) => (atual ? [...p, atual.id] : p));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      {/* Modelo da mensagem */}
      <Cartao className="lg:col-span-2" titulo={`Mensagem — ${nomeEtapa}`}
        acoes={<button className="flex items-center gap-1 text-xs text-brand-700" onClick={() => setEditor(!editor)}>{editor ? <>Fechar <ChevronUp className="h-3.5 w-3.5" /></> : <>Editar <ChevronDown className="h-3.5 w-3.5" /></>}</button>}>
        <div className="mb-3 grid grid-cols-2 gap-2 text-sm">
          <label><span className="label">Data planejada</span>
            <input type="date" className="input" value={et.data_planejada ?? ""} onChange={(e) => { setEt({ ...et, data_planejada: e.target.value || null }); setEditor(true); }} /></label>
          <div><span className="label">Variações</span><div className="py-2 text-slate-600">{vars.length || "nenhuma"} {vars.length > 1 && "· alternadas entre contatos"}</div></div>
        </div>
        {editor ? (
          <div className="space-y-3">
            {(et.variacoes.length ? et.variacoes : [""]).map((v, i) => (
              <div key={i}>
                <div className="mb-1 flex items-center justify-between">
                  <span className="label mb-0">Variação {LETRA[i]}</span>
                  {et.variacoes.length > 1 && <button className="text-slate-400 hover:text-rose-600" onClick={() => setEt({ ...et, variacoes: et.variacoes.filter((_, j) => j !== i) })}><Trash2 className="h-3.5 w-3.5" /></button>}
                </div>
                <textarea className="input min-h-[110px]" value={v} onChange={(e) => { const vs = [...(et.variacoes.length ? et.variacoes : [""])]; vs[i] = e.target.value; setEt({ ...et, variacoes: vs }); }} />
              </div>
            ))}
            <div className="flex flex-wrap gap-1">
              {VARIAVEIS.map((v) => <code key={v} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{v}</code>)}
              <span className="text-xs text-slate-400">{etapa === 4 ? "{link} = link da pesquisa" : "{link} = link curto rastreável"}</span>
            </div>
            <p className="text-xs text-slate-500">Toda mensagem termina com: <i>“{config.rodape}”</i></p>
            <div className="flex gap-2">
              {et.variacoes.length < 3 && <Botao tamanho="sm" variante="secundario" onClick={() => setEt({ ...et, variacoes: [...et.variacoes, ""] })}><Plus className="h-3.5 w-3.5" />Variação</Botao>}
              <Botao tamanho="sm" onClick={salvarModelo} carregando={salvando}>Salvar modelo</Botao>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {vars.map((v, i) => <div key={i} className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600"><b className="text-slate-700">{LETRA[i]}:</b> {v}</div>)}
          </div>
        )}
        {excluidos > 0 && <p className="mt-3 text-xs text-slate-500">{excluidos} contato(s) fora desta etapa por já terem se inscrito, sido aprovados, cancelado, não recebido ou pedido para não receber mensagens.</p>}
      </Cartao>

      {/* Fila de envio */}
      <div className="order-first space-y-3 lg:order-none lg:col-span-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span><b>{enviadasEtapa}</b> enviadas · <b>{fila.length}</b> na fila</span>
            <span className={acimaLimite ? "font-medium text-amber-600" : "text-slate-500"}>Hoje: {hoje}/{config.limite_diario} (todas as etapas)</span>
          </div>
          <Barra valor={enviadasEtapa} total={enviadasEtapa + fila.length} />
          {acimaLimite && (
            <label className="mt-2 flex items-start gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">Você atingiu o limite diário de {config.limite_diario} mensagens. Enviar muito de uma vez aumenta o risco de bloqueio do número.</span>
              <input type="checkbox" checked={acimaLimiteOk} onChange={(e) => setAcimaLimiteOk(e.target.checked)} /> continuar
            </label>
          )}
        </div>

        {enviadoAgora && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            <span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" />Enviada para {enviadoAgora.contato?.nome} às {new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
            <button className="text-xs underline" onClick={desfazerEnvio}>desfazer</button>
          </div>
        )}

        {!atual ? (
          <Vazio titulo={enviadasEtapa ? `${nomeEtapa}: fila concluída 🎉` : "Ninguém na fila"}>
            {etapa === 1 ? "Adicione contatos com telefone na etapa Lista." : etapa === 4 ? "A fila mostra só quem teve presença marcada como Compareceu." : "Os lembretes vão só para quem recebeu o convite e ainda não se inscreveu."}
          </Vazio>
        ) : (
          <div className="rounded-xl border-2 border-brand-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="text-lg font-semibold">{atual.contato?.nome}</div>
                <div className="text-sm text-slate-500">{[atual.contato?.empresa, atual.contato?.cargo].filter(Boolean).join(" · ")}</div>
                <div className="mt-1 font-mono text-sm text-slate-700">{formatarTelefone(atual.contato?.telefone)}</div>
              </div>
              <div className="text-right">
                <StatusBadge status={atual.status} />
                {vars.length > 1 && <div className="mt-1 text-xs text-slate-400">Variação {LETRA[vIdx]}</div>}
                {etapa > 1 && etapa < 4 && atual.enviada1_em && <div className="mt-1 text-xs text-slate-400">Convite em {fmtData(atual.enviada1_em)}</div>}
              </div>
            </div>
            <textarea className="input min-h-[150px] text-sm" value={texto} onChange={(e) => setTexto(e.target.value)} />
            <div className="mt-3 flex flex-wrap gap-2">
              <Botao variante="whatsapp" tamanho="lg" className="flex-1" onClick={enviar} disabled={acimaLimite && !acimaLimiteOk}>
                <MessageCircle className="h-5 w-5" />Enviar no WhatsApp
              </Botao>
              <Botao variante="secundario" tamanho="lg" onClick={() => setPulados((p) => [...p, atual.id])}><SkipForward className="h-5 w-5" />Próximo contato</Botao>
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-xs">
              <button className="flex items-center gap-1 text-orange-600 hover:underline" onClick={() => marcar("Não recebida")}><PhoneOff className="h-3.5 w-3.5" />Sem WhatsApp / não recebida</button>
              <button className="flex items-center gap-1 text-zinc-600 hover:underline" onClick={() => marcar("Opt-out")}><Ban className="h-3.5 w-3.5" />Pediu para sair (não enviar)</button>
              <span className="ml-auto hidden text-slate-400 sm:inline">Atalhos: Enter envia · → próximo</span>
            </div>
          </div>
        )}

        {fila.length > 1 && (
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="mb-2 text-xs font-semibold uppercase text-slate-400">Próximos</div>
            <ul className="space-y-1 text-sm">
              {fila.slice(1, 6).map((p) => <li key={p.id} className="flex justify-between text-slate-600"><span>{p.contato?.nome}</span><span className="text-xs text-slate-400">{p.contato?.empresa}</span></li>)}
              {fila.length > 6 && <li className="text-xs text-slate-400">+ {fila.length - 6}</li>}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

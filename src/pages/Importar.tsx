import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, FileUp, ShieldAlert, Sparkles, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Contato, Evento, Participacao } from "@/lib/types";
import { carregarContatos, carregarEventos, carregarParticipacoes } from "@/lib/db";
import { CAMPOS, TIPOS, type Campo, type TipoArquivo, assinatura, detectarCabecalho, detectarTipo, sugerirMapa } from "@/lib/mapping";
import { type Aba, type Classe, type LinhaImport, classificar, gravar, lerArquivo, montarLinhas, resumo } from "@/lib/importer";
import { baixarModelo } from "@/lib/exports";
import { carregarOrigens, indexarOrigens, type IndiceOrigens } from "@/lib/origens";
import { Botao, Cartao, Selo, msgErro, useToast } from "@/components/ui";

const COR: Record<Classe, string> = {
  novo: "bg-emerald-100 text-emerald-700", atualizado: "bg-brand-100 text-brand-700", "sem alteração": "bg-slate-100 text-slate-600",
  duplicado: "bg-amber-100 text-amber-700", problema: "bg-rose-100 text-rose-700", "não encontrado": "bg-orange-100 text-orange-700",
};

export default function Importar() {
  const toast = useToast();
  const [sp] = useSearchParams();
  const [passo, setPasso] = useState<1 | 2 | 3 | 4>(1);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [eventoId, setEventoId] = useState<string>(sp.get("evento") ?? "");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [abas, setAbas] = useState<Aba[]>([]);
  const [abaIdx, setAbaIdx] = useState(0);
  const [cab, setCab] = useState(0);
  const [mapa, setMapa] = useState<Campo[]>([]);
  const [tipo, setTipo] = useState<TipoArquivo>((sp.get("tipo") as TipoArquivo) ?? "contatos");
  const [motivoTipo, setMotivoTipo] = useState("");
  const [mapaSalvo, setMapaSalvo] = useState<string | null>(null);
  const [contatos, setContatos] = useState<Contato[]>([]);
  const [partsEv, setPartsEv] = useState<Participacao[]>([]);
  const [linhas, setLinhas] = useState<LinhaImport[]>([]);
  const [filtroClasse, setFiltroClasse] = useState<Classe | "todos">("todos");
  const [lgpd, setLgpd] = useState(false);
  const [reverterOpt, setReverterOpt] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [prog, setProg] = useState<[number, number]>([0, 0]);
  const [resultado, setResultado] = useState<any>(null);
  const [pagina, setPagina] = useState(0);
  const [origemFixa, setOrigemFixa] = useState("");
  const [origemData, setOrigemData] = useState("");
  const [usarColunaOrigem, setUsarColunaOrigem] = useState(true);
  const [origemTocada, setOrigemTocada] = useState(false);
  const [idxOrigens, setIdxOrigens] = useState<IndiceOrigens | null>(null);
  const [nomesOrigens, setNomesOrigens] = useState<string[]>([]);

  useEffect(() => {
    carregarEventos().then(setEventos).catch(() => {});
    carregarOrigens().then(({ origens, vinculos }) => { setIdxOrigens(indexarOrigens(origens, vinculos)); setNomesOrigens(origens.map((o) => o.nome)); }).catch(() => {});
  }, []);

  // Origem sugerida: nome do evento escolhido; sem evento, o nome do arquivo sem datas/extensão
  useEffect(() => {
    if (origemTocada) return;
    const ev = eventos.find((e) => e.id === eventoId);
    if (ev) { setOrigemFixa(ev.nome); setOrigemData(ev.data_hora?.slice(0, 10) ?? ""); }
    else if (arquivo) setOrigemFixa(arquivo.name.replace(/\.(xlsx|xls|csv|txt)$/i, "").replace(/[_-]+/g, " ").replace(/\b\d{1,2}[ .\/-]\d{1,2}[ .\/-]\d{2,4}\b/g, "").replace(/\s+/g, " ").trim());
  }, [eventoId, eventos, arquivo, origemTocada]);

  const aba = abas[abaIdx];
  const cabecalhos = useMemo(() => (aba?.linhas[cab] ?? []).map((c, i) => c || `Coluna ${i + 1}`), [aba, cab]);
  const largura = useMemo(() => Math.max(cabecalhos.length, ...(aba?.linhas.slice(cab, cab + 50).map((l) => l.length) ?? [0])), [aba, cab, cabecalhos]);

  const aplicarDeteccao = async (abasL: Aba[], idx: number, cabRow?: number, nomeArq = arquivo?.name ?? "") => {
    const a = abasL[idx];
    const h = cabRow ?? detectarCabecalho(a.linhas);
    const cabs = (a.linhas[h] ?? []).map((c, i) => c || `Coluna ${i + 1}`);
    let m = sugerirMapa(cabs);
    const chave = assinatura(cabs);
    const { data: salvo } = await supabase.from("mapeamentos").select("*").eq("chave", chave).maybeSingle();
    if (salvo?.mapa?.campos?.length === cabs.length) { m = salvo.mapa.campos; setMapaSalvo(salvo.nome ?? "origem conhecida"); } else setMapaSalvo(null);
    setCab(h); setMapa(m);
    if (!sp.get("tipo")) {
      const t = salvo?.tipo ? { tipo: salvo.tipo as TipoArquivo, motivo: "mapeamento salvo desta origem" } : detectarTipo(m, a.nome, nomeArq);
      setTipo(t.tipo); setMotivoTipo(t.motivo);
    } else setMotivoTipo("definido pela tela de origem");
  };

  const escolherArquivo = async (f: File) => {
    try {
      const as = (await lerArquivo(f)).filter((a) => a.linhas.some((l) => l.some(Boolean)));
      if (!as.length) return toast("Arquivo vazio", "erro");
      // aba com mais linhas preenchidas
      const idx = as.reduce((best, a, i) => (a.linhas.length > as[best].linhas.length ? i : best), 0);
      setArquivo(f); setAbas(as); setAbaIdx(idx);
      await aplicarDeteccao(as, idx, undefined, f.name);
      setPasso(2);
    } catch (e) { toast("Não consegui ler o arquivo: " + msgErro(e), "erro"); }
  };

  const ctxBase = (cs = contatos, ps = partsEv, io = idxOrigens) => {
    const ev = eventos.find((e) => e.id === eventoId);
    const fixa = tipo === "pesquisa" ? "" : origemFixa.trim();
    return {
      tipo, aba: aba?.nome ?? "", contatos: cs, participacoes: ps, eventoId: eventoId || null, reverterOptOut: reverterOpt,
      origemFixa: fixa || null,
      origemMeta: { data: origemData || null, evento_id: ev && ev.nome.trim().toLowerCase() === fixa.toLowerCase() ? ev.id : null },
      usarColunaOrigem: usarColunaOrigem && mapa.includes("origem"),
      origensContato: io?.doContato,
    };
  };

  const irParaPrevia = async () => {
    if (tipo !== "contatos" && !eventoId) return toast("Escolha o evento para este tipo de arquivo", "aviso");
    if (!mapa.includes("nome") && !mapa.includes("email") && !mapa.includes("telefone")) return toast("Mapeie ao menos Nome, E-mail ou Telefone", "aviso");
    if (tipo !== "pesquisa" && !origemFixa.trim() && !(usarColunaOrigem && mapa.includes("origem"))) return toast("Informe a origem desta lista (ex.: nome do evento)", "aviso");
    try {
      const [cs, ps, og] = await Promise.all([carregarContatos(), eventoId ? carregarParticipacoes(eventoId) : Promise.resolve([]), carregarOrigens()]);
      const io = indexarOrigens(og.origens, og.vinculos);
      setContatos(cs); setPartsEv(ps); setIdxOrigens(io);
      setLinhas(classificar(montarLinhas(aba.linhas, cab, cabecalhos, mapa), ctxBase(cs, ps, io)));
      setPagina(0); setFiltroClasse("todos"); setPasso(3);
    } catch (e) { toast(msgErro(e), "erro"); }
  };

  const reclass = (ls: LinhaImport[]) => setLinhas(classificar(ls, ctxBase()));
  useEffect(() => { if (passo === 3) reclass(linhas); }, [reverterOpt]);

  const editar = (n: number, k: string, v: string) => setLinhas((ls) => ls.map((l) => (l.n === n ? { ...l, d: { ...l.d, [k]: v } } : l)));
  const setLinha = (n: number, patch: Partial<LinhaImport>, re = false) => {
    const ls = linhas.map((l) => (l.n === n ? { ...l, ...patch } : l));
    re ? reclass(ls) : setLinhas(ls);
  };

  const r = resumo(linhas);
  const incluidas = linhas.filter((l) => l.incluir).length;
  const temOptOut = linhas.some((l) => l.problemas.some((p) => p.includes("Não enviar")));
  const vis = linhas.filter((l) => filtroClasse === "todos" || l.classe === filtroClasse);
  const POR_PAG = 100;

  const confirmar = async () => {
    if (!lgpd) return toast("Confirme o aviso de LGPD", "aviso");
    setGravando(true);
    try {
      const res = await gravar(linhas, ctxBase(), { arquivo: arquivo!.name, aba: aba.nome }, (a, b) => setProg([a, b]));
      await supabase.from("mapeamentos").upsert({ chave: assinatura(cabecalhos), nome: arquivo!.name.replace(/[\d_\-. ]+\.(xlsx|csv|xls)$/i, "").replace(/\.(xlsx|csv|xls)$/i, ""), tipo, mapa: { campos: mapa, cabecalhos }, atualizado_em: new Date().toISOString() });
      setResultado(res); setPasso(4);
    } catch (e) { toast("Erro ao gravar: " + msgErro(e), "erro"); }
    setGravando(false);
  };

  const evento = eventos.find((e) => e.id === eventoId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Importação inteligente</h1>
          <p className="text-sm text-slate-500">Aceita .xlsx e .csv, no modelo ou fora dele. Nada é gravado antes da sua confirmação.</p>
        </div>
        <Botao variante="secundario" onClick={baixarModelo}><Download className="h-4 w-4" />Baixar modelo</Botao>
      </div>

      <ol className="flex gap-2 text-xs">
        {["Arquivo", "Conferir colunas e tipo", "Prévia", "Concluído"].map((t, i) => (
          <li key={t} className={`flex-1 rounded-lg border px-2 py-1.5 text-center ${passo === i + 1 ? "border-brand-500 bg-brand-50 font-semibold text-brand-700" : passo > i + 1 ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-400"}`}>{i + 1}. {t}</li>
        ))}
      </ol>

      {passo === 1 && (
        <Cartao>
          <label className="mb-4 block max-w-md"><span className="label">Evento (opcional para contatos; obrigatório para aprovados, presença e pesquisa)</span>
            <select className="input" value={eventoId} onChange={(e) => { setEventoId(e.target.value); setOrigemTocada(false); }}>
              <option value="">— Só base geral —</option>
              {eventos.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </select></label>
          <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) escolherArquivo(f); }}
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-brand-200 bg-brand-50/40 p-10 text-center hover:bg-brand-50">
            <FileUp className="mb-2 h-8 w-8 text-brand-600" />
            <span className="font-medium">Arraste o arquivo aqui ou clique para escolher</span>
            <span className="mt-1 text-xs text-slate-500">Planilha de contatos, inscritos (Luma, Sympla, Forms), presença ou respostas da pesquisa</span>
            <input type="file" accept=".xlsx,.xls,.csv,.txt" className="hidden" onChange={(e) => e.target.files?.[0] && escolherArquivo(e.target.files[0])} />
          </label>
          <a href={`${import.meta.env.BASE_URL}exemplo-importacao.csv`} download className="mt-3 inline-block text-xs text-brand-700 hover:underline">Baixar um CSV de exemplo (formatos variados) para testar</a>
        </Cartao>
      )}

      {passo === 2 && aba && (
        <div className="space-y-4">
          <Cartao titulo={<span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-brand-600" />Detectado automaticamente — confira</span>}>
            <div className="grid gap-3 sm:grid-cols-3">
              <label><span className="label">Aba</span>
                <select className="input" value={abaIdx} onChange={(e) => { const i = Number(e.target.value); setAbaIdx(i); aplicarDeteccao(abas, i); }}>
                  {abas.map((a, i) => <option key={i} value={i}>{a.nome} ({a.linhas.length} linhas)</option>)}
                </select></label>
              <label><span className="label">Linha do cabeçalho</span>
                <input type="number" min={1} className="input" value={cab + 1} onChange={(e) => aplicarDeteccao(abas, abaIdx, Math.max(0, Number(e.target.value) - 1))} /></label>
              <label><span className="label">Evento</span>
                <select className="input" value={eventoId} onChange={(e) => { setEventoId(e.target.value); setOrigemTocada(false); }}>
                  <option value="">— Só base geral —</option>
                  {eventos.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                </select></label>
            </div>
            {mapaSalvo && <p className="mt-3 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">✓ Mapeamento salvo aplicado (origem: <b>{mapaSalvo}</b>).</p>}
          </Cartao>

          {tipo !== "pesquisa" && (
            <Cartao titulo="Origem desta lista">
              <p className="mb-3 text-sm text-slate-500">Todo contato desta lista recebe esta origem. Quem já está na base não é duplicado: só ganha mais uma origem, e assim o app conta a recorrência e os contatos novos de cada evento.</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="sm:col-span-2"><span className="label">Origem (evento ou lista)</span>
                  <input className="input" list="lista-origens" value={origemFixa} placeholder="ex.: Evolution 3 — Março 2027"
                    onChange={(e) => { setOrigemFixa(e.target.value); setOrigemTocada(true); }} />
                  <datalist id="lista-origens">{[...eventos.map((e) => e.nome), ...nomesOrigens].filter((v, i, a) => a.indexOf(v) === i).map((n) => <option key={n} value={n} />)}</datalist>
                </label>
                <label><span className="label">Data do evento/origem</span>
                  <input type="date" className="input" value={origemData} onChange={(e) => { setOrigemData(e.target.value); setOrigemTocada(true); }} /></label>
              </div>
              {mapa.includes("origem") && (
                <label className="mt-3 flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={usarColunaOrigem} onChange={(e) => setUsarColunaOrigem(e.target.checked)} />
                  Também usar a coluna “Origem” do arquivo (vários eventos separados por / ; ou |)
                </label>
              )}
            </Cartao>
          )}

          <Cartao titulo="Que tipo de arquivo é este?">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {TIPOS.map((t) => (
                <button key={t.tipo} onClick={() => setTipo(t.tipo)} className={`rounded-lg border p-3 text-left ${tipo === t.tipo ? "border-brand-500 bg-brand-50 ring-2 ring-brand-100" : "border-slate-200 hover:border-brand-300"}`}>
                  <div className="text-sm font-semibold">{t.rotulo}</div><div className="mt-1 text-xs text-slate-500">{t.desc}</div>
                </button>
              ))}
            </div>
            {motivoTipo && <p className="mt-2 text-xs text-slate-500">Sugestão: <b>{TIPOS.find((t) => t.tipo === tipo)?.rotulo}</b> — {motivoTipo}.</p>}
          </Cartao>

          <Cartao titulo="Colunas do arquivo → campos do app" acoes={<span className="text-xs text-slate-500">Colunas não reconhecidas viram campos extras. Nada é descartado.</span>}>
            <div className="-mx-4 overflow-x-auto">
              <table className="w-full min-w-[640px]">
                <thead className="border-y border-slate-100 bg-slate-50"><tr><th className="th">Coluna no arquivo</th><th className="th">Campo no app</th><th className="th">Exemplos</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {Array.from({ length: largura }, (_, j) => (
                    <tr key={j}>
                      <td className="td font-medium">{cabecalhos[j] ?? `Coluna ${j + 1}`}</td>
                      <td className="td">
                        <select className={`input py-1.5 ${mapa[j] === "extra" ? "text-slate-500" : "font-medium text-brand-700"}`} value={mapa[j] ?? "extra"}
                          onChange={(e) => setMapa((m) => { const n = [...m]; while (n.length < largura) n.push("extra"); n[j] = e.target.value as Campo; return n; })}>
                          {CAMPOS.map((c) => <option key={c.campo} value={c.campo}>{c.rotulo}</option>)}
                        </select>
                      </td>
                      <td className="td max-w-[260px] truncate text-xs text-slate-500">{aba.linhas.slice(cab + 1, cab + 4).map((l) => l[j]).filter(Boolean).join(" · ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Cartao>
          <div className="flex justify-between">
            <Botao variante="secundario" onClick={() => setPasso(1)}>Voltar</Botao>
            <Botao onClick={irParaPrevia}>Ver prévia</Botao>
          </div>
        </div>
      )}

      {passo === 3 && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {(Object.keys(r) as Classe[]).map((k) => (
              <button key={k} onClick={() => { setFiltroClasse(filtroClasse === k ? "todos" : k); setPagina(0); }}
                className={`rounded-xl border p-3 text-left ${filtroClasse === k ? "border-brand-500 ring-2 ring-brand-100" : "border-slate-200 bg-white"}`}>
                <div className="text-xs capitalize text-slate-500">{k}</div><div className="text-xl font-semibold">{r[k]}</div>
              </button>
            ))}
          </div>

          {tipo !== "pesquisa" && (
            <div className="rounded-xl border border-brand-200 bg-brand-50 p-3 text-sm text-brand-900">
              <b>Origem:</b> {[origemFixa.trim(), usarColunaOrigem && mapa.includes("origem") ? "+ coluna Origem do arquivo" : ""].filter(Boolean).join(" ")} ·{" "}
              <b>{linhas.filter((l) => l.incluir && !l.contatoId).length}</b> contatos novos ·{" "}
              <b>{linhas.filter((l) => l.incluir && l.contatoId && l.origensNovas.length).length}</b> já estavam na base e ganham esta origem ·{" "}
              <b>{linhas.filter((l) => l.contatoId && !l.origensNovas.length && l.origensLinha.length).length}</b> já tinham esta origem
            </div>
          )}

          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="space-y-2">
              <p><b>LGPD:</b> importe apenas contatos com base legal para receber mensagens (consentimento ou legítimo interesse, como relacionamento prévio em eventos). Mantenha a opção de saída em toda mensagem e respeite imediatamente quem responder SAIR. Contatos marcados como "Não enviar mensagens" continuam bloqueados.</p>
              <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={lgpd} onChange={(e) => setLgpd(e.target.checked)} />Confirmo que tenho base legal para tratar estes dados.</label>
              {temOptOut && <label className="flex items-center gap-2"><input type="checkbox" checked={reverterOpt} onChange={(e) => setReverterOpt(e.target.checked)} />Voltar a enviar para os contatos em que o arquivo diz "Não" na coluna "Não enviar mensagens" (confirmação explícita)</label>}
            </div>
          </div>

          <Cartao titulo={`Prévia editável — ${vis.length} linha(s)`} acoes={<span className="text-xs text-slate-500">Edite células com problema; a classificação é recalculada ao sair do campo.</span>}>
            <div className="-mx-4 overflow-x-auto">
              <table className="w-full min-w-[980px]">
                <thead className="border-y border-slate-100 bg-slate-50">
                  <tr><th className="th w-8">✓</th><th className="th">Linha</th><th className="th">Classe</th><th className="th">Nome</th><th className="th">Empresa</th><th className="th">E-mail</th><th className="th">Telefone</th>
                    {tipo !== "contatos" && <th className="th">Status</th>}{tipo === "pesquisa" && <th className="th">Nota</th>}<th className="th">Detalhes</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {vis.slice(pagina * POR_PAG, (pagina + 1) * POR_PAG).map((l) => (
                    <tr key={l.n} className={l.incluir ? "" : "opacity-50"}>
                      <td className="td"><input type="checkbox" checked={l.incluir} onChange={(e) => setLinha(l.n, { incluir: e.target.checked, criarSeNaoEncontrado: l.classe === "não encontrado" ? e.target.checked : l.criarSeNaoEncontrado })} /></td>
                      <td className="td text-xs text-slate-400">{l.n}</td>
                      <td className="td"><Selo cor={COR[l.classe]}>{l.classe}</Selo></td>
                      {(["nome", "empresa", "email", "telefone"] as const).map((k) => (
                        <td key={k} className="td p-1">
                          <input className={`w-full rounded border px-2 py-1 text-xs ${k === "telefone" && l.d.telefone && !l.telValido ? "border-rose-300 bg-rose-50" : "border-transparent hover:border-slate-200"}`}
                            value={l.d[k] ?? ""} onChange={(e) => editar(l.n, k, e.target.value)} onBlur={() => reclass(linhas)} />
                          {k === "telefone" && l.telValido && <div className="px-2 text-[10px] text-slate-400">{l.tel}</div>}
                        </td>
                      ))}
                      {tipo !== "contatos" && <td className="td text-xs">{l.statusNovo ?? "—"}</td>}
                      {tipo === "pesquisa" && <td className="td text-xs">{l.d.nota ?? "—"}</td>}
                      <td className="td text-xs">
                        {l.candidatos && (
                          <select className="input mb-1 py-1 text-xs" value={l.escolha ?? ""} onChange={(e) => setLinha(l.n, { escolha: e.target.value, incluir: true }, true)}>
                            <option value="" disabled>Escolha o contato…</option>
                            {l.candidatos.map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
                            <option value="novo">É outra pessoa → criar novo</option>
                          </select>
                        )}
                        {l.problemas.map((p) => <div key={p} className="text-rose-600">{p}</div>)}
                        {l.mudancas.length > 0 && <div className="text-slate-500">Atualiza: {l.mudancas.map((m) => m.replace("extra:", "+")).join(", ")}</div>}
                        {Object.keys(l.extras).length > 0 && <div className="text-slate-400">Extras: {Object.keys(l.extras).join(", ")}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {vis.length > POR_PAG && (
              <div className="mt-3 flex items-center justify-center gap-2 text-sm">
                <Botao tamanho="sm" variante="secundario" disabled={!pagina} onClick={() => setPagina(pagina - 1)}>Anterior</Botao>
                <span>{pagina + 1} / {Math.ceil(vis.length / POR_PAG)}</span>
                <Botao tamanho="sm" variante="secundario" disabled={(pagina + 1) * POR_PAG >= vis.length} onClick={() => setPagina(pagina + 1)}>Próxima</Botao>
              </div>
            )}
          </Cartao>

          <div className="sticky bottom-16 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg md:bottom-4">
            <Botao variante="secundario" onClick={() => setPasso(2)}>Voltar</Botao>
            <span className="text-sm text-slate-600">{incluidas} de {linhas.length} linhas serão gravadas{evento ? ` · evento: ${evento.nome}` : ""}</span>
            <Botao onClick={confirmar} carregando={gravando} disabled={!lgpd || !incluidas}>
              {gravando ? `Gravando ${prog[0]}/${prog[1]}…` : "Confirmar e gravar"}
            </Botao>
          </div>
        </div>
      )}

      {passo === 4 && resultado && (
        <Cartao>
          <div className="mb-4 flex items-center gap-2 text-lg font-semibold text-emerald-700"><CheckCircle2 className="h-6 w-6" />Importação concluída</div>
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            <div>Contatos novos: <b>{resultado.criados}</b></div>
            <div>Já existiam (ganharam origem): <b>{resultado.ja_existiam}</b></div>
            <div>Vínculos de origem criados: <b>{resultado.origens}</b></div>
            <div>Contatos atualizados: <b>{resultado.atualizados}</b></div>
            <div>Adicionados ao evento: <b>{resultado.participacoes}</b></div>
            <div>Status atualizados: <b>{resultado.status}</b></div>
            <div>Respostas da pesquisa: <b>{resultado.respostas}</b></div>
            <div>Para revisão: <b>{resultado.revisao}</b></div>
          </div>
          {resultado.nao_encontrados?.length > 0 && (
            <div className="mt-4 rounded-lg bg-orange-50 p-3 text-sm">
              <b>Não encontrados ({resultado.nao_encontrados.length}):</b>
              <ul className="mt-1 list-inside list-disc text-xs text-slate-700">{resultado.nao_encontrados.slice(0, 50).map((n: string, i: number) => <li key={i}>{n}</li>)}</ul>
            </div>
          )}
          <p className="mt-4 text-xs text-slate-500">O mapeamento de colunas foi salvo para os próximos arquivos desta origem. Errou algo? Desfaça em Importações.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {eventoId && <Link to={`/eventos/${eventoId}`}><Botao>Voltar ao evento</Botao></Link>}
            <Link to="/importacoes"><Botao variante="secundario">Ver importações</Botao></Link>
            {resultado.revisao > 0 && <Link to="/revisao"><Botao variante="secundario">Abrir revisão</Botao></Link>}
            <Botao variante="fantasma" onClick={() => { setPasso(1); setResultado(null); setArquivo(null); setLgpd(false); setOrigemTocada(false); setOrigemFixa(""); setOrigemData(""); }}>Importar outro</Botao>
          </div>
        </Cartao>
      )}
    </div>
  );
}

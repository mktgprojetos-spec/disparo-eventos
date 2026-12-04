import { useMemo, useState } from "react";
import { Check, FileDown, Search, UserPlus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Status } from "@/lib/types";
import { atualizarStatus } from "@/lib/db";
import { listaPresencaPDF } from "@/lib/exports";
import { normEmail, normKey, normTelefone } from "@/lib/normalize";
import { Botao, Cartao, Modal, Numero, msgErro, useToast } from "@/components/ui";
import type { Ctx } from "../EventoPainel";

export default function Presenca({ ctx }: { ctx: Ctx }) {
  const toast = useToast();
  const { evento, parts, setParts } = ctx;
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [novo, setNovo] = useState(false);
  const [f, setF] = useState({ nome: "", empresa: "", cargo: "", telefone: "", email: "" });
  const [salvando, setSalvando] = useState(false);
  const [brancas, setBrancas] = useState(15);

  const lista = useMemo(() => parts
    .filter((p) => p.aprovado_em || ["Aprovado", "Compareceu", "Faltou"].includes(p.status) || p.nao_listado)
    .sort((a, b) => (a.contato?.nome ?? "").localeCompare(b.contato?.nome ?? "", "pt-BR")), [parts]);
  const visiveis = lista.filter((p) => !busca || normKey(`${p.contato?.nome} ${p.contato?.empresa}`).includes(normKey(busca)));
  const aprovados = lista.filter((p) => !p.nao_listado).length;
  const presentes = lista.filter((p) => p.status === "Compareceu").length;
  const faltas = lista.filter((p) => p.status === "Faltou").length;
  const naoListados = lista.filter((p) => p.nao_listado).length;
  const semMarcacao = lista.filter((p) => !["Compareceu", "Faltou"].includes(p.status));

  const marcar = async (ids: string[], status: Status) => {
    if (!ids.length) return;
    try {
      await atualizarStatus(ids, status, ids.length > 1 ? "lote" : "manual", "lançamento de presença");
      setParts((ps) => ps.map((p) => (ids.includes(p.id) ? { ...p, status } : p)));
      setSel(new Set());
    } catch (e) { toast(msgErro(e), "erro"); }
  };

  const cadastrar = async () => {
    if (!f.nome.trim()) return toast("Informe o nome", "aviso");
    setSalvando(true);
    try {
      const email = normEmail(f.email);
      const t = normTelefone(f.telefone);
      // reaproveita contato existente (e-mail → telefone)
      let contatoId: string | undefined;
      if (email) contatoId = (await supabase.from("contatos").select("id").ilike("email", email).maybeSingle()).data?.id;
      if (!contatoId && t.valido) contatoId = (await supabase.from("contatos").select("id").eq("telefone", t.tel).maybeSingle()).data?.id;
      if (!contatoId) {
        const { data, error } = await supabase.from("contatos").insert({
          nome: f.nome.trim(), empresa: f.empresa || null, cargo: f.cargo || null, email: email || null,
          telefone: t.valido ? t.tel : null, telefone_original: f.telefone || null,
          revisao: !f.telefone ? "Sem telefone" : !t.valido ? "Telefone inválido" : null, origem: evento.nome,
        }).select("id").single();
        if (error) throw error;
        contatoId = data.id;
      }
      const existente = parts.find((p) => p.contato_id === contatoId);
      if (existente) await marcar([existente.id], "Compareceu");
      else {
        const { error } = await supabase.from("participacoes").insert({ evento_id: evento.id, contato_id: contatoId, status: "Compareceu", nao_listado: true, origem_alteracao: "presença (não listado)" });
        if (error) throw error;
      }
      toast(`${f.nome} cadastrado(a) como presente`);
      setF({ nome: "", empresa: "", cargo: "", telefone: "", email: "" }); setNovo(false);
      await ctx.recarregar();
    } catch (e) { toast(msgErro(e), "erro"); }
    setSalvando(false);
  };

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Numero rotulo="Aprovados" valor={aprovados} />
        <Numero rotulo="Presentes" valor={presentes} destaque sub={aprovados ? `${Math.round((presentes / aprovados) * 100)}% dos aprovados` : undefined} />
        <Numero rotulo="Faltas" valor={faltas} />
        <Numero rotulo="Não listados" valor={naoListados} />
      </div>

      <Cartao titulo="Lista impressa para a portaria"
        acoes={<>
          <label className="flex items-center gap-1 text-xs text-slate-500">Linhas em branco <input type="number" min={0} max={60} className="input w-16 py-1" value={brancas} onChange={(e) => setBrancas(Number(e.target.value))} /></label>
          <Botao tamanho="sm" onClick={() => listaPresencaPDF(evento, parts, brancas)}><FileDown className="h-4 w-4" />Gerar PDF</Botao>
        </>}>
        <p className="text-sm text-slate-500">Aprovados em ordem alfabética com nome, empresa, cargo, caixa de check e assinatura. As linhas em branco são para quem chegar sem estar na lista. Depois do evento, lance aqui embaixo o que foi marcado no papel (duplo check).</p>
      </Cartao>

      <Cartao titulo="Lançamento pós-evento"
        acoes={<>
          {semMarcacao.length > 0 && <Botao tamanho="sm" variante="secundario" onClick={() => confirm(`Marcar ${semMarcacao.length} sem marcação como Faltou?`) && marcar(semMarcacao.map((p) => p.id), "Faltou")}>Restantes → Faltou ({semMarcacao.length})</Botao>}
          <Botao tamanho="sm" onClick={() => setNovo(true)}><UserPlus className="h-4 w-4" />Não listado</Botao>
        </>}>
        <div className="relative mb-3">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-9" placeholder="Buscar nome ou empresa" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
        </div>
        {sel.size > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-brand-50 p-2 text-sm">
            <b className="text-brand-800">{sel.size} selecionado(s)</b>
            <Botao tamanho="sm" variante="sucesso" onClick={() => marcar([...sel], "Compareceu")}><Check className="h-4 w-4" />Compareceu</Botao>
            <Botao tamanho="sm" variante="perigo" onClick={() => marcar([...sel], "Faltou")}><X className="h-4 w-4" />Faltou</Botao>
            <Botao tamanho="sm" variante="fantasma" onClick={() => setSel(new Set())}>Limpar</Botao>
          </div>
        )}
        <ul className="divide-y divide-slate-100">
          {visiveis.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <input type="checkbox" checked={sel.has(p.id)} onChange={() => toggle(p.id)} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{p.contato?.nome} {p.nao_listado && <span className="text-xs font-normal text-amber-600">não listado</span>}</div>
                <div className="truncate text-xs text-slate-500">{[p.contato?.empresa, p.contato?.cargo].filter(Boolean).join(" · ")}</div>
              </div>
              <button onClick={() => marcar([p.id], "Compareceu")} title="Compareceu"
                className={`flex h-10 w-10 items-center justify-center rounded-lg border ${p.status === "Compareceu" ? "border-green-600 bg-green-600 text-white" : "border-slate-200 text-slate-400 hover:border-green-500 hover:text-green-600"}`}><Check className="h-5 w-5" /></button>
              <button onClick={() => marcar([p.id], "Faltou")} title="Faltou"
                className={`flex h-10 w-10 items-center justify-center rounded-lg border ${p.status === "Faltou" ? "border-rose-500 bg-rose-500 text-white" : "border-slate-200 text-slate-400 hover:border-rose-400 hover:text-rose-500"}`}><X className="h-5 w-5" /></button>
            </li>
          ))}
          {!visiveis.length && <li className="py-6 text-center text-sm text-slate-500">Nenhum aprovado ainda. Importe os aprovados na etapa Inscrições.</li>}
        </ul>
      </Cartao>

      <Modal aberto={novo} onFechar={() => setNovo(false)} titulo="Cadastro rápido de não listado"
        rodape={<><Botao variante="secundario" onClick={() => setNovo(false)}>Cancelar</Botao><Botao onClick={cadastrar} carregando={salvando}>Salvar como presente</Botao></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["nome", "empresa", "cargo", "telefone", "email"] as const).map((k) => (
            <label key={k} className={k === "nome" ? "sm:col-span-2" : ""}><span className="label">{{ nome: "Nome", empresa: "Empresa", cargo: "Cargo", telefone: "WhatsApp", email: "E-mail" }[k]}</span>
              <input className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} autoFocus={k === "nome"} /></label>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">Se o e-mail ou telefone já existir na base, o contato é reaproveitado.</p>
      </Modal>
    </div>
  );
}

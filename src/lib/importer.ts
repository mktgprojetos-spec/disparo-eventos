import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import type { Contato, Participacao, Status } from "./types";
import { chaveNomeEmpresa, emailValido, limpar, normEmail, normKey, normTelefone } from "./normalize";
import { type Campo, type TipoArquivo, ehInteressado, parseNota } from "./mapping";
import { STATUS_RANK, mapearStatus } from "./status";
import { dividirOrigens, garantirOrigens, unicas } from "./origens";

// ---------------------------------------------------------------------------
// Leitura de arquivos
// ---------------------------------------------------------------------------
export interface Aba { nome: string; linhas: string[][] }

function parseCSV(texto: string): string[][] {
  const primeiras = texto.split(/\r?\n/).slice(0, 10).join("\n");
  const cont = (c: string) => (primeiras.match(new RegExp(`\\${c}`, "g")) ?? []).length;
  const sep = [";", ",", "\t"].sort((a, b) => cont(b) - cont(a))[0];
  const out: string[][] = [];
  let linha: string[] = [], campo = "", aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (aspas) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') aspas = false;
      else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && texto[i + 1] === "\n") i++;
      linha.push(campo); out.push(linha); linha = []; campo = "";
    } else campo += ch;
  }
  if (campo || linha.length) { linha.push(campo); out.push(linha); }
  return out;
}

export async function lerArquivo(file: File): Promise<Aba[]> {
  const buf = await file.arrayBuffer();
  if (/\.(csv|txt)$/i.test(file.name)) {
    let texto = new TextDecoder("utf-8").decode(buf);
    if (texto.includes("�")) texto = new TextDecoder("windows-1252").decode(buf);
    return [{ nome: file.name.replace(/\.[^.]+$/, ""), linhas: parseCSV(texto.replace(/^﻿/, "")) }];
  }
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  return wb.SheetNames.map((nome) => ({
    nome,
    linhas: (XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: false, defval: "", blankrows: true, dateNF: "dd/mm/yyyy hh:mm" }) as unknown[][])
      .map((l) => l.map((c) => limpar(c))),
  }));
}

// ---------------------------------------------------------------------------
// Linhas mapeadas e classificação (prévia)
// ---------------------------------------------------------------------------
export type Classe = "novo" | "atualizado" | "sem alteração" | "duplicado" | "problema" | "não encontrado";

export interface LinhaImport {
  n: number;                                 // nº da linha no arquivo (1-based)
  d: Partial<Record<Exclude<Campo, "extra">, string>>;
  extras: Record<string, string>;
  email: string;
  tel: string;
  telValido: boolean;
  classe: Classe;
  problemas: string[];
  contatoId?: string;
  participacaoId?: string;
  candidatos?: { id: string; rotulo: string }[];
  escolha?: string;                          // id escolhido numa dúvida, ou "novo"
  criarSeNaoEncontrado?: boolean;
  statusNovo?: Status | null;
  mudancas: string[];
  incluir: boolean;
  origensLinha: string[];                    // origens desta linha (fixa + coluna)
  origensNovas: string[];                    // as que o contato ainda não tem
}

const CAMPOS_CONTATO = ["nome", "empresa", "cargo", "email", "telefone", "linkedin", "linkedin_empresa", "funcionarios",
  "faturamento", "equipe_vendas", "como_soube", "origem", "observacoes"] as const;

export function montarLinhas(linhas: string[][], cab: number, cabecalhos: string[], mapa: Campo[]): LinhaImport[] {
  const out: LinhaImport[] = [];
  for (let i = cab + 1; i < linhas.length; i++) {
    const l = linhas[i] ?? [];
    if (!l.some((c) => limpar(c))) continue;
    const d: LinhaImport["d"] = {};
    const extras: Record<string, string> = {};
    mapa.forEach((campo, j) => {
      const v = limpar(l[j]);
      if (!v) return;
      if (campo === "extra") extras[cabecalhos[j] || `Coluna ${j + 1}`] = v;
      else if (d[campo]) d[campo] = `${d[campo]} ${v}`;
      else d[campo] = v;
    });
    if (d.sobrenome) { d.nome = [d.nome, d.sobrenome].filter(Boolean).join(" "); delete d.sobrenome; }
    out.push({ n: i + 1, d, extras, email: "", tel: "", telValido: false, classe: "novo", problemas: [], mudancas: [], incluir: true, origensLinha: [], origensNovas: [] });
  }
  return out;
}

export interface Contexto {
  tipo: TipoArquivo;
  aba: string;
  contatos: Contato[];
  participacoes: Participacao[];     // do evento escolhido
  eventoId: string | null;
  reverterOptOut: boolean;
  /** Origem atribuída a todas as linhas (normalmente o nome do evento). */
  origemFixa?: string | null;
  /** Data e evento ligados à origem fixa. */
  origemMeta?: { data?: string | null; evento_id?: string | null };
  /** Também ler a coluna "Origem" do arquivo (separada por / ; |). */
  usarColunaOrigem?: boolean;
  /** contato_id → (chave → nome) das origens que o contato já tem. */
  origensContato?: Map<string, Map<string, string>>;
}

function indexar(cs: Contato[]) {
  const porEmail = new Map<string, Contato>(), porTel = new Map<string, Contato>(),
    porNE = new Map<string, Contato>(), porNome = new Map<string, Contato[]>();
  for (const c of cs) {
    if (c.email) porEmail.set(c.email.toLowerCase(), c);
    if (c.telefone) porTel.set(c.telefone, c);
    const ne = chaveNomeEmpresa(c.nome, c.empresa);
    if (ne) porNE.set(ne, c);
    const n = normKey(c.nome);
    if (n) porNome.set(n, [...(porNome.get(n) ?? []), c]);
  }
  return { porEmail, porTel, porNE, porNome };
}

const rotuloC = (c: Contato) => `${c.nome}${c.empresa ? " · " + c.empresa : ""}${c.email ? " · " + c.email : ""}`;

function statusPadrao(ctx: Contexto, l: LinhaImport): Status | null {
  if (ctx.tipo === "aprovados") return mapearStatus(l.d.status) ?? "Aprovado";
  if (ctx.tipo === "presenca") {
    const s = mapearStatus(l.d.compareceu);
    if (s === "Compareceu" || s === "Faltou") return s;
    return /nao compareceram|ausentes|faltas|faltaram/.test(normKey(ctx.aba)) ? "Faltou" : "Compareceu";
  }
  if (ctx.tipo === "contatos" && l.d.status) return mapearStatus(l.d.status);
  return null;
}

/** Calcula a classificação de cada linha. Pode ser chamada de novo após edição na prévia. */
export function classificar(linhas: LinhaImport[], ctx: Contexto): LinhaImport[] {
  const idx = indexar(ctx.contatos);
  const partPorContato = new Map(ctx.participacoes.map((p) => [p.contato_id, p]));
  const vistos = new Set<string>();
  const porId = new Map(ctx.contatos.map((c) => [c.id, c]));

  return linhas.map((orig) => {
    const l: LinhaImport = { ...orig, problemas: [], mudancas: [], candidatos: undefined, contatoId: undefined, participacaoId: undefined };
    l.email = normEmail(l.d.email);
    const t = normTelefone(l.d.telefone);
    l.tel = t.tel; l.telValido = t.valido;
    l.statusNovo = statusPadrao(ctx, l);
    l.origensLinha = unicas([...(ctx.origemFixa?.trim() ? [ctx.origemFixa.trim()] : []), ...(ctx.usarColunaOrigem ? dividirOrigens(l.d.origem) : [])]);
    l.origensNovas = l.origensLinha;

    if (!limpar(l.d.nome) && !l.email && !l.tel) { l.classe = "problema"; l.problemas.push("Linha sem nome, e-mail e telefone"); l.incluir = false; return l; }
    if (!limpar(l.d.nome)) l.problemas.push("Sem nome");
    if (l.email && !emailValido(l.email)) l.problemas.push("E-mail inválido");

    // duplicado dentro do próprio arquivo
    const chaves = [l.email && "e:" + l.email, l.telValido && "t:" + l.tel, chaveNomeEmpresa(l.d.nome, l.d.empresa) && "n:" + chaveNomeEmpresa(l.d.nome, l.d.empresa)].filter(Boolean) as string[];
    if (chaves.some((k) => vistos.has(k))) { l.classe = "duplicado"; l.incluir = orig.incluir && orig.classe !== "duplicado" ? false : orig.incluir; l.problemas.push("Repetido no arquivo"); return l; }
    chaves.forEach((k) => vistos.add(k));

    // identificação: e-mail → telefone → nome+empresa (→ só nome nos cruzamentos)
    const eM = l.email ? idx.porEmail.get(l.email) : undefined;
    const tM = l.telValido ? idx.porTel.get(l.tel) : undefined;
    const nM = idx.porNE.get(chaveNomeEmpresa(l.d.nome, l.d.empresa));
    let alvo: Contato | undefined;
    let duvida: Contato[] = [];
    if (eM) { alvo = eM; if (tM && tM.id !== eM.id) duvida = [eM, tM]; }
    else if (tM) { alvo = tM; if (nM && nM.id !== tM.id) duvida = [tM, nM]; }
    else if (nM) alvo = nM;
    else {
      const mesmos = idx.porNome.get(normKey(l.d.nome)) ?? [];
      if (ctx.tipo !== "contatos" && mesmos.length === 1) alvo = mesmos[0];
      else if (mesmos.length >= 1 && (ctx.tipo !== "contatos" || (!l.email && !l.tel))) duvida = mesmos.slice(0, 4);
    }

    if (duvida.length) {
      l.candidatos = duvida.map((c) => ({ id: c.id, rotulo: rotuloC(c) }));
      if (orig.escolha && (orig.escolha === "novo" || porId.has(orig.escolha))) {
        alvo = orig.escolha === "novo" ? undefined : porId.get(orig.escolha);
      } else {
        l.classe = "problema"; l.problemas.push("Dúvida de identidade: escolha o contato certo"); l.incluir = false;
        return l;
      }
      l.escolha = orig.escolha;
    }

    if (ctx.tipo === "contatos" && !alvo?.telefone) {
      if (!l.d.telefone) l.problemas.push("Sem telefone → revisão");
      else if (!l.telValido) l.problemas.push("Telefone inválido → revisão");
    }

    if (alvo) {
      l.contatoId = alvo.id;
      // opt-out nunca é revertido sem confirmação
      if (alvo.opt_out && normKey(orig.d.opt_out).match(/^(nao|n|no|false|0)$/) && !ctx.reverterOptOut)
        l.problemas.push("Contato marcado como Não enviar: será mantido bloqueado");
      l.mudancas = diffContato(alvo, l, ctx.tipo === "contatos" ? "preencher" : "so-vazios");
      const jaTem = ctx.origensContato?.get(alvo.id);
      l.origensNovas = l.origensLinha.filter((o) => !jaTem?.has(normKey(o)));
      if (l.origensNovas.length) l.mudancas.push(`+ origem: ${l.origensNovas.join(", ")}`);
      if (ctx.tipo !== "contatos" || ctx.eventoId) {
        const p = partPorContato.get(alvo.id);
        if (p) {
          l.participacaoId = p.id;
          if (l.statusNovo && podeMudar(p.status, l.statusNovo) && p.status !== l.statusNovo) l.mudancas.push(`status: ${p.status} → ${l.statusNovo}`);
        } else if (ctx.eventoId && ctx.tipo !== "pesquisa") l.mudancas.push("entra na lista do evento");
      }
      l.classe = l.problemas.some((p) => p.includes("revisão")) ? "problema" : l.mudancas.length ? "atualizado" : "sem alteração";
      if (ctx.tipo === "pesquisa") l.classe = "atualizado";
    } else {
      if (ctx.tipo === "contatos") l.classe = l.problemas.length ? "problema" : "novo";
      else if (ctx.tipo === "pesquisa") { l.classe = "não encontrado"; l.incluir = orig.incluir; l.problemas.push("Não encontrado entre os presentes (resposta será salva assim mesmo)"); }
      else {
        l.classe = "não encontrado";
        const presenteNovo = ctx.tipo === "presenca" && l.statusNovo === "Compareceu";
        l.criarSeNaoEncontrado = orig.criarSeNaoEncontrado ?? presenteNovo;
        l.problemas.push(presenteNovo ? "Não listado: será cadastrado como presente" : "Não encontrado na base (marque para cadastrar)");
        l.incluir = !!l.criarSeNaoEncontrado;
      }
    }
    if (l.classe === "problema" && ctx.tipo === "contatos" && l.problemas.every((p) => p.includes("revisão"))) l.incluir = orig.incluir;
    return l;
  });
}

function podeMudar(atual: Status, novo: Status) {
  if (atual === "Opt-out") return false;
  return STATUS_RANK[novo] >= STATUS_RANK[atual];
}

/** Campos que mudariam: valor vazio nunca sobrescreve valor preenchido. */
function diffContato(c: Contato, l: LinhaImport, modo: "preencher" | "so-vazios"): string[] {
  const m: string[] = [];
  for (const k of CAMPOS_CONTATO) {
    if (k === "origem") continue; // origens são tratadas à parte (sem duplicar)
    let novo = k === "email" ? l.email : k === "telefone" ? (l.telValido ? l.tel : "") : limpar(l.d[k]);
    if (!novo) continue;
    const atual = (c as any)[k] as string | null;
    if (!atual) { m.push(k); continue; }
    if (modo === "so-vazios" || normKey(atual) === normKey(novo)) continue;
    if (k === "nome" && novo.length <= atual.length) continue;
    m.push(k);
  }
  for (const [k, v] of Object.entries(l.extras)) if (v && !c.extras?.[k]) m.push(`extra:${k}`);
  return m;
}

export function resumo(linhas: LinhaImport[]) {
  const r: Record<Classe, number> = { novo: 0, atualizado: 0, "sem alteração": 0, duplicado: 0, problema: 0, "não encontrado": 0 };
  for (const l of linhas) r[l.classe]++;
  return r;
}

// ---------------------------------------------------------------------------
// Gravação
// ---------------------------------------------------------------------------
async function pool<T>(itens: T[], fn: (t: T) => Promise<void>, n = 6) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < itens.length) await fn(itens[i++]); }));
}

export async function gravar(
  linhas: LinhaImport[], ctx: Contexto, meta: { arquivo: string; aba: string },
  onProgresso?: (feito: number, total: number) => void,
) {
  const incluidas = linhas.filter((l) => l.incluir);
  const imp = { id: crypto.randomUUID(), arquivo: meta.arquivo, aba: meta.aba, tipo: ctx.tipo, evento_id: ctx.eventoId };
  const { error: e0 } = await supabase.from("importacoes").insert(imp);
  if (e0) throw e0;
  const itens: { importacao_id: string; tabela: string; registro_id: string; acao: string; antes: any }[] = [];
  const porId = new Map(ctx.contatos.map((c) => [c.id, c]));
  const partPorContato = new Map(ctx.participacoes.map((p) => [p.contato_id, p]));
  const naoEncontrados: string[] = [];
  let feito = 0;
  const conta = { criados: 0, atualizados: 0, participacoes: 0, status: 0, respostas: 0, revisao: 0, origens: 0, ja_existiam: 0 };
  const fixaChave = normKey(ctx.origemFixa ?? "");
  const mapaOrigens = await garantirOrigens(
    unicas(incluidas.flatMap((l) => l.origensNovas)).map((nome) => ({ nome, ...(normKey(nome) === fixaChave ? ctx.origemMeta ?? {} : {}) })),
  );

  await pool(incluidas, async (l) => {
    try {
      let contatoId = l.contatoId;
      // 1) contato
      if (!contatoId && (ctx.tipo === "contatos" || l.criarSeNaoEncontrado)) {
        contatoId = crypto.randomUUID();
        const novo: any = { id: contatoId, nome: limpar(l.d.nome) || l.email || l.tel, extras: l.extras };
        for (const k of CAMPOS_CONTATO) if (k !== "nome" && l.d[k]) novo[k] = limpar(l.d[k]);
        novo.email = l.email || null;
        novo.telefone = l.telValido ? l.tel : null;
        novo.telefone_original = l.d.telefone || null;
        if (!l.d.telefone) novo.revisao = "Sem telefone";
        else if (!l.telValido) novo.revisao = "Telefone inválido";
        if (/^(sim|s|yes|true|1|x)$/.test(normKey(l.d.opt_out))) novo.opt_out = true;
        novo.origem = l.origensLinha.length ? l.origensLinha.join(" / ") : novo.origem ?? null;
        const { error } = await supabase.from("contatos").insert(novo);
        if (error) throw error;
        itens.push({ importacao_id: imp.id, tabela: "contatos", registro_id: contatoId, acao: "criado", antes: null });
        conta.criados++; if (novo.revisao) conta.revisao++;
      } else if (contatoId) {
        const c = porId.get(contatoId)!;
        const patch: any = {}, antes: any = {};
        for (const k of l.mudancas) {
          if (k.startsWith("extra:") || k.startsWith("status") || k.startsWith("entra") || k.startsWith("+")) continue;
          const v = k === "email" ? l.email : k === "telefone" ? l.tel : k === "origem" && c.origem ? `${c.origem} / ${limpar(l.d.origem)}` : limpar((l.d as any)[k]);
          antes[k] = (c as any)[k]; patch[k] = v;
          if (k === "telefone") { antes.revisao = c.revisao; antes.telefone_original = c.telefone_original; patch.telefone_original = l.d.telefone; if (c.revisao?.startsWith("Sem telefone") || c.revisao?.startsWith("Telefone")) patch.revisao = null; }
        }
        const novosExtras = Object.fromEntries(Object.entries(l.extras).filter(([k, v]) => v && !c.extras?.[k]));
        if (Object.keys(novosExtras).length) { antes.extras = c.extras; patch.extras = { ...(c.extras ?? {}), ...novosExtras }; }
        if (/^(sim|s|yes|true|1|x)$/.test(normKey(l.d.opt_out)) && !c.opt_out) { antes.opt_out = false; patch.opt_out = true; }
        if (ctx.reverterOptOut && c.opt_out && /^(nao|n|no|false|0)$/.test(normKey(l.d.opt_out))) { antes.opt_out = true; patch.opt_out = false; }
        if (l.origensNovas.length) {
          const atuais = [...(ctx.origensContato?.get(contatoId)?.values() ?? dividirOrigens(c.origem))];
          antes.origem = c.origem; patch.origem = unicas([...atuais, ...l.origensNovas]).join(" / ");
        }
        if (Object.keys(patch).length) {
          const { error } = await supabase.from("contatos").update(patch).eq("id", contatoId);
          if (error) throw error;
          itens.push({ importacao_id: imp.id, tabela: "contatos", registro_id: contatoId, acao: "atualizado", antes });
          conta.atualizados++;
        }
      }

      // 1b) origens (vincula sem duplicar)
      if (contatoId && l.origensNovas.length) {
        if (l.contatoId) conta.ja_existiam++;
        const vinc = l.origensNovas.map((n) => mapaOrigens.get(normKey(n))).filter(Boolean)
          .map((o) => ({ id: crypto.randomUUID(), contato_id: contatoId!, origem_id: o!.id, importacao_id: imp.id }));
        if (vinc.length) {
          const { data: criados, error } = await supabase.from("contato_origens")
            .upsert(vinc, { onConflict: "contato_id,origem_id", ignoreDuplicates: true }).select("id");
          if (error) throw error;
          for (const r of criados ?? []) itens.push({ importacao_id: imp.id, tabela: "contato_origens", registro_id: r.id, acao: "criado", antes: null });
          conta.origens += (criados ?? []).length;
        }
      }

      // 2) participação no evento
      if (ctx.eventoId && contatoId && ctx.tipo !== "pesquisa") {
        const p = partPorContato.get(contatoId);
        const c = porId.get(contatoId);
        if (!p) {
          const id = crypto.randomUUID();
          const st: Status = c?.opt_out ? "Opt-out" : l.statusNovo ?? "Pendente";
          const { error } = await supabase.from("participacoes").insert({
            id, evento_id: ctx.eventoId, contato_id: contatoId, status: st, origem_alteracao: "importação",
            nao_listado: ctx.tipo === "presenca" && !l.contatoId && l.statusNovo === "Compareceu",
          });
          if (error) throw error;
          itens.push({ importacao_id: imp.id, tabela: "participacoes", registro_id: id, acao: "criado", antes: null });
          conta.participacoes++;
        } else if (l.statusNovo && p.status !== l.statusNovo && podeMudar(p.status, l.statusNovo)) {
          const { error } = await supabase.from("participacoes")
            .update({ status: l.statusNovo, origem_alteracao: "importação", obs_alteracao: meta.arquivo }).eq("id", p.id);
          if (error) throw error;
          itens.push({ importacao_id: imp.id, tabela: "participacoes", registro_id: p.id, acao: "atualizado", antes: { status: p.status } });
          conta.status++;
        }
      }

      // 3) resposta da pesquisa
      if (ctx.tipo === "pesquisa" && ctx.eventoId) {
        const id = crypto.randomUUID();
        const p = contatoId ? partPorContato.get(contatoId) : undefined;
        const { error } = await supabase.from("respostas").insert({
          id, evento_id: ctx.eventoId, contato_id: contatoId ?? null, participacao_id: p?.id ?? null,
          nome: l.d.nome ?? null, empresa: l.d.empresa ?? null, cargo: l.d.cargo ?? null,
          telefone: l.telValido ? l.tel : l.d.telefone ?? null, email: l.email || null,
          nota: parseNota(l.d.nota), aprendizado: l.d.aprendizado ?? null, prioridades: l.d.prioridades ?? null,
          interesse: l.d.interesse ?? null, interessado: ehInteressado(l.d.interesse),
          respondido_em: parseDataBR(l.d.respondido_em), extras: l.extras,
        });
        if (error) throw error;
        itens.push({ importacao_id: imp.id, tabela: "respostas", registro_id: id, acao: "criado", antes: null });
        conta.respostas++;
        if (!contatoId) naoEncontrados.push(l.d.nome || l.email || l.tel);
      }
    } finally {
      onProgresso?.(++feito, incluidas.length);
    }
  });

  for (const l of linhas) if (l.classe === "não encontrado" && !l.incluir) naoEncontrados.push([l.d.nome, l.d.empresa, l.email || l.d.telefone].filter(Boolean).join(" · "));
  for (let i = 0; i < itens.length; i += 500) {
    const { error } = await supabase.from("importacao_itens").insert(itens.slice(i, i + 500));
    if (error) throw error;
  }
  const res = { ...conta, nao_encontrados: naoEncontrados, total_linhas: linhas.length, ignoradas: linhas.length - incluidas.length };
  await supabase.from("importacoes").update({ resumo: res }).eq("id", imp.id);
  return res;
}

function parseDataBR(v?: string) {
  if (!v) return null;
  const m = v.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (m) {
    const ano = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return new Date(ano, Number(m[2]) - 1, Number(m[1]), Number(m[4] ?? 0), Number(m[5] ?? 0)).toISOString();
  }
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/** Desfaz uma importação: apaga o que ela criou e restaura o que ela alterou. */
export async function desfazer(importacaoId: string) {
  const { data: itens, error } = await supabase.from("importacao_itens").select("*").eq("importacao_id", importacaoId).order("id", { ascending: false });
  if (error) throw error;
  const ordem = ["respostas", "participacoes", "contato_origens", "contatos"];
  const lista = [...(itens ?? [])].sort((a, b) => ordem.indexOf(a.tabela) - ordem.indexOf(b.tabela));
  for (const it of lista) {
    if (it.acao === "criado") await supabase.from(it.tabela).delete().eq("id", it.registro_id);
    else {
      const antes = { ...it.antes };
      if (it.tabela === "participacoes") antes.origem_alteracao = "desfazer";
      await supabase.from(it.tabela).update(antes).eq("id", it.registro_id);
    }
  }
  await supabase.from("importacoes").update({ desfeita: true }).eq("id", importacaoId);
}

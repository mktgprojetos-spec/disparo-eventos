import { normKey } from "./normalize";

export type Campo =
  | "nome" | "sobrenome" | "empresa" | "cargo" | "email" | "telefone" | "linkedin" | "linkedin_empresa"
  | "funcionarios" | "faturamento" | "equipe_vendas" | "como_soube" | "origem" | "observacoes"
  | "status" | "compareceu" | "opt_out" | "nota" | "aprendizado" | "prioridades" | "interesse" | "respondido_em"
  | "extra";

export const CAMPOS: { campo: Campo; rotulo: string }[] = [
  { campo: "nome", rotulo: "Nome" },
  { campo: "sobrenome", rotulo: "Sobrenome (junta ao Nome)" },
  { campo: "empresa", rotulo: "Empresa" },
  { campo: "cargo", rotulo: "Cargo" },
  { campo: "email", rotulo: "E-mail" },
  { campo: "telefone", rotulo: "Telefone / WhatsApp" },
  { campo: "linkedin", rotulo: "LinkedIn" },
  { campo: "linkedin_empresa", rotulo: "LinkedIn Empresa" },
  { campo: "funcionarios", rotulo: "Funcionários" },
  { campo: "faturamento", rotulo: "Faixa de faturamento" },
  { campo: "equipe_vendas", rotulo: "Equipe de vendas" },
  { campo: "como_soube", rotulo: "Como soube do evento" },
  { campo: "origem", rotulo: "Origem (eventos anteriores)" },
  { campo: "observacoes", rotulo: "Observações" },
  { campo: "status", rotulo: "Status (inscrição/aprovação)" },
  { campo: "compareceu", rotulo: "Compareceu (Sim/Não)" },
  { campo: "opt_out", rotulo: "Não enviar mensagens" },
  { campo: "nota", rotulo: "Pesquisa: nota 0–10" },
  { campo: "aprendizado", rotulo: "Pesquisa: aprendizado" },
  { campo: "prioridades", rotulo: "Pesquisa: prioridades" },
  { campo: "interesse", rotulo: "Pesquisa: interesse na próxima etapa" },
  { campo: "respondido_em", rotulo: "Data/hora da resposta" },
  { campo: "extra", rotulo: "➕ Campo extra (mantém o nome da coluna)" },
];

/** Sinônimos exatos (já normalizados: sem acento, minúsculo, sem pontuação). */
const SINONIMOS: Record<Exclude<Campo, "extra">, string[]> = {
  nome: ["nome", "nome completo", "participante", "name", "full name", "convidado", "primeiro nome", "first name", "seu nome", "nome e sobrenome", "qual o seu nome", "qual seu nome", "nome do participante"],
  sobrenome: ["sobrenome", "last name", "ultimo nome", "surname", "family name"],
  empresa: ["empresa", "company", "organizacao", "companhia", "nome da empresa", "razao social", "company name", "organization"],
  cargo: ["cargo", "funcao", "job title", "title", "posicao", "ocupacao", "cargo funcao", "position", "role"],
  email: ["email", "e mail", "mail", "endereco de email", "endereco de e mail", "email address", "seu email", "seu e mail"],
  telefone: ["telefone", "celular", "whatsapp", "contato whatsapp", "contato", "fone", "phone", "phone number", "tel", "numero", "whats", "telefone whatsapp", "celular whatsapp", "telefone celular", "mobile"],
  linkedin: ["linkedin", "perfil linkedin", "linkedin url", "perfil no linkedin", "url linkedin"],
  linkedin_empresa: ["linkedin empresa", "linkedin da empresa", "company linkedin"],
  funcionarios: ["funcionarios", "funcionarios faixa no linkedin", "numero de funcionarios", "tamanho da empresa", "porte", "colaboradores"],
  faturamento: ["faixa de faturamento anual", "faturamento", "faturamento anual", "receita anual", "faixa de faturamento"],
  equipe_vendas: ["equipe de vendas", "tamanho da equipe de vendas", "time de vendas", "equipe comercial"],
  como_soube: ["como soube do evento", "como soube", "como conheceu", "como ficou sabendo", "indicacao", "indicado por"],
  origem: ["origem", "eventos", "evento de origem", "fonte", "source", "lista"],
  observacoes: ["observacoes", "obs", "observacao", "comentarios internos", "anotacoes", "notes"],
  status: ["status", "situacao", "approval status", "status da inscricao", "status inscricao", "inscricao", "aprovacao", "ticket status"],
  compareceu: ["compareceu", "presenca", "presente", "check in", "checked in", "checkin", "compareceu sim nao", "presenca confirmada"],
  opt_out: ["nao enviar mensagens", "nao enviar", "pediu para sair", "opt out", "optout", "descadastrado", "nao contatar", "bloqueado"],
  nota: ["nota", "nps", "nota 0 10", "avaliacao", "nota de 0 a 10"],
  aprendizado: ["aprendizado", "principal aprendizado", "aprendizados"],
  prioridades: ["prioridades", "prioridade", "principais prioridades"],
  interesse: ["interesse", "interesse na proxima etapa", "proxima etapa", "proximo passo"],
  respondido_em: ["carimbo de data hora", "timestamp", "data hora", "data da resposta", "respondido em", "created at", "data de inscricao"],
};

/** Regras de "contém" para cabeçalhos longos (ex.: perguntas do Google Forms). Ordem importa. */
const CONTEM: [Exclude<Campo, "extra">, RegExp][] = [
  ["respondido_em", /carimbo|timestamp/],
  ["linkedin_empresa", /linkedin.*empresa|company.*linkedin/],
  ["linkedin", /linkedin/],
  ["email", /\be ?mail\b/],
  ["telefone", /whats|telefone|celular|phone/],
  ["nota", /0 a 10|0 10|recomendaria|nps|\bnota\b/],
  ["aprendizado", /aprend|insight/],
  ["prioridades", /prioridad|desafio/],
  ["interesse", /interesse|proxima etapa|proximo passo|gostaria de (conversar|saber|uma)/],
  ["faturamento", /faturamento|receita/],
  ["funcionarios", /funcionario|colaboradores/],
  ["equipe_vendas", /equipe de vendas|time de vendas|equipe comercial/],
  ["como_soube", /como (soube|conheceu|ficou sabendo)/],
  ["empresa", /empresa|company|organiza/],
  ["cargo", /cargo|funcao|job title/],
  ["sobrenome", /sobrenome|last name/],
  ["nome", /\bnome\b|\bname\b/],
  ["compareceu", /compareceu|presenca|check ?in/],
  ["status", /status|situacao|aprovac/],
  ["observacoes", /\bobs\b|observa/],
];

export function sugerirCampo(cabecalho: string): Campo {
  const k = normKey(cabecalho);
  if (!k) return "extra";
  for (const [campo, lista] of Object.entries(SINONIMOS)) if (lista.includes(k)) return campo as Campo;
  for (const [campo, re] of CONTEM) if (re.test(k)) return campo;
  return "extra";
}

/** Sugere mapeamento para todas as colunas, sem repetir campo (repetidos viram extra). */
export function sugerirMapa(cabecalhos: string[]): Campo[] {
  const usados = new Set<Campo>();
  return cabecalhos.map((h) => {
    const c = sugerirCampo(h);
    if (c === "extra" || usados.has(c)) return "extra";
    usados.add(c);
    return c;
  });
}

/** Detecta a linha de cabeçalho (pode haver linhas vazias/título no topo). */
export function detectarCabecalho(linhas: unknown[][]): number {
  let melhor = 0, melhorScore = -1;
  for (let i = 0; i < Math.min(25, linhas.length); i++) {
    const cel = (linhas[i] ?? []).map((c) => String(c ?? "").trim()).filter(Boolean);
    if (cel.length < 2) continue;
    const reconhecidos = cel.filter((c) => sugerirCampo(c) !== "extra").length;
    const textos = cel.filter((c) => isNaN(Number(c)) && c.length < 80).length;
    const score = reconhecidos * 3 + textos;
    if (score > melhorScore) { melhorScore = score; melhor = i; }
  }
  return melhor;
}

export type TipoArquivo = "contatos" | "aprovados" | "presenca" | "pesquisa";
export const TIPOS: { tipo: TipoArquivo; rotulo: string; desc: string }[] = [
  { tipo: "contatos", rotulo: "Contatos", desc: "Cria e atualiza a base geral (e, se escolher um evento, adiciona à lista dele)." },
  { tipo: "aprovados", rotulo: "Inscritos / aprovados", desc: "Cruza com a lista do evento e atualiza o status (Inscrito, Aprovado, Lista de espera, Cancelou)." },
  { tipo: "presenca", rotulo: "Presença", desc: "Marca Compareceu / Faltou no evento." },
  { tipo: "pesquisa", rotulo: "Respostas da pesquisa", desc: "Importa respostas do Google Forms e cruza com os presentes." },
];

export function detectarTipo(mapa: Campo[], aba: string, nomeArquivo: string): { tipo: TipoArquivo; motivo: string } {
  const tem = (c: Campo) => mapa.includes(c);
  const ctx = normKey(aba + " " + nomeArquivo);
  if (tem("nota") || tem("aprendizado") || tem("prioridades") || tem("interesse"))
    return { tipo: "pesquisa", motivo: "há colunas de nota/aprendizado/prioridades da pesquisa" };
  if (tem("compareceu") || /presen|compareceram|presentes|check ?in/.test(ctx))
    return { tipo: "presenca", motivo: tem("compareceu") ? "há coluna de presença" : `a aba/arquivo se chama "${aba}"` };
  if (tem("status") || /aprovad|inscrit|approved|guests|participantes/.test(ctx))
    return { tipo: "aprovados", motivo: tem("status") ? "há coluna de status de inscrição" : `a aba/arquivo se chama "${aba}"` };
  return { tipo: "contatos", motivo: "colunas de cadastro de contatos" };
}

/** Assinatura do cabeçalho para salvar/reaplicar mapeamento por origem de arquivo. */
export function assinatura(cabecalhos: string[]): string {
  const s = cabecalhos.map(normKey).filter(Boolean).sort().join("|");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return "h" + h.toString(16) + "_" + cabecalhos.length;
}

/** Interpreta "interesse na próxima etapa" como sim/não. */
export function ehInteressado(v: unknown): boolean {
  const k = normKey(v);
  if (!k) return false;
  if (/^(nao|no|n)\b|nao tenho|sem interesse|agora nao/.test(k)) return false;
  return /\b(sim|yes|s|quero|tenho interesse|interesse|com certeza|claro|talvez)\b/.test(k);
}

export function parseNota(v: unknown): number | null {
  const m = String(v ?? "").match(/\d+/);
  if (!m) return null;
  const n = Number(m[0]);
  return n >= 0 && n <= 10 ? n : null;
}

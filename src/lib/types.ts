export type EventoStatus = "rascunho" | "convidando" | "realizado" | "encerrado";

export interface Evento {
  id: string;
  nome: string;
  data_hora: string | null;
  local: string | null;
  link_inscricao: string | null;
  link_pesquisa: string | null;
  status: EventoStatus;
  filtro_lista: Regra[] | null;
  criado_em: string;
}

export interface Etapa {
  evento_id: string;
  etapa: number; // 1 Convite, 2 Lembrete 1, 3 Lembrete 2, 4 Pós-evento
  data_planejada: string | null;
  variacoes: string[];
}

export interface Contato {
  id: string;
  nome: string;
  empresa: string | null;
  cargo: string | null;
  email: string | null;
  telefone: string | null;
  telefone_original: string | null;
  linkedin: string | null;
  linkedin_empresa: string | null;
  funcionarios: string | null;
  faturamento: string | null;
  equipe_vendas: string | null;
  como_soube: string | null;
  origem: string | null;
  observacoes: string | null;
  extras: Record<string, string>;
  opt_out: boolean;
  opt_out_em: string | null;
  revisao: string | null;
  revisao_ref: string | null;
  criado_em: string;
  atualizado_em: string;
}

export type Status =
  | "Pendente" | "Enviada" | "Não recebida" | "Clicou" | "Respondeu" | "Inscrito"
  | "Aprovado" | "Lista de espera" | "Cancelou" | "Opt-out" | "Compareceu" | "Faltou";

export interface Participacao {
  id: string;
  evento_id: string;
  contato_id: string;
  status: Status;
  codigo: string;
  enviada1_em: string | null;
  enviada2_em: string | null;
  enviada3_em: string | null;
  pos_enviada_em: string | null;
  clicou_em: string | null;
  cliques: number;
  respondeu_em: string | null;
  inscrito_em: string | null;
  aprovado_em: string | null;
  cancelou_em: string | null;
  presenca_em: string | null;
  nao_listado: boolean;
  observacao: string | null;
  criado_em: string;
  contato?: Contato;
}

export interface Resposta {
  id: string;
  evento_id: string;
  contato_id: string | null;
  participacao_id: string | null;
  nome: string | null;
  empresa: string | null;
  cargo: string | null;
  telefone: string | null;
  email: string | null;
  nota: number | null;
  aprendizado: string | null;
  prioridades: string | null;
  interesse: string | null;
  interessado: boolean;
  status_contato: "a contatar" | "conversa agendada" | "descartado";
  respondido_em: string | null;
  extras: Record<string, string>;
}

export type Operador = "igual" | "diferente" | "contem" | "lista" | "vazio" | "preenchido" | "maior_igual";
export interface Regra { campo: string; op: Operador; valor?: string }

export interface Config { limite_diario: number; rodape: string; whatsapp_api_ativa: boolean }

export interface Origem {
  id: string;
  nome: string;
  chave: string;
  data: string | null;
  evento_id: string | null;
  criado_em: string;
}

export interface ContatoOrigem {
  id: string;
  contato_id: string;
  origem_id: string;
  importacao_id: string | null;
  criado_em: string;
}

export interface EventoExterno {
  id: string;
  titulo: string;
  inicio: string;
  fim: string | null;
  local: string | null;
  categoria: string | null;
  relevancia: "alta" | "media" | "baixa";
  url: string | null;
  fonte: string | null;
}

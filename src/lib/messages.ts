import type { Evento, Participacao } from "./types";

export const VARIAVEIS = ["{nome}", "{evento}", "{data}", "{local}", "{link}"];

export function primeiroNome(nome: string) {
  return (nome || "").trim().split(/\s+/)[0] ?? "";
}

export function dataEvento(ev: Evento) {
  if (!ev.data_hora) return "";
  const d = new Date(ev.data_hora);
  const dia = d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `${dia}, às ${hora}`;
}

export function linkCurto(codigo: string) {
  return `${window.location.origin}${import.meta.env.BASE_URL}r/${codigo}`;
}

/** Alterna variações entre contatos de forma estável (mesmo contato → mesma variação). */
export function indiceVariacao(p: Participacao, total: number) {
  if (total <= 1) return 0;
  let h = 0;
  for (const ch of p.codigo) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % total;
}

export function montarMensagem(modelo: string, ev: Evento, p: Participacao, rodape: string, etapa: number) {
  const link = etapa === 4 ? ev.link_pesquisa ?? "" : linkCurto(p.codigo);
  let txt = (modelo || "")
    .replaceAll("{nome}", primeiroNome(p.contato?.nome ?? ""))
    .replaceAll("{evento}", ev.nome)
    .replaceAll("{data}", dataEvento(ev))
    .replaceAll("{local}", ev.local ?? "")
    .replaceAll("{link}", link)
    .trim();
  if (rodape && !txt.endsWith(rodape)) txt += `\n\n${rodape}`;
  return txt;
}

export function linkWhatsApp(telefone: string, texto: string) {
  return `https://wa.me/${telefone}?text=${encodeURIComponent(texto)}`;
}

export const MODELOS_PADRAO: Record<number, string[]> = {
  1: [
    "Olá, {nome}! Quero te convidar para o {evento}, {data}, em {local}. Vagas limitadas — garanta a sua: {link}",
    "Oi, {nome}! Vamos reunir líderes no {evento} ({data}, {local}). Seria ótimo ter você. Inscrição: {link}",
  ],
  2: ["Oi, {nome}! Lembrete do {evento} — {data}. As vagas estão acabando: {link}"],
  3: ["Última chamada, {nome}! O {evento} é {data}, em {local}. Inscrição: {link}"],
  4: ["Oi, {nome}! Obrigada por participar do {evento}. Pode responder nossa pesquisa? Leva 2 minutos: {link}"],
};

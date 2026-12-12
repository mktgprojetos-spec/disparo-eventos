import type { Evento, EventoExterno } from "./types";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const somar = (d: Date, dias: number) => { const n = new Date(d); n.setDate(n.getDate() + dias); return n; };

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
function pascoa(ano: number) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}

export interface Feriado { data: string; nome: string; tipo: "nacional" | "SP" | "facultativo" }

/** Feriados nacionais + estado/cidade de São Paulo + pontos facultativos relevantes. */
export function feriados(ano: number): Feriado[] {
  const p = pascoa(ano);
  const f = (m: number, d: number, nome: string, tipo: Feriado["tipo"] = "nacional"): Feriado => ({ data: iso(new Date(ano, m - 1, d)), nome, tipo });
  return [
    f(1, 1, "Confraternização Universal"),
    f(1, 25, "Aniversário de São Paulo", "SP"),
    { data: iso(somar(p, -48)), nome: "Carnaval (segunda)", tipo: "facultativo" } as Feriado,
    { data: iso(somar(p, -47)), nome: "Carnaval (terça)", tipo: "facultativo" } as Feriado,
    { data: iso(somar(p, -46)), nome: "Quarta-feira de Cinzas (até 14h)", tipo: "facultativo" } as Feriado,
    { data: iso(somar(p, -2)), nome: "Sexta-feira Santa", tipo: "nacional" } as Feriado,
    f(4, 21, "Tiradentes"),
    f(5, 1, "Dia do Trabalho"),
    { data: iso(somar(p, 60)), nome: "Corpus Christi", tipo: "SP" } as Feriado,
    f(7, 9, "Revolução Constitucionalista", "SP"),
    f(9, 7, "Independência do Brasil"),
    f(10, 12, "Nossa Senhora Aparecida"),
    f(11, 2, "Finados"),
    f(11, 15, "Proclamação da República"),
    f(11, 20, "Dia da Consciência Negra"),
    f(12, 25, "Natal"),
  ].sort((a, b) => a.data.localeCompare(b.data));
}

export interface Conflito { nivel: "alto" | "medio" | "info"; texto: string }

const diaSemana = (s: string) => new Date(`${s}T12:00:00`).getDay();
const entre = (d: string, ini: string, fim: string | null) => d >= ini && d <= (fim || ini);

/** Verifica conflitos de uma data com feriados, grandes eventos de SP e os seus próprios eventos. */
export function conflitosDaData(dataISO: string, externos: EventoExterno[], eventos: Pick<Evento, "id" | "nome" | "data_hora">[], ignorarEventoId?: string): Conflito[] {
  if (!dataISO) return [];
  const out: Conflito[] = [];
  const d = new Date(`${dataISO}T12:00:00`);
  const fer = feriados(d.getFullYear());
  const ontem = iso(somar(d, -1)), amanha = iso(somar(d, 1));
  for (const f of fer) {
    if (f.data === dataISO) out.push({ nivel: "alto", texto: `Feriado: ${f.nome}` });
    else if ((f.data === amanha && diaSemana(amanha) === 5) || (f.data === ontem && diaSemana(ontem) === 1) || (f.data === amanha && diaSemana(amanha) === 2) || (f.data === ontem && diaSemana(ontem) === 4))
      out.push({ nivel: "medio", texto: `Véspera/emenda de feriado: ${f.nome} (${f.data.split("-").reverse().join("/")})` });
  }
  for (const x of externos) {
    if (entre(dataISO, x.inicio, x.fim)) out.push({ nivel: x.relevancia === "alta" ? "alto" : "medio", texto: `${x.titulo}${x.local ? ` — ${x.local}` : ""}` });
    else if (x.relevancia === "alta" && (entre(ontem, x.inicio, x.fim) || entre(amanha, x.inicio, x.fim)))
      out.push({ nivel: "medio", texto: `Um dia antes/depois de: ${x.titulo}` });
  }
  for (const e of eventos) {
    if (e.id !== ignorarEventoId && e.data_hora && iso(new Date(e.data_hora)) === dataISO) out.push({ nivel: "alto", texto: `Seu evento no mesmo dia: ${e.nome}` });
  }
  const ds = diaSemana(dataISO);
  if (ds === 0 || ds === 6) out.push({ nivel: "info", texto: ds === 0 ? "Domingo" : "Sábado" });
  return out;
}

/** Lê eventos de um arquivo .ics (Google Agenda, Outlook, sites de eventos). */
export function lerICS(texto: string): Omit<EventoExterno, "id">[] {
  const linhas = texto.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const out: Omit<EventoExterno, "id">[] = [];
  let atual: Record<string, string> | null = null;
  const data = (v?: string) => {
    if (!v) return null;
    const m = v.match(/(\d{4})(\d{2})(\d{2})/);
    return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
  };
  for (const l of linhas) {
    if (l.startsWith("BEGIN:VEVENT")) atual = {};
    else if (l.startsWith("END:VEVENT") && atual) {
      const ini = data(atual.DTSTART);
      let fim = data(atual.DTEND);
      // em eventos de dia inteiro o DTEND é exclusivo
      if (fim && atual.DTSTART && /^\d{8}$/.test(atual.DTSTART.split(":").pop() ?? "")) {
        const f = new Date(`${fim}T12:00:00`); f.setDate(f.getDate() - 1); fim = iso(f);
      }
      if (ini && atual.SUMMARY) out.push({
        titulo: atual.SUMMARY.replace(/\\,/g, ",").replace(/\\n/g, " "), inicio: ini, fim: fim && fim >= ini ? fim : null,
        local: atual.LOCATION?.replace(/\\,/g, ",") ?? null, categoria: null, relevancia: "media", url: atual.URL ?? null, fonte: "importado (.ics)",
      });
      atual = null;
    } else if (atual) {
      const i = l.indexOf(":");
      if (i > 0) { const k = l.slice(0, i).split(";")[0]; atual[k] = l.slice(i + 1); if (k === "DTSTART" || k === "DTEND") atual[k] = l.slice(i + 1); }
    }
  }
  return out;
}

export const isoData = iso;

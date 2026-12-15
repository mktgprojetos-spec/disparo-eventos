import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { Contato, Evento, Participacao, Resposta } from "./types";
import { fmtData, formatarTelefone } from "./normalize";
import { calcularMetricas, calcularPesquisa, fmtTaxa } from "./metrics";

const COLS_CONTATO = ["Nome", "Empresa", "Cargo", "E-mail", "WhatsApp", "LinkedIn", "LinkedIn Empresa",
  "Funcionários (faixa no LinkedIn)", "Faixa de faturamento anual", "Equipe de vendas", "Como soube do evento",
  "Origem", "Não enviar mensagens", "Observações"];

function linhaContato(c: Contato) {
  return [c.nome, c.empresa, c.cargo, c.email, formatarTelefone(c.telefone) || c.telefone_original, c.linkedin, c.linkedin_empresa,
    c.funcionarios, c.faturamento, c.equipe_vendas, c.como_soube, c.origem, c.opt_out ? "Sim" : "", c.observacoes];
}

function folha(cab: string[], linhas: unknown[][]) {
  const ws = XLSX.utils.aoa_to_sheet([cab, ...linhas]);
  ws["!cols"] = cab.map((h) => ({ wch: Math.max(12, Math.min(40, h.length + 4)) }));
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: linhas.length, c: cab.length - 1 } }) };
  return ws;
}

const salvar = (wb: XLSX.WorkBook, nome: string) => XLSX.writeFile(wb, nome, { compression: true });
const hoje = () => new Date().toLocaleDateString("pt-BR").replaceAll("/", "-");

export function baixarModelo() {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, folha(COLS_CONTATO, [["Maria Exemplo", "Empresa Exemplo", "CEO", "maria@exemplo.com.br",
    "(11) 99999-0000", "https://linkedin.com/in/maria", "", "11-50 funcionários", "Até R$ 2 milhões", "Até 5 pessoas", "Indicação", "Evolution 1", "", ""]]), "Contatos");
  XLSX.utils.book_append_sheet(wb, folha(["Evento", "Status", "Data de inscrição", ...COLS_CONTATO.slice(0, 6)], []), "Inscritos");
  XLSX.utils.book_append_sheet(wb, folha(["Evento", "Nome", "Empresa", "Cargo", "E-mail", "WhatsApp", "Compareceu"], []), "Presença");
  XLSX.utils.book_append_sheet(wb, folha(["Carimbo de data/hora", "Nome", "Empresa", "Cargo", "WhatsApp", "E-mail",
    "Nota (0 a 10)", "Principal aprendizado", "Prioridades", "Interesse na próxima etapa"], []), "Pesquisa");
  XLSX.utils.book_append_sheet(wb, folha(["Nome", "Empresa", "E-mail", "WhatsApp", "LinkedIn", "Informação que falta", "Observação"], []), "Info pendente");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["Como usar o modelo"],
    ["• Contatos: base geral. Telefone em qualquer formato — o app converte para 55+DDD+número."],
    ["• Inscritos: Status aceita Inscrito, Interessado, Aprovado, Going, Confirmado, Pendente, Lista de espera, Recusado, Cancelado."],
    ["• Presença: Compareceu = Sim / Não."],
    ["• Pesquisa: exporte as respostas do Google Forms (Respostas → Planilhas → Arquivo → Baixar)."],
    ["• Colunas extras são mantidas como campos extras. Nada é descartado."],
    ["• LGPD: importe apenas contatos com base legal (consentimento ou legítimo interesse) e respeite pedidos de SAIR."],
  ]), "Instruções");
  salvar(wb, "modelo-disparo-eventos.xlsx");
}

export function exportarBase(contatos: Contato[], parts: Participacao[], eventos: Evento[], respostas: (Resposta & { evento?: string })[] = []) {
  const ev = new Map(eventos.map((e) => [e.id, e]));
  const cid = new Map(contatos.map((c) => [c.id, c]));
  const extrasKeys = [...new Set(contatos.flatMap((c) => Object.keys(c.extras ?? {})))];
  const eventosDe = new Map<string, string[]>();
  for (const p of parts) eventosDe.set(p.contato_id, [...(eventosDe.get(p.contato_id) ?? []), ev.get(p.evento_id)?.nome ?? ""]);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, folha([...COLS_CONTATO, "Eventos no app", "Revisão", ...extrasKeys],
    contatos.map((c) => [...linhaContato(c), (eventosDe.get(c.id) ?? []).join(" / "), c.revisao ?? "", ...extrasKeys.map((k) => c.extras?.[k] ?? "")])), "Contatos");
  XLSX.utils.book_append_sheet(wb, folha(["Evento", "Status", "Data de inscrição", ...COLS_CONTATO.slice(0, 6)],
    parts.map((p) => { const c = cid.get(p.contato_id)!; return [ev.get(p.evento_id)?.nome, p.status, fmtData(p.inscrito_em), ...linhaContato(c).slice(0, 6)]; })), "Inscritos");
  XLSX.utils.book_append_sheet(wb, folha(["Evento", "Nome", "Empresa", "Cargo", "E-mail", "WhatsApp", "Compareceu"],
    parts.filter((p) => ["Compareceu", "Faltou"].includes(p.status)).map((p) => { const c = cid.get(p.contato_id)!;
      return [ev.get(p.evento_id)?.nome, c.nome, c.empresa, c.cargo, c.email, formatarTelefone(c.telefone), p.status === "Compareceu" ? "Sim" : "Não"]; })), "Presença");
  XLSX.utils.book_append_sheet(wb, folha(["Evento", "Carimbo de data/hora", "Nome", "Empresa", "Cargo", "WhatsApp", "E-mail", "Nota (0 a 10)", "Principal aprendizado", "Prioridades", "Interesse na próxima etapa"],
    respostas.map((r) => [r.evento, fmtData(r.respondido_em, true), r.nome, r.empresa, r.cargo, formatarTelefone(r.telefone), r.email, r.nota, r.aprendizado, r.prioridades, r.interesse])), "Pesquisa");
  XLSX.utils.book_append_sheet(wb, folha(["Nome", "Empresa", "E-mail", "WhatsApp", "LinkedIn", "Informação que falta", "Observação"],
    contatos.filter((c) => c.revisao).map((c) => [c.nome, c.empresa, c.email, c.telefone_original, c.linkedin, c.revisao, c.observacoes])), "Info pendente");
  salvar(wb, `base-consolidada-${hoje()}.xlsx`);
}

// ---------------------------------------------------------------------------
// Relatório do evento
// ---------------------------------------------------------------------------
function linhasMetricas(ps: Participacao[]) {
  const m = calcularMetricas(ps);
  return {
    m,
    cards: [
      ["Lista de disparo", m.lista], ["Convites enviados", m.enviadas[0]], ["Lembrete 1 enviado", m.enviadas[1]],
      ["Lembrete 2 enviado", m.enviadas[2]], ["Não recebidas", m.naoRecebidas], ["Clicaram", m.clicaram],
      ["Responderam", m.responderam], ["Inscritos", m.inscritos], ["Aprovados", m.aprovados], ["Lista de espera", m.listaEspera],
      ["Cancelaram", m.cancelaram], ["Sem resposta", m.semResposta], ["Não enviar", m.optouts],
      ["Compareceram", m.compareceram], ["Faltaram", m.faltaram], ["Não listados (presentes)", m.naoListados],
    ] as [string, number][],
    taxas: [
      ["Entrega", fmtTaxa(m.taxas.entrega)], ["Clique", fmtTaxa(m.taxas.clique)], ["Resposta", fmtTaxa(m.taxas.resposta)],
      ["Inscrição", fmtTaxa(m.taxas.inscricao)], ["Aprovação", fmtTaxa(m.taxas.aprovacao)],
      ["Comparecimento (presentes ÷ aprovados)", fmtTaxa(m.taxas.comparecimento)], ["Cancelamento", fmtTaxa(m.taxas.cancelamento)],
    ] as [string, string][],
  };
}

export function relatorioExcel(ev: Evento, ps: Participacao[], rs: Resposta[]) {
  const { m, cards, taxas } = linhasMetricas(ps);
  const pq = calcularPesquisa(rs, m.enviadasPos, m.compareceram);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    [ev.nome], [`${fmtData(ev.data_hora, true)} · ${ev.local ?? ""}`], [],
    ["Indicador", "Valor"], ...cards, [], ["Taxa", "Valor"], ...taxas, [],
    ["Pesquisa", ""], ["Respondentes", pq.respondentes], ["Taxa sobre enviadas", fmtTaxa(pq.taxaSobreEnviadas)],
    ["Taxa sobre presentes", fmtTaxa(pq.taxaSobrePresentes)], ["Nota média", pq.notaMedia?.toFixed(1) ?? "—"], ["NPS", pq.nps ?? "—"],
    ["Interessados na próxima etapa", pq.interessados.length],
  ]), "Resumo");
  XLSX.utils.book_append_sheet(wb, folha(["Nome", "Empresa", "Cargo", "E-mail", "WhatsApp", "Status", "Convite", "Lembrete 1", "Lembrete 2", "Clique", "Inscrição", "Aprovação", "Pós-evento", "Não listado", "Observação"],
    ps.map((p) => [p.contato?.nome, p.contato?.empresa, p.contato?.cargo, p.contato?.email, formatarTelefone(p.contato?.telefone), p.status,
      fmtData(p.enviada1_em, true), fmtData(p.enviada2_em, true), fmtData(p.enviada3_em, true), fmtData(p.clicou_em, true),
      fmtData(p.inscrito_em, true), fmtData(p.aprovado_em, true), fmtData(p.pos_enviada_em, true), p.nao_listado ? "Sim" : "", p.observacao])), "Participantes");
  XLSX.utils.book_append_sheet(wb, folha(["Nome", "Empresa", "Cargo", "E-mail", "WhatsApp", "Nota", "Aprendizado", "Prioridades", "Interesse", "Status do contato"],
    rs.map((r) => [r.nome, r.empresa, r.cargo, r.email, formatarTelefone(r.telefone), r.nota, r.aprendizado, r.prioridades, r.interesse, r.interessado ? r.status_contato : ""])), "Pesquisa");
  XLSX.utils.book_append_sheet(wb, folha(["Prioridade", "Menções"], pq.prioridades.map((p) => [p.item, p.qtd])), "Prioridades");
  salvar(wb, `relatorio-${slug(ev.nome)}.xlsx`);
}

const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const AZUL: [number, number, number] = [37, 99, 235];

function cabecalhoPDF(doc: jsPDF, titulo: string, ev: Evento) {
  doc.setFillColor(...AZUL); doc.rect(0, 0, doc.internal.pageSize.getWidth(), 22, "F");
  doc.setTextColor(255); doc.setFontSize(14); doc.text(titulo, 14, 10);
  doc.setFontSize(9); doc.text(`${ev.nome} · ${fmtData(ev.data_hora, true)} · ${ev.local ?? ""}`, 14, 17);
  doc.setTextColor(30);
}

export function relatorioPDF(ev: Evento, ps: Participacao[], rs: Resposta[]) {
  const { m, cards, taxas } = linhasMetricas(ps);
  const pq = calcularPesquisa(rs, m.enviadasPos, m.compareceram);
  const doc = new jsPDF();
  cabecalhoPDF(doc, "Relatório do evento", ev);
  const est = { headStyles: { fillColor: AZUL }, styles: { fontSize: 9 }, margin: { left: 14, right: 14 } };
  autoTable(doc, { ...est, startY: 28, head: [["Indicador", "Valor"]], body: cards.map(([a, b]) => [a, String(b)]), tableWidth: 88 });
  autoTable(doc, { ...est, startY: 28, margin: { left: 108 }, head: [["Taxa", "Valor"]], body: taxas, tableWidth: 88 });
  const funil = [["Lista", m.lista], ["Enviada", m.enviadas[0]], ["Clicou", m.clicaram], ["Inscrito", m.inscritos], ["Aprovado", m.aprovados], ["Compareceu", m.compareceram]] as [string, number][];
  let y = (doc as any).lastAutoTable.finalY + 10;
  doc.setFontSize(11); doc.text("Funil", 108, y); y += 4;
  funil.forEach(([nome, v], i) => {
    const w = m.lista ? (v / m.lista) * 70 : 0;
    doc.setFillColor(37, 99, 235 - i * 8); doc.rect(108, y + i * 8, Math.max(w, 0.5), 6, "F");
    doc.setFontSize(8); doc.text(`${nome}: ${v}`, 108 + Math.max(w, 0.5) + 2, y + i * 8 + 4.3);
  });

  doc.addPage(); cabecalhoPDF(doc, "Pesquisa pós-evento", ev);
  autoTable(doc, { ...est, startY: 28, head: [["Indicador", "Valor"]], body: [
    ["Respondentes", String(pq.respondentes)], ["Taxa sobre enviadas", fmtTaxa(pq.taxaSobreEnviadas)],
    ["Taxa sobre presentes", fmtTaxa(pq.taxaSobrePresentes)], ["Nota média", pq.notaMedia?.toFixed(1).replace(".", ",") ?? "—"],
    ["NPS", pq.nps === null ? "—" : String(pq.nps)], ["Promotores / Neutros / Detratores", `${pq.promotores} / ${pq.neutros} / ${pq.detratores}`],
    ["Interessados na próxima etapa", String(pq.interessados.length)]] });
  autoTable(doc, { ...est, head: [["Nota", ...pq.distribuicao.map((d) => String(d.nota))]], body: [["Qtd", ...pq.distribuicao.map((d) => String(d.qtd))]] });
  if (pq.prioridades.length) autoTable(doc, { ...est, head: [["Prioridades mais citadas", "Menções"]], body: pq.prioridades.map((p) => [p.item, String(p.qtd)]) });
  if (pq.interessados.length) autoTable(doc, { ...est, head: [["Interessado", "Empresa", "Contato", "Status"]],
    body: pq.interessados.map((r) => [r.nome ?? "", r.empresa ?? "", formatarTelefone(r.telefone) || r.email || "", r.status_contato]) });
  if (pq.comentarios.length) autoTable(doc, { ...est, head: [["Comentários / aprendizados"]], body: pq.comentarios.map((c) => [`${c.texto} — ${c.nome}`]) });
  doc.save(`relatorio-${slug(ev.nome)}.pdf`);
}

/** Lista de presença para impressão (portaria). */
export function listaPresencaPDF(ev: Evento, ps: Participacao[], linhasEmBranco = 15) {
  const aprovados = ps
    .filter((p) => p.aprovado_em || ["Aprovado", "Compareceu", "Faltou"].includes(p.status))
    .filter((p) => !p.nao_listado)
    .sort((a, b) => (a.contato?.nome ?? "").localeCompare(b.contato?.nome ?? "", "pt-BR"));
  const doc = new jsPDF({ orientation: "portrait" });
  cabecalhoPDF(doc, "Lista de presença", ev);
  const body = [
    ...aprovados.map((p, i) => [String(i + 1), p.contato?.nome ?? "", p.contato?.empresa ?? "", p.contato?.cargo ?? "", "", ""]),
    ...Array.from({ length: linhasEmBranco }, (_, i) => [String(aprovados.length + i + 1), "", "", "", "", ""]),
  ];
  autoTable(doc, {
    startY: 28, head: [["#", "Nome", "Empresa", "Cargo", "OK", "Assinatura"]], body,
    headStyles: { fillColor: AZUL }, styles: { fontSize: 9, minCellHeight: 9, valign: "middle" },
    columnStyles: { 0: { cellWidth: 9 }, 1: { cellWidth: 50 }, 2: { cellWidth: 38 }, 3: { cellWidth: 28 }, 4: { cellWidth: 12 }, 5: { cellWidth: 45 } },
    didDrawCell: (d) => {
      if (d.section === "body" && d.column.index === 4) {
        const s = 4.5; doc.setDrawColor(80); doc.rect(d.cell.x + (d.cell.width - s) / 2, d.cell.y + (d.cell.height - s) / 2, s, s);
      }
    },
    didDrawPage: () => {
      doc.setFontSize(8); doc.setTextColor(120);
      doc.text(`Aprovados: ${aprovados.length} · Linhas em branco para não listados ao final`, 14, doc.internal.pageSize.getHeight() - 8);
      doc.setTextColor(30);
    },
  });
  doc.save(`presenca-${slug(ev.nome)}.pdf`);
}

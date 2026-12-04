import { useEffect, useState } from "react";
import { Undo2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { desfazer } from "@/lib/importer";
import { fmtData } from "@/lib/normalize";
import { Botao, Cartao, Carregando, Selo, Vazio, msgErro, useToast } from "@/components/ui";

export default function Importacoes() {
  const toast = useToast();
  const [imps, setImps] = useState<any[] | null>(null);
  const [desfazendo, setDesfazendo] = useState(false);
  const carregar = async () => {
    const { data } = await supabase.from("importacoes").select("*, evento:eventos(nome)").order("criado_em", { ascending: false }).limit(100);
    setImps(data ?? []);
  };
  useEffect(() => { carregar(); }, []);
  const ultima = imps?.find((i) => !i.desfeita);

  const desfazerUltima = async () => {
    if (!ultima || !confirm(`Desfazer a importação "${ultima.arquivo}"? Os registros criados por ela serão apagados e os alterados voltam ao valor anterior.`)) return;
    setDesfazendo(true);
    try { await desfazer(ultima.id); toast("Importação desfeita"); carregar(); } catch (e) { toast(msgErro(e), "erro"); }
    setDesfazendo(false);
  };

  if (!imps) return <Carregando />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h1 className="text-xl font-semibold">Log de importações</h1><p className="text-sm text-slate-500">Histórico de tudo que entrou na base.</p></div>
        {ultima && <Botao variante="secundario" onClick={desfazerUltima} carregando={desfazendo}><Undo2 className="h-4 w-4" />Desfazer última importação</Botao>}
      </div>
      {!imps.length ? <Vazio titulo="Nenhuma importação ainda" /> : (
        <Cartao>
          <div className="-mx-4 overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead className="border-y border-slate-100 bg-slate-50"><tr><th className="th">Quando</th><th className="th">Arquivo / aba</th><th className="th">Tipo</th><th className="th">Evento</th><th className="th">Resultado</th><th className="th"></th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {imps.map((i) => (
                  <tr key={i.id} className={i.desfeita ? "opacity-50" : ""}>
                    <td className="td whitespace-nowrap text-xs">{fmtData(i.criado_em, true)}</td>
                    <td className="td text-sm">{i.arquivo}<div className="text-xs text-slate-500">{i.aba}</div></td>
                    <td className="td text-xs capitalize">{i.tipo}</td>
                    <td className="td text-xs">{i.evento?.nome ?? "—"}</td>
                    <td className="td text-xs text-slate-600">
                      {i.resumo ? <>+{i.resumo.criados} novos · {i.resumo.atualizados} atualizados · {i.resumo.participacoes} na lista · {i.resumo.status} status{i.resumo.respostas ? ` · ${i.resumo.respostas} respostas` : ""}{i.resumo.nao_encontrados?.length ? ` · ${i.resumo.nao_encontrados.length} não encontrados` : ""}</> : "—"}
                    </td>
                    <td className="td">{i.desfeita && <Selo>desfeita</Selo>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Cartao>
      )}
    </div>
  );
}

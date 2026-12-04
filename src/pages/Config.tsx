import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Config as Cfg } from "@/lib/types";
import { carregarConfig } from "@/lib/db";
import { fmtData } from "@/lib/normalize";
import { Botao, Cartao, Carregando, msgErro, useToast } from "@/components/ui";

export default function Config() {
  const toast = useToast();
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [maps, setMaps] = useState<any[]>([]);
  const [filtros, setFiltros] = useState<any[]>([]);
  const carregar = async () => {
    setCfg(await carregarConfig());
    setMaps((await supabase.from("mapeamentos").select("*").order("atualizado_em", { ascending: false })).data ?? []);
    setFiltros((await supabase.from("filtros").select("*").order("nome")).data ?? []);
  };
  useEffect(() => { carregar(); }, []);

  const salvar = async () => {
    if (!cfg) return;
    if (!cfg.rodape.trim()) return toast("O rodapé de saída é obrigatório", "aviso");
    const { error } = await supabase.from("config").update({ limite_diario: cfg.limite_diario, rodape: cfg.rodape, atualizado_em: new Date().toISOString() }).eq("id", 1);
    error ? toast(msgErro(error), "erro") : toast("Configurações salvas");
  };
  const apagar = async (t: string, col: string, v: string) => { await supabase.from(t).delete().eq(col, v); carregar(); };

  if (!cfg) return <Carregando />;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Configurações</h1>
      <Cartao titulo="Envios">
        <div className="grid gap-3 sm:grid-cols-3">
          <label><span className="label">Limite diário de mensagens</span>
            <input type="number" min={1} className="input" value={cfg.limite_diario} onChange={(e) => setCfg({ ...cfg, limite_diario: Number(e.target.value) })} /></label>
          <label className="sm:col-span-2"><span className="label">Frase de saída (vai no fim de toda mensagem)</span>
            <input className="input" value={cfg.rodape} onChange={(e) => setCfg({ ...cfg, rodape: e.target.value })} /></label>
        </div>
        <Botao className="mt-3" onClick={salvar}>Salvar</Botao>
      </Cartao>
      <Cartao titulo="Mapeamentos salvos por origem de arquivo">
        {!maps.length ? <p className="text-sm text-slate-500">Os mapeamentos são salvos automaticamente a cada importação.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {maps.map((m) => (
              <li key={m.chave} className="flex items-center justify-between py-2">
                <span><b>{m.nome || m.chave}</b> <span className="text-xs text-slate-500">· {m.tipo} · {m.mapa?.cabecalhos?.length} colunas · {fmtData(m.atualizado_em)}</span></span>
                <button className="text-slate-400 hover:text-rose-600" onClick={() => apagar("mapeamentos", "chave", m.chave)}><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
      <Cartao titulo="Filtros salvos">
        {!filtros.length ? <p className="text-sm text-slate-500">Salve filtros na etapa Lista de um evento.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {filtros.map((f) => (
              <li key={f.id} className="flex items-center justify-between py-2">
                <span><b>{f.nome}</b> <span className="text-xs text-slate-500">· {f.regras.length} condição(ões)</span></span>
                <button className="text-slate-400 hover:text-rose-600" onClick={() => apagar("filtros", "id", f.id)}><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
      <Cartao titulo="API oficial do WhatsApp (futuro)">
        <p className="text-sm text-slate-600">Hoje os envios usam links wa.me (gratuito, sem automação). O banco já está preparado para a WhatsApp Cloud API: a tabela <code>envios</code> guarda canal, id externo e status de entrega, e a tabela <code>webhook_eventos</code> recebe os eventos de entregue, lido e resposta. Veja <code>supabase/functions/whatsapp-webhook</code> no código.</p>
      </Cartao>
    </div>
  );
}

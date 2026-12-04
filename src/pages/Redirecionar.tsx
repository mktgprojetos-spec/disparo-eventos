import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";

/** Página pública do link curto /r/:codigo — registra o clique e redireciona para a inscrição. */
export default function Redirecionar() {
  const { codigo } = useParams();
  const [erro, setErro] = useState(false);
  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc("registrar_clique", { p_codigo: codigo, p_ua: navigator.userAgent });
      if (error || !data) { setErro(true); return; }
      window.location.replace(data as string);
    })();
  }, [codigo]);
  return (
    <div className="flex min-h-screen items-center justify-center p-6 text-center text-sm text-slate-500">
      {erro ? "Link inválido ou expirado." : "Abrindo a inscrição…"}
    </div>
  );
}

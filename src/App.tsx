import { useEffect, useState, lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Carregando, ToastProvider } from "@/components/ui";
import Layout from "@/components/Layout";
import Login from "@/pages/Login";
import Redirecionar from "@/pages/Redirecionar";
import Eventos from "@/pages/Eventos";

const BASE_URL = import.meta.env.BASE_URL;

const EventoPainel = lazy(() => import("@/pages/EventoPainel"));
const Contatos = lazy(() => import("@/pages/Contatos"));
const Importar = lazy(() => import("@/pages/Importar"));
const Revisao = lazy(() => import("@/pages/Revisao"));
const Importacoes = lazy(() => import("@/pages/Importacoes"));
const Config = lazy(() => import("@/pages/Config"));
const Origens = lazy(() => import("@/pages/Origens"));
const Calendario = lazy(() => import("@/pages/Calendario"));
const Painel = lazy(() => import("@/pages/Painel"));

function Protegido({ sessao, children }: { sessao: Session | null | undefined; children: JSX.Element }) {
  if (sessao === undefined) return <Carregando />;
  if (!sessao) return <RedirecionarBase caminho="login" />;
  return children;
}

function RedirecionarBase({ caminho }: { caminho: string }) {
  useEffect(() => { window.location.replace(`${BASE_URL}${caminho}`); }, [caminho]);
  return <Carregando />;
}

export default function App() {
  const [sessao, setSessao] = useState<Session | null | undefined>(undefined);
  const [semServidor, setSemServidor] = useState(false);
  useEffect(() => {
    // se o Supabase não responder em 12 s, avisa em vez de ficar em "Carregando…"
    const t = setTimeout(() => setSemServidor(true), 12000);
    supabase.auth.getSession().then(({ data }) => { clearTimeout(t); setSemServidor(false); setSessao(data.session); })
      .catch(() => { clearTimeout(t); setSemServidor(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessao(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (semServidor && sessao === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-sm rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-sm text-amber-900">
          <div className="mb-2 text-base font-semibold">Servidor indisponível</div>
          O banco de dados (Supabase) não respondeu. Isso costuma ser instabilidade temporária do serviço — tente de novo em alguns minutos.
          <button className="mt-4 w-full rounded-lg bg-brand-600 px-3 py-2 font-medium text-white" onClick={() => window.location.reload()}>Tentar novamente</button>
        </div>
      </div>
    );
  }

  return (
    <ToastProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Suspense fallback={<Carregando />}>
          <Routes>
            <Route path="/r/:codigo" element={<Redirecionar />} />
            <Route path="/login" element={sessao ? <RedirecionarBase caminho="" /> : <Login />} />
            <Route element={<Protegido sessao={sessao}><Layout /></Protegido>}>
              <Route index element={<Eventos />} />
              <Route path="/eventos/:id" element={<EventoPainel />} />
              <Route path="/contatos" element={<Contatos />} />
              <Route path="/importar" element={<Importar />} />
              <Route path="/revisao" element={<Revisao />} />
              <Route path="/importacoes" element={<Importacoes />} />
              <Route path="/config" element={<Config />} />
              <Route path="/origens" element={<Origens />} />
              <Route path="/painel" element={<Painel />} />
              <Route path="/calendario" element={<Calendario />} />
            </Route>
            <Route path="*" element={<RedirecionarBase caminho="" />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ToastProvider>
  );
}

import { NavLink, Outlet } from "react-router-dom";
import { CalendarDays, CalendarRange, Users, Upload, AlertTriangle, History, Settings, LogOut, Send, Repeat, LayoutDashboard } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

const BASE_URL = import.meta.env.BASE_URL;

const ITENS = [
  { to: "/painel", rotulo: "Painel geral", curto: "Painel", icone: LayoutDashboard },
  { to: "/", rotulo: "Eventos", icone: CalendarDays, end: true },
  { to: "/calendario", rotulo: "Calendário", icone: CalendarRange },
  { to: "/contatos", rotulo: "Contatos", icone: Users },
  { to: "/origens", rotulo: "Origens e recorrência", curto: "Origens", icone: Repeat },
  { to: "/importar", rotulo: "Importar", icone: Upload },
  { to: "/revisao", rotulo: "Revisão", icone: AlertTriangle },
  { to: "/importacoes", rotulo: "Importações", curto: "Log", icone: History },
  { to: "/config", rotulo: "Configurações", curto: "Ajustes", icone: Settings },
];

export default function Layout() {
  const sair = async () => { await supabase.auth.signOut(); window.location.assign(`${BASE_URL}login`); };
  const link = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100"}`;
  return (
    <div className="min-h-screen md:flex">
      <aside className="no-print hidden w-56 shrink-0 flex-col border-r border-slate-200 bg-white p-3 md:flex">
        <div className="mb-6 flex items-center gap-2 px-2 pt-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white"><Send className="h-4 w-4" /></div>
          <span className="font-semibold">Disparo Eventos</span>
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {ITENS.map(({ to, rotulo, icone: I, end }) => (
            <NavLink key={to} to={to} end={end} className={link}><I className="h-4 w-4" />{rotulo}</NavLink>
          ))}
        </nav>
        <button onClick={sair} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-slate-100"><LogOut className="h-4 w-4" />Sair</button>
      </aside>
      <main className="min-w-0 flex-1 pb-20 md:pb-0">
        <div className="mx-auto max-w-7xl p-4 md:p-6"><Outlet /></div>
      </main>
      {/* navegação inferior no celular */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 flex overflow-x-auto border-t border-slate-200 bg-white md:hidden">
        {ITENS.map(({ to, rotulo, curto, icone: I, end }: any) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex min-w-[64px] flex-1 flex-col items-center gap-0.5 py-2 text-[10px] ${isActive ? "text-brand-700" : "text-slate-500"}`}>
            <I className="h-5 w-5" />{curto ?? rotulo}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

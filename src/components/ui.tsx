import { createContext, useCallback, useContext, useState, type ReactNode, type ButtonHTMLAttributes } from "react";
import { X, Loader2 } from "lucide-react";
import type { Status } from "@/lib/types";
import { STATUS_COR, rotuloStatus } from "@/lib/status";

type Variante = "primario" | "secundario" | "fantasma" | "perigo" | "sucesso" | "whatsapp";
const VAR: Record<Variante, string> = {
  primario: "bg-brand-600 text-white hover:bg-brand-700 shadow-sm",
  secundario: "bg-white text-slate-700 border border-slate-300 hover:bg-slate-50",
  fantasma: "text-slate-600 hover:bg-slate-100",
  perigo: "bg-rose-600 text-white hover:bg-rose-700",
  sucesso: "bg-emerald-600 text-white hover:bg-emerald-700",
  whatsapp: "bg-[#25D366] text-white hover:bg-[#1ebe5b] shadow-sm",
};

export function Botao({ variante = "primario", tamanho = "md", carregando, className = "", children, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; tamanho?: "sm" | "md" | "lg"; carregando?: boolean }) {
  const t = tamanho === "sm" ? "px-2.5 py-1.5 text-xs" : tamanho === "lg" ? "px-5 py-3 text-base" : "px-3.5 py-2 text-sm";
  return (
    <button {...p} disabled={p.disabled || carregando}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${VAR[variante]} ${t} ${className}`}>
      {carregando && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Cartao({ children, className = "", titulo, acoes }: { children: ReactNode; className?: string; titulo?: ReactNode; acoes?: ReactNode }) {
  return (
    <div className={`rounded-xl border border-slate-200 bg-white shadow-sm ${className}`}>
      {(titulo || acoes) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-800">{titulo}</h3>
          <div className="flex flex-wrap items-center gap-2">{acoes}</div>
        </div>
      )}
      <div className="p-4">{children}</div>
    </div>
  );
}

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COR[status]}`}>{rotuloStatus(status)}</span>;
}

export function Selo({ children, cor = "bg-slate-100 text-slate-600" }: { children: ReactNode; cor?: string }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${cor}`}>{children}</span>;
}

export function Numero({ rotulo, valor, sub, destaque }: { rotulo: string; valor: ReactNode; sub?: ReactNode; destaque?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${destaque ? "border-brand-200 bg-brand-50" : "border-slate-200 bg-white"}`}>
      <div className="text-xs font-medium text-slate-500">{rotulo}</div>
      <div className={`mt-1 text-2xl font-semibold ${destaque ? "text-brand-700" : "text-slate-800"}`}>{valor}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function Modal({ aberto, onFechar, titulo, children, largura = "max-w-lg", rodape }:
  { aberto: boolean; onFechar: () => void; titulo: ReactNode; children: ReactNode; largura?: string; rodape?: ReactNode }) {
  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4" onMouseDown={onFechar}>
      <div className={`max-h-[92vh] w-full overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-2xl ${largura} flex flex-col`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 className="font-semibold">{titulo}</h2>
          <button onClick={onFechar} className="rounded p-1 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {rodape && <div className="flex justify-end gap-2 border-t bg-slate-50 px-5 py-3">{rodape}</div>}
      </div>
    </div>
  );
}

export function Vazio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
      <div className="font-medium text-slate-700">{titulo}</div>
      {children && <div className="mt-2 text-sm text-slate-500">{children}</div>}
    </div>
  );
}

export function Carregando({ texto = "Carregando…" }: { texto?: string }) {
  return <div className="flex items-center gap-2 p-8 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />{texto}</div>;
}

export function Campo({ rotulo, children, dica }: { rotulo: string; children: ReactNode; dica?: string }) {
  return (
    <label className="block">
      <span className="label">{rotulo}</span>
      {children}
      {dica && <span className="mt-1 block text-xs text-slate-400">{dica}</span>}
    </label>
  );
}

export function Barra({ valor, total, cor = "bg-brand-600" }: { valor: number; total: number; cor?: string }) {
  const p = total ? Math.min(100, (valor / total) * 100) : 0;
  return <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"><div className={`h-full ${cor} transition-all`} style={{ width: `${p}%` }} /></div>;
}

// ---- Toasts --------------------------------------------------------------
type Toast = { id: number; texto: string; tipo: "ok" | "erro" | "aviso" };
const Ctx = createContext<(texto: string, tipo?: Toast["tipo"]) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [ts, setTs] = useState<Toast[]>([]);
  const add = useCallback((texto: string, tipo: Toast["tipo"] = "ok") => {
    const id = Date.now() + Math.random();
    setTs((t) => [...t, { id, texto, tipo }]);
    setTimeout(() => setTs((t) => t.filter((x) => x.id !== id)), tipo === "erro" ? 7000 : 3500);
  }, []);
  return (
    <Ctx.Provider value={add}>
      {children}
      <div className="no-print fixed bottom-4 right-4 z-[60] flex w-[min(92vw,360px)] flex-col gap-2">
        {ts.map((t) => (
          <div key={t.id} className={`rounded-lg px-4 py-3 text-sm shadow-lg ${t.tipo === "erro" ? "bg-rose-600 text-white" : t.tipo === "aviso" ? "bg-amber-500 text-white" : "bg-slate-900 text-white"}`}>{t.texto}</div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function msgErro(e: unknown) {
  if (e && typeof e === "object" && "message" in e) return String((e as any).message);
  return String(e);
}

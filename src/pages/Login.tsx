import { useState } from "react";
import { Send } from "lucide-react";
import { supabase, supabaseConfigurado } from "@/integrations/supabase/client";
import { Botao } from "@/components/ui";

export default function Login() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [modo, setModo] = useState<"entrar" | "recuperar">("entrar");
  const [msg, setMsg] = useState("");

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(""); setMsg(""); setCarregando(true);
    if (modo === "entrar") {
      const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
      if (error) setErro(error.message === "Invalid login credentials" ? "E-mail ou senha incorretos." : error.message);
    } else {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + import.meta.env.BASE_URL });
      if (error) setErro(error.message); else setMsg("Enviamos um link de redefinição para o seu e-mail.");
    }
    setCarregando(false);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-brand-50 to-slate-50 p-4">
      <form onSubmit={enviar} className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white"><Send className="h-4 w-4" /></div>
          <div>
            <div className="font-semibold">Disparo Eventos</div>
            <div className="text-xs text-slate-500">Convites, cadência e presença</div>
          </div>
        </div>
        {!supabaseConfigurado && (
          <div className="mb-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
            Configure a URL e a chave do Supabase em <code>src/integrations/supabase/client.ts</code>.
          </div>
        )}
        <label className="label">E-mail</label>
        <input className="input mb-3" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        {modo === "entrar" && (<>
          <label className="label">Senha</label>
          <input className="input mb-4" type="password" required value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" />
        </>)}
        {erro && <div className="mb-3 text-sm text-rose-600">{erro}</div>}
        {msg && <div className="mb-3 text-sm text-emerald-700">{msg}</div>}
        <Botao className="w-full" carregando={carregando}>{modo === "entrar" ? "Entrar" : "Enviar link"}</Botao>
        <button type="button" className="mt-3 w-full text-xs text-slate-500 hover:text-brand-700" onClick={() => setModo(modo === "entrar" ? "recuperar" : "entrar")}>
          {modo === "entrar" ? "Esqueci minha senha" : "Voltar para o login"}
        </button>
      </form>
    </div>
  );
}

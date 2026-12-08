import { createClient } from "@supabase/supabase-js";

// Preencha com os dados do SEU projeto Supabase (Project Settings → API).
// A chave "anon/publishable" é pública por natureza: a proteção dos dados é feita
// pelas regras RLS do schema.sql (só usuário logado acessa).
// Se você conectar o Supabase pelo botão do Lovable, ele pode reescrever este arquivo — tudo bem,
// desde que continue exportando `supabase`.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storage: localStorage },
});

export const supabaseConfigurado = Boolean(SUPABASE_URL && SUPABASE_KEY);

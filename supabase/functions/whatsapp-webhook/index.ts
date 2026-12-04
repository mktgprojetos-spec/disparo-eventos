// Supabase Edge Function — webhook da WhatsApp Cloud API (OPCIONAL, para o futuro).
// Não é necessária para o MVP com wa.me. Quando tiver a API oficial:
//   supabase functions deploy whatsapp-webhook --no-verify-jwt
//   supabase secrets set WHATSAPP_VERIFY_TOKEN=um-token-seu
// e cadastre a URL https://<projeto>.supabase.co/functions/v1/whatsapp-webhook no app da Meta.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(async (req) => {
  const url = new URL(req.url);
  // verificação inicial da Meta
  if (req.method === "GET") {
    const ok = url.searchParams.get("hub.verify_token") === Deno.env.get("WHATSAPP_VERIFY_TOKEN");
    return new Response(ok ? url.searchParams.get("hub.challenge") : "forbidden", { status: ok ? 200 : 403 });
  }
  const body = await req.json().catch(() => ({}));
  for (const entry of body.entry ?? []) {
    for (const ch of entry.changes ?? []) {
      const v = ch.value ?? {};
      for (const s of v.statuses ?? []) {
        await sb.from("webhook_eventos").insert({ tipo: s.status, externo_id: s.id, telefone: s.recipient_id, payload: s });
        await sb.from("envios").update({ status_entrega: s.status }).eq("externo_id", s.id);
      }
      for (const m of v.messages ?? []) {
        await sb.from("webhook_eventos").insert({ tipo: "message", externo_id: m.id, telefone: m.from, payload: m });
        const texto = String(m.text?.body ?? "").trim().toUpperCase();
        const { data: c } = await sb.from("contatos").select("id").eq("telefone", m.from).maybeSingle();
        if (!c) continue;
        if (texto === "SAIR") await sb.from("contatos").update({ opt_out: true }).eq("id", c.id);
        else await sb.from("participacoes").update({ status: "Respondeu", origem_alteracao: "webhook" })
          .eq("contato_id", c.id).in("status", ["Pendente", "Enviada", "Clicou"]);
      }
    }
  }
  return new Response("ok");
});

# Disparo Eventos

App web para um único administrador gerenciar convites de eventos: base de contatos reaproveitável, importação inteligente, cadência de 3 mensagens via WhatsApp (wa.me), status, presença, pesquisa pós-evento e relatórios.

100% gratuito: React + Vite + Tailwind, Supabase (plano free) e links wa.me oficiais. Não usa nenhuma API paga nem automação não oficial do WhatsApp.

---

## Como colocar no ar (Supabase + Lovable, contas gratuitas)

### 1. Supabase (banco e login): cerca de 10 min

1. Crie um projeto em https://supabase.com (plano Free).
2. Abra **SQL Editor → New query**, cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. (Opcional, para testar) Rode também `supabase/seed.sql`. Ele cria 1 evento com 30 contatos fictícios, incluindo telefones em formatos variados, um contato sem telefone, um duplicado e um opt-out.
4. Em **Authentication → Users → Add user**, crie o seu usuário com e-mail e senha e marque *Auto confirm*.
5. Em **Authentication → Sign In / Providers**, desligue **Allow new users to sign up**. Assim só você entra.
6. Em **Project Settings → API**, copie a **Project URL** e a chave **anon / publishable**.

### 2. Lovable (código e publicação)

O Lovable não importa código pronto diretamente. O caminho é criar um projeto em branco, ligá-lo ao GitHub e substituir o código do repositório.

1. No Lovable, crie um projeto novo com um prompt curto, por exemplo: *"Projeto em branco, vou enviar o código pelo GitHub."*
2. **Não ative o Lovable Cloud.** Para usar o seu Supabase, vá em **More → Cloud → "Already have a Supabase project?"** e conecte o projeto do passo 1. Se preferir, deixe para preencher as chaves no passo 5.
3. Conecte o GitHub: ícone do GitHub → **Connect** → autorize. O Lovable cria um repositório.
4. Envie este código para o repositório, na branch `main`:
   - **Sem programar:** no GitHub, abra o repositório e use **Add file → Upload files**. Arraste todo o conteúdo desta pasta, exceto `node_modules` e `dist`, e faça o commit na `main`. Se o GitHub perguntar, substitua os arquivos existentes.
   - **Com git:** `git clone <repo>`, apague os arquivos antigos, copie estes, depois `git add -A && git commit -m "Disparo Eventos" && git push`.
   - O Lovable sincroniza sozinho em alguns segundos.
5. Abra `src/integrations/supabase/client.ts`, no GitHub ou no editor de código do Lovable, e troque `https://SEU-PROJETO.supabase.co` e `SUA-CHAVE-ANON` pelos valores do passo 1.6. Se o Lovable tiver reescrito esse arquivo ao conectar o Supabase, está tudo certo: basta ele continuar exportando `supabase`.
6. Clique em **Publish**. Use o endereço publicado (ex.: `https://disparo-eventos.lovable.app`), porque é ele que aparece nos links curtos `/r/código`.
7. No Supabase, em **Authentication → URL Configuration**, coloque esse endereço como **Site URL**. Isso faz o "esqueci minha senha" funcionar.

> Dica para economizar créditos do plano gratuito do Lovable: o código já vem completo. Use o chat do Lovable só para ajustes pequenos e pontuais.

### Rodar localmente (opcional)

```bash
npm install
npm run dev   # http://localhost:8080
```

---

## Fluxo de uso

**Início → Evento → trilha da cadência.** Cada etapa da trilha mostra os próprios números e abre o painel de ação:

| Etapa | O que faz |
|---|---|
| 1. Lista | Monta a lista pela base geral com filtros salvos (igual, contém, lista, vazio/preenchido), mostra a prévia da contagem e permite adicionar contatos manualmente. Contatos em opt-out ficam de fora sempre. |
| 2–4. Convite, Lembrete 1, Lembrete 2 | Modelo com {nome} {evento} {data} {local} {link}, 2–3 variações alternadas e data planejada. A fila tem **Enviar no WhatsApp** (abre wa.me, registra data/hora e marca Enviada) e **Próximo contato**. Atalhos: Enter envia, → pula. O limite diário traz aviso. Os lembretes não vão para quem já se inscreveu, foi aprovado, cancelou ou pediu opt-out. |
| 5. Inscrições | Indicadores, tabela com status por clique ou em lote (com observação), histórico e "Importar aprovados do formulário". |
| 6. Presença | PDF da portaria (aprovados em ordem alfabética, caixa de check, assinatura e linhas em branco), lançamento pós-evento, marcação em lote, cadastro rápido de não listado e contadores. |
| 7. Pesquisa | Fila pós-evento só para presentes, com o link do Forms. Depois: importar respostas, NPS, nota média, distribuição das notas, prioridades, comentários e interessados (a contatar / conversa agendada / descartado). |
| 8. Resultados | Cards, taxas, funil, envios por etapa, inscrições por dia, comparação entre eventos e filtros, além do relatório em PDF e Excel. |

**Importar** (menu): arquivos .xlsx/.csv, no modelo ou não. O app detecta a aba e a linha de cabeçalho, mapeia as colunas por sinônimos, detecta o tipo do arquivo, mostra uma prévia editável e só grava quando você confirma. O mapeamento fica salvo por origem do arquivo, e a última importação pode ser desfeita em **Importações**.

**Link curto:** `/r/código` registra o clique e redireciona para o link de inscrição. O primeiro clique muda o status para "Clicou".

## Regras de dados

- Telefone é salvo como `55 + DDD + número`. Contatos sem telefone ou com telefone inválido vão para **Revisão** e não entram nas filas.
- A atualização reconhece o contato por e-mail, depois telefone, depois nome + empresa. Em caso de dúvida, a prévia pede que você escolha. Nada é apagado, e um campo vazio nunca sobrescreve um campo preenchido.
- A importação nunca rebaixa status (ex.: Aprovado não volta para Inscrito).
- Opt-out bloqueia o contato em todos os eventos e só é revertido com confirmação explícita.
- Possíveis duplicados ficam fora da fila até serem resolvidos (mesclar ou separar) em Revisão.

## Estrutura

```
supabase/schema.sql      tabelas, gatilhos (histórico de status), RLS, função pública do link curto
supabase/seed.sql        dados de teste
supabase/functions/      webhook da API oficial do WhatsApp (para o futuro, opcional)
src/lib/                 regras: importação, normalização, status, métricas, exportações
src/pages/               telas
src/pages/evento/        etapas da cadência
```

## Futuro: API oficial do WhatsApp

As tabelas `envios` (canal, id externo, status de entrega) e `webhook_eventos` já existem. A função `supabase/functions/whatsapp-webhook` mostra como registrar entregue, lido e respostas, e trata "SAIR" como opt-out automático.

## Atualização: origens, recorrência e calendário

Em um projeto Supabase que já existe, rode `supabase/migration_002_origens_calendario.sql` no SQL Editor (uma vez só; repetir não causa problema).

- **Origem em cada importação:** todo contato da lista recebe a origem, normalmente o evento. Quem já está na base não é duplicado: ganha mais uma origem. A coluna "Origem" do arquivo também é lida, com vários eventos separados por `/`.
- **Origens e recorrência** (menu): contatos novos × recorrentes por evento, quantos eventos cada contato frequentou e a lista de recorrentes para exportar.
- **Calendário** (menu): seus eventos, grandes eventos de SP e feriados nacionais/SP. O formulário de evento avisa quando a data conflita com algum deles.

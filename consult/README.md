# Consult · UniFECAF — Setor Regulatório

Plataforma de consulta interna (cursos, pós, polos, normas e documentos).

| Parte | Onde fica | Como publica |
|---|---|---|
| Site | `index.html` (arquivo único: HTML + CSS + JS, sem build) | Upload manual no Cloudflare Workers, projeto `consult-regulatorio` |
| Banco | Supabase `ozqlgsolivftewmwksva` (sa-east-1) | Migrations em `supabase/migrations/` |
| Sincronização | `supabase/functions/sync-sheet/index.ts` | Deploy da Edge Function (verify_jwt = true) |

Cron (UTC; Brasil = UTC−3): `sync-sheet` 09:00 e 22:00 · `sync-polos-atividade` 09:15 e 22:15.

## Ordem de publicação (versão de 01/12/2026)

1. Migration `20261201120000_cursos_vagas_atuais.sql` (cria `cursos.vagas_atuais`).
2. Edge Function `sync-sheet` (lê "FORMATO DE OFERTA", "Em processo de extinção" e "NÚMERO DE VAGAS ATUAIS").
   **Nunca antes do passo 1**: a função apaga e reinsere os cursos; se a coluna não existir, a tabela fica vazia.
3. Rodar a sincronização ("Atualizar base" na aba Graduação) e conferir o `sync_log`.
4. Subir o `index.html` no Cloudflare.
5. (Segurança, independente) Migration `20261201120100_polos_restringe_colunas_anon.sql`.
6. Edge Function `sync-polos-atividade` (só CORS). A `sync-sheet` do passo 2 já inclui o CORS.
   Sem CORS o navegador bloqueia a resposta do botão "Atualizar base"; o site contorna isso
   lendo o resultado no `sync_log`, mas a correção certa é nas funções.

O site novo funciona mesmo antes dos passos 1–3: a coluna "Vagas atuais" só aparece com "—" até a primeira sincronização.

## Regras que não podem ser quebradas

- Toda tabela nova: habilitar RLS **e** revogar insert/update/delete de anon/authenticated.
- `polos_em_atividade`: nunca `select=*` no front (`link_pasta_drive` é sigiloso).
- Física e Matemática (704777, 704778) ficam ocultos de propósito.
- Não versionar segredos (service role, chaves de cron).

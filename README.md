# Assina — Gestão de Assinaturas Anuais Compartilhadas (Estilo Kotas)

Sistema web responsivo para administrar assinaturas anuais compartilhadas entre amigos, substituir planilhas e receber **somente anuidade via PIX direto (taxa R$ 0)** — hospedado no **GitHub Pages** com **Supabase** gratuito.

> **Segurança e privacidade:** o Assina **não armazena senhas de streaming** no código nem no banco de dados. Ele gerencia exclusivamente serviços, participantes, solicitações, ciclos anuais e pagamentos PIX.

## Recursos principais

- **Catálogo para amigos:** mostra os serviços disponíveis, valor da anuidade via PIX e equivalente mensal, sem bloqueio por limite de pessoas, com solicitação em 1 clique.
- **Cálculo automático de anuidade:** cadastra o custo anual (ou mensal × 12) e calcula automaticamente a anuidade por participante (editável por serviço).
- **Regras reais da planilha:** ciclo anual individual por serviço (ex.: HBO Max Ago–Jul), cobrança proporcional (1 a 12 meses), isenção R$ 0 (dono/cortesia) e cobrança anual consolidada por amigo.
- **PIX Direto (taxa zero):** gera **QR Code real + PIX Copia e Cola** (padrão EMVCo / Banco Central BR Code) com a sua chave PIX e valor exato da anuidade, envio opcional de comprovante e baixa em 1 clique pelo admin.
- **Exportação CSV:** baixe um snapshot financeiro em CSV para abrir no Excel ou Google Sheets quando quiser.

## Tabela inicial (valores anuais Brasil 2026)

| Serviço | Plano | Anuidade Contratada | Anuidade / Pessoa | Equiv. Mensal |
|---|---|---:|---:|---:|
| Netflix | Premium 4K | R$ 862,80 | R$ 258,84 | R$ 21,57 |
| Amazon Prime | Anual (Vídeo + Frete) | R$ 166,80 | R$ 66,72 | R$ 5,56 |
| Disney+ | Premium (4K + ESPN) | R$ 588,00 | R$ 176,40 | R$ 14,70 |
| HBO Max | Platinum 4K (Ago–Jul) | R$ 538,80 | R$ 161,64 | R$ 13,47 |
| Apple TV+ | Anual (Família) | R$ 279,00 | R$ 66,96 | R$ 5,58 |
| Spotify | Família | R$ 490,80 | R$ 98,16 | R$ 8,18 |
| YouTube Premium | Família (+ YT Music) | R$ 646,80 | R$ 129,36 | R$ 10,78 |
| Premiere | Anual (Futebol) | R$ 358,80 | R$ 143,52 | R$ 11,96 |
| PlayStation Plus | Extra Anual (PSN) | R$ 592,90 | R$ 355,74 | R$ 29,65 |

## Publicação gratuita (GitHub Pages + Supabase)

### 1. Configurar o Supabase (grátis)
1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. Abra **SQL Editor → New query**, cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. Em **Authentication → Providers → Email**, para facilitar o cadastro dos amigos, você pode desativar **Confirm email** (opcional).
4. Em **Project Settings → API**, copie:
   - **Project URL** (`VITE_SUPABASE_URL`)
   - **anon / public key** (`VITE_SUPABASE_ANON_KEY`)

### 2. Configurar as variáveis no GitHub Pages
1. No repositório do GitHub, abra **Settings → Secrets and variables → Actions → Variables**.
2. Crie duas variáveis:
   - `VITE_SUPABASE_URL` = URL do seu projeto Supabase
   - `VITE_SUPABASE_ANON_KEY` = chave `anon` pública do Supabase
3. Em **Settings → Pages**, confirme **Source: GitHub Actions**.
4. Faça push na branch `main` (ou rode o workflow **Deploy to GitHub Pages**).

### 3. Primeiro acesso
- **O primeiro usuário a se cadastrar vira Administrador automaticamente.**
- Entre no menu **Pagamentos PIX**, cadastre sua chave PIX (CPF, e-mail, telefone ou aleatória), nome e cidade, e clique em **Salvar**.
- Compartilhe o link `https://deivid-afonso.github.io/kotas/` com seus amigos!

## Rodando localmente

```bash
npm install
cp .env.example .env   # opcional: sem .env o app roda em modo demonstração local
npm run dev
```

Comandos úteis:

```bash
npm run check   # TypeScript + ESLint + Vitest
npm run build   # Build de produção
```

## Licença

MIT

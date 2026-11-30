# Colocar no ar com a Cloudflare (site + painel com login)

Tempo estimado: 1 hora, fora a espera do DNS. Você precisa de uma conta gratuita na Cloudflare e do domínio já registrado.

## 1. Chave do GitHub para o servidor
Crie uma chave **fine-grained** em github.com/settings/personal-access-tokens/new:
- Repository access: só este repositório.
- Permissions: **Contents: Read and write** (nada além disso).
- Validade: a maior que fizer sentido (o GitHub limita a 1 ano). Anote a data de renovação.

Ela vai só para a Cloudflare, nunca para o código nem para o dono da loja.

## 2. Projeto no Cloudflare Pages
Workers & Pages → Create → Pages → Connect to Git → escolha o repositório (pode ser **privado**).
- Framework: nenhum. Build command: vazio.
- **Build output directory: `norteware`**. Root directory: raiz do repositório.
- A pasta `functions/` na raiz é detectada sozinha.

Em Settings → Variables and Secrets (Production):

| Nome | Valor | Tipo |
|---|---|---|
| `GITHUB_TOKEN` | a chave do passo 1 | Secret |
| `GITHUB_REPO` | `dono/repositorio` | Texto |
| `GITHUB_BRANCH` | `main` | Texto |
| `ACCESS_TEAM_DOMAIN` | ex.: `suaequipe.cloudflareaccess.com` (passo 3) | Texto |
| `ACCESS_AUD` | a "AUD tag" do aplicativo (passo 3) | Texto |
| `ALLOWED_EMAILS` | e-mails do dono, separados por vírgula (camada extra, opcional) | Texto |

Depois de salvar as variáveis, faça um novo deploy.

## 3. Login (Cloudflare Access)
Zero Trust → Access → Applications → Add → Self-hosted.
- Destinos (os dois, no domínio do site):
  - `seudominio.com.br/gestao-k7q2x*`  (a tela do painel)
  - `seudominio.com.br/api/admin*`     (o porteiro)
- Se o projeto também responde em `*.pages.dev`, adicione os mesmos caminhos nesse endereço.
- Policy: **Allow** → Emails → o e-mail do dono. Método de login: **One-time PIN**.
- Copie a **Application Audience (AUD) Tag** para `ACCESS_AUD` e use o domínio da equipe (Zero Trust → Settings) em `ACCESS_TEAM_DOMAIN`.

O servidor **confere o login de novo** a cada chamada (assinatura, emissor, público e validade). Se alguma variável faltar, ele recusa tudo.

## 4. Domínio
No projeto Pages → Custom domains → adicione o domínio e siga as instruções da tela (a Cloudflare indica os registros de DNS).

## 5. Testar
1. Abra `https://seudominio.com.br/gestao-k7q2x/` em aba anônima: deve pedir o e-mail e enviar um código.
2. Entre, mude um preço e salve. Em cerca de 1 minuto o site mostra a mudança.
3. Abra `https://seudominio.com.br/api/admin/catalog` em outra aba anônima: não pode devolver dados.

## 6. Depois da migração
- Despublique o GitHub Pages e desligue o workflow `pages.yml`, para não sobrar uma cópia antiga do site.
- Deixe o repositório privado.
- Ative verificação em duas etapas na conta do GitHub e no e-mail do dono: o acesso ao painel é tão seguro quanto o e-mail dele.

## Mudar o endereço do painel
Renomeie a pasta `norteware/gestao-k7q2x/` e troque o caminho no aplicativo do Access. Evite nomes previsíveis (`admin`, `painel`, `login`).

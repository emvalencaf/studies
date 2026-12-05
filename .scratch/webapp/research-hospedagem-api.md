# Hospedagem gratuita para a API: alternativas ao Render

Consultado em 2026-12-05. Fontes: páginas oficiais (citadas em cada afirmação) e o próprio repositório. "Medido" significa número registrado no repo; "estimado" ou "suposto" significa que ninguém mediu. Nada foi implantado nem testado nesta pesquisa.

## Recomendação

**Mover só a API (FastAPI) para Vercel Functions (plano Hobby), na região `gru1` (São Paulo). Manter o front na Vercel e o banco no Turso.**

- Grátis sem prazo, sem cartão no cadastro (já confirmado pelo usuário no spike de 2026-10-28) e com a conta que já existe.
- A API passa a rodar na mesma cidade do banco (Turso em sa-east-1) e do usuário. Hoje cada consulta SQL vai de Oregon a São Paulo.
- 2 GB de RAM e 1 vCPU, contra 512 MB e 0,1 CPU no Render Free.
- Principais trocas: o Hobby é só para uso pessoal e não comercial; continua existindo cold start (de duração não medida aqui); estourar a cota pausa a conta; exige pequenas mudanças no `pyproject.toml` e no entrypoint.

Plano B, se a Vercel não servir: Google Cloud Run em `southamerica-east1` (exige cartão).

## O que está implantado hoje

| Peça | Onde | Detalhes (repo) |
|---|---|---|
| Front | Vercel Hobby, Root Directory `web` | Vite, React, PWA; `web/vercel.json` só faz o rewrite de SPA; Vercel Authentication em "All Deployments" |
| API | Render Free, Oregon | Python 3.12 (`.python-version`), FastAPI + uvicorn: `uvicorn studies.api:app_from_env --factory`; extra `api` no `pyproject.toml` |
| Banco | Turso (libSQL), AWS sa-east-1 | conexão remota direta (`src/studies/db.py`) |
| App antigo | Streamlit Community Cloud | ADR 0003 diz que fica no ar até o React cobrir as duas páginas; não conferi se ainda está |
| Cron | GitHub Actions | `.github/workflows/backup.yml`, `0 7 * * *` (04:00 em Brasília), Turso para o Drive. Não depende do Render |
| Scraper e `load` | PC do usuário | fora da hospedagem |

- **Config de deploy:** não há `render.yaml`, Dockerfile nem Procfile versionados. O build e o start do Render estão só no painel; o comando de build real é desconhecido.
- **Variáveis (só nomes):** API: `API_TOKEN`, `CORS_ORIGINS`, `TURSO_URL`, `TURSO_TOKEN` (`STUDIES_DB` só em dev/teste). Front: `VITE_API_URL`. Backup (secrets do GitHub): `TURSO_URL`, `TURSO_TOKEN`, `RCLONE_CONFIG`.
- **Persistência:** a API não grava em disco em produção, não recebe upload e não tem worker nem cron próprio. Tudo que persiste está no Turso.
- **Memória:** pico de ~160 MB medido localmente (`.scratch/webapp/issues/02-api-fastapi.md`). Não medido no Render.
- **Fuso:** `America/Sao_Paulo` está fixo no código (`metrics.local_tz`), e os timestamps são gravados em UTC. O servidor não precisa de variável `TZ`.
- **Decisões anteriores:** ADR 0002 (Streamlit + Turso; Oracle recusou o cadastro) e ADR 0003 (Vercel + Render; descartou Cloud Run por exigir cartão, Fly.io e Railway por cartão ou crédito de teste, Workers por perder o pandas).

## Por que o Render está lento

### Confirmado

1. **Cold start.** O Free desliga após 15 minutos sem tráfego e leva "about one minute" para voltar ([docs/free](https://render.com/docs/free)). **Medido no repo: 32 s, uma única amostra** (issue 01). Também pode reiniciar a qualquer momento (mesma página).
2. **Pouca CPU.** 0,1 CPU e 512 MB ([docs/free](https://render.com/docs/free)).
3. **Região.** O Render só tem Oregon, Ohio, Virginia, Frankfurt e Singapura, e um serviço não muda de região ([docs/regions](https://render.com/docs/regions)). O banco está em São Paulo.
4. **Dashboard acordado: 1,27 s de ponta a ponta** (medido, issue 01).

### Provável, pela leitura do código (não medido)

5. **Muitas idas ao banco por clique.** Contando as chamadas em `api.py` e `attempts.py`:
   - `POST /attempts/{id}/answers`: cerca de 7 idas ao Turso.
   - O front então refaz `GET /attempts/{id}` (cerca de 3) e `GET .../questions/{pos}` (cerca de 3 a 4).
   - As rotas se serializam num lock, então as consultas não se sobrepõem.
   - `attempt_questions` traz o HTML de todas as Questions do Attempt, e é chamada duas vezes em algumas rotas.

   Supondo 150 a 200 ms por ida entre Oregon e São Paulo, isso dá cerca de 1 a 1,4 s para gravar a resposta e 2 a 2,8 s até a tela se atualizar por completo. **É estimativa.** O número de viagens de rede que o `libsql` faz por instrução também não foi verificado.
6. **Preflight CORS.** Front e API são origens diferentes e as chamadas levam `Authorization`, então o navegador faz `OPTIONS` antes (com cache curto), somando idas Brasil a Oregon.
7. **Build.** Se o build do Render instala o projeto com o extra `api`, instala também `streamlit` e `plotly`, que são dependências base. Isso alonga o deploy, não o uso. O comando real não está no repo.

**Conclusão:** trocar de servidor só para eliminar o sono não basta. O ganho no uso normal vem de colocar a API junto do banco. Um host sem cold start, mas nos EUA, manteria os itens 5 e 6.

## Comparação

| Opção | Grátis permanente? | Cartão | Sono / cold start | Recursos | São Paulo | Veredito |
|---|---|---|---|---|---|---|
| **Vercel Functions (Hobby)** | Sim, não comercial | Não | Cold start; sem "scale to one" no Hobby | 2 GB / 1 vCPU; 4 h CPU ativa, 360 GB-h, 1 M invocações/mês | Sim (`gru1`) | **Recomendada** |
| Google Cloud Run | Sim, com cota | **Sim** | Escala a zero | 180 mil vCPU-s, 360 mil GB-s, 2 M req/mês | Sim (Tier 2) | Plano B |
| AWS Lambda | Cota listada de 1 M req e 400 mil GB-s | Não confirmado | Cold start | configurável | Sim (não conferido) | Mais trabalho |
| Azure Container Apps | Cota mensal | **Sim** | Escala a zero | 180 mil vCPU-s, 360 mil GiB-s, 2 M req | Não conferido | Sem vantagem |
| Oracle Always Free (VM) | Sim | **Sim** (maioria) | Sem sono; recolhe VM ociosa | até 2 OCPU / 12 GB (ARM) | Depende da home region | Cadastro já recusado |
| Koyeb Free | Duvidoso | Não confirmado | Dorme após 1 h | 512 MB / 0,1 vCPU | Não | Não |
| Railway Free | US$ 5/mês de uso | Não | Dorme após 5 a 10 min | 0,5 GB / 1 vCPU | Não | Não |
| Fly.io | Não (US$ 1 sem cartão) | Para a cota mensal, sim | n/a | n/a | n/a | Não |
| Hugging Face Docker Space | Não (exige PRO) | n/a | Dorme | 2 vCPU / 16 GB | n/a | Não |
| Northflank Sandbox | Sim | **Sim** | Sem sono | 2 serviços | Não confirmado | Só com cartão |
| Render Free (hoje) | Sim | Não | 15 min / ~1 min | 512 MB / 0,1 CPU | Não | Origem do problema |

## Detalhes por provedor

### Vercel Functions (Hobby)

- **Preço e cota:** gratuito; 4 h de CPU ativa, 360 GB-h de memória provisionada e 1 milhão de invocações por mês, 100 GB de Fast Data Transfer e 10 GB de Fast Origin Transfer ([plans/hobby](https://vercel.com/docs/plans/hobby)). Espera de I/O não conta como CPU ativa; a memória é cobrada só enquanto há requisição em andamento ([usage-and-pricing](https://vercel.com/docs/functions/usage-and-pricing)). Para um usuário, 360 GB-h com 2 GB são 180 h de requisições em andamento por mês (conta minha).
- **Estouro:** o time Hobby pode ser pausado (`503 DEPLOYMENT_PAUSED`) e não volta sozinho; é preciso contatar o suporte ou ir para o Pro ([usage-and-pricing](https://vercel.com/docs/functions/usage-and-pricing#what-happens-when-a-hobby-team-exceeds-its-fluid-compute-allowance)). A cota é da conta toda, então o front divide a mesma conta.
- **Uso comercial:** "You shall only use the Services under a Hobby plan for your personal or non-commercial use" ([terms](https://vercel.com/legal/terms)).
- **Máquina:** Hobby 2 GB / 1 vCPU, duração máxima de 300 s, resposta de até 4,5 MB ([limitations](https://vercel.com/docs/functions/limitations)).
- **Região:** padrão `iad1` (EUA); o Hobby permite **uma** região à escolha ([region](https://vercel.com/docs/functions/configuring-functions/region)). `gru1` é São Paulo ([usage-and-pricing](https://vercel.com/docs/functions/usage-and-pricing#regional-pricing)). Precisa configurar, senão a API fica nos EUA.
- **Python e FastAPI:** 3.12 é o padrão; lê `pyproject.toml` com ou sem `uv.lock`; o pacote Python pode ter até 500 MB descompactado ([python](https://vercel.com/docs/functions/runtimes/python)). O app precisa expor `app` num entrypoint, configurável por `tool.vercel.entrypoint`; o `lifespan` é suportado ([fastapi](https://vercel.com/docs/frameworks/backend/fastapi)).
- **Cold start:** a Vercel cita otimizações e pre-warming em produção ([fluid-compute](https://vercel.com/docs/fluid-compute)), mas o "scale to one" é só Pro e Enterprise ([blog](https://vercel.com/blog/scale-to-one-how-fluid-solves-cold-starts)). Função sem invocação é arquivada em até 2 semanas (produção), e a volta soma pelo menos 1 s ([runtimes](https://vercel.com/docs/functions/runtimes#archiving)). **Não há número oficial do cold start com pandas + libsql; precisa medir.** Expectativa de poucos segundos é suposição.
- **Disco:** somente leitura, com `/tmp` efêmero ([runtimes](https://vercel.com/docs/functions/runtimes#file-system-support)). Sem problema aqui.
- **Deploy:** Git ou CLI ([fastapi](https://vercel.com/docs/frameworks/backend/fastapi)).

### Google Cloud Run

- Cota por mês no faturamento por requisição: 2 M requisições, 180 mil vCPU-s, 360 mil GB-s; saída gratuita de 1 GB só da América do Norte ([free-cloud-features](https://docs.cloud.google.com/free/docs/free-cloud-features)).
- **Exige conta de faturamento com cartão** (mesma página). Acima da cota, cobra.
- `southamerica-east1` é Tier 2 ([locations](https://docs.cloud.google.com/run/docs/locations)). A cota gratuita é abatida a preço Tier 1 ([pricing](https://cloud.google.com/run/pricing), lido só por resumo de busca), então rende menos em São Paulo, e a saída de dados de lá não está na franquia citada.
- Escala a zero, portanto tem cold start. Pede Dockerfile ou buildpack. É um bom ajuste técnico, mas esbarra no "grátis sem risco de cobrança".

### AWS Lambda e Azure Container Apps

- Lambda: a página lista 1 M requisições e 400 mil GB-s por mês ([lambda/pricing](https://aws.amazon.com/lambda/pricing/)). O plano de conta gratuito da AWS **fecha a conta** em 6 meses ou quando acabam os créditos, se não houver upgrade ([aws.amazon.com/free](https://aws.amazon.com/free/)); para ser permanente, é preciso o plano pago, que pode cobrar. FastAPI exigiria um adaptador.
- Container Apps: franquia de 180 mil vCPU-s, 360 mil GiB-s e 2 M requisições ([billing](https://learn.microsoft.com/en-us/azure/container-apps/billing)). A conta pede cartão de crédito no Brasil e, após 30 dias, precisa virar pay-as-you-go ([azure-account](https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account)).

### Oracle Always Free

- Até 2 VMs AMD (1/8 OCPU, 1 GB) ou Ampere A1 com 2 OCPU / 12 GB no total; só na home region; pode faltar capacidade ([Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)).
- **Recolhimento por ociosidade:** em 7 dias, CPU (percentil 95), rede e, no A1, memória abaixo de 20% (mesma página). Um app de um usuário se enquadraria.
- Cadastro pede telefone e cartão para a maioria ([freetier](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm)), e **já foi recusado** (ADR 0002).
- `libsql` 0.1.11, a última versão, não publica wheel Linux aarch64 ([PyPI](https://pypi.org/project/libsql/#files); confere com o `uv.lock`). No A1, teria que compilar do fonte.

### Outros descartados

- **Koyeb:** a documentação ainda descreve instância Free (512 MB, 0,1 vCPU, Frankfurt ou Washington, dorme após 1 h) ([instances](https://www.koyeb.com/docs/reference/instances)), mas a página de preços não lista compute gratuito e anuncia a aquisição pela Mistral ([pricing](https://www.koyeb.com/pricing)). Mesma CPU do Render e fora do Brasil.
- **Railway:** Free com US$ 5 de uso por mês, sem cartão, 0,5 GB, dorme após 5 a 10 min; escolha de região exige plano pago ([free-trial](https://docs.railway.com/pricing/free-trial)). Sem região na América do Sul ([regions](https://docs.railway.com/reference/deployment-regions)).
- **Fly.io:** US$ 1 de crédito sem cartão; os US$ 5 mensais exigem cartão ([pricing](https://docs.fly.io/about/pricing)).
- **Hugging Face:** criar Space Docker ou Gradio exige plano pago ([spaces-overview](https://huggingface.co/docs/hub/spaces-overview)). A ADR 0002 já o tinha descartado.
- **Northflank:** sandbox "always on", mas pede meio de pagamento ([pricing](https://northflank.com/pricing)).
- **Cloudflare Workers:** já descartado na ADR 0003; não reavaliei.

### Banco: manter o Turso

Free com 100 bancos, 5 GB, 500 M linhas lidas e 10 M escritas por mês, sem cartão ([pricing](https://turso.tech/pricing)). A página não fala em expiração ou pausa por inatividade. Trocar de banco não resolve a lentidão e exigiria migrar o histórico. A localização em sa-east-1 vem da medição do repo (`.scratch/deploy/issues/02-libsql-spike.md`).

### Ficar no Render com keep-alive

Não recomendado.

- A [política de uso aceitável](https://render.com/acceptable-use) não menciona ping nem keep-alive. Mas proíbe tentar "bypass, circumvent, or defeat any access or usage restrictions", usar mal o serviço para evitar pagamento e abusar de forma que prejudique outros. Se um ping para evitar o sono se enquadra é interpretação, e o risco é seu.
- Um serviço ligado o mês inteiro (~744 h) cabe nas 750 h, mas esgota a cota para qualquer outro serviço Free ([docs/free](https://render.com/docs/free)).
- Não resolve a região nem os 0,1 CPU.

## Impacto da migração neste repositório (Vercel)

Arquitetura sugerida: um **segundo projeto Vercel** para a API, com Root Directory na raiz do repo. É o caminho menor e reversível, porque o Render pode continuar no ar até a validação.

1. `pyproject.toml`: `fastapi` está no extra `api` e no grupo dev, e `streamlit`/`plotly` são dependências base. A Vercel precisa de `fastapi` nas dependências instaladas, e não há por que empacotar Streamlit (e `pyarrow`) na função. Mover `streamlit` e `plotly` para um extra e `fastapi` para a base. Isso **afeta o Streamlit Community Cloud e o `uv sync --no-dev` do backup**: conferir os dois. Não confirmei se a Vercel instala extras, nem o tamanho do pacote.
2. Entrypoint: criar um módulo com `app = create_app()` e apontar `tool.vercel.entrypoint`. `create_app` lança erro sem `API_TOKEN`, então a variável precisa existir no projeto.
3. `vercel.json` da API (na raiz): `"regions": ["gru1"]`. Não confundir com `web/vercel.json`.
4. Variáveis no novo projeto: `API_TOKEN`, `CORS_ORIGINS`, `TURSO_URL`, `TURSO_TOKEN`.
5. Deployment Protection da API: o domínio de produção precisa ficar acessível ao front (Standard Protection deixa a produção pública; "All Deployments" bloquearia a chamada entre origens) ([deployment-protection](https://vercel.com/docs/deployment-protection)). A API continua protegida pelo token, como hoje.
6. Front: trocar `VITE_API_URL` e refazer o deploy. Ajustar os textos que citam o Render em `web/src/Boot.tsx` e `web/README.md`; o timeout de 120 s pode continuar.
7. `db.py`: sem mudança esperada. O `lifespan` roda o schema e a migração a cada cold start (várias idas ao banco, baratas em `gru1`). A reconexão em `TursoConnection` já cobre stream ocioso.
8. Documentação: nova ADR substituindo a 0003.
9. Backup no GitHub Actions: nada muda, salvo o efeito do item 1.

**Passo seguinte opcional:** juntar front e API no mesmo domínio (`/api`) com [Vercel Services](https://vercel.com/docs/services), em Beta em todos os planos. Elimina o CORS e o preflight e coloca a API atrás da Vercel Authentication. Exige reorganizar o `vercel.json`, o Root Directory e as rotas, e excluir `/api` do `navigateFallback` do service worker.

**Independente do host:** reduzir as idas ao banco no fluxo de responder (reaproveitar o resultado de `attempt_questions`, não trazer o HTML para calcular o placar, devolver na resposta o que o front vai buscar de novo).

### Como validar antes de desligar o Render

Medir no mesmo aparelho e rede, no Render e na Vercel, várias amostras de cada: primeiro `/health` após 30 min parado (e após uma noite); `POST answers` mais os dois `GET` seguintes; `/dashboard`. Conferir no log o tamanho do pacote e a região efetiva.

## Observações fora do escopo

- O ADR 0002 fala em repositório privado, mas `.scratch/deploy/issues/06-community-cloud.md` registra que ele **foi tornado público**. Vale confirmar se é intencional.
- Em repositório público, o GitHub desativa workflows agendados após 60 dias sem atividade ([docs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows)). Se o repo estiver público, o backup diário pode parar sem aviso (o último commit que vi é de 2026-11-08).

## Perguntas em aberto e pontos não verificados

- O uso é, e continuará, pessoal e não comercial? Se não, o Hobby não serve.
- Aceita cartão em algum provedor? Se sim, Cloud Run volta à disputa.
- O que incomoda mais: a primeira abertura do dia ou cada resposta? A resposta define a prioridade entre trocar o host e reduzir consultas.
- Cold start real na Vercel com pandas, numpy e libsql: não medido.
- Tamanho do pacote da função e instalação de dependências pela Vercel: não testados.
- Latência Oregon a São Paulo e viagens de rede por consulta do `libsql`: estimadas.
- Comando de build do Render: não versionado.
- Cadastro sem cartão da Vercel e do Render: relato do usuário em 2026-10-28; as páginas consultadas agora não tratam disso explicitamente.
- Se o abatimento da cota do Cloud Run vale em `southamerica-east1`: a página de preços não carregou por inteiro.
- Cartão no cadastro da AWS e do Koyeb: não confirmado.
- Os resumos de várias páginas vieram de uma ferramenta de leitura automática; conferir os números na página antes de uma decisão que envolva cobrança.

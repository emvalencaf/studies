---
status: accepted
---

# API na Vercel, em São Paulo, no lugar do Render

A API FastAPI sai do Render Free (Oregon) e passa a rodar em Vercel Functions (Hobby), na região `gru1`, num segundo projeto Vercel com Root Directory na raiz do repositório. O front na Vercel, o Turso e o backup no Drive ficam como estão. O motivo principal é a distância: o Turso fica em sa-east-1, e responder uma Question faz várias consultas em sequência, cada uma indo de Oregon a São Paulo. A decisão foi confirmada pelo uso em 2026-12-24 (a experiência melhorou muito), sem medição comparativa.

Alternativas em `.scratch/webapp/research-hospedagem-api.md`. Ficar no Render com keep-alive não resolve a região nem os 0,1 CPU; o Cloud Run em São Paulo exige cartão e fica como plano B.

Consequências: o Hobby é só para uso pessoal e não comercial, e estourar a cota (4 h de CPU ativa, 360 GB-h e 1 milhão de invocações por mês) pode pausar a conta, que é a mesma do front. Continua existindo cold start, ainda não medido. O pacote leva Streamlit, Plotly e PyArrow sem precisar: as dependências instaladas somam cerca de 450 MB, perto do limite de 500 MB da Vercel. A API segue pública e protegida pelo token, então a produção do projeto dela não pode ficar atrás da Vercel Authentication, ao contrário do front.

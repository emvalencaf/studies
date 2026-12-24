# Backup do Turso no Google Drive

O workflow [`backup.yml`](../.github/workflows/backup.yml) exporta o Turso todo dia para um arquivo `studies-<data-hora>.db`, envia para a pasta `studies-backups` do Drive e mantém os 10 mais recentes. Se faltar algum secret, ele para no primeiro passo e diz qual.

## Secrets

Cadastre em [Settings > Secrets and variables > Actions](https://github.com/emvalencaf/studies/settings/secrets/actions), em **New repository secret**. O repositório é público: não cole os valores em commit, issue ou chat.

| Nome exato | O que é | Onde obter |
|---|---|---|
| `TURSO_URL` | Endereço do banco de produção (`libsql://...`) | `turso db show <banco> --url`, ou a página do banco no [painel do Turso](https://app.turso.tech). É o mesmo valor do `.env`. |
| `TURSO_TOKEN` | Token de acesso ao banco | `turso db tokens create <banco>`, ou o painel. |
| `RCLONE_CONFIG` | Conteúdo do `rclone.conf` com o remote `drive` | Passos abaixo. |

O `TURSO_TOKEN` não pode ser `--read-only`: ao terminar, o workflow grava em `backup_log`, que é o que o app lê para avisar de backup velho. Por padrão o token não expira.

### `RCLONE_CONFIG`

O `client_id` compartilhado do rclone [está sendo aposentado em 2026](https://forum.rclone.org/t/google-drive-and-google-photos-users-action-required/54005), então crie um seu.

1. No [Google Cloud Console](https://console.cloud.google.com/), siga [Making your own client_id](https://rclone.org/drive/#making-your-own-client-id): ative a Google Drive API, configure a tela de consentimento e crie um cliente OAuth do tipo **Desktop app**.
2. Publique o app (**Publish app**). Em modo *Testing* a autorização vence em uma semana e o backup volta a falhar.
3. No PC, com o [rclone](https://rclone.org/install/) instalado, gere uma configuração só para o backup, sem misturar com outros remotes:

   ```bash
   rclone config --config ./rclone-backup.conf
   ```

   Crie um remote com o nome exato `drive`, do tipo `drive`, informe o seu `client_id` e `client_secret` e escolha o escopo `drive.file`. Com ele, o rclone só enxerga os arquivos que ele mesmo criou, não o resto do Drive.
4. Confira que funciona: `rclone --config ./rclone-backup.conf mkdir drive:studies-backups`.
5. Cole o conteúdo inteiro de `rclone-backup.conf`, com a linha `[drive]`, no secret `RCLONE_CONFIG`. Depois apague o arquivo: ele contém o token.

### Primeira execução

Em [Actions > Backup do Turso para o Drive](https://github.com/emvalencaf/studies/actions/workflows/backup.yml), clique em **Run workflow**. Deve terminar verde e deixar um `studies-*.db` em `studies-backups`.

O GitHub [desativa workflows agendados](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows) em repositório público após 60 dias sem atividade. Se acontecer, reative na mesma página.

## Teste de restauração

Tudo roda sobre um arquivo baixado; nenhum passo se conecta ao banco de produção.

1. Baixe do Drive, pelo navegador, o `studies-*.db` mais recente. Na raiz do repositório, copie-o para uma pasta de teste:

   ```bash
   mkdir -p data/restore-test
   cp ~/Downloads/studies-AAAAMMDD-HHMMSS.db data/restore-test/studies.db
   ```

2. Confira a integridade e as contagens, abrindo o arquivo só para leitura:

   ```bash
   uv run python - <<'EOF'
   import sqlite3
   c = sqlite3.connect("file:data/restore-test/studies.db?mode=ro", uri=True)
   print("integrity_check:", c.execute("PRAGMA integrity_check").fetchone()[0])
   print("foreign_key_check:", c.execute("PRAGMA foreign_key_check").fetchall())
   for t in ("certification", "exam", "question", "question_revision", "attempt", "answer"):
       print(t, c.execute(f"SELECT count(*) FROM {t}").fetchone()[0])
   print("último Attempt:", c.execute("SELECT max(started_at) FROM attempt").fetchone()[0])
   EOF
   ```

   Esperado: `ok`, `[]`, pelo menos 975 `question_revision` (o total em 26/10/2026) e o último Attempt com a data do seu estudo mais recente antes do backup. Contagens zeradas significam um backup vazio.

3. Abra o app sobre a cópia. `STUDIES_DB` força o SQLite local mesmo que o `.env` tenha as credenciais do Turso:

   ```bash
   STUDIES_DB=data/restore-test/studies.db uv run streamlit run src/studies/app.py
   ```

   Compare o Dashboard com o do app em produção e abra um Attempt antigo. Pode responder uma Question: só a cópia muda.

4. Apague `data/restore-test/` e anote a data e o resultado na issue `.scratch/deploy/issues/05-drive-backup.md`.

### Opcional: restaurar em um Turso de teste

Ensaia a recuperação completa, em um banco separado. Use um nome que não seja o de produção:

```bash
turso db create studies-restore-test --from-file data/restore-test/studies.db
turso db shell studies-restore-test "SELECT count(*) FROM answer"
turso db destroy studies-restore-test
```

Numa perda real, o caminho é o mesmo: criar um banco novo a partir do backup e trocar `TURSO_URL` e `TURSO_TOKEN` no app, na API, no `.env` e nos secrets do GitHub.

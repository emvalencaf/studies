"""Entrypoint da API na Vercel (`tool.vercel.entrypoint` no pyproject.toml)."""

import sys
from pathlib import Path

# A Vercel instala as dependências, mas não o próprio projeto: importa direto de src/.
sys.path.insert(0, str(Path(__file__).parent / "src"))

from studies.api import create_app  # noqa: E402

app = create_app()

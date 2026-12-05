"""Entrypoint da API na Vercel (`tool.vercel.entrypoint` no pyproject.toml)."""

from studies.api import create_app

app = create_app()

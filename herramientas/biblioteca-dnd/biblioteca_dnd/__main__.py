"""Permite ejecutar «python -m biblioteca_dnd» (es lo que hace iniciar.bat)."""
from .cli import main

raise SystemExit(main())

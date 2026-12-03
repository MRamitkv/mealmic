# AGENTS.md

Instructions for AI coding agents (Claude Code, Gemini CLI) working in this repo.

- The plan is `implementation.txt`. Its "Implementation status" section says what is done; it wins over the rest of the guide.
- Implement one slice at a time, in order. Don't start the next slice until the current slice's tests pass.
- Change only the files the slice lists, plus small related edits (for example, registering a router in `main.py`).
- Never read, print or commit `.env`, `*.pem` or `deploy/*.env.yaml`. Never hard-code secrets, URLs or project IDs; use `app/config.py`.
- Run `uv run pytest -q` inside the changed service (`auth-service/` or `app-service/`) before reporting a slice as done.
- Sync FastAPI endpoints (`def`) and sync SQLAlchemy 2.x. Type hints everywhere. Pydantic v2 models for request and response bodies.
- Errors the client must handle use `api_error()` from `app/errors.py`: `{"detail": {"code", "message"}}`.
- Comments only where the code is not obvious.
- The developer uses Windows PowerShell: give commands in PowerShell syntax and call `curl.exe`, not `curl`.
- Local run: `.\startup-auth.bat` (port 8081) and `.\startup-app.bat` (port 8080).
- After finishing a slice, update the "Implementation status" section in `implementation.txt`.

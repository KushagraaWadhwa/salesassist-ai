"""ASGI application entry point for ``uvicorn backend.app:app``."""
from fastapi import FastAPI

from backend.api import router

app = FastAPI(title="SalesAssist Evidence Graph API", version="2.1.0")
app.include_router(router)

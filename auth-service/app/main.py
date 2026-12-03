from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.auth.router import router as auth_router
from app.config import settings
from app.internal.router import router as internal_router
from app.security.jwt_issuer import kid
from app.wellknown.router import router as wellknown_router


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    # Fail at startup (and so fail the Cloud Run deploy) if the signing key is missing or invalid.
    kid()
    yield


app = FastAPI(title="auth-service", lifespan=lifespan)

if settings.cors_origins_list:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_methods=["*"],
        allow_headers=["*"],
    )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "auth-service"}


app.include_router(auth_router)
app.include_router(wellknown_router)
app.include_router(internal_router)

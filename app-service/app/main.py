from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.exercise.router import router as exercise_router
from app.food.router import router as food_router
from app.hello.router import router as hello_router
from app.me.router import router as me_router
from app.profile.router import router as profile_router

app = FastAPI(title="app-service")

if settings.cors_origins_list:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_methods=["*"],
        allow_headers=["*"],
    )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "app-service"}


app.include_router(hello_router)
app.include_router(me_router)
app.include_router(profile_router)
app.include_router(food_router)
app.include_router(exercise_router)

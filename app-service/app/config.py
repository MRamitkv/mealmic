from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://postgres:dev@localhost:5432/app_db"
    # Small pools: db-f1-micro allows ~25 connections across all Cloud Run instances.
    db_pool_size: int = 2
    db_max_overflow: int = 1
    auth_url: str = "http://localhost:8081"
    jwks_url: str = ""  # empty: {auth_url}/.well-known/jwks.json
    jwt_issuer: str = "mealmic-auth"
    jwt_audience: str = "mealmic-app"
    gcp_project: str = "project-232ee661-5909-4559-b7b"
    gcp_region: str = "us"
    gemini_model: str = "gemini-3.8-flash"
    llm_provider: str = "gemini"
    cors_origins: str = ""  # comma-separated, e.g. the web-ui URL later
    ai_daily_limit: int = 100  # AI estimate calls per user in any rolling 24 hours

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
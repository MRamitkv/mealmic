from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://postgres:dev@localhost:5432/auth_db"
    # Small pools: db-f1-micro allows ~25 connections across all Cloud Run instances.
    db_pool_size: int = 2
    db_max_overflow: int = 1
    jwt_private_key_b64: str = ""
    jwt_issuer: str = "mealmic-auth"
    jwt_audience: str = "mealmic-app"
    jwt_ttl_minutes: int = 60
    auth_audience: str = ""  # this service's own Cloud Run URL
    allowed_callers: str = ""  # comma-separated service account emails
    cors_origins: str = ""  # comma-separated browser origins

    @property
    def allowed_callers_list(self) -> list[str]:
        return [c.strip() for c in self.allowed_callers.split(",") if c.strip()]

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    auth_url: str = "http://localhost:8081"
    gcp_project: str = "project-232ee661-5909-4559-b7b"
    gcp_region: str = "us"
    gemini_model: str = "gemini-3.8-flash"
    cors_origins: str = ""  # comma-separated, e.g. the web-ui URL later

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
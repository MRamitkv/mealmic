from dataclasses import dataclass
from functools import lru_cache
from typing import Protocol

from pydantic import BaseModel

from app.config import settings


class LlmError(Exception): ...


@dataclass(frozen=True)
class TaskSpec:
    name: str
    prompt_template: str  # uses {placeholders}
    output_model: type[BaseModel]
    temperature: float = 0.2
    max_output_tokens: int = 2048


class LlmProvider(Protocol):
    def generate(self, task: TaskSpec, variables: dict[str, str]) -> BaseModel: ...


@lru_cache
def get_llm_provider() -> LlmProvider:
    if settings.llm_provider == "gemini":
        from app.ai.gemini_vertex import GeminiVertexProvider

        return GeminiVertexProvider()
    raise RuntimeError(f"Unknown LLM_PROVIDER {settings.llm_provider}")

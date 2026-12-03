from google import genai
from google.genai import types
from pydantic import BaseModel, ValidationError

from app.ai.provider import LlmError, TaskSpec
from app.config import settings


class GeminiVertexProvider:
    def __init__(self) -> None:
        self._client = genai.Client(
            vertexai=True, project=settings.gcp_project.strip(), location=settings.gcp_region.strip()
        )

    def generate(self, task: TaskSpec, variables: dict[str, str]) -> BaseModel:
        prompt = task.prompt_template.format(**variables)
        try:
            resp = self._client.models.generate_content(
                model=settings.gemini_model.strip(),
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=task.output_model,
                    temperature=task.temperature,
                    max_output_tokens=task.max_output_tokens,
                ),
            )
            if isinstance(resp.parsed, task.output_model):
                return resp.parsed
            return task.output_model.model_validate_json(resp.text or "")
        except (ValidationError, ValueError) as e:
            raise LlmError(f"Invalid output for {task.name}") from e
        except Exception as e:
            raise LlmError(f"Provider error for {task.name}: {type(e).__name__}") from e

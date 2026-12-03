from fastapi import APIRouter, Depends

from app.ai.provider import LlmProvider, get_llm_provider
from app.food import service
from app.food.schemas import EstimateRequest, EstimateResponse
from app.security.current_user import CurrentUser, get_current_user

router = APIRouter(prefix="/api/food", tags=["food"])


@router.post("/estimate", response_model=EstimateResponse)
def estimate(
    body: EstimateRequest,
    _user: CurrentUser = Depends(get_current_user),
    provider: LlmProvider = Depends(get_llm_provider),
) -> EstimateResponse:
    return service.estimate(body.text, provider)

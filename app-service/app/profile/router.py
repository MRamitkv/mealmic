from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.clients import auth_client
from app.db import get_db
from app.errors import api_error
from app.models import HealthProfile
from app.profile.schemas import ProfileRequest, ProfileResponse
from app.profile.service import targets_for
from app.profile.units import cm_to_ftin, ftin_to_cm, kg_to_lb, lb_to_kg
from app.security.current_user import CurrentUser, get_current_user

router = APIRouter(prefix="/api/profile", tags=["profile"])


def _decimal(x: float, places: int) -> Decimal:
    return Decimal(str(round(x, places)))


def _to_response(p: HealthProfile, display_name: str | None) -> ProfileResponse:
    height_cm, weight_kg = float(p.height_cm), float(p.weight_kg)
    ft, inch = cm_to_ftin(height_cm)
    return ProfileResponse(
        user_id=p.user_id,
        display_name=display_name,
        first_name=p.first_name,
        middle_name=p.middle_name,
        last_name=p.last_name,
        age=p.age,
        sex=p.sex,  # type: ignore[arg-type]
        height_ft=ft,
        height_in=inch,
        weight_lb=round(kg_to_lb(weight_kg), 1),
        activity_level=p.activity_level,  # type: ignore[arg-type]
        goal=p.goal,  # type: ignore[arg-type]
        targets=targets_for(p),
        updated_at=p.updated_at,
    )


@router.get("", response_model=ProfileResponse)
def get_profile(user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)) -> ProfileResponse:
    profile = db.get(HealthProfile, user.id)
    if profile is None:
        raise api_error(404, "PROFILE_NOT_FOUND", "No profile yet. Save one first.")
    return _to_response(profile, auth_client.display_name_for(str(user.id), user.name))


@router.put("", response_model=ProfileResponse)
def put_profile(
    body: ProfileRequest, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
) -> ProfileResponse:
    values = {
        "age": body.age,
        "sex": body.sex,
        "height_cm": _decimal(ftin_to_cm(body.height_ft, body.height_in), 1),
        "weight_kg": _decimal(lb_to_kg(body.weight_lb), 2),
        "activity_level": body.activity_level,
        "goal": body.goal,
        "first_name": body.first_name,
        "middle_name": body.middle_name,
        "last_name": body.last_name,
    }
    # Single-statement upsert, so two concurrent first PUTs can't both try to INSERT.
    stmt = (
        insert(HealthProfile)
        .values(user_id=user.id, **values)
        .on_conflict_do_update(index_elements=[HealthProfile.user_id], set_={**values, "updated_at": func.now()})
        .returning(HealthProfile)
    )
    profile = db.scalars(stmt, execution_options={"populate_existing": True}).one()
    db.commit()
    return _to_response(profile, auth_client.display_name_for(str(user.id), user.name))

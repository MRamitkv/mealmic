from dataclasses import asdict

from app.models import HealthProfile
from app.profile.schemas import TargetsOut
from app.profile.targets import compute_targets


def targets_for(profile: HealthProfile) -> TargetsOut:
    t = compute_targets(
        profile.sex,  # type: ignore[arg-type]
        profile.age,
        float(profile.weight_kg),
        float(profile.height_cm),
        profile.activity_level,  # type: ignore[arg-type]
        profile.goal,  # type: ignore[arg-type]
    )
    return TargetsOut(**asdict(t))

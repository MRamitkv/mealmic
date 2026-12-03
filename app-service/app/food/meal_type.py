from datetime import datetime

from app.food.schemas import MealType


def meal_type_for(eaten_at: datetime) -> MealType:
    """Uses the local hour carried in eaten_at's own offset; never convert to UTC first."""
    hour = eaten_at.hour
    if 4 <= hour <= 10:
        return "breakfast"
    if 11 <= hour <= 15:
        return "lunch"
    if 16 <= hour <= 17:
        return "snack"
    if 18 <= hour <= 21:
        return "dinner"
    return "snack"

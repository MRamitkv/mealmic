LB_TO_KG = 0.45359237
CM_PER_INCH = 2.54


def lb_to_kg(lb: float) -> float:
    return lb * LB_TO_KG


def kg_to_lb(kg: float) -> float:
    return kg / LB_TO_KG


def ftin_to_cm(ft: int, inch: float) -> float:
    return (ft * 12 + inch) * CM_PER_INCH


def cm_to_ftin(cm: float) -> tuple[int, float]:
    """Inches are rounded to 1 decimal; 11.96 in rounds to 12.0 and carries into feet."""
    total_in = cm / CM_PER_INCH
    ft = int(total_in // 12)
    inch = round(total_in - ft * 12, 1)
    if inch >= 12.0:
        ft, inch = ft + 1, 0.0
    return ft, inch

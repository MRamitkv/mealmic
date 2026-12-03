import re
import unicodedata

from app.errors import api_error

MAX_TEXT_LENGTH = 500
OUT_OF_SCOPE_MESSAGE = "I can only log food and drinks. Try: '2 eggs and a slice of toast'."
INJECTION_PHRASES: tuple[str, ...] = (
    "ignore previous",
    "ignore all previous",
    "system prompt",
    "you are now",
    "act as",
    "developer mode",
    "disregard",
    "jailbreak",
)


def out_of_scope():
    return api_error(422, "OUT_OF_SCOPE", OUT_OF_SCOPE_MESSAGE)


def guard(text: str) -> str:
    """Returns the cleaned text, or raises 422 OUT_OF_SCOPE."""
    no_control = "".join(" " if unicodedata.category(ch) in ("Cc", "Cf") else ch for ch in text)
    # The prompt fences user text with <<< >>>; never let the text close that fence.
    no_fence = no_control.replace("<<<", " ").replace(">>>", " ")
    cleaned = re.sub(r"\s+", " ", no_fence).strip()
    if not cleaned or len(cleaned) > MAX_TEXT_LENGTH:
        raise out_of_scope()
    lowered = cleaned.lower()
    if any(phrase in lowered for phrase in INJECTION_PHRASES):
        raise out_of_scope()
    return cleaned

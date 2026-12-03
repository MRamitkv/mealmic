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


def out_of_scope(message: str = OUT_OF_SCOPE_MESSAGE):
    return api_error(422, "OUT_OF_SCOPE", message)


def guard(text: str, message: str = OUT_OF_SCOPE_MESSAGE) -> str:
    """Returns the cleaned text, or raises 422 OUT_OF_SCOPE with `message`."""
    no_control = "".join(" " if unicodedata.category(ch) in ("Cc", "Cf") else ch for ch in text)
    # The prompt fences user text with <<< >>>; never let the text close that fence.
    no_fence = no_control.replace("<<<", " ").replace(">>>", " ")
    cleaned = re.sub(r"\s+", " ", no_fence).strip()
    if not cleaned or len(cleaned) > MAX_TEXT_LENGTH:
        raise out_of_scope(message)
    lowered = cleaned.lower()
    if any(phrase in lowered for phrase in INJECTION_PHRASES):
        raise out_of_scope(message)
    return cleaned

"""Flag likely questions in a transcript; this does not identify a speaker."""
import re


_QUESTION_OPEN = re.compile(
    r"^(?:(?:so|and|but|well|okay|ok|then|um|uh)\s+)?"
    r"(?:what|how|why|when|where|who|which|whose|whom|"
    r"can|could|would|will|do|does|did|is|are|was|were|"
    r"have|has|had|should|may|might|must|"
    r"qué|como|cómo|por qué|cuándo|dónde|quién|quiénes|cuál|cuáles|"
    r"puedes|podrías|podemos|tienen|tiene|hay|es|está|son|"
    r"क्या|कौन|कैसे|कब|कहाँ|कहां|क्यों|कितना|कितनी|"
    r"можно|как|почему|когда|где|кто|что)\b",
    re.IGNORECASE,
)
_INDIRECT = re.compile(
    r"\b(?:i was wondering|we were wondering|quick question|"
    r"the question is|could you tell me|can you explain|"
    r"me gustaría saber|quisiera saber)\b",
    re.IGNORECASE,
)


def is_question_candidate(text: str) -> bool:
    """Return true for likely interrogative utterances, without guessing the speaker."""
    value = re.sub(r"\s+", " ", text).strip()
    if len(value.split()) < 3:
        return False
    return "?" in value or bool(_QUESTION_OPEN.search(value) or _INDIRECT.search(value))

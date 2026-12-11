"""PDF text normalization, passage splitting, and graph-anchor extraction."""
import re
from collections import Counter

from backend.config import CHUNK_OVERLAP, CHUNK_WORDS

STOP = set("a an and are as at be by can could did do does for from had has have how i in is it its may of on or our should that the their them then there these this to was we were what when where which who why will with would your you about into over under per before after during between than".split())


def tokenise(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+(?:['-][a-z0-9]+)?", text.lower())


def anchors(text: str) -> list[str]:
    words = [word for word in tokenise(text) if word not in STOP and len(word) > 2]
    proper_phrases = re.findall(r"\b(?:[A-Z][a-zA-Z0-9&'-]*)(?:\s+[A-Z][a-zA-Z0-9&'-]*){0,2}\b", text)
    selected = {
        " ".join(tokenise(phrase)) for phrase in proper_phrases
        if tokenise(phrase) and " ".join(tokenise(phrase)) not in STOP
    }
    selected.update(word for word, _ in Counter(words).most_common(18))
    return sorted(anchor for anchor in selected if anchor and anchor not in STOP)


def make_chunks(pages: list[tuple[int, str]]) -> list[dict]:
    passages = []
    for page_number, text in pages:
        words = text.split()
        start = 0
        while start < len(words):
            end = min(start + CHUNK_WORDS, len(words))
            body = " ".join(words[start:end]).strip()
            if body:
                section = ""
                if start == 0:
                    first_sentence = body.split(". ", 1)[0]
                    if len(first_sentence) <= 110:
                        section = first_sentence
                passages.append({
                    "page_start": page_number,
                    "page_end": page_number,
                    "section": section,
                    "text": body,
                    "anchors": anchors(body),
                })
            if end == len(words):
                break
            start = end - CHUNK_OVERLAP
    return passages

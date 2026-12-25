"""The questions are in vocabulary.json. The browser shows them and this module checks the answers with the same rules."""
from .db import VOCABULARY

CATEGORIES = VOCABULARY["categories"]
QUESTIONS = VOCABULARY["questions"]
PHOTO_KINDS = VOCABULARY["photo_kinds"]


def applies(question: dict, answers: dict, revisit: bool) -> bool:
    when = question.get("when")
    if not when:
        return True
    if when.get("revisit"):
        return revisit
    value = answers.get(when["question"])
    return value in when["in"] if "in" in when else value not in when["not_in"]


def answers_valid(answers, revisit: bool) -> bool:
    """Skipped questions are simply absent; "unknown" is a real answer."""
    if not isinstance(answers, dict):
        return False
    kept = {}
    for q in QUESTIONS:
        if q["id"] not in answers:
            continue
        if not applies(q, kept, revisit):
            return False
        a = kept[q["id"]] = answers[q["id"]]
        if a == "unknown":
            continue
        if not q.get("multiple"):
            if not isinstance(a, str) or a not in q["options"]:
                return False
        elif not (isinstance(a, list) and a and all(isinstance(v, str) and v in q["options"] for v in a)
                  and len(set(a)) == len(a) and (len(a) == 1 or "none" not in a)):
            return False
    return len(kept) == len(answers)


def answer_label(question: dict, value) -> str:
    if value == "unknown":
        return "Nem tudom"
    return ", ".join(question["options"][v]["label"] for v in (value if isinstance(value, list) else [value]))

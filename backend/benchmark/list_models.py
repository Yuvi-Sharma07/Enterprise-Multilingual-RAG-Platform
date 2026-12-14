"""Lists the chat models your configured API keys can use.

    docker compose exec web python -m benchmark.list_models

Put one of the printed names in .env (GEMINI_MODEL=... or OPENAI_MODEL=...),
then run `docker compose up -d` so the containers pick it up.
"""
import warnings

warnings.filterwarnings("ignore")

from app.core.config import settings  # noqa: E402


def gemini() -> None:
    if not settings.GEMINI_API_KEY:
        print("Gemini: no GEMINI_API_KEY set")
        return
    import google.generativeai as genai
    genai.configure(api_key=settings.GEMINI_API_KEY)
    names = sorted(m.name.removeprefix("models/") for m in genai.list_models()
                   if "generateContent" in m.supported_generation_methods)
    print(f"Gemini models for your key (current GEMINI_MODEL: {settings.GEMINI_MODEL}):")
    for n in names:
        print(f"  {n}{'   <- current' if n == settings.GEMINI_MODEL else ''}")
    if settings.GEMINI_MODEL not in names:
        print(f"\n  '{settings.GEMINI_MODEL}' is not in this list. Pick a 'flash' model from above.")


def openai() -> None:
    if not settings.OPENAI_API_KEY:
        print("OpenAI: no OPENAI_API_KEY set")
        return
    import openai as oa
    names = sorted(m.id for m in oa.OpenAI(api_key=settings.OPENAI_API_KEY).models.list() if m.id.startswith(("gpt", "o")))
    print(f"OpenAI models for your key (current OPENAI_MODEL: {settings.OPENAI_MODEL}):")
    for n in names:
        print(f"  {n}{'   <- current' if n == settings.OPENAI_MODEL else ''}")


if __name__ == "__main__":
    for fn in (gemini, openai):
        try:
            fn()
        except Exception as e:
            print(f"{fn.__name__}: could not list models: {e.__class__.__name__}: {e}")
        print()

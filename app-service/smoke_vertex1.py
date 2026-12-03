from google import genai

combinations = [
    ("global", "gemini-2.5-flash"),
    ("us-central1", "gemini-2.5-flash"),
    ("global", "gemini-2.5-flash-lite"),
    ("us-central1", "gemini-3.5-flash-lite"),
    ("global", "gemini-3.5-flash-lite"),
]

for loc, mod in combinations:
    try:
        client = genai.Client(
            vertexai=True,
            project="project-232ee661-5909-4559-b7b",
            location=loc,
        )
        res = client.models.generate_content(model=mod, contents="Hi")
        print(f"SUCCESS -> location='{loc}', model='{mod}'")
    except Exception as e:
        print(f"FAILED  -> location='{loc}', model='{mod}' ({e.args[0][:60]}...)")

import os
from google import genai

c = genai.Client(vertexai=True, project=os.environ["GCP_PROJECT"], location=os.environ.get("GCP_REGION", "us"))
print(c.models.generate_content(model="gemini-3.8-flash", contents="hi").text)
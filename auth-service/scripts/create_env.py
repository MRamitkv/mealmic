"""Creates auth-service/.env with local defaults and a new RSA signing key. Never overwrites an existing file."""

import base64
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

env = Path(__file__).resolve().parent.parent / ".env"
if env.exists():
    print(f"{env} already exists, leaving it unchanged.")
    raise SystemExit(0)

key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
env.write_text(
    "DATABASE_URL=postgresql+psycopg://postgres:dev@localhost:5432/auth_db\n"
    f"JWT_PRIVATE_KEY_B64={base64.b64encode(pem).decode()}\n"
    "CORS_ORIGINS=http://localhost:5173\n",
    newline="\n",
)
print(f"Created {env} with a new JWT signing key.")

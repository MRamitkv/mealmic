from fastapi import APIRouter, Response

from app.security.jwt_issuer import jwks

router = APIRouter(tags=["well-known"])


@router.get("/.well-known/jwks.json")
def jwks_endpoint(response: Response) -> dict:
    response.headers["Cache-Control"] = "public, max-age=600"
    return jwks()

"""Pilot bearer-token authentication."""
import hmac
import json
import os
from typing import Annotated

from fastapi import Depends, Header, HTTPException


def current_user(authorization: Annotated[str | None, Header()] = None) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Bearer token required")
    try:
        tokens: dict[str, str] = json.loads(os.getenv("SALESASSIST_TOKENS", ""))
    except json.JSONDecodeError as exc:
        raise HTTPException(503, "Configure SALESASSIST_TOKENS as a JSON token-to-user map") from exc
    candidate = authorization[7:]
    owner = user_for_token(candidate, tokens)
    if not owner:
        raise HTTPException(401, "Invalid bearer token")
    return owner


def user_for_token(candidate: str, tokens: dict[str, str] | None = None) -> str | None:
    """Resolve a bearer token for both HTTP and websocket authentication."""
    if tokens is None:
        try:
            tokens = json.loads(os.getenv("SALESASSIST_TOKENS", ""))
        except json.JSONDecodeError:
            return None
    return next((user for token, user in tokens.items() if hmac.compare_digest(token, candidate)), None)


CurrentUser = Annotated[str, Depends(current_user)]

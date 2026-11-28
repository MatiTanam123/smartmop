"""API-key guards for device and administrative write endpoints."""
from __future__ import annotations

import hmac
from functools import wraps
from typing import Callable, TypeVar, cast

from flask import current_app, jsonify, request, session

F = TypeVar("F", bound=Callable)


def _check_key(expected: str, supplied: str) -> bool:
    return bool(expected and supplied) and hmac.compare_digest(expected, supplied)


def require_device_key(fn: F) -> F:
    @wraps(fn)
    def wrapper(*args, **kwargs):
        expected = current_app.config.get("DEVICE_API_KEY", "")
        if not expected:
            return jsonify({
                "success": False,
                "message": "DEVICE_API_KEY belum dikonfigurasi pada server.",
            }), 503
        supplied = request.headers.get("X-Device-Key", "")
        if not _check_key(expected, supplied):
            return jsonify({"success": False, "message": "Autentikasi perangkat gagal."}), 401
        return fn(*args, **kwargs)

    return cast(F, wrapper)


def require_admin_key(fn: F) -> F:
    """Protect control/settings writes with an admin session or trusted API key."""
    @wraps(fn)
    def wrapper(*args, **kwargs):
        # Browser uses a signed, HttpOnly Flask session established by /api/auth/login.
        # X-Admin-Key remains available only for trusted tools such as curl/Postman.
        if session.get("smartmop_admin_authenticated") is True:
            return fn(*args, **kwargs)
        expected = current_app.config.get("ADMIN_API_KEY", "")
        supplied = request.headers.get("X-Admin-Key", "")
        if _check_key(expected, supplied):
            return fn(*args, **kwargs)
        if not current_app.config.get("ADMIN_USERNAME") or not current_app.config.get("ADMIN_PASSWORD"):
            return jsonify({"success": False, "message": "Akun administrator belum dikonfigurasi pada server."}), 503
        return jsonify({"success": False, "message": "Login administrator diperlukan."}), 401

    return cast(F, wrapper)

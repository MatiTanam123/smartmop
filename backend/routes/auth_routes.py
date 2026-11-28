from __future__ import annotations

import hmac
from flask import Blueprint, current_app, jsonify, request, session

auth_bp = Blueprint("auth", __name__)

@auth_bp.post("/auth/login")
def login():
    data = request.get_json(silent=True) or {}
    username = str(data.get("username", ""))
    password = str(data.get("password", ""))
    expected_user = current_app.config.get("ADMIN_USERNAME", "")
    expected_password = current_app.config.get("ADMIN_PASSWORD", "")
    if not expected_user or not expected_password:
        return jsonify({"success": False, "message": "Akun administrator belum dikonfigurasi di server."}), 503
    valid = hmac.compare_digest(username, expected_user) and hmac.compare_digest(password, expected_password)
    if not valid:
        return jsonify({"success": False, "message": "Username atau password administrator salah."}), 401
    session.clear()
    session["smartmop_admin_authenticated"] = True
    session.permanent = True
    return jsonify({"success": True, "message": "Login administrator berhasil."})

@auth_bp.get("/auth/me")
def me():
    return jsonify({"success": True, "authenticated": session.get("smartmop_admin_authenticated") is True})

@auth_bp.post("/auth/logout")
def logout():
    session.clear()
    return jsonify({"success": True, "message": "Logout berhasil."})

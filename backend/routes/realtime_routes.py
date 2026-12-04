"""Real-time manual driving: browser -> server -> ESP32 controller over WebSocket.

Drive commands are relayed in memory and never stored, so a key press reaches the
robot in one network hop. The robot stops on its own if commands stop arriving
(see DRIVE_HOLD_MS in the firmware), so the browser repeats a held direction.
This relies on a single gunicorn worker process (`--workers 1 --threads N`):
the robot socket lives in this process's memory.
"""
from __future__ import annotations

import threading
from urllib.parse import urlparse

from flask import current_app, request, session
from flask_sock import Sock

from services.auth import _check_key

sock = Sock()

DRIVE_COMMANDS = {"forward", "backward", "left", "right", "stop"}

_robot = None
_robot_lock = threading.Lock()  # guards _robot and serialises sends to it


def _send_to_robot(command: str) -> bool:
    with _robot_lock:
        if _robot is None:
            return False
        try:
            _robot.send(command)
            return True
        except Exception:  # socket died between receive loops; its handler will clean up
            return False


def _robot_online() -> bool:
    with _robot_lock:
        return _robot is not None


@sock.route("/api/ws/robot")
def robot_socket(ws):
    global _robot
    expected = current_app.config.get("DEVICE_API_KEY", "")
    if not _check_key(expected, request.headers.get("X-Device-Key", "")):
        ws.close(1008, "Autentikasi perangkat gagal.")
        return
    with _robot_lock:
        previous, _robot = _robot, ws
    if previous is not None:  # robot reconnected before the old socket timed out
        try:
            previous.close()
        except Exception:
            pass
    current_app.logger.info("Robot WebSocket tersambung.")
    try:
        while True:
            ws.receive()  # robot sends nothing we need; this blocks until the socket closes
    finally:
        with _robot_lock:
            if _robot is ws:
                _robot = None
        current_app.logger.info("Robot WebSocket terputus.")


@sock.route("/api/ws/control")
def control_socket(ws):
    # Session cookies are sent on WebSocket handshakes, so also reject other sites (CSWSH).
    origin = request.headers.get("Origin")
    if origin and urlparse(origin).netloc != request.host:
        ws.close(1008, "Origin tidak diizinkan.")
        return
    if session.get("smartmop_admin_authenticated") is not True:
        ws.close(1008, "Login administrator diperlukan.")
        return

    last_state = "robot:online" if _robot_online() else "robot:offline"
    ws.send(last_state)
    while True:
        command = ws.receive()
        if command not in DRIVE_COMMANDS:
            continue
        state = "robot:online" if _send_to_robot(command) else "robot:offline"
        if state != last_state:
            ws.send(state)
            last_state = state

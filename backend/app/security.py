"""Contraseñas (argon2), sesiones (JWT) y freno a los intentos de acceso."""
from __future__ import annotations

import threading
import time
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from .config import get_settings

_ph = PasswordHasher()
# Hash de relleno: se verifica contra él cuando el usuario no existe, para que la respuesta tarde lo mismo.
_HASH_FALSO = _ph.hash("contraseña-inexistente")


def hash_password(pw: str) -> str:
    return _ph.hash(pw)


def check_password(pw: str, h: str | None) -> bool:
    try:
        return _ph.verify(h or _HASH_FALSO, pw) and h is not None
    except (VerificationError, InvalidHashError):
        return False


def password_valida(pw: str) -> str | None:
    """Devuelve el motivo si la contraseña no es aceptable."""
    if len(pw) < 10:
        return "La contraseña debe tener al menos 10 caracteres"
    if pw.isdigit() or pw.isalpha():
        return "La contraseña debe mezclar letras y números"
    return None


def crear_token(usuario_id: uuid.UUID, token_version: int) -> str:
    s = get_settings()
    ahora = datetime.now(timezone.utc)
    return jwt.encode({"sub": str(usuario_id), "v": token_version, "iat": ahora,
                       "exp": ahora + timedelta(days=s.sesion_dias)}, s.jwt_secret, algorithm="HS256")


def leer_token(token: str) -> tuple[uuid.UUID, int] | None:
    try:
        d = jwt.decode(token, get_settings().jwt_secret, algorithms=["HS256"], options={"require": ["exp", "sub"]})
        return uuid.UUID(d["sub"]), int(d.get("v", 0))
    except (jwt.PyJWTError, ValueError, KeyError):
        return None


class FrenoAccesos:
    """Bloquea un usuario o una IP 15 minutos tras 5 fallos seguidos. En memoria: vale para un solo servidor."""

    def __init__(self, max_fallos: int = 5, bloqueo_s: int = 900):
        self.max, self.bloqueo = max_fallos, bloqueo_s
        self._f: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def bloqueado(self, *claves: str) -> bool:
        ahora = time.time()
        with self._lock:
            for k in claves:
                v = [t for t in self._f.get(k, []) if ahora - t < self.bloqueo]
                self._f[k] = v
                if len(v) >= self.max:
                    return True
        return False

    def fallo(self, *claves: str) -> None:
        with self._lock:
            for k in claves:
                self._f.setdefault(k, []).append(time.time())

    def acierto(self, *claves: str) -> None:
        with self._lock:
            for k in claves:
                self._f.pop(k, None)


freno = FrenoAccesos()

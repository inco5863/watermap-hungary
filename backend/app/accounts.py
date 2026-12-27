"""Accounts of experts, moderators and administrators. Citizens never need one."""
import base64
import hashlib
import hmac
import secrets
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request, Response
from psycopg import Connection
from psycopg.errors import UniqueViolation
from pydantic import BaseModel

from .db import Db, UserError, one, rows, text
from .web import RateLimit, behind_proxy

router = APIRouter(prefix="/api")
COOKIE, HOURS = "session", 12


def sha(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    key = hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 * 1024 * 1024)
    return base64.b64encode(salt).decode() + ":" + base64.b64encode(key).decode()


DUMMY = hash_password("x")


def session_user(conn: Connection, token: str | None) -> dict | None:
    return token and one(conn, """SELECT u.id, u.name, u.organization, u.role FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = %s AND s.expires_at > now() AND u.active""", [sha(token)])


def optional_user(request: Request, conn: Db) -> dict | None:
    return session_user(conn, request.cookies.get(COOKIE))


OptionalUser = Annotated[dict | None, Depends(optional_user)]


def role(*allowed: str):
    def check(user: OptionalUser) -> dict:
        if not user:
            raise UserError("Jelentkezz be.", 401)
        if user["role"] not in allowed:
            raise UserError("Ehhez nincs jogosultságod.", 403)
        return user
    return Annotated[dict, Depends(check)]


Expert = role("expert")
Staff = role("expert", "moderator")
Admin = role("admin")


class NewUser(BaseModel):
    username: str
    name: str
    organization: str = ""
    role: Literal["expert", "moderator", "admin"]


def new_password() -> str:
    return "".join(secrets.choice("abcdefghjkmnpqrstuvwxyz23456789") for _ in range(16))  # no characters that look alike


def create_user(conn: Connection, new: NewUser) -> dict:
    username = text(new.username, "Felhasználónév", 3, 40).lower()
    password = new_password()
    try:
        with conn.transaction():
            user = one(conn, "INSERT INTO users (username, name, organization, role, password) VALUES (%s, %s, %s, %s, %s) RETURNING id",
                       [username, text(new.name, "Név", 3, 100), text(new.organization, "Szervezet", 0, 150), new.role, hash_password(password)])
    except UniqueViolation:
        raise UserError("Ez a felhasználónév már foglalt.") from None
    return {"id": user["id"], "username": username, "password": password}


def reset_password(conn: Connection, username: str) -> dict:
    password = new_password()
    user = one(conn, "UPDATE users SET password = %s WHERE username = %s RETURNING id, username", [hash_password(password), username.strip().lower()])
    if not user:
        raise UserError("Nincs ilyen felhasználónév.")
    conn.execute("DELETE FROM sessions WHERE user_id = %s", [user["id"]])
    return {**user, "password": password}


class Login(BaseModel):
    username: str
    password: str


@router.post("/login", dependencies=[Depends(RateLimit(10, 15))])
def login(body: Login, conn: Db, response: Response) -> dict:
    user = one(conn, "SELECT * FROM users WHERE username = %s AND active", [body.username.strip().lower().replace("\0", "")])
    stored = user["password"] if user else DUMMY  # the same work for unknown names, so they cannot be guessed from the time
    ok = hmac.compare_digest(hash_password(body.password, base64.b64decode(stored.split(":")[0])), stored)
    if not user or not ok:
        raise UserError("Hibás felhasználónév vagy jelszó.", 401)
    token = secrets.token_urlsafe(32)
    conn.execute("DELETE FROM sessions WHERE expires_at < now()")
    conn.execute("INSERT INTO sessions VALUES (%s, %s, now() + make_interval(hours => %s))", [sha(token), user["id"], HOURS])
    response.set_cookie(COOKIE, token, max_age=HOURS * 3600, httponly=True, samesite="strict", secure=behind_proxy)
    return {k: user[k] for k in ("id", "name", "organization", "role")}


@router.post("/logout")
def logout(request: Request, conn: Db, response: Response) -> dict:
    conn.execute("DELETE FROM sessions WHERE token_hash = %s", [sha(request.cookies.get(COOKIE, ""))])
    response.delete_cookie(COOKIE)
    return {}


@router.get("/me")
def me(user: OptionalUser) -> dict | None:
    return user


@router.get("/admin/users")
def list_users(conn: Db, user: Admin) -> list[dict]:
    return rows(conn, "SELECT id, username, name, organization, role, active FROM users ORDER BY id")


@router.post("/admin/users")
def add_user(body: NewUser, conn: Db, user: Admin) -> dict:
    return create_user(conn, body)


class Active(BaseModel):
    active: bool


@router.post("/admin/users/{uid}")
def set_active(uid: int, body: Active, conn: Db, user: Admin) -> dict:
    if uid == user["id"]:
        raise UserError("A saját fiókodat nem tilthatod le.")
    conn.execute("UPDATE users SET active = %s WHERE id = %s", [body.active, uid])
    if not body.active:
        conn.execute("DELETE FROM sessions WHERE user_id = %s", [uid])
    return {}

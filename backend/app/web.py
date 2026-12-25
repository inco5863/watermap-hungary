"""Shared request rules: who is calling, how often, and how big a request may be."""
import os
import time

from fastapi import Request

from .db import UserError

behind_proxy = os.environ.get("BEHIND_PROXY") == "1"


class RateLimit:
    # shortcut: counted in memory per process, use a shared store when running more than one server process
    def __init__(self, maximum: int, minutes: int):
        self.maximum, self.seconds, self.hits = maximum, minutes * 60, {}

    def __call__(self, request: Request) -> None:
        ip = request.headers.get("x-forwarded-for", "").split(",")[-1].strip() if behind_proxy else request.client.host
        now = time.monotonic()
        if len(self.hits) > 10_000:
            self.hits = {k: v for k, v in self.hits.items() if v[1] > now}
        count, until = self.hits.get(ip, (0, 0))
        if until < now:
            count, until = 0, now + self.seconds
        self.hits[ip] = (count + 1, until)
        if count >= self.maximum:
            raise UserError("Túl sok kérés érkezett innen. Próbáld meg később.", 429)


class BodyLimit:
    def __init__(self, app, maximum: int):
        self.app, self.maximum = app, maximum

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["method"] not in ("GET", "HEAD", "OPTIONS"):
            headers = dict(scope["headers"])
            length = headers.get(b"content-length", b"")
            # without a length the size is only known after reading everything, so such requests are refused
            status = 411 if not length.isdigit() else 413 if int(length) > self.maximum else None
            if status:
                body = '{"error":"A feltöltés túl nagy."}'.encode()
                await send({"type": "http.response.start", "status": status, "headers": [(b"content-type", b"application/json"), (b"connection", b"close")]})
                return await send({"type": "http.response.body", "body": body})
        await self.app(scope, receive, send)

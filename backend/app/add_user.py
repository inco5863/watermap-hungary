"""Creates an account: python -m app.add_user <username> "<full name>" <expert|moderator|admin> ["organization"]"""
import sys

from .accounts import NewUser, create_user
from .db import open_pool

if len(sys.argv) < 4 or sys.argv[3] not in ("expert", "moderator", "admin"):
    raise SystemExit(__doc__)
with open_pool() as pool, pool.connection() as conn:
    user = create_user(conn, NewUser(username=sys.argv[1], name=sys.argv[2], role=sys.argv[3], organization=" ".join(sys.argv[4:])))
print(f"Username: {user['username']}\nPassword: {user['password']}\nThe password is shown only once.")

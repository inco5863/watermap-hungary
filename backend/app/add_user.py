"""Creates an account: python -m app.add_user <username> "<full name>" <expert|moderator|admin> ["organization"]
Gives an existing account a new password: python -m app.add_user <username>"""
import sys

from .accounts import NewUser, create_user, reset_password
from .db import UserError, open_pool

if len(sys.argv) != 2 and (len(sys.argv) < 4 or sys.argv[3] not in ("expert", "moderator", "admin")):
    raise SystemExit(__doc__)
try:
    with open_pool() as pool, pool.connection() as conn:
        user = reset_password(conn, sys.argv[1]) if len(sys.argv) == 2 else create_user(
            conn, NewUser(username=sys.argv[1], name=sys.argv[2], role=sys.argv[3], organization=" ".join(sys.argv[4:])))
except UserError as e:
    raise SystemExit(str(e)) from None
print(f"Username: {user['username']}\nPassword: {user['password']}\nThe password is shown only once.")

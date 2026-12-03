"""Slice 1.6 step 2: restrict auth_user/app_user to their own Cloud SQL database, then verify it.

Run through deploy/setup-cloudsql.ps1, which starts the Cloud SQL Auth Proxy and supplies the
passwords as environment variables. Nothing here prints a password.
"""

import os
import sys

import psycopg
from psycopg import sql

HOST = "127.0.0.1"
PORT = int(os.environ.get("CLOUDSQL_PROXY_PORT", "5433"))
ADMIN_PW = os.environ["CLOUDSQL_POSTGRES_PASSWORD"]
PAIRS = [("auth_db", "auth_user", os.environ["AUTH_DB_PASSWORD"]), ("app_db", "app_user", os.environ["APP_DB_PASSWORD"])]


def connect(dbname: str, user: str, password: str) -> psycopg.Connection:
    return psycopg.connect(host=HOST, port=PORT, dbname=dbname, user=user, password=password, autocommit=True, connect_timeout=10)


def try_exec(conn: psycopg.Connection, stmt: sql.Composable, label: str) -> bool:
    try:
        conn.execute(stmt)
        print(f"  ok    {label}")
        return True
    except psycopg.Error as e:
        print(f"  skip  {label}: {e.diag.message_primary or type(e).__name__}")
        return False


def can_connect(dbname: str, user: str, password: str) -> bool:
    try:
        with connect(dbname, user, password) as c:
            c.execute("SELECT 1")
        return True
    except psycopg.OperationalError:
        return False


def main() -> int:
    with connect("postgres", "postgres", ADMIN_PW) as admin:
        print("Before:")
        for db, user, _ in PAIRS:
            owner = admin.execute(
                "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = %s", (db,)
            ).fetchone()[0]
            superuser_member = admin.execute(
                "SELECT pg_has_role(%s, 'cloudsqlsuperuser', 'MEMBER')", (user,)
            ).fetchone()[0]
            print(f"  {db}: owner={owner}; {user} in cloudsqlsuperuser={superuser_member}")

        print("Applying:")
        for db, user, _ in PAIRS:
            ident_db, ident_user = sql.Identifier(db), sql.Identifier(user)
            # Cloud SQL's postgres is not a true superuser: it must be a member of the new owner role.
            try_exec(admin, sql.SQL("GRANT {} TO postgres").format(ident_user), f"GRANT {user} TO postgres")
            owned = try_exec(admin, sql.SQL("ALTER DATABASE {} OWNER TO {}").format(ident_db, ident_user), f"ALTER DATABASE {db} OWNER TO {user}")
            if not owned:
                try_exec(admin, sql.SQL("GRANT CONNECT, TEMP ON DATABASE {} TO {}").format(ident_db, ident_user), f"GRANT CONNECT ON DATABASE {db} TO {user}")
            try_exec(admin, sql.SQL("REVOKE CONNECT ON DATABASE {} FROM PUBLIC").format(ident_db), f"REVOKE CONNECT ON DATABASE {db} FROM PUBLIC")
            # gcloud-created users are cloudsqlsuperuser members, which would let them into every database.
            try_exec(admin, sql.SQL("REVOKE cloudsqlsuperuser FROM {}").format(ident_user), f"REVOKE cloudsqlsuperuser FROM {user}")

    for db, user, _ in PAIRS:
        with connect(db, "postgres", ADMIN_PW) as c:
            try_exec(c, sql.SQL("GRANT ALL ON SCHEMA public TO {}").format(sql.Identifier(user)), f"[{db}] GRANT ALL ON SCHEMA public TO {user}")

    print("Verify:")
    ok = True
    for db, user, pw in PAIRS:
        for other_db, _, _ in PAIRS:
            expected = other_db == db
            actual = can_connect(other_db, user, pw)
            status = "ok  " if actual == expected else "FAIL"
            ok &= actual == expected
            print(f"  {status}  {user} -> {other_db}: {'connects' if actual else 'refused'} (expected {'connects' if expected else 'refused'})")
    print("Isolation OK." if ok else "Isolation NOT complete - see FAIL lines above.")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())

"""Mac/Linux: take a consistent snapshot and verify it in an isolated PostgreSQL.
Never pass a connection string as an argv parameter or put the dump in git.
"""
import datetime
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess as sp
import sys
import time
from urllib.parse import urlsplit, unquote

IMAGE = "postgres:18-alpine"
TABLES = (
    "orders", "order_items", "users", "products", "suppliers",
    "daily_checklists", "daily_checklist_entries", "writeoffs",
    "kitchen_employees", "writeoff_prices", "push_subscriptions", "alembic_version",
)
# Compare all records, including unsubmitted checklists. Only aggregate counts
# are written to the manifest. Never log individual rows or SQL error details.
SQL = " UNION ALL ".join(
    f"""SELECT '{table}',count(*),md5(coalesce(string_agg(md5(to_jsonb(t)::text), ''
        ORDER BY md5(to_jsonb(t)::text)),'')) FROM public.{table} AS t"""
    for table in TABLES
)
SETTINGS = "SET TIME ZONE 'UTC'; SET extra_float_digits=3; "


def parse(lines):
    result = {}
    for line in lines:
        k, n, checksum = line.strip().split("|")
        result[k] = (int(n), checksum)
    if set(result) != set(TABLES):
        raise RuntimeError("Неполный набор таблиц")
    return result


def source_args(url, network=None):
    p = urlsplit(url)
    if p.scheme not in ("postgres", "postgresql") or not p.username or not p.password or not p.hostname or len(p.path) < 2:
        raise ValueError("Нужен адрес PostgreSQL с логином, паролем и именем базы")
    tunnel = p.hostname == "host.docker.internal" and p.port == 58416
    if network is None and not (tunnel or p.hostname.endswith(".proxy.rlwy.net")):
        raise ValueError("Ожидается DATABASE_PUBLIC_URL с внешним хостом Railway *.proxy.rlwy.net")
    parts = [p.hostname, str(p.port or 5432), unquote(p.username), unquote(p.password), unquote(p.path[1:])]
    if any("\n" in part or "\r" in part or "\0" in part for part in parts):
        raise ValueError("Неверный формат адреса")
    # Keep secrets out of process arguments and docker inspect.
    prefix = ["docker", "run", "--rm", "-i", "--read-only", "--cap-drop=ALL",
              "-e", "PGCONNECT_TIMEOUT=15", "-e", "PGSSLMODE=" + ("disable" if network else "require"),
              "-e", "PGOPTIONS=-c default_transaction_read_only=on"]
    if network:
        prefix += ["--network", network]
    script = 'for k in PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE; do IFS= read -r "$k" || exit 1; export "$k"; done; exec "$@"'
    return prefix + [IMAGE, "sh", "-ec", script, "client"], "\n".join(parts) + "\n"


def export(url, output, network=None):
    if urlsplit(url).hostname == "127.0.0.1":
        return export_native(url, output)
    prefix, auth = source_args(url, network)
    with sp.Popen(prefix + ["psql", "-XqAt", "-v", "ON_ERROR_STOP=1"], text=True,
                  stdin=sp.PIPE, stdout=sp.PIPE, stderr=sp.DEVNULL) as reader:
        reader.stdin.write(auth + "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\n" + SETTINGS +
                           "SELECT pg_export_snapshot();\n" + SQL + ";\n")
        reader.stdin.flush()
        try:
            snapshot = reader.stdout.readline().strip()
            if not re.fullmatch(r"[A-Fa-f0-9-]+", snapshot):
                raise RuntimeError("Нет подключения к базе. Проверьте внешний адрес PostgreSQL и TLS")
            original = parse(reader.stdout.readline() for _ in TABLES)
            sp.run(prefix + ["pg_dump", "--no-owner", "--no-acl", "-Fc", "--snapshot", snapshot],
                   input=auth.encode(), stdout=output, stderr=sp.DEVNULL, check=True, timeout=600)
        finally:
            reader.stdin.close()
    return original


def export_native(url, output):
    p = urlsplit(url)
    if p.port != 58416 or p.hostname != "127.0.0.1":
        raise ValueError("Ожидается локальный туннель к Railway")
    auth = os.environ.copy()
    auth.update(PGHOST=p.hostname, PGPORT=str(p.port), PGUSER=unquote(p.username),
                PGPASSWORD=unquote(p.password), PGDATABASE=unquote(p.path[1:]),
                PGCONNECT_TIMEOUT="15", PGSSLMODE="require",
                PGOPTIONS="-c default_transaction_read_only=on")
    with sp.Popen(["/opt/homebrew/opt/libpq/bin/psql", "-XqAt", "-v", "ON_ERROR_STOP=1"],
                  text=True, stdin=sp.PIPE, stdout=sp.PIPE, stderr=sp.DEVNULL, env=auth) as reader:
        reader.stdin.write("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\n" + SETTINGS +
                           "SELECT pg_export_snapshot();\n" + SQL + ";\n")
        reader.stdin.flush()
        try:
            snapshot = reader.stdout.readline().strip()
            if not re.fullmatch(r"[A-Fa-f0-9-]+", snapshot):
                raise RuntimeError("Туннель к базе не отвечает")
            original = parse(reader.stdout.readline() for _ in TABLES)
            sp.run(["/opt/homebrew/opt/libpq/bin/pg_dump", "--no-owner", "--no-acl", "-Fc",
                    "--snapshot", snapshot], stdout=output, stderr=sp.DEVNULL,
                   check=True, timeout=600, env=auth)
        finally:
            reader.stdin.close()
    return original


def verify(file, original):
    name = "kitchen-check-" + secrets.token_hex(6)
    sp.run(["docker", "run", "-d", "--rm", "--network", "none", "--name", name,
            "--tmpfs", "/var/lib/postgresql:rw", "-e", "POSTGRES_HOST_AUTH_METHOD=trust",
            IMAGE], check=True, stdout=sp.DEVNULL)
    try:
        for _ in range(90):
            if sp.run(["docker", "exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"],
                      stdout=sp.DEVNULL).returncode == 0:
                break
            time.sleep(1)
        else:
            raise RuntimeError("Тестовая база не запустилась")
        with file.open("rb") as stream:
            sp.run(["docker", "exec", "-i", name, "pg_restore", "-U", "postgres", "-d", "postgres",
                    "--single-transaction", "--no-owner", "--no-acl"], stdin=stream, stderr=sp.DEVNULL, check=True)
        result = sp.check_output(["docker", "exec", name, "psql", "-XqAt", "-U", "postgres", "-c",
                                  SETTINGS + SQL], text=True)
        if parse(result.splitlines()) != original:
            raise RuntimeError("Содержимое таблиц после восстановления отличается от источника")
    finally:
        sp.run(["docker", "stop", "-t", "5", name], check=True, stdout=sp.DEVNULL)


def backup(folder, url, network=None):
    os.umask(0o077)
    folder = folder.resolve()
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    if folder.stat().st_mode & 0o077 or any((f / ".git").exists() for f in (folder, *folder.parents)):
        raise ValueError("Выберите отдельный закрытый каталог вне Git")
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    output = folder / ("kitchen-" + stamp + "-" + secrets.token_hex(3) + ".dump")
    pending = output.with_suffix(".partial")
    with pending.open("xb") as file:
        original = export(url, file, network)
        file.flush()
        os.fsync(file.fileno())
    verify(pending, original)
    with pending.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    pending.rename(output)
    counts = {table: value[0] for table, value in original.items()}
    manifest = dict(rows=counts, sha256=digest, verified=True, utc=stamp)
    output.with_suffix(".json").write_text(json.dumps(manifest, indent=2))
    print(output, counts, flush=True)


if __name__ == "__main__":
    try:
        backup(Path(sys.argv[1]), getpass.getpass("DATABASE_PUBLIC_URL (ввод скрыт) → ").strip())
    except (ValueError, RuntimeError, sp.SubprocessError, OSError) as exc:
        print("Копия не проверена.", str(exc) if isinstance(exc, RuntimeError) else type(exc).__name__)
        sys.exit(1)

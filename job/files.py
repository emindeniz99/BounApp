"""Read the data directory; validate and write its files.

Every file is checked against its schema in schema/ before it is written,
and written the same way every time (sorted keys, UTF-8, one trailing
newline), so a run that finds nothing new leaves the directory unchanged.
"""

import datetime
import json
import urllib.parse
from pathlib import Path

import jsonschema
from referencing import Registry, Resource

SCHEMAS = Path(__file__).with_name("schema")


def dump(data):
    return json.dumps(data, ensure_ascii=False, indent=1, sort_keys=True) + "\n"


def _format_checker():
    # jsonschema checks "uri" and "date-time" only with optional packages
    # installed; these two checks keep the job's dependencies small.
    checker = jsonschema.FormatChecker(formats=())

    @checker.checks("uri")
    def uri(value):
        if not isinstance(value, str):
            return True
        parts = urllib.parse.urlsplit(value)
        return bool(parts.scheme and parts.netloc)

    @checker.checks("date-time", raises=ValueError)
    def date_time(value):
        return not isinstance(value, str) or datetime.datetime.fromisoformat(value).tzinfo is not None

    return checker


def validators():
    """{schema file name: validator}; the schemas' $ids resolve each other."""
    schemas = {p.name: json.loads(p.read_text(encoding="utf-8")) for p in sorted(SCHEMAS.glob("*.schema.json"))}
    registry = Registry().with_resources((s["$id"], Resource.from_contents(s)) for s in schemas.values())
    checker = _format_checker()
    return {
        name: jsonschema.Draft202012Validator(schema, registry=registry, format_checker=checker)
        for name, schema in schemas.items()
    }


class Store:
    def __init__(self, root):
        self.root = Path(root)
        self.validators = validators()
        self.changed = []  # paths written or deleted this run, relative to root

    def read(self, rel):
        path = self.root / rel
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None

    def day_files(self):
        """{date: day} for every day file."""
        return {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted(self.root.glob("days/*/*-*-*.json"))}

    def check(self, rel, data, schema):
        errors = list(self.validators[schema].iter_errors(data))
        if errors:
            first = min(errors, key=lambda e: list(map(str, e.absolute_path)))
            where = "/".join(map(str, first.absolute_path)) or "top level"
            raise ValueError(f"{rel} breaks {schema} at {where}: {first.message[:200]}")

    def write(self, rel, data, schema):
        """Validate, then write if the bytes differ; True when written."""
        self.check(rel, data, schema)
        return self.write_bytes(rel, dump(data).encode("utf-8"))

    def write_bytes(self, rel, data):
        path = self.root / rel
        if path.exists() and path.read_bytes() == data:
            return False
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        self.changed.append(rel)
        return True

    def delete(self, rel):
        (self.root / rel).unlink()
        self.changed.append(rel)

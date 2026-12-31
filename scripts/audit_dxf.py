#!/usr/bin/env python3
"""Audit an OpenCAD-exported DXF with ezdxf.

Exits non-zero if the file cannot be read or if the auditor reports any
errors *or* applies any fixes, so CI enforces a clean round trip.

Usage:
    pip install ezdxf
    python scripts/audit_dxf.py path/to/file.dxf
"""

from __future__ import annotations

import sys


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("usage: audit_dxf.py <file.dxf>", file=sys.stderr)
        return 2

    try:
        import ezdxf
    except ImportError:
        print("ezdxf is required: pip install ezdxf", file=sys.stderr)
        return 2

    path = argv[1]
    try:
        doc = ezdxf.readfile(path)
    except Exception as exc:  # noqa: BLE001 - report any read failure as invalid
        print(f"FAIL: could not read {path}: {exc}", file=sys.stderr)
        return 1

    auditor = doc.audit()
    errors = list(auditor.errors)
    fixes = list(auditor.fixes)

    print(f"DXF version: {doc.dxfversion} ({doc.acad_release})")
    print(f"Model-space entities: {len(doc.modelspace())}")
    print(f"Audit errors: {len(errors)}")
    print(f"Audit fixes: {len(fixes)}")

    for error in errors[:50]:
        print(f"  ERROR {getattr(error, 'code', '?')}: {error}")
    for fix in fixes[:50]:
        print(f"  FIX {getattr(fix, 'code', '?')}: {fix}")

    if errors or fixes:
        print("FAIL: DXF audit reported errors or required fixes.", file=sys.stderr)
        return 1

    print("PASS: DXF audit clean (0 errors, 0 fixes).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))

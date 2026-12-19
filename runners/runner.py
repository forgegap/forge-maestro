"""MaestroAI's desktop worker boundary. This file uses only the standard library."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from runtime import launch, output, progress, runtime_for, validate


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["prepare", "train", "synthesize", "compose"])
    parser.add_argument("--request", required=True, type=Path)
    parser.add_argument("--worker", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    try:
        request = json.loads(args.request.read_text(encoding="utf-8"))
        if args.action == "compose":
            from composition import compose

            output("result", audioPath=compose(request, Path(__file__).resolve()))
            return
        request = validate(request, args.action)
        if args.worker:
            from engines import execute

            output("result", **execute(args.action, request))
            return
        if args.action == "prepare":
            progress("Checking local model files")
        runtime = runtime_for(request)
        launch([
            runtime,
            "-u",
            str(Path(__file__).resolve()),
            args.action,
            "--request",
            str(args.request.resolve()),
            "--worker",
        ], report_worker=True)
    except (Exception, KeyboardInterrupt) as error:
        more = f"{type(error).__name__}: {error}" if str(error) else type(error).__name__
        output("error", message=more)
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()

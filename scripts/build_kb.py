"""
Build a JSONL knowledge base file from a CSV for OpenAI's Assistants API.

The CSV is expected to have at least these columns:
  intent_key, question, answer
Optional columns are concatenated into the chunk text.

The output JSONL is what gets uploaded to OpenAI as a file_search source.

Usage:
  python scripts/build_kb.py --input examples/sample-kb.csv --output build/kb.jsonl
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
from pathlib import Path


REQUIRED_COLUMNS = {"intent_key", "question", "answer"}


def build_chunk(row: dict[str, str]) -> dict[str, object]:
    intent = row.get("intent_key", "").strip()
    question = row.get("question", "").strip()
    answer = row.get("answer", "").strip()

    if not (intent and question and answer):
        return {}

    extras = [
        f"{key}: {value}"
        for key, value in row.items()
        if key not in REQUIRED_COLUMNS and value and value.strip()
    ]

    body = "\n".join(
        [
            f"Intent: {intent}",
            f"Question: {question}",
            f"Answer: {answer}",
            *extras,
        ]
    )

    return {
        "text": body,
        "metadata": {
            "intent_key": intent,
            **{
                key: value
                for key, value in row.items()
                if key not in REQUIRED_COLUMNS and value
            },
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, help="Path to the source CSV.")
    parser.add_argument(
        "--output",
        default="build/kb.jsonl",
        help="Path for the generated JSONL file.",
    )
    args = parser.parse_args()

    input_path = Path(args.input)
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    if not input_path.exists():
        print(f"❌ Input not found: {input_path}", file=sys.stderr)
        return 1

    with input_path.open(newline="", encoding="utf-8") as src:
        reader = csv.DictReader(src)
        missing = REQUIRED_COLUMNS - set(reader.fieldnames or [])
        if missing:
            print(
                f"❌ CSV is missing required columns: {sorted(missing)}",
                file=sys.stderr,
            )
            return 1

        written = 0
        with output_path.open("w", encoding="utf-8") as dst:
            for row in reader:
                chunk = build_chunk(row)
                if chunk:
                    dst.write(json.dumps(chunk) + "\n")
                    written += 1

    size = os.path.getsize(output_path)
    print(f"✅ Wrote {written} chunks to {output_path} ({size:,} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

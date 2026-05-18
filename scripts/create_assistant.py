"""
Create an OpenAI Assistant with file_search backed by a vector store.

Steps:
  1. Upload the JSONL file produced by build_kb.py.
  2. Create a vector store and attach the file.
  3. Create an Assistant with the file_search tool.
  4. Save IDs to assistant_config.json for n8n.

Usage:
  python scripts/create_assistant.py --file build/kb.jsonl --name "Demo Bot"
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from datetime import datetime
from pathlib import Path

try:
    from openai import OpenAI
except ImportError:
    print("❌ The `openai` package is required. Run: pip install openai", file=sys.stderr)
    raise

try:
    from dotenv import load_dotenv

    load_dotenv(".env.local")
    load_dotenv()
except ImportError:
    pass


DEFAULT_INSTRUCTIONS = """You are a helpful assistant. Use the file_search tool to find
answers in the knowledge base before responding. If you cannot find an answer, say so
plainly and suggest the user contact a human. Keep replies short and conversational."""


def get_client() -> OpenAI:
    key = os.getenv("OPENAI_API_KEY")
    if not key:
        print("❌ OPENAI_API_KEY is not set.", file=sys.stderr)
        sys.exit(1)
    return OpenAI(api_key=key, organization=os.getenv("OPENAI_ORG_ID") or None)


def wait_for_vector_store(client: OpenAI, vector_store_id: str, timeout: int = 120) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        store = client.beta.vector_stores.retrieve(vector_store_id)
        if store.status == "completed":
            return
        if store.status == "failed":
            print("❌ Vector store ingest failed.", file=sys.stderr)
            sys.exit(1)
        time.sleep(2)
    print(f"⚠️  Vector store {vector_store_id} did not finish within {timeout}s.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--file", required=True, help="Path to the JSONL knowledge base.")
    parser.add_argument("--name", default="Knowledge Base Bot", help="Assistant name.")
    parser.add_argument("--model", default="gpt-4o-mini", help="Model for the assistant.")
    parser.add_argument("--instructions", default=DEFAULT_INSTRUCTIONS)
    parser.add_argument(
        "--config-out",
        default="assistant_config.json",
        help="Where to save the IDs for n8n.",
    )
    args = parser.parse_args()

    file_path = Path(args.file)
    if not file_path.exists():
        print(f"❌ File not found: {file_path}", file=sys.stderr)
        return 1

    client = get_client()

    print(f"📤 Uploading {file_path}...")
    uploaded = client.files.create(file=file_path.open("rb"), purpose="assistants")
    print(f"   file_id: {uploaded.id}")

    print("🗂️  Creating vector store...")
    store = client.beta.vector_stores.create(name=f"{args.name} KB")
    client.beta.vector_stores.files.create(vector_store_id=store.id, file_id=uploaded.id)
    print(f"   vector_store_id: {store.id}")
    wait_for_vector_store(client, store.id)

    print(f"🤖 Creating assistant '{args.name}'...")
    assistant = client.beta.assistants.create(
        name=args.name,
        model=args.model,
        instructions=args.instructions,
        tools=[{"type": "file_search"}],
        tool_resources={"file_search": {"vector_store_ids": [store.id]}},
    )
    print(f"   assistant_id: {assistant.id}")

    config = {
        "created_at": datetime.utcnow().isoformat() + "Z",
        "file_id": uploaded.id,
        "vector_store_id": store.id,
        "assistant_id": assistant.id,
        "model": args.model,
        "name": args.name,
    }
    Path(args.config_out).write_text(json.dumps(config, indent=2))
    print(f"💾 Saved → {args.config_out}")
    print("\nNext: copy assistant_id into n8n/assistant-chat.code.js")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

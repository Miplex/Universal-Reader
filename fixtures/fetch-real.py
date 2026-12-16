"""Optional downloads for manual and Playwright QA, never used by the PWA."""
import argparse
import hashlib
from pathlib import Path
from urllib.request import Request, urlopen

samples = [
    ("alice.epub", "https://www.gutenberg.org/cache/epub/11/pg11.epub",
        "625ab7b2388bfdc2252f4154a03469258788c77caa62aeb9727e08d4c55800fa"),
    ("alice.mobi", "https://www.gutenberg.org/cache/epub/11/pg11.mobi",
        "c6de8f83459904177eac2623aa653ef57483ed6968078c8fc3d3171f20e06408"),
    ("frankenstein.txt", "https://www.gutenberg.org/cache/epub/84/pg84.txt",
        "2b97b7f8aad508649481d8dd4f6b54f9b965ddb3ba634e9151c815f537b49e42"),
    ("nist.pdf", "https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-145.pdf",
        "7b0c1a9fdfc67218b8ba2098f448c100c27070db91736b3c87fed63bfa21d418"),
]

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path, help="separate local QA data directory")
    parser.add_argument("--accept-upstream-revision", action="store_true",
                        help="save a new revision from the named source, printing its new SHA-256")
    args = parser.parse_args()
    args.directory.mkdir(parents=True, exist_ok=True)
    cap = 10 * 1024 * 1024
    for name, url, expected in samples:
        path = args.directory / name
        if path.exists():
            if path.stat().st_size > cap:
                raise SystemExit("Unexpected size: " + name)
            content = path.read_bytes()
        else:
            with urlopen(Request(url, headers={"User-Agent": "ReaderQA/1.0"}), timeout=60) as response:
                content = response.read(cap + 1)
        if not 0 < len(content) <= cap:
            raise SystemExit("Unexpected size: " + name)
        actual = hashlib.sha256(content).hexdigest()
        if actual != expected and not args.accept_upstream_revision:
            raise SystemExit(f"Unexpected revision of {name}: {actual}. Check the upstream edition first.")
        if not path.exists():
            with path.open("xb") as stream:
                stream.write(content)
        print(actual, path, "(other revision)" if actual != expected else "(verified)")

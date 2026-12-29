"""Check the release tree without logging matches or reading ignored inputs."""

import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORDS = [
    b"HAND" + b"OFF.md",
    b"AG" + b"ENTS.md",
    b"CLA" + b"UDE.md",
    b"." + b"agent",
    b"." + b"claude",
    b"Co-" + b"Authored-By",
    b"Open" + b"AI",
    b"Chat" + b"GPT",
]
PRIVATE = [
    rb"(?:\b[CE]:" + rb"\\|/ho" + rb"me/[\w.-]+/)",
    rb"\b(?:hu" + rb"b|le" + rb"ad|do" + rb"t\d{1,3})\b",
    rb"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b",
    rb"-----BE" + rb"GIN [A-Z ]*PRIVATE KEY",
    rb"\bgh" + rb"[pousr]_[A-Za-z0-9]{30,}",
    rb"\bAK" + rb"IA[A-Z0-9]{16}\b",
]
MARKERS = re.compile(b"|".join([*(re.escape(word) for word in WORDS), *PRIVATE]), re.I)


def test_public_tree():
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
    for index, name in enumerate(filter(None, tracked.split(b"\0")), start=1):
        assert MARKERS.search(name) is None, f"Private marker in tracked path {index}"
        path = ROOT / name.decode()
        assert path.name != "." + "env" and not path.name.startswith("." + "env."), path
        assert not name.startswith(b"sour" + b"ce/"), path
        raw = path.read_bytes()
        assert MARKERS.search(raw) is None, f"Private marker in {name.decode()}"

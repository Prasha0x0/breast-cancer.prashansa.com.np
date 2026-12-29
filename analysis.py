"""Rebuild the experiment, or export the saved result tables."""

import argparse
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))
from threadpoolctl import threadpool_limits
from experiment import compute
from publish_results import publish
from report import report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["run", "export"])
    args = parser.parse_args()
    if args.action == "run":
        with TemporaryDirectory() as tmp, threadpool_limits(1):
            directory = Path(tmp)
            compute(directory)
            report(directory)
    publish()


if __name__ == "__main__":
    main()

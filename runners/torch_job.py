"""Run a pinned trainer with a single-process audio loader."""

import runpy
from pathlib import Path
import sys


def main():
    from torch.utils import data

    if sys.argv[1] == "--cpu":
        import torch

        # This switch affects only the isolated trainer process. The upstream
        # trainer otherwise selects Metal on Macs where Torch reports it.
        torch.backends.mps.is_available = lambda: False
        torch.cuda.is_available = lambda: False
        del sys.argv[1]

    class LocalDataLoader(data.DataLoader):
        def __init__(self, *args, **kwargs):
            # A voice dataset streams small WAV files. Loading inline also avoids
            # the Torch shared-memory pool and extra interpreters on desktop.
            kwargs.update(num_workers=0, persistent_workers=False, prefetch_factor=None)
            super().__init__(*args, **kwargs)

    data.DataLoader = LocalDataLoader
    if sys.argv[1] == "-m":
        module, *arguments = sys.argv[2:]
        sys.argv[:] = [module, *arguments]
        runpy.run_module(module, run_name="__main__", alter_sys=True)
    else:
        entrypoint, *arguments = sys.argv[1:]
        path = Path(entrypoint).resolve()
        sys.path.insert(0, str(path.parent))
        sys.argv[:] = [str(path), *arguments]
        runpy.run_path(str(path), run_name="__main__")


if __name__ == "__main__":
    main()

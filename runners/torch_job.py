"""Run a pinned trainer with a single-process audio loader."""

from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import runpy
import sys


def main():
    from torch.utils import data

    force_cpu = sys.argv[1] == "--cpu"
    if force_cpu:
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
        if force_cpu:
            from torch import device

            # Change the pinned Qwen trainer's selection without changing how
            # Transformers or other imports detect the available Torch devices.
            spec = spec_from_file_location("maestro_qwen_trainer", path)
            if spec is None or spec.loader is None:
                raise RuntimeError("ForgeMaestro could not load the Qwen trainer.")
            trainer = module_from_spec(spec)
            spec.loader.exec_module(trainer)
            trainer.pick_device = lambda: device("cpu")
            trainer.main()
        else:
            runpy.run_path(str(path), run_name="__main__")


if __name__ == "__main__":
    main()

"""One SiteBOM processing writer across web requests, timers, and restarts."""

import os
import time
from contextlib import contextmanager
from pathlib import Path


@contextmanager
def processing_lock(path, timeout_seconds=3600):
    """Wait for the previous process; the OS releases the lock after a crash."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('a+b') as stream:
        if os.name == 'nt':
            import msvcrt
            if not stream.tell():
                stream.write(b'\0')
                stream.flush()
            deadline = time.monotonic() + timeout_seconds
            while True:
                stream.seek(0)
                try:
                    msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
                    break
                except OSError:
                    if time.monotonic() >= deadline:
                        raise TimeoutError(f'SiteBOM processing lock timed out: {path}')
                    time.sleep(0.25)
        else:
            import fcntl
            deadline = time.monotonic() + timeout_seconds
            while True:
                try:
                    fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    break
                except BlockingIOError:
                    if time.monotonic() >= deadline:
                        raise TimeoutError(f'SiteBOM processing lock timed out: {path}')
                    time.sleep(0.25)
        try:
            yield
        finally:
            if os.name == 'nt':
                stream.seek(0)
                msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(stream, fcntl.LOCK_UN)

"""The processor must wait when another process already owns the job."""

import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from processing_lock import processing_lock  # noqa: E402


class ProcessingLockTests(unittest.TestCase):
    def test_second_process_waits_for_first_to_finish(self):
        with tempfile.TemporaryDirectory() as temporary:
            lock_path = Path(temporary) / 'processing.lock'
            script = ('import sys,time\n'
                      'from processing_lock import processing_lock\n'
                      'with processing_lock(sys.argv[1]):\n'
                      '    print("locked",flush=True)\n'
                      '    time.sleep(0.8)\n')
            env = {**os.environ, 'PYTHONPATH': str(ROOT / 'scripts')}
            first = subprocess.Popen([sys.executable, '-c', script, str(lock_path)],
                                     stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                     text=True, env=env)
            try:
                self.assertEqual(first.stdout.readline().strip(), 'locked')
                start = time.monotonic()
                with processing_lock(lock_path, timeout_seconds=3):
                    waited = time.monotonic() - start
                self.assertGreaterEqual(waited, 0.5)
                self.assertEqual(first.wait(timeout=3), 0, first.stderr.read())
            finally:
                if first.poll() is None:
                    first.kill()
                    first.wait(timeout=3)
                first.stdout.close()
                first.stderr.close()


if __name__ == '__main__':
    unittest.main()

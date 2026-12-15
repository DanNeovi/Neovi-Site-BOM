"""Serialize private Site BOM comparisons from the scheduler and manual runner."""

import os
import subprocess
from pathlib import Path

from processing_lock import processing_lock


if __name__ == '__main__':
    default_state = Path(os.environ.get('LOCALAPPDATA', str(Path.home()))) / 'Neovi' / 'SiteBOM'
    state = Path(os.environ.get('SITE_BOM_STATE_DIR', str(default_state)))
    with processing_lock(state / 'shared-review.lock'):
        script = Path(__file__).with_name('sync-live-source.mjs')
        raise SystemExit(subprocess.call(['node', str(script)]))

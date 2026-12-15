"""Run Monroe's verified pipeline and source-only intake for other projects."""

import argparse
import os
import subprocess
import sys

from auto_process_monroe import ROOT, STATE, process as process_monroe
from project_intake import process_all
from project_registry import SITE_ROOT, load
from processing_lock import processing_lock


def review_shared_bom():
    subprocess.run([sys.executable, str(ROOT / 'scripts/review-shared-bom.py')], cwd=ROOT, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--skip-monroe', action='store_true', help='Audit project intake only')
    parser.add_argument('--private-only', action='store_true',
                        help='Process private exports without reading the shared BOM')
    args = parser.parse_args()
    with processing_lock(STATE.parent / 'processing.lock'):
        process_projects(args)


def process_projects(args):
    projects = load(SITE_ROOT)['projects']
    errors = []
    if not args.skip_monroe and any(p['id'] == 'monroe' for p in projects):
        try:
            process_monroe(index_drawings=os.environ.get('SITE_BOM_SKIP_DRAWING_INDEX') != '1')
            if not args.private_only:
                review_shared_bom()
        except Exception as error:
            errors.append(('monroe', error))
    errors.extend(process_all(SITE_ROOT, projects))
    for project_id, error in errors:
        print(f'{project_id}: {error}', file=sys.stderr)
    if errors:
        raise SystemExit(1)
    print(f'Checked {len(projects)} SiteBOM project(s).')


if __name__ == '__main__':
    main()

"""Vision gateway adapter for the shared Lab contact catalog."""
import json
from pathlib import Path

CATALOG = json.loads(Path(__file__).with_suffix('.json').read_text())
OPTIONS = {row['id']: row for row in CATALOG}


def with_contacts(payload, owner, pool, selection=None):
    """Only decorate jobs already returned by the owner-scoped upstream."""
    jobs = payload.get('jobs') or ([payload['job']] if payload.get('job') else [])
    if not jobs:
        return payload
    ids = [str(job['id']) for job in jobs]
    with pool.connection() as db:
        if selection:
            if len(ids) != 1:
                raise ValueError('Expected one uploaded clip')
            db.execute(
                'INSERT INTO vision_clip_contacts(owner_id,job_id,contact_id) '
                'VALUES(%s,%s,%s) ON CONFLICT DO NOTHING',
                (str(owner), ids[0], selection['id']),
            )
        rows = db.execute(
            'SELECT job_id,contact_id FROM vision_clip_contacts '
            'WHERE owner_id=%s AND job_id=ANY(%s)', (str(owner), ids)
        ).fetchall()
    lookup = {row['job_id']: row['contact_id'] for row in rows}
    for job in jobs:
        selected = OPTIONS.get(lookup.get(str(job['id'])))
        if not selected:
            # A legacy generic clip gives no evidence of shot or side.
            selected = next((row for row in CATALOG if row['variant']=='Standard'
                             and row['processor'] == job.get('shot')
                             and row['processor'] != 'otro'), OPTIONS['unknown.unknown'])
        job['classification'] = selected
    return payload

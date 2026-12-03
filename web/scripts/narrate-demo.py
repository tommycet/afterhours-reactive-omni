#!/usr/bin/env python3
"""Generate the approved generic narration with measured word timings.
Run: uv run --with edge-tts python web/scripts/narrate-demo.py
Audio is cached by script/voice/rate hash; no credentials are used.
"""
import asyncio
import hashlib
import json
from pathlib import Path
import subprocess
import edge_tts

ROOT = Path(__file__).resolve().parents[2]
PLAN = ROOT / 'evidence/demo/narrated/storyboard.json'
OUT = ROOT / 'evidence/demo/narrated/audio'

async def main():
    plan = json.loads(PLAN.read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    measured = []
    for scene in plan['scenes']:
        stamp = hashlib.sha256(json.dumps([scene['text'], plan['voice']], sort_keys=True).encode()).hexdigest()
        audio = OUT / f"{scene['id']}.mp3"
        timing = audio.with_suffix('.json')
        if not timing.exists() or json.loads(timing.read_text()).get('inputSha256') != stamp:
            words = []
            communicate = edge_tts.Communicate(scene['text'], plan['voice']['name'], rate=plan['voice']['rate'], boundary='WordBoundary')
            with audio.open('wb') as target:
                async for item in communicate.stream():
                    if item['type'] == 'audio': target.write(item['data'])
                    elif item['type'] == 'WordBoundary':
                        words.append({'text':item['text'], 'start':item['offset']/1e7, 'duration':item['duration']/1e7})
            timing.write_text(json.dumps({'inputSha256':stamp, 'words':words}, indent=2)+'\n')
        duration = float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(audio)]))
        measured.append({**scene, 'duration':duration, 'audio':str(audio.relative_to(ROOT)), 'words':json.loads(timing.read_text())['words']})
        print(scene['id'], duration, flush=True)
    (OUT.parent/'narration.json').write_text(json.dumps({'voice':plan['voice'], 'scenes':measured}, indent=2)+'\n')
    print('Speech duration:',round(sum(s['duration'] for s in measured),3))

asyncio.run(main())

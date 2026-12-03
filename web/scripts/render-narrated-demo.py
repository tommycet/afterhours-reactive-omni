#!/usr/bin/env python3
"""Render continuous capture and measured speech into an accessible MP4.
Run after record-narrated-demo.mjs: python3 web/scripts/render-narrated-demo.py
"""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import textwrap
ROOT=Path(__file__).resolve().parents[2]
WORK=Path(os.environ.get('DEMO_WORK_DIR','/root/.hermes/cache/scratch/afterhours-narrated'))
DATA=ROOT/'evidence/demo/narrated'
OUT=ROOT/'web/public/demo/afterhours-demo-narrated.mp4'

def run(args):
    print('Running:',args[0],flush=True)
    result=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    if result.returncode: raise RuntimeError(result.stderr[-6000:])
    return result.stderr

def stamp(t,ass=False):
    h=int(t//3600);m=int(t%3600//60);s=t%60
    return f'{h}:{m:02}:{s:05.2f}' if ass else f'{h:02}:{m:02}:{s:06.3f}'.replace('.',',')

def main():
    capture=json.loads((DATA/'capture.json').read_text());duration=capture['duration']
    if duration>=180: raise ValueError('Video must remain under 180 seconds')
    subtitles=[]
    transcript=['# AFTERHOURS — narrated demo','', 'AI-generated narration: generic en-GB-RyanNeural voice. Screen capture uses the real production app, recorded tests and historical public receipts.','']
    for scene in capture['scenes']:
        original=scene['text'].split()
        words=scene['words']; token=0; restored=[]
        # Recover script punctuation only when the boundary token matches the script.
        norm=lambda s:re.sub('[^a-z0-9]','',s.lower())
        for word in words:
            value=word['text']
            if token<len(original) and norm(original[token])==norm(value):
                value=original[token];token+=1
            restored.append({**word,'text':value})
        if token!=len(original):raise ValueError(f"Speech/text mismatch in {scene['id']}: {token}/{len(original)}")
        group=[]
        for i,word in enumerate(restored):
            group.append(word)
            text=' '.join(w['text'] for w in group)
            elapsed=word['start']+word['duration']-group[0]['start']
            if text.endswith(('.', '?', '!')) or len(text)>128 or elapsed>=7.5 or i==len(restored)-1:
                start=scene['start']+group[0]['start']; end=scene['start']+word['start']+word['duration']+.12
                subtitles.append({'start':start,'end':min(scene['end'],end),'text':text,'scene':scene['id']});group=[]
        transcript.extend([f"## {scene['start']:.2f}s — {scene['id']}",'',scene['text'],''])
    for current,nxt in zip(subtitles,subtitles[1:]):current['end']=min(current['end'],nxt['start']-.015)
    ass=['[Script Info]','ScriptType: v4.00+','PlayResX: 1920','PlayResY: 1080','WrapStyle: 2','','[V4+ Styles]','Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding','Style: Default,DejaVu Sans,40,&H00FFFFFF,&H00FFFFFF,&H20202620,&H20202620,0,0,0,0,100,100,0,0,3,10,0,2,180,180,30,1','','[Events]','Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text']
    srt=[];vtt=['WEBVTT','']
    for i,sub in enumerate(subtitles,1):
        lines=textwrap.wrap(sub['text'],width=76)
        if len(lines)>2:raise ValueError('Caption too long')
        text='\n'.join(lines)
        ass_text=text.replace('\n',r'\N')
        ass.append(f"Dialogue: 0,{stamp(sub['start'],True)},{stamp(sub['end'],True)},Default,,0,0,0,,{ass_text}")
        srt.extend([str(i),f"{stamp(sub['start'])} --> {stamp(sub['end'])}",text,''])
        vtt.extend([f"{stamp(sub['start']).replace(',','.')} --> {stamp(sub['end']).replace(',','.')}",text,''])
    (WORK/'captions.ass').write_text('\n'.join(ass)+'\n')
    (ROOT/'web/public/demo/afterhours-demo-narrated.srt').write_text('\n'.join(srt)+'\n')
    (ROOT/'web/public/demo/afterhours-demo-narrated.vtt').write_text('\n'.join(vtt)+'\n')
    (DATA/'transcript.md').write_text('\n'.join(transcript))
    (DATA/'captions.json').write_text(json.dumps(subtitles,indent=2)+'\n')
    inputs=[]; filters=[]
    for i,scene in enumerate(capture['scenes']):
        inputs.extend(['-i',str(ROOT/scene['audio'])])
        filters.append(f"[{i}:a]aresample=48000,adelay={round(scene['start']*1000)}:all=1[a{i}]")
    filters.append(''.join(f'[a{i}]' for i in range(len(capture['scenes'])))+f'amix=inputs={len(capture["scenes"])}:normalize=0,apad,atrim=duration={duration}[mix]')
    raw=WORK/'narration-raw.wav';voice=WORK/'narration.wav'
    run(['ffmpeg','-hide_banner','-loglevel','error','-y',*inputs,'-filter_complex',';'.join(filters),'-map','[mix]','-c:a','pcm_s16le',str(raw)])
    report=run(['ffmpeg','-hide_banner','-i',str(raw),'-af','loudnorm=I=-16:TP=-1.5:LRA=9:print_format=json','-f','null','-'])
    loudness=json.loads(re.findall(r'\{[^{}]*"input_i"[^{}]*\}',report,re.S)[-1])
    (DATA/'loudness-input.json').write_text(json.dumps(loudness,indent=2)+'\n')
    normalization='loudnorm=I=-16:TP=-1.5:LRA=9:linear=true:'+':'.join(f'{key}={loudness[value]}' for key,value in [('measured_I','input_i'),('measured_TP','input_tp'),('measured_LRA','input_lra'),('measured_thresh','input_thresh'),('offset','target_offset')])
    run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(raw),'-af',normalization,'-ar','48000','-c:a','pcm_s16le',str(voice)])
    run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',str(WORK/'frames.ffconcat'),'-i',str(voice),'-t',str(duration),'-vf',f"fps=30,scale=1920:1080:flags=lanczos,subtitles={WORK/'captions.ass'},format=yuv420p",'-c:v','libx264','-threads','2','-preset','fast','-crf','19','-c:a','aac','-b:a','192k','-movflags','+faststart',str(OUT)])
    run(['ffmpeg','-v','error','-xerror','-i',str(OUT),'-f','null','-'])
    probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(OUT)]))
    measured=float(probe['format']['duration'])
    if abs(measured-duration)>.1 or measured>=180:raise ValueError('Encoded duration mismatch')
    report=run(['ffmpeg','-hide_banner','-i',str(OUT),'-af','loudnorm=I=-16:TP=-1.5:LRA=9:print_format=json','-f','null','-'])
    final_loudness=json.loads(re.findall(r'\{[^{}]*"input_i"[^{}]*\}',report,re.S)[-1])
    if not -17<float(final_loudness['input_i'])<-15:raise ValueError('Speech loudness outside target')
    if float(final_loudness['input_tp'])>-.9:raise ValueError('True peak too high')
    manifest={**{k:v for k,v in capture.items() if k!='frames'},'frameCount':len(capture['frames']),'output':str(OUT.relative_to(ROOT)),'outputSha256':hashlib.sha256(OUT.read_bytes()).hexdigest(),'outputBytes':OUT.stat().st_size,'durationSeconds':measured,'probe':probe,'loudness':final_loudness,'verification':{'fullDecode':True,'under180Seconds':True,'captionsFromWordBoundaries':True,'browserErrors':0,'actualStateAssertions':len([a for a in capture['actions'] if a['type']=='verified-state'])},'publicationStatus':'LOCAL_ONLY_NOT_PUBLISHED'}
    (ROOT/'evidence/demo/recording-manifest-narrated.json').write_text(json.dumps(manifest,indent=2)+'\n')
    print('RENDER COMPLETE',measured,manifest['outputBytes'],manifest['outputSha256'],flush=True)

if __name__=='__main__':main()

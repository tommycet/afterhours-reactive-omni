#!/usr/bin/env python3
"""Inspect decoded video pixels, exact states, caption clock and source hashes."""
import array
import hashlib
import math
import wave
import json
import os
from pathlib import Path
import re
import subprocess
from PIL import Image, ImageChops, ImageDraw, ImageStat
ROOT=Path(__file__).resolve().parents[2]
WORK=Path(os.environ.get('DEMO_WORK_DIR','/root/.hermes/cache/scratch/afterhours-narrated'))
DATA=ROOT/'evidence/demo/narrated'
OUT=ROOT/'web/public/demo/afterhours-demo-narrated.mp4'
QA=ROOT/'evidence/completion/narrated-demo-20261202'
QA.mkdir(parents=True,exist_ok=True)
manifest=json.loads((ROOT/'evidence/demo/recording-manifest-narrated.json').read_text())
capture=json.loads((DATA/'capture.json').read_text())
assert hashlib.sha256(OUT.read_bytes()).hexdigest()==manifest['outputSha256']
for name,digest in capture['sources'].items():assert hashlib.sha256((ROOT/name).read_bytes()).hexdigest()==digest,name
video=next(s for s in manifest['probe']['streams'] if s['codec_type']=='video')
audio=next(s for s in manifest['probe']['streams'] if s['codec_type']=='audio')
assert (video['codec_name'],video['width'],video['height'],video['pix_fmt'],video['r_frame_rate'])==('h264',1920,1080,'yuv420p','30/1')
assert audio['codec_name']=='aac' and int(audio['sample_rate'])==48000
assert abs(float(video['duration'])-float(audio['duration']))<.08
assert 0<float(manifest['durationSeconds'])<180
# Decode the delivered AAC file and measure every supplied word window. This checks
# the final mux clock and catches silent/truncated or clipped speech; it is not ASR.
audio_path=WORK/'delivery-audio.wav'
subprocess.run(['ffmpeg','-v','error','-y','-i',str(OUT),'-vn','-ar','48000','-ac','1','-c:a','pcm_s16le',str(audio_path)],check=True)
with wave.open(str(audio_path),'rb') as stream:
    assert stream.getframerate()==48000 and stream.getnchannels()==1
    pcm=array.array('h');pcm.frombytes(stream.readframes(stream.getnframes()))
    if __import__('sys').byteorder!='little':pcm.byteswap()
    sample_rate=stream.getframerate()
assert abs(len(pcm)/sample_rate-float(audio['duration']))<.03
word_checks=[]
for scene in capture['scenes']:
    for word in scene['words']:
        begin=max(0,int((scene['start']+word['start']-.025)*sample_rate))
        end=min(len(pcm),int((scene['start']+word['start']+word['duration']+.025)*sample_rate))
        chunk=pcm[begin:end]; assert chunk
        rms=math.sqrt(sum(sample*sample for sample in chunk)/len(chunk))/32768
        rms_db=20*math.log10(max(rms,1e-12))
        assert rms_db>-55,(scene['id'],word['text'],rms_db)
        word_checks.append({'scene':scene['id'],'word':word['text'],'start':round(begin/sample_rate,6),'end':round(end/sample_rate,6),'rmsDbfs':round(rms_db,2)})
clipped=sum(abs(sample)>=32767 for sample in pcm)
peak=max(abs(sample) for sample in pcm)/32768
assert clipped==0 and 20*math.log10(peak)<-.9
(DATA/'audio-word-checks.json').write_text(json.dumps({'outputSha256':manifest['outputSha256'],'checkedWordWindows':len(word_checks),'minimumWordRmsDbfs':min(word['rmsDbfs'] for word in word_checks),'peakDbfs':20*math.log10(peak),'clippedSamples':clipped,'wordWindows':word_checks,'scope':'Encoded-speech level and clock checks; not independent speech recognition or a claim of human indistinguishability.','status':'PASS'},indent=2)+'\n')
captions=json.loads((DATA/'captions.json').read_text())
assert all(0<=c['start']<c['end']<manifest['durationSeconds'] for c in captions)
assert all(a['end']<=b['start'] for a,b in zip(captions,captions[1:]))
assert len(capture['scenes'])==11
checks=[]
for index,scene in enumerate(capture['scenes']):
    # Sample after the final interaction in each scene has settled.
    time=scene['end']-1.3
    name=f"{index+1:02}-{scene['id']}"
    target=QA/f'{name}.jpg'
    subprocess.run(['ffmpeg','-v','error','-y','-ss',str(time),'-i',str(OUT),'-frames:v','1','-q:v','2',str(target)],check=True)
    original=max((f for f in capture['frames'] if f['elapsed']<=time),key=lambda f:f['elapsed'])
    with Image.open(WORK/'frames'/original['file']) as a, Image.open(target) as b:
        # Exclude the burned caption area; normalize the scaled encoded frame.
        b=b.resize(a.size,Image.Resampling.LANCZOS)
        crop=(0,75,a.width,740)
        delta=ImageStat.Stat(ImageChops.difference(a.convert('RGB').crop(crop),b.convert('RGB').crop(crop)))
        error=sum(delta.mean)/3
    assert error<7,(name,error)
    ocr=subprocess.check_output(['tesseract',str(target),'stdout','--psm','11'],stderr=subprocess.DEVNULL,text=True)
    checks.append({'scene':scene['id'],'time':time,'decodedFrame':str(target.relative_to(ROOT)),'sourcePixelMeanError':error,'ocr':ocr})
    print(name,round(time,2),'pixel MAE',round(error,3),flush=True)
byid={c['scene']:c for c in checks}
for scene,patterns in {
    'missing-money':['5 MockUSD','Paused'],
    'partial-payment':['2 MockUSD','Paused'],
    'debt-cleared':['0 MockUSD','Closed','Not ready'],
    'request':['0 MockUSD','Closed','Recorded ready','asks to open'],
    'trading-resumes':['0 MockUSD','Active'],
    'honest-timing':['382s','600s','PASS'],
}.items():
    text=re.sub(r'\s+',' ',byid[scene]['ocr'])
    # OCR commonly reads the rendered zero as capital O; exact numeric state
    # is independently asserted against the application's recorded snapshot.
    text=re.sub(r'\bOMockUSD\b', '0 MockUSD', text)
    for pattern in patterns:assert re.sub(r'\s+', '', pattern.lower()) in re.sub(r'\s+', '', text.lower()),(scene,pattern,text)
# Word-boundary audio offsets and final encoded picture must share the capture clock.
for scene in capture['scenes']:
    assert scene['words'][-1]['start']+scene['words'][-1]['duration']<scene['duration']
    assert scene['start']+scene['duration']<=capture['duration']
# Keep the request/acceptance separation in the recorder's asserted chronology.
states=[a for a in capture['actions'] if a['type']=='verified-state']
assert [(s['phase'],s['debt']) for s in states]==[('PAUSED_INSOLVENT',2),('CLOSED',0),('CLOSED',0),('CLOSED',0),('CLOSED',0),('ACTIVE',0)]
assert states[-1]['time']-states[-2]['time']>3
assert len([a for a in capture['actions'] if a['type']=='speech-cue'])>=12
sheet=Image.new('RGB',(1200,((len(checks)+2)//3)*250),'#e9ece5');draw=ImageDraw.Draw(sheet)
for i,check in enumerate(checks):
    with Image.open(ROOT/check['decodedFrame']) as frame:
        frame.thumbnail((390,220));x=(i%3)*400+5;y=(i//3)*250
        sheet.paste(frame,(x,y+25));draw.text((x,y+5),f"{check['time']:.1f}s  {check['scene']}",fill='#202620')
sheet.save(QA/'contact-sheet.jpg',quality=92)
(QA/'encoded-frame-checks.json').write_text(json.dumps({'outputSha256':manifest['outputSha256'],'checks':checks,'assertedStates':states,'captionSegments':len(captions),'audioVideoDurationDelta':float(video['duration'])-float(audio['duration']),'sourceHashesMatch':True,'status':'PASS'},indent=2)+'\n')
subprocess.run(['ffmpeg','-v','error','-y','-ss','1','-i',str(OUT),'-frames:v','1','-q:v','2',str(ROOT/'web/public/demo/afterhours-demo-narrated-poster.jpg')],check=True)
(ROOT/'web/public/demo/transcript.txt').write_text((DATA/'transcript.md').read_text())
print('ENCODED FRAME AND TIMELINE VERIFICATION PASSED',flush=True)

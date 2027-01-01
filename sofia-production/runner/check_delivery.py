"""Short codec integration test using synthetic video and non-speech test noise only."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image
from compose import (edge_prefix,front_guides,RATE,TypeSet,check,check_loudness,encode,inspect_mp4,stills,subtitles,tool)
from delivery import check_review,direction_check,brief_check,cues_for,speech_plan,srt_time,trace_words,check_images
from run_checks import hash_bytes


def fails(fn):
    try:
        fn()
    except ValueError:
        return
    raise ValueError("Bad input passed")


def verify_projection(folder,frames,board):
    # Exercise a wide view and a detail view with the same moving actor.
    fake=folder/"renderer"
    fake.mkdir()
    libs={}
    for name in ("scene.py","library_scene.py","asset_files.py"):
        (fake/name).write_bytes(b'')
        libs[name]=hash_bytes(b'')
    source=lambda name:hash_bytes(Path(__file__).with_name(name).read_bytes())
    meta=dict(version=1,board="local",test=False,fps=24,width=270,actors={"test":[]},
              engine="test",libraries=libs,device="CPU",samples=1,denoising=False,finishes="test",
              renderer=source("render_board.py"),resolver=source("surfaces.mjs"))
    (frames/"receipt.json").write_text(json.dumps(meta))
    for i,s in enumerate(board["shots"],1):
        s.update(index=i,cast=[dict(id="test")],view="wide" if i==1 else "detail",move="slide")
    rows=[dict(frame=n,shot=n//24+1,pose=str(n),image=hash_bytes((frames/f"{n:05d}.png").read_bytes()),
               focus=[.1,.1,.9,.9] if n<24 else [-.15,.1,1.1,.9],seconds=0) for n in range(48)]
    def verify():
        (frames/"frames.jsonl").write_text("".join(json.dumps(r)+"\n" for r in rows))
        return check_images(frames,folder,board,dict(digest="local"))
    result=verify()
    check([b["complete"] for b in result["focusProjection"]]==[True,False],"coverage report")
    shape=[[.13+i*.008,.5] for i in range(87)]
    rows[15]["contour"]=shape
    marked=verify()
    check(marked["frameDigest"]!=result["frameDigest"] and
          marked["focusProjection"][0]["outlinedFrames"]==0,"incomplete edge recorded as visible")
    for row in rows[:24]:
        row["contour"]=shape
    check(verify()["focusProjection"][0]["outlinedFrames"]==24,"complete edge absent")
    for bad in (shape[:40],list(reversed(shape)),shape[:86]+[[.83,float("nan")]],None):
        rows[15]["contour"]=bad
        fails(verify)
    for row in rows[:24]:
        row["contour"]=[]
    rows[23]["focus"][2]=1.005
    fails(verify)
    rows[23]["focus"][2]=.9
    rows[30]["focus"][0]=1.001
    fails(verify)
    rows[30]["focus"][0]=-.15
    rows[12]["image"]="wrong"
    fails(verify)


def verify_glyphs():
    line=[(.05+i*.01,.65) for i in range(87)]
    slope=[(x,y-(.19 if i==86 else .013 if i==85 else 0)) for i,(x,y) in enumerate(line)]
    shown=front_guides([line,slope],540,960)
    check([len(l) for l in shown]==[85,85] and len(line)==87,"terminal edge flicker")
    reflected=[(1-x,y) for x,y in slope][::-1]
    check(front_guides([reflected],1080,1920)==[reflected[2:]],"left side visible")
    check(front_guides([line,[]],540,960)==[[],[]],"partial visibility")
    notch=[(x,y-(.31 if i>24 else 0)) for i,(x,y) in enumerate(line)]
    check(front_guides([notch],540,960)==[notch],"lost interior edge")
    check(edge_prefix(notch,1,540,960)==notch and not edge_prefix(notch,0,540,960),"edge boundaries")
    check(edge_prefix([(0,0),(.5,0),(.5,.75)],.5,1,2)==[(0,0),(.5,0),(.5,.25)],"skipped corner")
    print("PASS 两侧整镜稳定、保留内部转折、按像素距离移动端点")


def main():
    verify_glyphs()
    book={"rows":[{"name":"边桌"},{"name":"床头柜"}]}
    brief=dict(phase="write_script",goal="委托",audience="家庭",platform="试用",
               material={"title":"委托","excerpt":"委托"},production={"stock":["边桌","床头柜"]})
    run=dict(goal="委托",audience="家庭",platform="试用",objects=2)
    check(brief_check(brief,run,book)["catalogueNames"]==2,"brief")
    fails(lambda:brief_check({**brief,"scene":"preset"},run,book))
    fails(lambda:brief_check({**brief,"script":"提前写好"},run,book))
    fails(lambda:brief_check({**brief,"history":[{}]},run,book))
    fails(lambda:brief_check({**brief,"production":{"stock":["床头柜","床头柜"]}},run,book))
    filtered={"rows":[{"name":"边桌","code":"A"},{"name":"床头柜","code":"COMMON"},{"name":"书桌","code":"B"}]}
    selected={**run,"objects":3,"selection":{"series":"A","count":1,"match":"exact","products":[]}}
    prompt={**brief,"product":{"series":"A","matchedBy":"exact","products":[]}}
    check(brief_check(prompt,selected,filtered)["catalogueNames"]==2,"all and only assigned library rows")
    fails(lambda:brief_check(prompt,{**selected,"formula":"remodel"},filtered))
    fails(lambda:brief_check(prompt,run,filtered))
    fails(lambda:brief_check({**prompt,"production":{"stock":["边桌","书桌"]}},selected,filtered))
    fails(lambda:brief_check({**prompt,"production":{"stock":["边桌","床头柜"],"focus":[{"name":"书桌"}]}},selected,filtered))
    board=dict(fps=24,frames=48,shots=[
        dict(caption="先看外形。",frames=24,start=0),
        dict(caption="再看细节。",frames=24,start=24)])
    data=dict(script={"lines":[x["caption"] for x in board["shots"]]},editorial={})
    note=dict(board="f1",script="s2",audio="a3",assessment="稿件复核",soundEdit="校对旁白")
    check_note=lambda doc:check_review(doc,dict(digest="f1",editorial=dict(approval=dict(hash="s2"))),dict(source="a3"))
    check(check_note(note)==note,"review")
    for key in ("board","script","audio"):
        fails(lambda:check_note({**note,key:"unrelated"}))
    fails(lambda:check_note({**note,"soundEdit":"<unsafe>"}))
    fails(lambda:check_note({**note,"assessment":"a"*321}))
    suggestions=[dict(index=1,subject="圆盘",view="detail",move="slide",visual="看表面。",other="private"),
                 dict(index=2,subject="纸盒",view="wide",move="hold",visual="完整入镜。")]
    record=dict(board={"shots":[{**suggestions[0],"visual":"从上方看全貌。","view":"wide"},suggestions[1]]},
                editorial={"repairs":{"fixed":[dict(index=1,reason="缺少可比较的全貌")],"extraCalls":0}})
    result=direction_check(suggestions,record)
    first=result["details"][0]
    check(result["matchedVisuals"]==[2] and result["additionalCalls"]==0 and result["repairsUsed"],"repair receipt")
    check(set(first["revised"])=={"visual","view"} and first["reason"]=="缺少可比较的全貌" and
          first["proposal"]["subject"]=="圆盘" and "other" not in first["proposal"],"camera comparison")
    check(not direction_check(suggestions+suggestions,record)["matchedVisuals"],"ambiguous source")
    check(not direction_check([{"index":True,"visual":"从上方看全貌。"}],record)["matchedVisuals"],"boolean index")
    check(not direction_check([{"subject":"<ignored>","visual":"X"*230}],record)["details"][0]["proposal"],"unsafe fields")
    candidate=dict(lines=data["script"]["lines"],title="测试",idea="测试交付")
    other={**candidate,"lines":["另一段。","无关文字。"]}
    cases=[("write_script",dict(candidates=[candidate,other]))]
    check(trace_words(candidate,cases)["position"]==1,"script source")
    take={"title":candidate["title"],"idea":candidate["idea"],
          "shots":[dict(caption=v) for v in candidate["lines"]]}
    aggregate={**take,"beats":take["shots"]}
    del aggregate["shots"]
    check(trace_words(candidate,[("write_script",{"candidates":[aggregate]})])["lines"]==2,"atomic beats")
    fails(lambda:trace_words(candidate,[("write_script",{**aggregate,"lines":candidate["lines"]})]))
    fails(lambda:trace_words(other,[("write_script",{"candidates":[aggregate]})]))
    directed=[("rewrite_and_direct",take)]
    check(trace_words(candidate,directed)["lines"]==2,"integrated lines")
    alt={**take,"title":other["title"],"idea":other["idea"],
         "shots":[dict(caption=v) for v in other["lines"]]}
    pair=[("rewrite_and_direct",{"takes":[alt,take]})]
    check(trace_words(candidate,pair,2)["position"]==2,"one intact take")
    fails(lambda:trace_words(candidate,pair,1))
    fails(lambda:trace_words(other,pair,2))
    fails(lambda:trace_words(candidate,[("rewrite_and_direct",{"takes":[take],"shots":alt["shots"]})],1))
    fails(lambda:trace_words(other,directed))
    fails(lambda:trace_words({**candidate,"lines":[candidate["lines"][0],other["lines"][1]]},cases))
    fails(lambda:trace_words({**candidate,"idea":"另有改动"},cases))
    fails(lambda:trace_words(candidate,[("direct_approved_script",candidate)]))
    fails(lambda:trace_words(candidate,[("diagnose_board",candidate)]))
    cues=cues_for(board,data)
    check([t["text"] for t in speech_plan(board,data)["transcript"]]==data["script"]["lines"],"cue order")
    check(srt_time(29,24)=="00:00:01,208","timestamp")
    fails(lambda:cues_for(board,{**data,"script":{"lines":["内容已变。"]}}))
    fails(lambda:cues_for(board,{**data,"editorial":{"reading":{"track":[dict(start=2,frames=46,text="先看外形。再看细节。")]}}}))
    pts=np.random.default_rng(51).normal(0,.095,size=RATE*2).astype("<f4")
    silent=pts.copy()
    silent[RATE:]=0
    fails(lambda:check_loudness(silent,cues,board["fps"]))
    with TemporaryDirectory() as temp:
        folder=Path(temp)
        frames=folder/"frames"
        frames.mkdir()
        movie=folder/"film.mp4"
        fontdir=Path("/usr/share/fonts/opentype/noto")
        font=TypeSet(fontdir/"NotoSansCJK-Bold.ttc",fontdir/"NotoSansCJK-Regular.ttc")
        tool("ffmpeg","-f","lavfi","-i","testsrc2=size=270x480:rate=24:duration=2",
             "-start_number",0,"-threads",1,frames/"%05d.png")
        subtitles(folder/"text",cues,270,480,font)
        encode(frames,folder,pts,movie,board)
        clip,voice=inspect_mp4(movie,board,cues)
        check(voice["verified"] and abs(clip["duration"]-2)<.045,"wrong output")
        stills(frames,folder,board)
        with Image.open(folder/"chapters.webp") as im:
            check(im.size==(1200,200),"incorrect chapter geometry")
        verify_projection(folder,frames,board)
        # Visibility must be continuous. A missing/cropped projection in
        # one frame suppresses graphics for that shot, never the captions.
        for s in board["shots"]:
            s["subject"]="测试物件"
        rows=[json.loads(e) for e in (frames/"frames.jsonl").read_text().splitlines()]
        shape=[[.09+i*.009,.54] for i in range(87)]
        for row in rows:
            row["focus"]=[.06,.36,.95,.62]
            row["contour"]=shape
        rows[-1]["contour"]=[]
        (frames/"frames.jsonl").write_text("".join(json.dumps(r)+"\n" for r in rows))
        subtitle=folder/"projection-test"
        subtitles(subtitle,cues,270,480,font,dict(board=board),frames)
        def area(n):
            with Image.open(subtitle/f"{n:05d}.png") as im:
                return im.getchannel("A").crop((0,233,270,283)).getbbox()
        check(area(0) is None and area(21) is not None and area(45) is None,"misplaced or blinking line")
        print("PASS 图形按实际投影绘制，局部丢失时整镜禁用")
        print("PASS 完整画幅、末帧裁切、主体离开画面和错版图像拒绝")
        print("PASS 48 帧测试信号、时间轴、AAC 音量、静音拒绝、字幕与封面")


if __name__=="__main__":
    main()

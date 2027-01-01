"""Audit the actual model, camera, media and reusable geometry of an independent take."""
import json
from pathlib import Path
import re
import unicodedata
from zipfile import ZipFile, ZIP_DEFLATED
from run_checks import hash_bytes, digest


def check(value, reason):
    if not value:
        raise ValueError(reason)


def read(path):
    return json.loads(path.read_bytes())


def write(path, value):
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False, allow_nan=False)+"\n",encoding="utf8")


def cues_for(board, data):
    track=data["editorial"].get("reading",{}).get("track") or [
        dict(text=s["caption"],start=s["start"],frames=s["frames"]) for s in board["shots"]]
    last=0
    for cue in track:
        check(cue["start"]==last and isinstance(cue["frames"],int) and cue["frames"]>0 and
              cue["text"].strip() and "\n" not in cue["text"],"Bad speech timeline")
        last+=cue["frames"]
    check(last==board["frames"] and "".join(c["text"] for c in track)=="".join(data["script"]["lines"]),
          "Speech has to match the entire approved copy")
    return track


def speech_plan(board,data):
    fps=board["fps"]
    # Keep cuts and words intact. Pauses are part of the performance, never
    # filler or extra speech to reach an artificial duration.
    rows=[]
    for c in cues_for(board,data):
        lead=min(.16,c["frames"]/fps*.04)
        tail=min(.2,c["frames"]/fps*.053)
        rows.append(dict(text=c["text"],start=round(c["start"]/fps+lead,3),
                         end=round((c["start"]+c["frames"])/fps-tail,3)))
    return {"seconds":round(board["frames"]/fps,1),"transcript":rows}


def clean(text):
    # Same whitespace and Unicode normalization as sfCreative.normalize.
    return " ".join(unicodedata.normalize("NFC",text).split()) if isinstance(text,str) else ""


def trace_words(script, responses, selected=None):
    """Require a complete match in ONE model response. No cherry-picking."""
    for phase,doc in responses:
        if phase not in ("write_script","rewrite_and_direct"):
            continue
        takes=doc.get("takes")
        if takes is not None:
            if (phase!="rewrite_and_direct" or set(doc)!={"takes"} or
                    not isinstance(takes,list) or not 1<=len(takes)<=2):
                continue
        candidates=takes if takes is not None else doc.get("candidates",[doc])
        if not isinstance(candidates,list):
            continue
        for n,c in enumerate(candidates[:2],1):
            if selected is not None and (takes is None or n!=selected):
                continue
            if not isinstance(c,dict):
                continue
            lines=c.get("lines") or c.get("narration") or c.get("voice")
            if c.get("beats") is not None:
                if (phase!="write_script" or any(c.get(k) is not None for k in
                        ("lines","voice","narration","show","shots")) or not isinstance(c["beats"],list)):
                    continue
                lines=[row.get("caption") for row in c["beats"] if isinstance(row,dict)]
                if len(lines)!=len(c["beats"]) or not all(isinstance(s,str) for s in lines):
                    continue
            if (lines is None and phase=="rewrite_and_direct" and
                    (c is doc or takes is not None) and isinstance(c.get("shots"),list)):
                lines=[row.get("caption") for row in c["shots"] if isinstance(row,dict)]
                if len(lines)!=len(c["shots"]) or not all(isinstance(s,str) for s in lines):
                    continue
            if isinstance(lines,str):
                lines=re.split(r"\n+",lines)
            if not isinstance(lines,list):
                continue
            if ([clean(s) for s in lines]==script["lines"] and
                all(clean(c.get(k))==script[k] for k in ("title","idea"))):
                return dict(phase=phase,position=n,complete=True,lines=len(lines))
    raise ValueError("No intact model-written script matches the approved take")


def brief_check(brief,run,book):
    """Prove the writer received this assignment and all catalogue entries.
    Do not publish full prompts, internal instructions or discarded drafts.
    """
    check(brief.get("phase")=="write_script" and
          all(brief.get(k)==run[k] for k in ("goal","audience","platform")),"Changed brief")
    material=brief.get("material") or {}
    check(material.get("title")==material.get("excerpt")==run["goal"] and
          not any(brief.get(k) for k in ("history","records","script","scene","shots","lines","board","template")),
          "Unexpected history, scene or example")
    assets=brief.get("production") or {}
    check(not assets.get("personal"),"Unexpected personal asset")
    catalog=assets.get("stock",[])
    names=[v[0] if isinstance(v,list) and v else v for v in catalog]
    approved=book["rows"]
    selection=run.get("selection") or {}
    series=selection.get("series")
    check(len(approved)==run["objects"],"Library size changed")
    if series:
        product=brief.get("product") or {}
        check(series==product.get("series") and selection.get("match")==product.get("matchedBy") and
              selection.get("products")==product.get("products"),"Product assignment changed")
        scope=[r for r in approved if r.get("code")==series]
        check(scope and len(scope)==selection["count"],"Missing required series")
        approved=[r for r in approved if r.get("code") in (series,"COMMON")]
    if run.get("formula")=="remodel":
        guide=brief.get("guide") or {}
        check(guide.get("explicit") is True and guide.get("preferred")=="remodel" and
              len(guide.get("steps",[]))==6 and brief.get("structure")=="remodel",
              "No six-step assignment")
    check(sorted(names)==sorted(r["name"] for r in approved),
          "Writer did not receive the complete approved catalogue scope")
    check(all(r.get("name") in names for r in assets.get("focus",[])),
          "Unexpected subject outside the catalogue scope")
    return {"matchesAssignment":True,"priorEntries":0,"catalogueNames":len(names),
            "normalizedRequest":digest({k:brief[k] for k in ("goal","audience","platform")})}


def direction_check(generated, data):
    """Preserve a safe, read-only view of proposed and accepted camera work."""
    details=[]
    matches=[]
    repairs=data["editorial"].get("repairs") or {}
    continuity=data["editorial"].get("motionReview",{}).get("fixed",[])
    fixed=repairs.get("fixed") or []
    for shot in data["board"]["shots"]:
        index=shot["index"]
        candidates=[row for i,row in enumerate(generated,1) if isinstance(row,dict)
                    and type(row.get("index",i)) is int and row.get("index",i)==index]
        match=candidates[0] if len(candidates)==1 else {}
        proposed={}
        for key,limit in (("subject",50),("visual",220),("view",16),("move",16)):
            field=clean(match.get(key))
            if field and len(field)<=limit and not re.search(r"[<>\x00-\x1f]|https?://",field,re.I):
                proposed[key]=field
        if proposed.get("visual") and proposed["visual"]==clean(shot.get("visual")):
            matches.append(index)
        revised=[key for key,field in proposed.items() if field!=clean(shot.get(key))]
        reason=next((clean(f["reason"]) for f in fixed if f.get("index")==index and f.get("reason")),"")
        if index in continuity:
            reason=(reason+" 按相邻镜头的实际起止位置复核。").strip()
        details.append(dict(index=index,proposal=proposed,revised=revised,reason=reason))
    return dict(proposals=len(generated),matchedVisuals=matches,details=details,
                repairsUsed=bool(fixed or continuity),additionalCalls=sum(
                    r.get("phase")=="diagnose_board" for r in data["editorial"].get("receipts",[])))


def check_sources(root, data, run):
    calls=[]
    responses=[]
    initial=None
    for idx,item in enumerate(data["editorial"]["receipts"]):
        file=item["phase"]+("-"+str(idx-1) if idx>=2 else "")
        response=read(root/(file+"-response.json"))
        check(hash_bytes(response["text"].encode())==item["sha256"],"Wrong model output")
        doc=json.loads(response["text"])
        check(isinstance(doc,dict),"Expecting a model response object")
        responses.append((item["phase"],doc))
        orig=read(root/(file+"-input.json"))
        check(orig["phase"]==item["phase"] and orig["weights"]==run["weights"] and
              orig["model"]==run["model"],"Wrong dispatch")
        messages=orig["messages"]
        check([m["role"] for m in messages]==["system","user"],"Unexpected model input")
        if item["phase"]=="write_script":
            initial=brief_check(json.loads(messages[1]["content"]),run,read(root/"archive/v4r1/manifest.json"))
        raw="".join(f"<|im_start|>{m['role']}\n{m['content']}<|im_end|>\n" for m in messages)
        raw+="<|im_start|>assistant\n"
        if not orig["model"].startswith("Qwen3-4B-Instruct-2507"):
            raw+="<think>\n\n</think>\n\n"
        check(hash_bytes(raw.encode())==item["prompt"],"Mismatched original input")
        check(item["input"]>0 and item["output"]>0 and item["seconds"]>0,"Incomplete receipt")
        calls.append({k:item[k] for k in ("phase","request","seconds","input","output","prompt","sha256",
                                         "engine","runtime","model","seed","architecture")})
    check(len({x["request"] for x in calls})==len(calls),"Duplicate model receipt")
    check(initial is not None,"No writer call")
    selector=(data["editorial"].get("combined") or {}).get("take")
    last=responses[1][1]
    if "takes" in last:
        check(type(selector) is int and 1<=selector<=len(last["takes"])<=2,"Missing direction index")
        last=last["takes"][selector-1]
        check(set(last)=={"title","idea","shots"},"Ambiguous direction")
    else:
        check(selector is None,"Unexpected direction index")
    origin=trace_words(data["script"],responses[:2],selector)
    if len(responses)>2:
        last=responses[-1][1]
    shots=last.get("shots")
    generated=shots if isinstance(shots,list) else []
    # Distinguish the model's proposed visual from the final compiler output.
    # The latter can use a different feasible view while preserving the text.
    return dict(name=run["model"],engine=calls[0]["engine"],label=run["model"].split("-Q")[0],
                weights=run["weights"],receipts=calls,scriptOrigin=origin,writerInput=initial,
                direction=direction_check(generated,data))


def check_images(path,root,board,data):
    meta=read(path/"receipt.json")
    check(meta["board"]==data["digest"] and not meta["test"] and meta["fps"]==board["fps"],"Wrong frame version")
    check(hash_bytes(Path(__file__).with_name("surfaces.mjs").read_bytes())==meta["resolver"],"Finishes changed")
    check(hash_bytes(Path(__file__).with_name("render_board.py").read_bytes())==meta["renderer"],"Renderer changed")
    check({k:hash_bytes((root/"renderer"/k).read_bytes()) for k in
           ("scene.py","library_scene.py","asset_files.py")}==meta["libraries"],"Importer changed")
    log={}
    for line in (path/"frames.jsonl").read_text().splitlines():
        r=json.loads(line)
        check(r["frame"] not in log,"Repeated frame")
        log[r["frame"]]=r
    check(len(log)==board["frames"],"Missing images")
    marks=[]
    poses={}
    rendered=[]
    coverage=[]
    for s in board["shots"]:
        keys=set()
        boxes=[]
        outlined=0
        for n in range(s["start"],s["start"]+s["frames"]):
            f=path/f"{n:05d}.png"
            check(f.is_file() and not f.is_symlink() and n in log and log[n]["shot"]==s["index"],"Missing shot")
            row=log[n]
            check(hash_bytes(f.read_bytes())==row["image"],"An image changed after render")
            k=row["pose"]
            check(poses.setdefault(k,row["image"])==row["image"],"A pose has multiple images")
            rect=row.get("focus")
            check(isinstance(rect,list) and len(rect)==4 and all(isinstance(v,(float,int)) for v in rect)
                  and max(0,rect[0])<min(1,rect[2]) and max(0,rect[1])<min(1,rect[3]),"Missing subject bounds")
            boxes.append(rect)
            trace=row.get("contour",[])
            check(isinstance(trace,list) and len(trace) in (0,87) and
                  all(isinstance(p,list) and len(p)==2 and
                      all(type(v) in (int,float) and 0<=v<=1 for v in p) for p in trace) and
                  all(a[0]<b[0] for a,b in zip(trace,trace[1:])),"Invalid projected edge")
            outlined+=int(bool(trace))
            marks.append((n,k,row["image"],rect,trace))
            keys.add(row["image"])
        check(s["move"]=="hold" or len(keys)>1,"A moving shot is frozen")
        envelope=[op(b[i] for b in boxes) for i,op in enumerate((min,min,max,max))]
        full=min(envelope[:2])>=0 and max(envelope[2:])<=1
        check(s["view"]!="wide" or full,"A full view crops the main actor")
        coverage.append({"shot":s["index"],"frames":len(boxes),"extent":envelope,"complete":full,"outlinedFrames":outlined if outlined==len(boxes) else 0})
        rendered.append(len(keys))
    check(set(meta["actors"])=={c["id"] for s in board["shots"] for c in s["cast"]},"Unexpected actors")
    return {"version":meta["engine"],"engine":"Cycles","device":meta["device"],"samples":meta["samples"],
            "width":meta["width"],"denoising":meta["denoising"],"unique":len(poses),"distinctByShot":rendered,
            "resolver":meta["resolver"],"finishes":meta["finishes"],"focusProjection":coverage,"frameDigest":digest(marks),"renderer":meta["renderer"],"libraries":meta["libraries"],
            "renderSeconds":round(sum(r["seconds"] for r in log.values()),3)}


def cast_report(root,board,data,run):
    raw=read(root/"archive/v4r1/manifest.json")
    stock={o["id"]:o for o in raw["rows"]}
    made={o["id"]:o for o in data.get("workshop",{}).get("rows",[])}
    check(len(stock)==run["objects"] and raw["digest"]==board["library"] and
          not set(stock)&set(made),"Library does not match")
    index={}
    shots=[]
    planned=data["board"]["shots"]
    check(len(planned)==len(board["shots"]),"Wrong description count")
    for s in board["shots"]:
        names=[]
        for c in s["cast"]:
            code=c["id"]
            obj=stock.get(code) or made.get(code)
            check(obj and c["sha"]==obj["sha"],"Missing actor or incorrect base")
            source="made" if code in made else "fitting" if c.get("fit") else "stock"
            sha=c.get("fit",c["sha"])
            if source=="made":
                check(re.fullmatch(r"MAKE-[a-f0-9]{24}",code) and
                      hash_bytes((root/"archive/made"/(code+".glb")).read_bytes())==sha,"Wrong new model")
            elif source=="fitting":
                check(hash_bytes((root/"archive/fittings"/(code+".glb")).read_bytes())==sha,"Wrong kit")
            mark=(code,sha)
            pieces=obj["pieces"]
            info=index.setdefault(mark,dict(id=code,name=obj["name"],source=source,sha256=sha,
                                            pieces=len(pieces) if isinstance(pieces,list) else pieces,shots=[]))
            if source=="made":
                info["origin"]=obj["origin"]
                info["mount"]=obj["mount"]
            if "fit" in c:
                info["base"]=c["sha"]
            info["shots"].append(s["index"])
            names.append(obj["name"])
        row={key:s[key] for key in ("index","start","frames","view","move","caption","cast","camera","action","pose")}
        visual=planned[s["index"]-1]
        check(visual["cast"]==s["cast"] and visual["caption"]==s["caption"] and
              visual["camera"]==s["camera"],"The described scene changed")
        row.update(assets=names,visual=visual.get("visual",""),phase=visual.get("phase",""))
        shown=next((r.get("observed") for r in data["editorial"].get("observations",[])
                    if r["index"]==s["index"] and r.get("observed")),None)
        if shown:
            check(any(shown.startswith(name+" · ") for name in names),"Observation names another object")
            row["observed"]=shown
        shots.append(row)
    assets=list(index.values())
    return {"count":len(stock),"digest":raw["digest"],"assets":assets}, {
        "digest":data["digest"],"approval":data["editorial"]["approval"]["hash"],"shots":shots}


def export_new(root,out,library):
    rows=[a for a in library["assets"] if a["source"]=="made"]
    if not rows:
        return
    file=out/"models.zip"
    with ZipFile(file,"x",compression=ZIP_DEFLATED) as archive:
        for row in rows:
            name=row["id"]+".glb"
            archive.write(root/"archive/made"/name,name)
        archive.writestr("manifest.json",json.dumps({"purpose":"本次自动装配的三维示意件，仅供内部核对。",
                                                    "models":rows},indent=2,ensure_ascii=False))
    with ZipFile(file) as archive:
        check(archive.testzip() is None and len(archive.namelist())==len(rows)+1,"Archive damaged")
        for row in rows:
            check(hash_bytes(archive.read(row["id"]+".glb"))==row["sha256"],"Model changed during packing")


def srt_time(frame,fps):
    sec,ms=divmod(round(1000*frame/fps),1000)
    h,sec=divmod(sec,3600)
    m,sec=divmod(sec,60)
    return f"{h:02d}:{m:02d}:{sec:02d},{ms:03d}"


def check_review(note,data,voice):
    """Optional editorial context. It cannot affect the selected text or camera."""
    check(isinstance(note,dict) and set(note)=={"board","script","audio","assessment","soundEdit"},
          "Incomplete production review")
    check(note["board"]==data["digest"] and note["script"]==data["editorial"]["approval"]["hash"] and
          note["audio"]==voice["source"],"Review belongs to a different version")
    for key in ("assessment","soundEdit"):
        text=note[key]
        check(isinstance(text,str) and 0<len(text)<=320 and clean(text)==text and
              not re.search(r"[<>\x00-\x1f]|https?://",text,re.I),"Invalid review text")
    return note.copy()


def finish_report(out,root,board,data,run,render,clip,voice,prior=None,review=None):
    library,camera=cast_report(root,board,data,run)
    if prior is not None:
        # Only compare hashes, never carry customer logs or former assets
        # into the job, the model input, the download or the shared repo.
        digests=set(re.findall(r"(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])",prior.read_text(encoding="utf-8-sig")))
        for asset in library["assets"]:
            if asset["source"]=="made":
                asset["seenBefore"]=asset["sha256"] in digests
    script={k:data["script"][k] for k in ("title","idea","lines")}
    ed=data["editorial"]
    text="".join(script["lines"])
    choice="本次由总控代定。"
    if ed.get("combined"):
        choice+="首轮内容未通过核对，总控在第二次调用中改稿并生成分镜。"
        if ed["combined"].get("previousTake"):
            choice+=f"原选第 {ed['combined']['previousTake']} 套在装配时未通过核对，未追加模型调用。"
        if ed["combined"].get("take"):
            choice+=f"使用换稿回复中第 {ed['combined']['take']} 套的完整口播及配套分镜。"
        if ed["combined"].get("reason"):
            choice+="换稿原因是"+ed["combined"]["reason"].rstrip("。")+"。"
    elif ed.get("autoChoice"):
        choice+="原方案无法完整呈现，总控改用同次写稿中的另一份候选。"
    else:
        n=ed.get("screen",{}).get("compared")
        choice+=f"核对了 {n} 份不同的候选文稿。" if n and n>1 else "按本次交付要求核对可用稿件。"
    if ed.get("repairs",{}).get("fixed"):
        choice+="已在不改变定稿口播的前提下调整画面。"
    script.update(chars=len(text),choice=choice,revision=ed["revision"])
    cues=cues_for(board,data)
    task={k:run[k] for k in ("id","basedOn","goal","platform","audience","at","build")}
    for key in ("selection","formula","duration","attempts"):
        if run.get(key) is not None:
            task[key]=run[key]
    if run.get("formula")=="remodel":
        method=ed["method"]
        check(method.get("level")==3 and len(method.get("trace",[]))==6,
              "No six-step evidence")
        script["method"]=method
    if ed.get("consult"):
        script["consultations"]=len(ed["consult"]["rounds"])
    if run.get("replayedFrom"):
        task["replayedFrom"]=run["replayedFrom"]
    report=dict(version=1,task=task,script=script,model=check_sources(root,data,run),
                library=library,board=camera,render=render,clip=clip,voice=voice,captions=cues)
    if review is not None:
        report["review"]=check_review(review,data,voice)
    write(out/"evidence.json",report)
    script_txt=script["title"]+"\n\n"+"\n".join(script["lines"])+"\n"
    (out/"script.txt").write_text(script_txt,encoding="utf-8-sig")
    text_srt=[]
    fps=board["fps"]
    for n,c in enumerate(cues,1):
        a=srt_time(c["start"],fps)
        b=srt_time(c["start"]+c["frames"],fps)
        text_srt.append(f'{n}\n{a} --> {b}\n{c["text"]}\n\n')
    (out/"story.srt").write_text("".join(text_srt),encoding="utf-8-sig")
    export_new(root,out,library)
    return report

"""Cross-check a completed writer/director run. Does not load a model or make network requests."""
from pathlib import Path
import hashlib
import json


def hash_bytes(data):
    return hashlib.sha256(data).hexdigest()


def digest(obj):
    return hash_bytes(json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode())


def approved_run(path):
    path=Path(path).resolve()
    board=json.loads((path/"board.json").read_text())
    data=json.loads((path/"approved.json").read_text())
    run=json.loads((path/"run.json").read_text())
    ed=data["editorial"]
    if (not data["plan"]["canFilm"] or ed["phase"]!="previs" or
            ed["hash"]!=ed["approval"]["hash"] or ed["revision"]!=ed["approval"]["revision"] or
            board["scene"]!="library" or board["library"]!=run["catalogue"] or
            data["digest"]!=digest(board) or data.get("checks") or
            "".join(s["caption"] for s in board["shots"])!="".join(data["script"]["lines"])):
        raise ValueError("The approved script, provenance and shot list must agree")
    records=ed["receipts"]
    limit=run.get("attempts",0)
    if (limit not in (0,1,3,5) or not 2<=len(records)<=2+limit or records[0]["phase"]!="write_script" or
            records[1]["phase"] not in ("direct_approved_script","rewrite_and_direct") or
            records[0]["operation"]!=records[1]["operation"] or run["objects"]!=81 or
            run["basedOn"]!=data["basedOn"]):
        raise ValueError("This export requires the writer and director receipts")
    extra=records[2:]
    if extra:
        repair=ed["consult"]
        steps=repair["rounds"]
        if (repair["status"]!="verified" or repair["output"]!=data["digest"] or
                repair["max"]!=limit or len(steps)!=len(extra) or
                len({r["operation"] for r in records[1:]})!=len(records)-1 or
                any(r["phase"]!="diagnose_board" or s["operation"]!=r["operation"] or
                    s["round"]!=i or s["sha256"]!=r["sha256"] or
                    s["status"]!=("verified" if i==len(extra) else "rejected")
                    for i,(s,r) in enumerate(zip(steps,extra),1))):
            raise ValueError("Incomplete recovery chain")
    if run.get("formula")=="remodel" and (ed["method"]["level"]!=3 or
                                         ed["structure"]!="remodel"):
        raise ValueError("Missing approved six-step evidence")
    for index,item in enumerate(records):
        name=item["phase"]+("-"+str(index-1) if index>=2 else "")
        response=json.loads((path/(name+"-response.json")).read_text())
        if (item["status"]!="received" or item["finish"]!="stop" or
                hash_bytes(response["text"].encode())!=item["sha256"] or
                run["weights"]!=response["weights"] or
                any(item[key]!=response[key] for key in ("request","input","output","prompt","seed","weights"))):
            raise ValueError("Unverified model result")
    fps=board["fps"]
    if fps!=24 or len(board["shots"]) not in range(1,17) or not 0<board["frames"]<=fps*90:
        raise ValueError("Shot count, rate or running time outside supported export range")
    n=0
    for i,shot in enumerate(board["shots"],1):
        if (shot["index"]!=i or shot["start"]!=n or not shot["cast"] or
                not shot["caption"].strip() or not isinstance(shot["frames"],int) or shot["frames"]<=0):
            raise ValueError("Missing cast, caption or continuous timing")
        n+=shot["frames"]
    if n!=board["frames"]:
        raise ValueError("Bad duration")
    return board,data,run

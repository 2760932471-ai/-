"""Run one local Qwen3 GGUF completion. Input is JSON, never commands."""
import hashlib
import json
import os
import secrets
import sys
import time
from pathlib import Path
from llama_cpp import Llama, LlamaGrammar, LogitsProcessorList, __version__


def syntax(messages):
    # Constrain object structure and camera vocabulary. No names,
    # ideas, words, assets, set, angles or hand-authored example is supplied.
    brief=json.loads(messages[1]["content"])
    guided=brief.get("delivery")=="guided_beats_v1"
    beats=brief.get("delivery")=="visible_beats_v2" or guided
    write=brief.get("phase")=="write_script" and (beats or brief.get("evidence")=="observation_v1")
    paired=brief.get("phase")=="rewrite_and_direct" and brief.get("delivery")=="complete_options_v1"
    direct=(brief.get("phase")=="direct_approved_script" and brief.get("arc") or
            brief.get("phase")=="diagnose_board" and brief.get("segments"))
    redraft=brief.get("phase")=="rewrite_and_direct" and (brief.get("guide") or {}).get("explicit")
    if not (write or paired or direct or redraft):
        return {"type":"object","additionalProperties":True}
    def record(props):
        return {"type":"object","properties":props,"required":list(props),"additionalProperties":False}
    def phrase():
        # No decoder cutoff inside a sentence. Review length, completeness
        # and segmentation after generation instead of forcing a quote.
        return {"type":"string"}
    def array(item,low,high):
        return {"type":"array","minItems":low,"maxItems":high,"items":item}
    view={"enum":["wide","medium","detail"]}
    move={"enum":["push","slide","hold"]}
    # Keep legacy receipts reproducible. New runs can name any method in
    # the worker's brief or write freely, with no default story or subject.
    labels={}
    for field,key in (("angleId","angles"),("storyId","structures")):
        choices=[r["id"] for r in brief.get(key,[])]
        if choices:
            labels[field]={"enum":choices+["custom"]}
    if direct or redraft:
        # Constrain field types and count, never which shot shows what.
        # The same worker validates subject selection, geometry and action.
        motion={"enum":["still","doors","drawer","chair","tray"]}
        pose={"enum":["show","open","hold","close","cycle"]}
        content=dict(phase=phrase(),subject=phrase(),props=array(phrase(),0,2),
                     visual=phrase(),view=view,move=move,motion=motion,pose=pose,missing=phrase())
        if direct:
            size=len(brief["segments"])
            return record(dict(shots=array(record(content),size,size)))
        labels["storyId"]={"enum":[brief["structure"]]}
        cap=16 if (brief.get("duration") or 0)>43 else 6
        take=record(dict(caption=phrase(),**content))
        return record(dict(**labels,title=phrase(),idea=phrase(),shots=array(take,2,cap),
                           arc=array(phrase(),6,6)))
    if guided and write:
        # All the verified subjects and each subject's own capabilities
        # are available. No concrete scene, line, or prescribed action.
        labels["storyId"]={"enum":[brief["structure"]]}
        def visible(row):
            modes=["shape","detail"]
            if row.get("action"):
                modes.append(row["action"]["mode"])
            return record(dict(subject={"enum":[row["name"]]},mode={"enum":modes},
                witness={"enum":["appearance","process","result","check"]},caption=phrase()))
        rows=[visible(r) for r in brief["production"]["focus"] if r["visible"]]
        count=len(brief["guide"]["steps"])
        if not rows or not count:
            raise ValueError("missing story evidence")
        cap=16 if (brief.get("duration") or 0)>43 else 6
        candidate=record(dict(**labels,title=phrase(),idea=phrase(),beats=array({"oneOf":rows},2,cap),
                              arc=array(phrase(),count,count)))
        return record(dict(candidates=array(candidate,2,2)))
    if beats and write:
        def beat(row):
            modes=["shape","detail"]
            if row.get("action"):
                modes.append(row["action"]["mode"])
            if brief["production"].get("subjectFirst"):
                # Match the live writer: choose something visible before
                # composing a line. Existing receipts retain the old order.
                return record(dict(subject={"enum":[row["name"]]},mode={"enum":modes},caption=phrase()))
            return record(dict(caption=phrase(),subject={"enum":[row["name"]]},mode={"enum":modes}))
        rows=[beat(r) for r in brief["production"]["focus"] if r["visible"]]
        if not rows:
            raise ValueError("missing subject")
        candidate=record(dict(**labels,title=phrase(),idea=phrase(),beats=array({"oneOf":rows},2,6)))
        return record(dict(candidates=array(candidate,2,2)))
    if brief.get("evidence")=="observation_v1":
        # All the observations supplied by the current worker remain
        # available. Prevent cross-pairing subject and measurement while
        # leaving wording, object choice, order and camera to the writer.
        observations=brief["production"]["focus" if write else "observations"]
        def row_for(row):
            props=dict(subject={"enum":[row["name"]]},basis={"enum":row["visible"]},caption=phrase())
            if not write:
                props.update(phase=phrase(),view=view,move=move,visual=phrase())
            return record(props)
        rows={"oneOf":[row_for(r) for r in observations if r["visible"]]}
        if not rows["oneOf"]:
            raise ValueError("expected visible evidence")
        if write:
            # The writer chooses a subject and purpose for the film
            # before any individual shot is requested.
            candidate=record(dict(**labels,title=phrase(),idea=phrase(),beats=array(rows,2,6)))
            return record(dict(candidates=array(candidate,2,2)))
        option=record(dict(**labels,title=phrase(),idea=phrase(),shots=array(rows,2,6)))
    else:
        shot=record(dict(caption=phrase(),subject=phrase(),phase=phrase(),
                         visual=phrase(),view=view,move=move))
        option=record(dict(title=phrase(),idea=phrase(),shots=array(shot,2,6)))
    return record(dict(takes=array(option,2,2)))


def run(model_path, job):
    with Path(model_path).open("rb") as stream:
        actual = hashlib.file_digest(stream, "sha256").hexdigest()
    if actual != job["weights"]:
        raise ValueError("unexpected local weights")
    seed = secrets.randbits(30)
    llm = Llama(model_path=str(model_path), n_ctx=12288, n_threads=4, n_threads_batch=4,
                n_batch=512, n_gpu_layers=0, verbose=False, seed=seed)
    messages = job["messages"]
    if [m["role"] for m in messages] != ["system", "user"]:
        raise ValueError("expected one system and one user message")
    if any("<|im_" in m["content"] for m in messages):
        raise ValueError("control token in input")
    # Only enforce object syntax. No chosen script, product, arrangement,
    # camera, shot count or finished example is passed to the model.
    prompt = "".join(f"<|im_start|>{m['role']}\n{m['content']}<|im_end|>\n" for m in messages)
    prompt += "<|im_start|>assistant\n"
    if not job["model"].startswith("Qwen3-4B-Instruct-2507"):
        prompt += "<think>\n\n</think>\n\n"
    grammar = LlamaGrammar.from_json_schema(json.dumps(syntax(messages)), verbose=False)
    start = time.monotonic()
    progress = os.environ.get("SOFIA_RUN_PROGRESS")
    next_token = 0

    def milestone(ids, scores):
        nonlocal next_token
        if progress and len(ids) >= next_token:
            with open(progress, "a", encoding="utf-8") as f:
                f.write(f'{job["phase"]} {len(ids)} {time.monotonic()-start:.1f}s\n')
            next_token = len(ids) + 100
        return scores

    out = llm.create_completion(prompt=prompt, grammar=grammar, max_tokens=3800,
                                logits_processor=LogitsProcessorList([milestone]),
                                temperature=.64, top_p=.86, top_k=24,
                                stop=["<|im_end|>"], repeat_penalty=1.04)
    elapsed = round(time.monotonic()-start, 2)
    response, usage = out["choices"][0], out["usage"]
    return dict(engine="llama.cpp", runtime=__version__, model=llm.metadata.get("general.name", ""),
                architecture=llm.metadata.get("general.architecture"), seed=seed,
                weights=actual, text=response["text"], finish=response["finish_reason"],
                seconds=elapsed, input=usage["prompt_tokens"], output=usage["completion_tokens"],
                request=out["id"], prompt=hashlib.sha256(prompt.encode()).hexdigest())


if __name__ == "__main__":
    os.umask(0o077)
    print(json.dumps(run(sys.argv[1], json.load(sys.stdin)), ensure_ascii=False))

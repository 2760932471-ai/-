"""在源码仓库运行 python3 specs/check.py。只在临时目录演练规格流程，无需联网或模型。"""

import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
KIT = ROOT / ".specify"
SKILLS = "analyze checklist clarify constitution converge implement plan specify tasks".split()


def check(ok, message):
    if not ok:
        raise SystemExit("Spec Kit 检查失败，" + message)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def state():
    branch = subprocess.check_output(["git", "rev-parse", "--abbrev-ref", "HEAD"], cwd=ROOT)
    paths = [KIT / "feature.json", *(ROOT / "specs").rglob("*")]
    return branch, {p: digest(p) for p in paths if p.is_file() and not p.is_symlink()}


def verify_assets():
    for name in ("codex", "speckit"):
        manifest = KIT / "integrations" / f"{name}.manifest.json"
        files = json.loads(manifest.read_text(encoding="utf-8"))["files"]
        check(files, f"{name} 的安装清单为空")
        if name == "codex":
            expected = {f".agents/skills/speckit-{skill}/SKILL.md" for skill in SKILLS}
            check(set(files) == expected, "Codex 的 9 个技能与预期不一致")
        for key, sha in files.items():
            path = ROOT / key
            check(path.is_file() and digest(path) == sha, f"{key} 缺失或与安装清单不一致")
            if name == "codex":
                metadata = path.read_text(encoding="utf-8").partition("---")[2].partition("---")[0]
                check(f'name: "{path.parent.name}"' in metadata.splitlines(), f"{key} 的技能名称不匹配")


def exercise(tmp):
    # 不继承当前规格、Git 工作树或用户配置，避免覆盖其他任务的进度。
    env = dict(PATH=os.environ["PATH"], HOME=str(tmp), TMPDIR=str(tmp), LANG="C.UTF-8")
    for folder in ("scripts", "templates"):
        shutil.copytree(KIT / folder, tmp / ".specify" / folder)

    def run(name, *args):
        script = tmp / ".specify" / "scripts" / "bash" / f"{name}.sh"
        result = subprocess.run(["bash", script, "--json", *args], cwd=tmp, env=env,
                                capture_output=True, encoding="utf-8")
        check(result.returncode == 0, f"{name} 未成功\n{result.stderr.strip()}")
        return json.loads(result.stdout)

    spec = run("create-new-feature", "--short-name", "safe-restart", "重复升级时提示重启，保留原任务")
    folder = tmp / "specs" / "001-safe-restart"
    check(Path(spec["SPEC_FILE"]) == folder / "spec.md", "规格目录与预期不一致")
    check((folder / "spec.md").stat().st_size, "未生成规格模板")
    plan = run("setup-plan")
    check(Path(plan["IMPL_PLAN"]) == folder / "plan.md", "计划未使用新规格")
    tasks = run("setup-tasks")["TASKS_TEMPLATE_CONTENT"]
    check(tasks.strip(), "未加载任务模板")
    (folder / "tasks.md").write_text(tasks, encoding="utf-8")
    result = run("check-prerequisites", "--require-spec", "--require-tasks", "--include-tasks")
    check(Path(result["FEATURE_DIR"]) == folder and "tasks.md" in result["AVAILABLE_DOCS"],
          "规格、计划和任务未能关联")


if __name__ == "__main__":
    try:
        verify_assets()
        before = state()
        try:
            with TemporaryDirectory() as temp:
                exercise(Path(temp).resolve())
        finally:
            check(state() == before, "检查期间分支、规格文件或当前规格指针发生变化")
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Spec Kit 检查失败，{error}")
    print("9 个 Codex 技能及安装清单校验通过。已在临时目录验证规格、计划和任务，原分支和规格未变。")

"""Parallel tool results and the DeepSeek-V3-0324 chat template.

python -m pip install Jinja2==3.1.6 tokenizers==0.22.2
python parallel_tool_probe.py

Only downloads the pinned public template and tokenizer. No model/API key.
"""
from itertools import permutations
import json
from urllib.request import urlopen

from jinja2.sandbox import ImmutableSandboxedEnvironment
from tokenizers import Tokenizer

REV = "e9b33add76883f293d6bf61f6bd89b497e80e335"
RUN = {"A": 17, "B": 71, "C": 23}
IDLE = {"A": 14, "B": 62, "C": 35}  # invented test observations
ORDER = "".join(RUN)
MODES = ("arrival", "zip", "join")


def fetch(name):
    url = f"https://huggingface.co/deepseek-ai/DeepSeek-V3-0324/resolve/{REV}/{name}"
    with urlopen(url, timeout=60) as response:
        return response.read()


def join_results(ids, results):
    """Preserve the binding established at dispatch. Validate before indexing."""
    keys = [r["tool_call_id"] for r in results]
    if (len(set(ids)) != len(ids) or len(set(keys)) != len(keys)
            or set(keys) != set(ids)):
        raise ValueError("Missing, duplicate or unexpected call ID")
    by_id = dict(zip(keys, results))
    return [by_id[key] for key in ids]


def build(order, mode, echo):
    def body(key):
        payload = {"idle_pct": IDLE[key]}
        if echo:
            payload = {"run_id": RUN[key], **payload}
        return json.dumps(payload, separators=(",", ":"))

    calls = [{"id": k, "type": "function",
              "function": {"name": "read_gpu_trace",
                           "arguments": json.dumps({"run_id": RUN[k]}, separators=(",", ":"))}}
             for k in ORDER]
    outputs = [{"role": "tool", "tool_call_id": k, "content": body(k)}
               for k in order]
    if mode == "zip":  # Intentional bug. Reassign IDs by arrival position.
        for key, item in zip(ORDER, outputs):
            item["tool_call_id"] = key
    elif mode == "join":
        outputs = join_results(ORDER, outputs)
    else:
        assert mode == "arrival"
    bad = sum(item["content"] != body(item["tool_call_id"]) for item in outputs)
    return [
        {"role": "system", "content": "只查实验日志。"},
        {"role": "user", "content": "比较实验17、71、23的GPU空闲率。"},
        {"role": "assistant", "content": "", "tool_calls": calls},
        *outputs,
    ], bad


def probe():
    cfg = json.loads(fetch("tokenizer_config.json"))
    tokenizer = Tokenizer.from_str(fetch("tokenizer.json").decode("utf-8"))
    env = ImmutableSandboxedEnvironment(trim_blocks=True, lstrip_blocks=True)
    template = env.from_string(cfg["chat_template"])

    def run(messages):
        text = template.render(messages=messages,
                               bos_token=cfg["bos_token"]["content"],
                               eos_token=cfg["eos_token"]["content"],
                               add_generation_prompt=True)
        tokens = tokenizer.encode(text, add_special_tokens=False).ids
        return tokens

    records = []
    for echo in (False, True):
        ref = run(build(ORDER, "join", echo)[0])
        for perm in permutations(ORDER):
            order = "".join(perm)
            rows = {}
            for mode in MODES:
                messages, bad = build(order, mode, echo)
                actual = run(messages)
                prefix = next((i for i, (a, b) in enumerate(zip(ref, actual)) if a != b),
                              min(len(ref), len(actual)))
                rows[mode] = actual
                records.append(dict(echo=echo, order=order, mode=mode, bad=bad,
                                    prefix=prefix, length=len(actual)))
            assert rows["arrival"] == rows["zip"]
            assert rows["join"] == ref
    for invalid in ("AA", "ABCX", "AB", "ABD", "ABBC"):
        try:
            join_results(ORDER, [{"tool_call_id": k} for k in invalid])
        except ValueError:
            continue
        raise AssertionError(invalid)
    return records


if __name__ == "__main__":
    print(json.dumps(probe(), ensure_ascii=False, indent=2))

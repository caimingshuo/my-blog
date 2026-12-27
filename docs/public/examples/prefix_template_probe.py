"""Compare two public tokenizer revisions. No model weights or inference.

python -m pip install Jinja2==3.1.6 tokenizers==0.22.2
python prefix_template_probe.py
"""
import json
from urllib.request import urlopen

from jinja2.sandbox import ImmutableSandboxedEnvironment
from tokenizers import Tokenizer


REVISIONS = {
    "DeepSeek-V3": "e815299b0bcbac849fa540c768ef21845365c9eb",
    "DeepSeek-V3-0324": "e9b33add76883f293d6bf61f6bd89b497e80e335",
}


def messages(content, args):
    call = {"name": "read_log", "arguments": args}
    return [
        {"role": "system", "content": "只查实验日志。"},
        {"role": "user", "content": "查看耗时。"},
        {"role": "assistant", "content": content,
         "tool_calls": [{"type": "function", "function": call}]},
        {"role": "tool", "content": "慢了20%"},
        {"role": "assistant", "content": "需要看 GPU 时间线。"},
    ]


def load_renderer(model, revision):
    def fetch(name):
        url = f"https://huggingface.co/deepseek-ai/{model}/resolve/{revision}/{name}"
        with urlopen(url, timeout=60) as response:
            return response.read()

    cfg = json.loads(fetch("tokenizer_config.json"))
    tokenizer = Tokenizer.from_str(fetch("tokenizer.json").decode("utf-8"))
    env = ImmutableSandboxedEnvironment(trim_blocks=True, lstrip_blocks=True)
    template = env.from_string(cfg["chat_template"])

    def render(content, args):
        text = template.render(messages=messages(content, args),
                               bos_token=cfg["bos_token"]["content"],
                               eos_token=cfg["eos_token"]["content"],
                               add_generation_prompt=False)
        return text, tokenizer.encode(text, add_special_tokens=False).ids

    return render


def compare(model, revision):
    render = load_renderer(model, revision)
    rows = []
    for content in ("", None, "我来查。"):
        original, a = render(content, '{"run_id":17}')
        for args in ('{"run_id":71}', '{"run_id": 17}', '{"run_id":17}'):
            edited, b = render(content, args)
            same = next((i for i, (x, y) in enumerate(zip(a, b)) if x != y),
                        min(len(a), len(b)))
            assert ("read_log" in original) == ("read_log" in edited)
            assert (a == b) == (original == edited)
            rows.append(dict(kept="read_log" in original, lengths=[len(a), len(b)],
                             prefix=same, first=[next(iter(ids[same:]), None)
                                                 for ids in (a, b)]))
    return rows


if __name__ == "__main__":
    results = {model: compare(model, rev) for model, rev in REVISIONS.items()}
    print(json.dumps(results, ensure_ascii=False, indent=2))

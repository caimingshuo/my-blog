"""Replay the two 46-ID inputs of prefix_template_probe.py, offline.

python -m pip install torch==2.11.0 transformers==4.57.6
python kv_branch_probe.py

The small random Llama tests cache correctness, not language quality.
"""
import copy
import json

import torch
from transformers import DynamicCache, LlamaConfig, LlamaForCausalLM

# DeepSeek-V3-0324 tokenizer at e9b33add76883f293d6bf61f6bd89b497e80e335.
# render("", '{"run_id":17}') and render("", '{"run_id":71}').
PREFIX = [0, 1299, 2097, 7596, 49764, 320, 128803, 15351, 109835, 320,
          128804, 128806, 128808, 8701, 128814, 1795, 30578, 201, 9854,
          14479, 201, 24313, 15721, 5165, 3362]
TAIL = [1778, 9854, 128809, 128807, 1, 128810, 128812, 112570, 397, 7,
        128813, 128811, 2386, 938, 54186, 223, 2130, 1728, 320, 1]
A = [1002] + TAIL
B = [5863] + TAIL


@torch.no_grad()
def probe():
    torch.manual_seed(17)
    torch.set_num_threads(1)
    config = LlamaConfig(
        vocab_size=129024, hidden_size=64, intermediate_size=128,
        num_hidden_layers=2, num_attention_heads=4, num_key_value_heads=2,
        max_position_embeddings=128, attention_dropout=0.0,
        attn_implementation="eager",
    )
    model = LlamaForCausalLM(config).cpu().double().eval()

    def forward(tokens, cache=None):
        out = model(input_ids=torch.tensor([tokens]), past_key_values=cache,
                    use_cache=cache is not None, logits_to_keep=len(B))
        if cache is not None:
            assert out.past_key_values is cache
        return out.logits[0]

    def prefill():
        base = DynamicCache(config=config)
        forward(PREFIX, base)
        assert base.get_seq_length() == len(PREFIX)
        return base

    target = forward(PREFIX + B)
    results = {}
    for strategy in ("shared", "fork", "crop", "duplicate"):
        base = prefill()
        first = copy.deepcopy(base) if strategy in ("fork", "duplicate") else base
        forward(A, first)
        assert first.get_seq_length() == len(PREFIX + A)
        if strategy == "crop":
            base.crop(len(PREFIX))
        branch = copy.deepcopy(base) if strategy in ("fork", "duplicate") else base
        start = branch.get_seq_length()
        sent = PREFIX + B if strategy == "duplicate" else B
        actual = forward(sent, branch)
        history = PREFIX + A if strategy == "shared" else PREFIX
        assert start == len(history)
        assert branch.get_seq_length() == start + len(sent)
        # The last 21 positions are always B, even in the duplicate case.
        replay = forward(history + sent)
        torch.testing.assert_close(actual, replay, rtol=0, atol=1e-10)
        errors = (target - actual).abs().amax(dim=-1)
        if strategy in ("fork", "crop"):
            assert errors.max() < 1e-10
        else:
            assert errors.max() > 1e-4
        results[strategy] = dict(
            start=start, end=branch.get_seq_length(),
            max_abs=errors.tolist(),
            top_id=actual.argmax(dim=-1).tolist(),
            replay_error=(actual - replay).abs().max().item(),
        )
    return results


if __name__ == "__main__":
    print(json.dumps(probe(), indent=2))

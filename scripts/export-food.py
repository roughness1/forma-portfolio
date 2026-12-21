"""Reproduce the browser model from the pinned PyTorch checkpoint (see docs/sources.md)."""
import hashlib
from pathlib import Path
import sys

import torch
from torchvision.models import mobilenet_v2

path = Path(sys.argv[1])
expected = '42cd5d9988f0830588b3be5107197c9b622c9b73426377975c07e8b24e346680'
if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
    raise ValueError('Unexpected Food-101 checkpoint')
checkpoint = torch.load(path, map_location='cpu', weights_only=True)
model = mobilenet_v2(num_classes=101)
model.load_state_dict({k.removeprefix('module.'): v for k, v in checkpoint['state_dict'].items()})
model.eval()
torch.set_num_threads(2)
sample = torch.zeros(1, 3, 224, 224)
with torch.no_grad():
    if (model(sample) - model(sample + 1)).abs().max() < 0.1:
        raise ValueError('Classifier outputs are indistinguishable')
    torch.onnx.export(model, sample, 'public/food101.onnx', input_names=['input'],
                      output_names=['logits'], opset_version=17, dynamo=False)

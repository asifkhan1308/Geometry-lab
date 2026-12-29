# Models

- `u2netp.onnx` — U²-Net-p, salient object segmentation. Xuebin Qin et al., https://github.com/xuebinqin/U-2-Net. Apache License 2.0 (see LICENSE-Apache-2.0.txt). ONNX export from the rembg project (MIT).
- `modnet.onnx` — MODNet portrait matting, quantized ONNX export. Zhanghan Ke et al., https://github.com/ZHKKKe/MODNet. Apache License 2.0 (see LICENSE-Apache-2.0.txt).

Both run entirely in the browser through ONNX Runtime Web (MIT, `vendor/onnxruntime`).

## upscale/ — Real-ESRGAN compact models (BSD-3-Clause)

`photo.onnx`, `photo-smooth.onnx` and `art.onnx` are converted from the Real-ESRGAN release v0.2.5.0 checkpoints
(`realesr-general-x4v3.pth`, `realesr-general-wdn-x4v3.pth`, `realesr-animevideov3.pth`), Copyright (c) 2021 Xintao Wang,
BSD-3-Clause — see `upscale/LICENSE-Real-ESRGAN-BSD-3.txt`. `photo.onnx` uses weights interpolated 50/50 between the
general and wdn checkpoints (Real-ESRGAN's default denoise strength). The graphs take a fixed 1×3×160×160 tile and add the
nearest-upsampled input through a 1×1 convolution instead of Resize; the weights are otherwise unchanged.
https://github.com/xinntao/Real-ESRGAN

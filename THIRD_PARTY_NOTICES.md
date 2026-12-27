# Third-party notices

ForgeMaestro’s first-party code is available under the Apache License 2.0. The components listed here retain their own terms. Review the terms for a model and its dependencies before using its weights, fine-tuned checkpoints or generated audio in a commercial project.

## Included in the desktop packages

| Component | License and files |
| --- | --- |
| [Electron and Chromium](https://www.electronjs.org/) | Electron’s MIT license and the included Chromium components’ licenses are carried in `LICENSE.electron.txt` and `LICENSES.chromium.html`. |
| [uv](https://github.com/astral-sh/uv/tree/0.11.24) | Apache-2.0 or MIT. Both license texts are in `bin/uv-LICENSE-APACHE.txt` and `bin/uv-LICENSE-MIT.txt` relative to this notice. |
| [DeepFilterNet3](https://github.com/Rikorose/DeepFilterNet/tree/978576aa8400552a4ce9730838c635aa30db5e61) (v0.5.6) | Apache-2.0 or MIT. The native speech enhancement executable includes pretrained weights and runs on the CPU. Both license texts are in `bin/deep-filter-LICENSE-APACHE.txt` and `bin/deep-filter-LICENSE-MIT.txt`. [Pinned release](https://github.com/Rikorose/DeepFilterNet/releases/tag/v0.5.6) · [Dependency lockfile](https://github.com/Rikorose/DeepFilterNet/blob/978576aa8400552a4ce9730838c635aa30db5e61/Cargo.lock). |
| [Geist and Geist Mono](https://github.com/vercel/geist-font) | SIL Open Font License 1.1. See `licenses/Geist-OFL.txt` or `public/fonts/Geist-OFL.txt` in the source tree. |
| [Inter](https://github.com/rsms/inter) and [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) fonts | SIL Open Font License 1.1. Full notices are in `licenses/OFL-inter.txt` and `licenses/OFL-bricolage-grotesque.txt` relative to this notice. In the source tree those notices are in `public/fonts`. |
| [React, React DOM and Scheduler](https://github.com/facebook/react) | MIT. The identical full license for these packages is reproduced below. |
| [Lucide React](https://github.com/lucide-icons/lucide) | ISC with MIT notices for Feather-derived icons. The full package license is reproduced below. |
| [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) | Apache 2.0 and MIT during the upstream license transition. The distributed license texts are in `app.asar/node_modules/@modelcontextprotocol/server/LICENSE` and `app.asar/node_modules/@modelcontextprotocol/core/LICENSE`. |
| [Zod](https://github.com/colinhacks/zod) | MIT. The distributed license text is in `app.asar/node_modules/zod/LICENSE`. |
| [OpenTelemetry API](https://github.com/open-telemetry/opentelemetry-js) | Apache 2.0. The distributed license text is in `app.asar/node_modules/@opentelemetry/api/LICENSE`. |

The packaged uv license texts cover uv itself. Its pinned source tree records the Rust dependencies, and Astral tracks a request for consolidated binary dependency notices. [uv 0.11.24 dependency lockfile](https://github.com/astral-sh/uv/blob/0.11.24/Cargo.lock) · [Upstream notice discussion](https://github.com/astral-sh/uv/issues/17035)

## Downloaded during setup or use

- The built-in narration presets use Hexgrad’s Kokoro 82M v1.0 model and the ONNX model and voice vectors distributed by kokoro-onnx. The weights are Apache-2.0 and can be optionally included in a preloaded build. ForgeMaestro installs the MIT-licensed kokoro-onnx Python package in its app runtime. [Kokoro 82M model and license](https://huggingface.co/hexgrad/Kokoro-82M) · [Pinned model files](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1) · [kokoro-onnx license](https://github.com/thewh1teagle/kokoro-onnx/blob/main/LICENSE) · [Training audio attribution](https://huggingface.co/hexgrad/Kokoro-82M#creative-commons-attribution)
- VoxCPM2 downloads OpenBMB’s Apache-2.0 model weights and upstream training/inference code. [Model license](https://huggingface.co/openbmb/VoxCPM2/tree/7936080b41163874f38610f46f438e2c0757f9fd) · [Source license](https://github.com/OpenBMB/VoxCPM/blob/19b6bf7590025418821a86dcb817504e0ad7e5df/LICENSE)
- Training code, Python dependencies, models and tokenizers download from their upstream releases. Their source and weight terms are documented in the [model and tokenizer notes](https://github.com/forgegap/forge-maestro/blob/main/runners/README.md).
- The [imageio-ffmpeg wheel](https://pypi.org/project/imageio-ffmpeg/0.6.0/) used for optional export contains a separately licensed FFmpeg executable. The desktop packages call a local executable fetched after installation. [FFmpeg’s terms depend on the build](https://ffmpeg.org/legal.html). The Apple Silicon binary from the pinned wheel reports GPL version 2 or later. The app’s WAV export does not require FFmpeg.
- The optional background sound check downloads Google’s MediaPipe YAMNet v1 model, which declares Apache 2.0 in its model metadata. It also downloads Google’s LiteRT Python package (`ai-edge-litert` 2.5.0, Apache 2.0) and NumPy 2.2.6 (BSD 3-Clause for NumPy). The downloaded wheels retain their own notices. [Official YAMNet weights](https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite) · [Model metadata and license](https://huggingface.co/litert-community/MediaPipe-AudioClassifier-YAMNet#license-and-citation) · [LiteRT license](https://github.com/google-ai-edge/LiteRT/blob/v2.5.0/LICENSE) · [NumPy license](https://github.com/numpy/numpy/blob/v2.2.6/LICENSE.txt)
- Sound categories are selected and grouped from Google Inc.’s AudioSet ontology. The original ontology and the adapted category labels are available under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). [AudioSet ontology and dataset terms](https://research.google.com/audioset/download.html)

## React, React DOM and Scheduler license

```text
MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Lucide React license

```text
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

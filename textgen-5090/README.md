# TextGen + Qwen abliterated, tuned for the RTX 5090 (Windows 11)

A one-click build of [TextGen](https://github.com/oobabooga/textgen) (formerly oobabooga's text-generation-webui) that runs an abliterated (uncensored) Qwen model on a single RTX 5090. It picks the model, quant, context length, KV cache, speculative decoding and sampler presets for a 32 GB card.

| | |
|---|---|
| **App** | TextGen portable build for **CUDA 13.1**, which has native Blackwell kernels. Bundles llama.cpp and its own Python, so you install nothing else. |
| **Model (default)** | **Qwen3.8-27B abliterated** by huihui-ai, **Q6_K** (22.4 GB). This is the strongest Qwen that fits fully in 32 GB, and Q6_K is practically indistinguishable from the full model. |
| **Model (optional)** | **Qwen3.6-35B-A3B abliterated**, a MoE with 3B active parameters, at Q5_K_M. It's the fastest option. |
| **Medical model (optional)** | **MedGemma 2 26B-A4B**, Google's medical model, at Q6_K. It reads medical text and images and runs next to Qwen with its own launcher. See [MedGemma 2](#medgemma-2-medical-model). |
| **Qwen4 (optional)** | **Qwen4-35B-A3B abliterated** at UD-Q4_K_XL, about 200-250 tok/s with MTP. It has its own launcher on the newest official **llama.cpp** server, behind the same password, and TextGen gets that same llama.cpp so it loads Qwen4 too. See [Qwen4](#qwen4-llamacpp-launcher). |
| **Speed** | About 60 tok/s plain and **about 120-130 tok/s with MTP** (RTX 5090, Q6_K). Code gets the biggest boost. |
| **Context** | **131,072 tokens** (128K), with a q8_0 KV cache. |
| **Vision** | The model **reads images**: photos, screenshots, charts, handwriting and scanned pages. Attach them in the chat. The vision projector (about 1 GB) is downloaded and set up for you, and MTP stays on. |
| **Access** | Any browser on your home network, such as a phone, laptop or this PC, at `http://<this PC's IP>:7860`. It's **password-protected**, and **"Remember me"** signs that browser in automatically from then on. Nothing opens by itself. |
| **API** | OpenAI-compatible, at `http://<this PC's IP>:7860/v1` for every device on your network, **with no password** (loading or unloading models still needs it). See [the API](#the-api-from-other-devices). `-NoOpenApi` puts it behind the password. |
| **Extras** | A **MiniMax H3** tab that writes video prompts for MiniMax H3 (see [below](#minimax-h3-prompt-tab)), Qwen's official sampler presets, desktop shortcuts, and one-click updates. |

## Install

1. **Update the NVIDIA driver** to a current Game Ready or Studio driver. The CUDA 13.1 build needs a driver that reports `CUDA Version: 13.x` in `nvidia-smi`. The installer checks this for you.
2. Download this `textgen-5090` folder: either the repository ZIP or a `git clone`. Put it anywhere.
3. Double-click **`INSTALL.bat`**, choose **1 (BEST)** and wait. It downloads about 1 GB of app plus about 24 GB of model and vision projector, then verifies the checksums. Near the end it does two things:
   - It asks you to **choose a password** for the web UI.
   - It asks Windows for permission to **add a firewall rule** so your other devices can connect. Click **Yes**.
4. Start with the **"Qwen 5090 (TextGen)"** desktop shortcut, or `E:\Software\TextGen5090\START.bat`, and **keep that window open**. It shows the load progress and the tokens/s of every reply. When the model is loaded, it prints the addresses to open, for example:
   ```
   TextGen is ready. Open it in a browser:
   On this PC:        http://127.0.0.1:7860
   On your network:   http://192.168.1.20:7860   (phone, laptop, tablet...)
                      http://GAMING-PC:7860
   ```
5. Open one of them in any browser, enter the password, keep **Remember me on this device** ticked, and you're in. That browser goes straight in from then on.

It installs to **`E:\Software\TextGen5090`**. To use another folder, run for example `INSTALL.bat -InstallDir D:\AI\TextGen5090`. Install it on an **NVMe SSD**: a 22 GB model loads in seconds from NVMe but takes minutes from a hard disk.

If you already installed it to `C:\TextGen5090` with an earlier version, the installer offers to **move** that install to the new folder. Your models, chats, settings and password come along, and nothing is downloaded again. Close TextGen before you run it.

If Windows SmartScreen says "Windows protected your PC", click **More info > Run anyway**. This happens because the script is unsigned and was downloaded from the internet.

## Opening it from other devices, and the password

The installer puts a small password gate (`setup\scripts\lan_gate.py`) in front of TextGen:

- **Network access.** The gate listens on port **7860** on all of the PC's network adapters. TextGen itself runs behind it on `127.0.0.1:7861`, so every device on your network has to go through the password. The API is the one exception, see [below](#the-api-from-other-devices).
- **No browser pops up.** Starting TextGen only starts the server. Open the address in whatever browser you like, on this PC or another device. Bookmark it, or add it to your phone's home screen. Use `INSTALL-or-change-model.bat -OpenBrowser` if you'd like this PC's browser to open by itself.
- **Password.** You choose it during install. Change it any time with **`SET-PASSWORD.bat`**, even while TextGen is running. Changing it takes effect at once and signs out every remembered browser.
- **Remember me.** This box is ticked by default. That browser then keeps a signed sign-in cookie for **one year** and opens TextGen without asking. The cookie holds a signature, never the password. Untick the box on a borrowed device: you stay signed in only until the browser is closed, for 7 days at most. The sign-in form also works with your browser's password manager if you'd like it to remember the password itself.
- **Sign out** of a browser: open `http://<address>:7860/__tg5090/logout`.
- **Safety.** Only a salted PBKDF2 hash of the password is stored, in `user_data\lan-gate.json`. Five wrong passwords lock that device out for 30 seconds. Each further wrong try doubles the wait, up to 15 minutes. The connection is plain HTTP, like most home-network apps, so use it on a network you trust. **Don't forward port 7860 on your router**: it's meant for your local network, not the internet.

### The API from other devices

The OpenAI-compatible API is on the same address and port as the web UI, under `/v1`, for example `http://192.168.1.20:7860/v1`. It needs **no password**, so apps on your other devices (SillyTavern, Open WebUI, Continue, a Python script...) can use it. Use any API key, or none; the model name doesn't matter either.

```bat
curl http://192.168.1.20:7860/v1/chat/completions -H "Content-Type: application/json" -d "{\"messages\":[{\"role\":\"user\",\"content\":\"Hello\"}]}"
```

- **What still needs the password:** loading and unloading models and LoRAs (`/v1/internal/model/load`, `/unload`, `/v1/internal/lora/...`). A signed-in browser can still use these.
- **Who can use it:** anyone on your network who knows the address, and only there: the firewall rule is for private networks, and the port isn't forwarded to the internet.
- **To close it:** run `INSTALL-or-change-model.bat -NoOpenApi`. The API then works only for signed-in browsers and for programs on this PC. `-OpenApi` opens it again. The setting is remembered.
- **On this PC**, TextGen also answers directly at `http://127.0.0.1:5000/v1`, as before. The MiniMax H3 tab uses that address. Change the port with `-ApiPort`.
- The [Qwen4 launcher](#qwen4-llamacpp-launcher) serves its API at the same address, under the same rules.

### Firewall and network type

The installer adds one Windows Firewall rule, **`TextGen5090-LAN`**. It allows incoming TCP on port 7860 to TextGen's own `python.exe`, on **Private and Domain networks only**. Windows treats networks marked **Public** (cafes, hotels) as untrusted, so TextGen isn't reachable there, by design. If your home network is marked Public, the installer warns you. Change it under *Settings > Network & internet > Wi-Fi or Ethernet > (your network) > Network profile type > **Private***.

Updating TextGen moves its `python.exe` to a new folder, so `UPDATE.bat` asks once more for permission to update the rule.

### This PC only

Run `INSTALL-or-change-model.bat -LocalOnly`. The gate then listens on `127.0.0.1` only. The password still applies, and no firewall rule is used. Turn network access back on with `-Lan`.

## Do these two things once, for full speed

1. **NVIDIA Control Panel > Manage 3D settings > CUDA - Sysmem Fallback Policy > "Prefer No Sysmem Fallback".**
   Without this, Windows quietly moves part of the model into system RAM when VRAM gets tight, and the speed halves with no error. With it, you get a clear "out of memory" message instead, which you can fix (see Troubleshooting).
2. **Keep the 5090's VRAM for the model.** Close games, GPU video editors and other AI apps while chatting. If your CPU has integrated graphics, plugging the monitor into the motherboard frees the 5090 completely. That's optional, but it's the cleanest setup.

## What the installer sets, and why

Everything below lands in `E:\Software\TextGen5090\user_data\models\config-user.yaml`, keyed to the model file. TextGen applies these settings at startup and whenever you pick the model in the **Model** tab.

| Setting | Value | Why |
|---|---|---|
| Backend | llama.cpp (CUDA 13.1) | The fastest single-user engine on Windows. Flash attention is always on in TextGen. |
| Quant | Q6_K | This is near-lossless. Q8_0 (29 GB) would leave no room for context or MTP on a 32 GB card. |
| `gpu-layers` | -1 (auto, with `--fit`) | Puts every layer on the GPU when it fits. If something else is using VRAM, it offloads a few layers instead of crashing. |
| `fit-target` | 2048 MiB | Keeps about 2 GB free for Windows, the browser and the MTP draft context. |
| `ctx-size` | 131072 | That's 128K tokens of memory. The full 256K window needs the smaller q4_0 KV cache to fit comfortably (see Installer options). |
| `cache-type` | q8_0 | Halves the KV cache compared with fp16 at practically no quality cost. |
| `spec-type` | draft-mtp | Qwen3.8 has a multi-token-prediction head built in, and llama.cpp uses it to draft tokens that the model then verifies. The output is exactly the same, and it's about 2x faster on a 5090. |
| `draft-max` | 3 | The sweet spot between prose (best at 2-3) and code (best at 4-6) in RTX 5090 sweeps. |
| `parallel` | 1 | One chat at full speed. Extra slots cost about 20% single-stream speed and erase the MTP gain. |
| Samplers | Qwen3.8 model card | Thinking mode: temperature 1.0, top_p 0.95, top_k 20, min_p 0, presence penalty 0. |
| Max new tokens | auto (up to the context) | Thinking models need room. Qwen recommends 32K+ output tokens for hard problems. |
| `mmproj` | `mmproj-Qwen3.8-27B-BF16.gguf` | The vision projector that lets the model see images. It's kept at full BF16 precision because it's small. It works alongside MTP. |

### MTP is detected, not assumed

A GGUF without the MTP head makes llama.cpp **refuse to start** if MTP is switched on. The installer therefore reads the downloaded file's header:

- If the head is **inside the GGUF**, MTP is switched on.
- If it's **missing**, the installer downloads Unsloth's separate `mtp-*.gguf` head file and pairs it with the model. Speculative decoding never changes the output (every drafted token is checked by the main model), so this is safe even though the head comes from the original Qwen.
- If neither works, MTP stays off and everything else still runs.

### Vision is checked too

Qwen reads images through a separate vision projector file. The installer looks for one in this order:

1. The repository the model came from.
2. Unsloth's conversion of the original Qwen. Abliteration only changes the language part, so the original projector fits.

A projector made for a different model size would stop the model from loading. So before downloading, the installer reads the projector's header. It must be a vision projector, and its output size must equal the model's hidden size. The file is saved as `user_data\mmproj\mmproj-<model>-<precision>.gguf` and its checksum is verified. If no matching projector is found, the model runs text-only.

### Estimated VRAM budget (BEST profile)

| Part | Approx. |
|---|---|
| Qwen3.8-27B Q6_K weights | 20.9 GiB |
| KV cache, 131K tokens, q8_0 | ~3.2 GiB |
| Compute buffers | ~1.0 GiB |
| MTP draft context (depth 3) | ~1.4 GiB |
| Vision projector (BF16) | ~1.0 GiB |
| **Total** | **~27.5 of 31.8 GiB** (about 4 GiB left for Windows and image processing) |

The KV, MTP and projector figures are extrapolated from RTX 5090 community measurements. Each image also needs a short-lived buffer while it's read, and it uses context: about a thousand tokens for a 1-megapixel picture.

## Using it

- **Presets** (Parameters tab):
  - `Qwen3.8 - Thinking` (default): general chat, reasoning and writing.
  - `Qwen3.8 - Instruct (no thinking)`: fast direct answers. Also untick the **Enable thinking** checkbox.
  - `Qwen3.8 - Precise (code and math)`: temperature 0.6.
  - `Qwen3.8 - Creative writing`: stories and role-play, using min_p 0.05 and DRY anti-repetition. This one is a community setting, not from the model card.
  - **For webpages and long code**, use `Thinking` or `Precise`. `Creative writing` (DRY) and `Instruct` (presence penalty 1.5) penalize repeats, and HTML and code repeat the same tags and names over and over, so long pages come out broken or cut short.
- **Thinking on/off:** use the *Enable thinking* checkbox. Thinking is slower to the first answer but much better on hard questions.
- **Other models:** if you installed both, run `START-fast.bat` (or `START-medgemma.bat` for MedGemma 2), or pick the model in the **Model** tab and click **Load**. Its tuned settings load with it.
- **API:** OpenAI-compatible, at `http://<this PC's IP>:7860/v1` from any device on your network without a password, and at `http://127.0.0.1:5000/v1` on this PC. See [the API](#the-api-from-other-devices). Clients that send no sampling settings get the Qwen3.8 thinking-mode defaults.
- **Phones and tablets:** the TextGen UI works in mobile browsers. Use your browser's *Add to Home screen* to get an app-like icon.
- **Images:** drag a picture into the chat box, or use its attach button, then ask about it. Several images per message work too. Through the API, send images the usual OpenAI way: an `image_url` part with a base64 `data:` URL. To run text-only and free about 1 GB of VRAM, use `INSTALL-or-change-model.bat -NoVision`. The vision setting is also under **Model > Multimodal (vision)**.

## MedGemma 2 (medical model)

[MedGemma 2](https://developers.google.com/health-ai-developer-foundations/medgemma) is Google's open medical model, released on 3 December 2026 and built on Gemma 4. The 26B-A4B version is a mixture-of-experts model with about 4B active parameters, so it is quick on a 5090. It reads medical text (questions, notes, lab results, reports) and medical images (X-rays, skin, pathology and similar).

**Install it:** run `INSTALL-or-change-model.bat` and choose **4 (MEDGEMMA)**, or run `INSTALL-or-change-model.bat -Model medgemma`. Your Qwen models are kept. It downloads about 24 GB: the model plus its vision projector.

**Start it:** use the **"MedGemma 5090 (TextGen)"** desktop shortcut, or `START-medgemma.bat`. Only one model runs at a time, so close the Qwen window first. You can also switch in the web UI under **Model** > pick the MedGemma file > **Load**; its settings load with it. If MedGemma is the only model you installed, `START.bat` starts it.

**Then:** in the **Parameters** tab, choose the preset **`MedGemma 2`**. Qwen's presets use top_k 20, while Google recommends 64 for MedGemma. `START-medgemma.bat` already sets these values as the API defaults. Keep *Enable thinking* on for hard cases, or untick it for quick answers.

| Setting | Value | Why |
|---|---|---|
| Download | `ggml-org/medgemma-2-26B-A4B-it-GGUF` (the llama.cpp project's conversion), otherwise Unsloth's or AtomicChat's | These are GGUF builds of `google/medgemma-2-26B-A4B-it` that TextGen can load. |
| Quant | Q6_K (about 23 GB) | Near-lossless, with room left for the vision projector and 128K context. Q8_0 wouldn't leave enough room. |
| `ctx-size` | 131072 | That's the context Google validated. The architecture allows 256K. |
| `cache-type` | **fp16** | Gemma 4's attention heads are 512 wide, and llama.cpp builds don't all have a quantized (q8_0) flash-attention kernel for them. Without one, the q8_0 cache quietly runs attention on the CPU. Most layers use a 1024-token sliding window, so even fp16 is only about 3 GB at 128K. |
| MTP | off | llama.cpp has no MTP for Gemma 4 yet. The MoE design makes it fast anyway. |
| Samplers | Google's recommendation | temperature 1.0, top_p 0.95, top_k 64 (preset `MedGemma 2`). |
| `mmproj` | `mmproj-MedGemma-2-26B-A4B-BF16.gguf` | MedGemma's own vision projector. It's checked against the model like Qwen's. |

VRAM is about 23 GB of weights, about 1 GB for the projector, about 3 GB of KV cache and about 1 GB of buffers. That's roughly 26.5 of 31.8 GiB.

**Hugging Face login:** Google's own MedGemma repository needs a Hugging Face login and accepted terms. The GGUF copies the installer uses may ask for the same. If they do, the installer explains what to do: accept the terms on the model page while logged in, create a *Read* token at <https://huggingface.co/settings/tokens>, and paste it when asked. The token is used for that run only and isn't saved.

**Please note:** MedGemma is made for **research and for building health apps**. It isn't a doctor and isn't cleared for diagnosis or treatment decisions. Check what it says, especially about medication and doses, and talk to a clinician about real health questions. Its use is covered by Google's [Health AI Developer Foundations terms](https://developers.google.com/health-ai-developer-foundations/terms). MedGemma is not abliterated: it keeps Google's safety behavior.

## Qwen4 (llama.cpp launcher)

[Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B) came out on 3 December 2026. It's a mixture-of-experts model with about 3B active parameters, a built-in MTP head and a 1M-token native context, and it reads images. This build uses huihui-ai's abliterated version.

TextGen's newest release (4.9) bundles a llama.cpp from before Qwen4. Qwen4 needs llama.cpp **b12973 or newer** (architecture `qwen4exp`). So the installer downloads the newest **official llama.cpp** build and uses it two ways:

- **`START-qwen4.bat`** runs llama.cpp's own server (`llama-server`) with Qwen4, behind the same password gate. This is the fastest way to run it.
- **TextGen** gets the same build in place of its bundled one, so Qwen4 also loads from TextGen's Model tab, with the MiniMax H3 tab and the rest of TextGen.

**Install it:** run `INSTALL-or-change-model.bat` and choose **5 (QWEN4)**, or run `INSTALL-or-change-model.bat -Model qwen4`. Your other models are kept. It downloads about 37 GB (the model and its vision projector), plus about 0.7 GB of llama.cpp into `llama.cpp\` (and a copy of it for TextGen).

**Start it:** use the **"Qwen4 5090 (llama.cpp)"** desktop shortcut, or `START-qwen4.bat`. Only one model runs at a time, so close the TextGen window first. It uses the same addresses, password and *Remember me* as TextGen, so your bookmarks keep working. When the model is loaded, the window prints:

```
Qwen4-35B-A3B abliterated is ready. Open it in a browser:
On this PC:        http://127.0.0.1:7860
On your network:   http://192.168.1.20:7860   (phone, laptop, tablet...)
API, no password:  http://192.168.1.20:7860/v1   (OpenAI-compatible; any API key works)
```

**The chat page is llama.cpp's own**, not TextGen's: a clean chat with image upload, the thinking shown in a fold-out, and settings behind the gear icon. TextGen's tabs, presets and the MiniMax H3 tab are only in TextGen.

- **Thinking** is on by default. To answer without thinking, start it as `START-qwen4.bat --reasoning off`. Through the API, send `"chat_template_kwargs": {"enable_thinking": false}`. For non-thinking answers Qwen recommends temperature 0.7, top_p 0.8 and presence penalty 1.5.
- **Extra llama-server flags** go after the launcher name and win over the defaults, for example `START-qwen4.bat -c 65536`.
- **In TextGen**, pick the Qwen4 file (`...-00001-of-00002.gguf`) in the Model tab and click **Load**. The installer has already set its context, KV cache, MTP, vision projector and the `--special` extra flag. That flag makes llama.cpp send Qwen4's `</think>`, which is a control token; without it TextGen never sees the thinking end.
- TextGen's own llama.cpp is kept next to the new one, in the app folder's `llama_cpp_binaries\bin-textgen`. To go back to it, run `INSTALL-or-change-model.bat -TextGenLlamaCpp own`; TextGen then can't load Qwen4, but `START-qwen4.bat` still can. `-TextGenLlamaCpp new` switches TextGen to the newer build again.
- The newer llama.cpp dropped two Model-tab checkboxes, **no-mmap** and **mlock**: leave them off, or the model won't load.
- Qwen4's chat template uses two things TextGen doesn't handle on its own: a `{% generation %}` tag and a strict list of reasoning efforts. A small extension the installer adds, `template_compat`, handles both. TextGen's **Reasoning effort** maps to Qwen4's like this: *low* is low, while *medium* and *high* both give Qwen4's default, high. With thinking off, the effort is off.
- **Long answers that stop half-way** (a webpage that ends mid-file): Qwen4 has two end tokens, `<|im_end|>` (end of turn) and `<|endoftext|>`. Deep into a long reply it sometimes picks `<|endoftext|>` mid-answer, a known Qwen4 problem ([QwenLM/Qwen4#26](https://github.com/QwenLM/Qwen4/issues/26), [jundot/omlx#6141](https://github.com/jundot/omlx/issues/6141)). `template_compat` blocks that token in TextGen, and `START-qwen4.bat` does the same with `--logit-bias 248044-100`. The turn still ends normally on `<|im_end|>`. It's a bias of -100 rather than a hard ban (`-inf`), because llama.cpp rejects every request that uses tools or a grammar while an end token is hard-banned.
- **Thinking with no answer:** past about 20K tokens of thinking, Qwen4 can go round in circles, or end its turn while still thinking. So the thinking is capped at **16,384 tokens**. At the cap, or if the turn ends inside the thinking, the thinking is closed with Qwen's own sentence (*"Considering the limited time by the user, I have to give the solution based on the thinking directly now."*) and the model writes its answer. In TextGen, change the cap with `template_compat-thinking_budget` in `user_data\settings.yaml` (0 = no cap). For the launcher, use `START-qwen4.bat --reasoning-budget 32768`, or `-1` for no cap. If a reply still has nothing outside the thinking, TextGen shows the thinking as the answer instead of an empty *Thinking...* box. Chats from before these fixes can have empty answers in their history, so start a new chat.

| Setting | Value | Why |
|---|---|---|
| Download | `huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF`; otherwise mradermacher's, prithivMLmods' or eightman999's copies | The abliterated Qwen4 builds. huihui-ai's are made from Unsloth's quants. |
| Quant | **UD-Q4_K_XL** (about 36 GB on disk), otherwise Q4_K_M, then IQ4_XS | About 24.7 GB of it goes to the GPU. The rest is an 11 GB n-gram table that stays in system RAM: llama.cpp reads a few rows of it per token, so it costs no speed. Unsloth measured about the same accuracy for every quant from IQ3 up. |
| Context | 131,072 tokens, **f16** KV cache | The fastest setup measured with MTP. Larger windows need a q8_0 or q4_0 cache (`-ContextSize 262144 -CacheType q8_0`). |
| MTP | built-in head, `--spec-type draft-mtp --spec-draft-n-max 2` | +45-65% tok/s measured on an RTX 5090 laptop and a 3090. A depth of 2 beat 3 and 4 on both cards. |
| `--logit-bias 248044-100` | blocks `<\|endoftext\|>` | Stops Qwen4 ending long answers (webpages, code) half-way. See above. |
| `--reasoning-budget 16384` | at most 16K tokens of thinking | Then llama.cpp closes the thinking and Qwen4 answers. See above. Sampling on the GPU (`-bs`) is left off, because llama.cpp turns it off whenever there is a thinking budget. |
| `--fit on --fit-target 1536` | keep 1.5 GB of VRAM free | If something else holds VRAM (a game, many browser tabs), llama.cpp moves a few experts to the CPU instead of failing. It changes nothing when everything fits. |
| Samplers | temperature 1.0, top_p 0.95, top_k 20, min_p 0 | Qwen's thinking-mode settings, as the server defaults. The chat page and API clients can override them. |
| Vision | `mmproj-Qwen4-35B-A3B-BF16.gguf` from `unsloth/Qwen4-35B-A3B-GGUF` | Checked against the model before it's downloaded, like Qwen's. |
| llama.cpp | newest official Windows build for CUDA 13 (`llama.cpp\`) | `UPDATE.bat` and every installer run fetch a newer build when there is one. To pin a build, use `-LlamaCppVersion b13171`. |

**System RAM:** 32 GB is the comfortable minimum, because of the n-gram table. The installer warns if the PC has less.

**If it runs out of VRAM while loading,** the launcher halves the context (down to 16K tokens), tries again and tells you. To keep a smaller context, use `START-qwen4.bat -c 65536` or `INSTALL-or-change-model.bat -Model qwen4 -ContextSize 65536`.

## MiniMax H3 prompt tab

[MiniMax H3](https://github.com/MiniMax-AI/MiniMax-H3) (Hailuo 3) is a video model that makes clips of 4–15 seconds with sound. It follows prompts best when they are written in the special format of its own prompt rewriter, H3-Context-IR. MiniMax doesn't release that rewriter, but it does publish the [guide](https://github.com/MiniMax-AI/MiniMax-H3/tree/main/skills/h3-prompt-writing) for writing prompts in that format. The **MiniMax H3** tab gives that guide to your Qwen model and lets it do the rewriting.

1. Open the **MiniMax H3** tab. It's next to Chat, Notebook and the other tabs.
2. Describe the video in plain words, for example: *A fisherman pulls a glowing jellyfish out of the sea at night; he whispers "You again?"*. Pick the **video length** (4–15 seconds).
3. Optional: attach **pictures**. They become `<Picture 1>`, `<Picture 2>` and so on, in upload order. Qwen looks at them, so the prompt describes the same people, clothes and setting. Pick a **Mode** to say what they are:

   | Mode | What it does |
   |---|---|
   | Auto | Lets the model decide from what you give it. |
   | T2VA | Text to video. |
   | I2VA | Picture 1 is the first frame. |
   | FL2VA | Picture 1 is the first frame and Picture 2 the last. |
   | L2VA | Picture 1 is the last frame. |
   | Ref2VA | Pictures, videos or audio are references for characters, places, motion, voice or music. Describe any videos or audio in the *Reference videos or audio* box, because the model can't watch or hear them. |

4. Click **Write the H3 prompt**. Copy the result with the button at the top right of the box and paste it into H3. Set H3's own length to the same number of seconds.
5. To adjust the prompt, type what to change in **Change something** (for example *make it 10 seconds and add a shot from above*) and click **Revise the prompt**.
6. Choose the **Ask a question about H3 prompting** mode to ask about the format itself, for example *how do I make a voice-over?*

*Let the model think first* is on by default. It's slower but follows the guide's exact format more reliably. The model's reasoning is under *The model's thinking*.

The tab uses whichever model is loaded in TextGen, through TextGen's own API on this PC. It isn't part of the Qwen4 launcher, whose chat page is llama.cpp's: to use the tab with Qwen4, load Qwen4 in TextGen instead. The installer downloads MiniMax's official guide into `user_data\extensions\h3_prompts\guide`. When MiniMax updates the guide, click **Download the official guide** in the tab, or run `UPDATE.bat`. Without the official guide, the tab uses a short built-in summary.

## Installer options

Pass these to `INSTALL.bat`, `INSTALL-or-change-model.bat` or `UPDATE.bat`, for example `INSTALL.bat -Model both -Yes`. The port, `-LocalOnly`, `-OpenBrowser`, `-NoVision` and `-NoOpenApi` are remembered for later runs and updates. `-ContextSize`, `-CacheType`, `-Quant` and `-DraftMax` apply to the models picked in that run.

| Option | Effect |
|---|---|
| `-Model best\|fast\|both\|medgemma\|qwen4\|all` | Skip the menu. `medgemma` adds MedGemma 2, `qwen4` adds the Qwen4 launcher. `all` installs every model. Models you already installed are kept. |
| `-InstallDir D:\TextGen5090` | Install somewhere else. The default is `E:\Software\TextGen5090`. |
| `-ContextSize 262144` | A different context length. Use 262144 with `-CacheType q4_0` for the full 256K window. |
| `-CacheType q4_0` | A smaller KV cache, for very long contexts. |
| `-Quant Q5_K_M` | A different quant. `Q8_0` only fits with a short context; you'd also want `-ContextSize 16384`. |
| `-DraftMax 4` | A deeper MTP draft. Try 4 for mostly-code work. |
| `-NoMtp` | Turn MTP speculative decoding off. |
| `-NoVision` / `-Vision` | Leave out the vision projector (text only, about 1 GB less VRAM), or put it back (the default). |
| `-Cuda 12.4` | The older CUDA build, for drivers without CUDA 13. It's slower. Applies to llama.cpp for Qwen4 too. |
| `-LlamaCppVersion b13171` | Pin the llama.cpp build for Qwen4 instead of the newest (`latest`). |
| `-TextGenLlamaCpp own\|new` | Which llama.cpp TextGen runs when Qwen4 is installed. `new` (default) is the same build as `START-qwen4.bat`, so TextGen loads Qwen4 too. `own` keeps or puts back TextGen's bundled build, which can't load Qwen4. Remembered. |
| `-OpenApi` / `-NoOpenApi` | The API at `/v1` works without the password (the default), or needs it too. |
| `-ApiPort 5001` | TextGen's own API port on this PC (default 5000). Other devices keep using the web UI port. |
| `-Port 8080` | A different port for the web UI. TextGen itself then uses the next one, 8081. |
| `-LocalOnly` / `-Lan` | Only this PC, or back to your whole network (the default). |
| `-OpenBrowser` / `-NoOpenBrowser` | Open this PC's browser by itself when TextGen is ready, or not (the default). |
| `-ChangePassword` | Choose a new password during the install. `SET-PASSWORD.bat` does the same at any time. |
| `-NoFirewallRule` | Don't touch Windows Firewall. You then allow port 7860 yourself. |
| `-ResetSettings` | Put the UI defaults back. Your old file is kept as a backup. |
| `-Yes` | No questions. On a first install this generates a random password and prints it. |

To download through a Hugging Face account, set `HF_TOKEN` first: `set HF_TOKEN=hf_xxx` and then `INSTALL.bat`. If a model needs a login, the installer also asks for the token itself.

## Updating

Run **`E:\Software\TextGen5090\UPDATE.bat`**. It installs the newest TextGen release and removes the old app folder. If Qwen4 is installed, it also fetches the newest llama.cpp build, for `START-qwen4.bat` and for TextGen. It keeps:

- your models, chats and settings,
- any loader values you changed in the UI,
- your password and remembered browsers.

To get a newer version of this installer itself, download it again and run its `INSTALL.bat`. That's how you get the LAN and password features if you installed version 1.0.

## Folder layout

```
E:\Software\TextGen5090\
  START.bat                      start TextGen (then open the printed address)
  START-fast.bat                 only if you installed both Qwen models
  START-medgemma.bat             MedGemma 2, if installed next to Qwen
  START-qwen4.bat                Qwen4 on llama.cpp's own server, if installed
  SET-PASSWORD.bat               change the web UI password
  UPDATE.bat                     newest TextGen, keeps everything
  INSTALL-or-change-model.bat    re-run the menu: add a model, change options
  textgen-<version>\             the app (replaced on update)
  llama.cpp\                     llama-server for Qwen4 (replaced on update)
  user_data\                     yours: models, chats, presets, settings (kept forever)
    CMD_FLAGS.txt                startup flags (written by the installer)
    settings.yaml                UI defaults
    models\config-user.yaml      per-model loader settings
    mmproj\                      vision projectors (let the models read images)
    extensions\h3_prompts\       the MiniMax H3 tab and MiniMax's prompt guide
    extensions\template_compat\  lets TextGen use Qwen4's chat template
    lan-gate.json                ports, password hash, sign-in key, open API on/off
  setup\                         a copy of this installer, used by UPDATE.bat
    scripts\lan_gate.py          the password gate (for TextGen and for llama-server)
```

To uninstall, delete `E:\Software\TextGen5090` and the desktop shortcut. Then remove the firewall rule: run `netsh advfirewall firewall delete rule name=TextGen5090-LAN` in a terminal opened as administrator. Nothing else is written anywhere.

## Troubleshooting

| Problem | Fix |
|---|---|
| `context type MTP requested but model doesn't contain MTP layers` | Run `INSTALL-or-change-model.bat -NoMtp`. The installer normally prevents this. |
| Out of memory while loading | Close other GPU apps, then try `INSTALL-or-change-model.bat -ContextSize 65536`. |
| Much slower than the numbers above | Check `nvidia-smi` while chatting: the memory used should be about 27 GB and nothing should be in "shared GPU memory" (Task Manager > GPU). Set the Sysmem Fallback Policy above. Don't power-limit the card: MTP uses the extra watts. |
| Phone or laptop can't connect | Check four things. (1) The START window is open and says *TextGen is ready*. (2) Both devices are on the same network: guest Wi-Fi and VPNs usually isolate devices. (3) The network is **Private**, not Public (see above). (4) The firewall rule exists: run `INSTALL-or-change-model.bat` again and click **Yes**. Use the numeric address (`http://192.168.x.x:7860`) if the PC name doesn't work. |
| "TextGen is starting" page won't go away | The model is still loading; the page reloads by itself. If it stays, look at the START window for an error. |
| Forgot the password | Run `SET-PASSWORD.bat` on the PC. |
| `Cannot listen on port 7860` | TextGen is already running in another window, or another app uses the port. Close it, or pick another port with `-Port 8080`. |
| `CMD_FLAGS.txt contains --listen` | Remove `--listen`, `--share` or `--public-api` from `user_data\CMD_FLAGS.txt`. They would put TextGen on the network without the password, so the gate refuses to start. |
| Out of memory when you send an image | Close other GPU apps, or send a smaller image. You can also lower the context with `INSTALL-or-change-model.bat -ContextSize 65536`. `-NoVision` turns images off. |
| The MiniMax H3 tab says it can't reach TextGen's API | Start TextGen with `START.bat`, which turns the API on, and load a model. Don't remove `--api` from the command line. |
| The MiniMax H3 tab is missing | Run `INSTALL-or-change-model.bat` again. It puts `--extensions h3_prompts` back into `user_data\CMD_FLAGS.txt`. |
| Loading fails with an `mmproj` error | Run `INSTALL-or-change-model.bat -NoVision` to go text-only, then report it. The installer normally prevents this by checking the projector against the model. |
| Download stalls or fails | Run `INSTALL.bat` again; downloads resume where they stopped. If Hugging Face asks for a login, set `HF_TOKEN` (see above). |
| `That token cannot download these files yet` (MedGemma) | Open each listed Hugging Face page while logged in, accept the terms, wait a minute and try again. The token must belong to that same account. |
| MedGemma is slow (far below 100 tok/s) | Check that its cache type is `fp16` (Model tab). A q8_0 cache can move Gemma 4's attention onto the CPU. Re-run `INSTALL-or-change-model.bat -Model medgemma` to restore the tuned settings. |
| Qwen4: `llama-server stopped while loading the model` | Read the lines above it in the window. Out of memory: close other GPU apps, or start with `START-qwen4.bat -c 65536`. `unknown model architecture` means llama.cpp is too old: run `UPDATE.bat`. |
| Qwen4 in TextGen's Model tab: `unknown model architecture: 'qwen4exp'` | TextGen still has its own, older llama.cpp. Close TextGen, then run `INSTALL.bat` from the newest zip with the same choices: it gives TextGen the newer llama.cpp and downloads no model again. Or use `START-qwen4.bat`. |
| Qwen4 in TextGen sometimes shows only a *Thinking...* box, with no answer | Start a new chat (older chats have empty answers in their history), and update `user_data\extensions\template_compat\script.py` from the newest zip by running its `INSTALL.bat`: the extension then closes runaway thinking and has the model answer. |
| Qwen4 stops a webpage or other long answer half-way | Run `INSTALL.bat` from the newest zip with the same choices (nothing is downloaded again): it blocks the token Qwen4 wrongly stops on, in TextGen and in `START-qwen4.bat`. Use the `Thinking` or `Precise` preset, not `Creative writing` or `Instruct`. If the reply hit TextGen's **max_new_tokens**, tick **auto_max_new_tokens** (Parameters tab), or click **Continue**. |
| Qwen4 in TextGen stays on *Thinking...* and the answer never shows | llama.cpp left out Qwen4's `</think>`. In the Model tab, put `--special` in **extra-flags**, click **Save settings** and load the model again (the installer from the newest zip does this for you). If it's only slow, set **Reasoning effort** to *low* or turn thinking off. |
| Qwen4 in TextGen: `Encountered unknown tag 'generation'` or `Unexpected reasoning effort medium` | The `template_compat` extension isn't loaded. Close TextGen and run `INSTALL.bat` from the newest zip with the same choices (nothing is downloaded again), then start TextGen with `START.bat`. |
| A model won't load in TextGen after installing Qwen4 (`invalid argument: --no-mmap` or `--mlock`) | Untick **no-mmap** and **mlock** in the Model tab: the newer llama.cpp doesn't have them. If something else breaks, run `INSTALL-or-change-model.bat -TextGenLlamaCpp own` to put TextGen's own llama.cpp back. |
| An app on another device gets `401` from the API | The API is closed: run `INSTALL-or-change-model.bat -OpenApi`. Loading or unloading models always needs the password; load the model in the web UI instead. |
| `Port 5000 is in use by another program` | Some other app uses port 5000. TextGen's API then moves to a free port on this PC; other devices aren't affected. To pick one yourself, use `-ApiPort 5001`. |
| `Drive E:\ is not available on this PC` | Choose another folder: `INSTALL.bat -InstallDir D:\TextGen5090`. |
| `Your driver supports CUDA 12.x` | Update the NVIDIA driver, or use `-Cuda 12.4`. |

## About "abliterated"

Abliteration removes the model's refusal behavior by projecting out the "refusal direction" from its weights. The model will answer requests the original Qwen declines. Everything runs locally and nothing leaves your PC, but what you generate and do with it is your responsibility.

## Sources

- TextGen: <https://github.com/oobabooga/textgen>. The installer flags, `user_data` layout and MTP auto-detection were read from its source.
- Abliterated models: [huihui-ai/Huihui-Qwen3.8-27B-abliterated-GGUF](https://huggingface.co/huihui-ai/Huihui-Qwen3.8-27B-abliterated-GGUF) and [huihui-ai/Huihui-Qwen3.6-35B-A3B-abliterated-MTP-GGUF](https://huggingface.co/huihui-ai/Huihui-Qwen3.6-35B-A3B-abliterated-MTP-GGUF), with mradermacher's quants as fallbacks.
- Sampling: the [Qwen/Qwen3.8-27B](https://huggingface.co/Qwen/Qwen3.8-27B) model card.
- Vision projector: the model's own GGUF repository when it has one, otherwise [unsloth/Qwen3.8-27B-GGUF](https://huggingface.co/unsloth/Qwen3.8-27B-GGUF) (or the Qwen3.6-35B-A3B equivalent).
- MedGemma 2: [model card](https://developers.google.com/health-ai-developer-foundations/medgemma/model-card), with GGUFs from [ggml-org](https://huggingface.co/ggml-org/medgemma-2-26B-A4B-it-GGUF), [Unsloth](https://huggingface.co/unsloth/medgemma-2-26B-A4B-it-GGUF) and [AtomicChat](https://huggingface.co/AtomicChat/medgemma-2-26B-A4B-it-GGUF). Gemma 4 support in llama.cpp: [PR #21309](https://github.com/ggml-org/llama.cpp/pull/21309). The fp16 KV cache choice comes from [llama.cpp issue #24485](https://github.com/ggml-org/llama.cpp/issues/24485).
- MiniMax H3 prompt format: MiniMax's [h3-prompt-writing guide](https://github.com/MiniMax-AI/MiniMax-H3/tree/main/skills/h3-prompt-writing) (downloaded at install time, not copied into this repository).
- RTX 5090 MTP benchmarks and tuning (draft depth, `--parallel 1`, power, desktop VRAM spill), including runs with the vision projector loaded alongside MTP: <https://github.com/sudoingX/qwen38-mtp>.
- Qwen4: [Qwen/Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B), abliterated by [huihui-ai](https://huggingface.co/huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF), quants and vision projector from [Unsloth](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF). MTP, `-bs` and context measurements: <https://github.com/sudoingX/qwen4-35b-mtp>. llama.cpp's Windows builds and flags were read from its release workflow and `common/arg.cpp` (<https://github.com/ggml-org/llama.cpp>).

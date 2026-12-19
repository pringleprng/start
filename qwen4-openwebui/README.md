# Qwen4 abliterated + Open WebUI, tuned for the RTX 5090 (Windows 11)

A one-click build that runs the abliterated (uncensored) **Qwen4-35B-A3B** on a single RTX 5090, with **[Open WebUI](https://github.com/open-webui/open-webui)** as the only interface. There's no TextGen: llama.cpp's own server runs the model, and Open WebUI is the chat app on top.

| | |
|---|---|
| **Model** | **Qwen4-35B-A3B abliterated** by huihui-ai, at **UD-Q4_K_XL**. It's a mixture-of-experts model with about 3B active parameters. It reads images and thinks before it answers. **Qwen4 Heretic v3**, a second uncensored build measured closest to the original Qwen4, can sit next to it in the model menu (see *Extra models*). |
| **Engine** | The newest official **llama.cpp** build for Windows + CUDA 13 (`llama-server`). Qwen4 needs build b12973 or newer. |
| **Speed** | About **200-250 tokens/s** with Qwen4's built-in MTP head (speculative decoding). |
| **Context** | **131,072 tokens** (128K), f16 KV cache. |
| **App** | **Open WebUI 0.14**: chats and folders, image upload, documents, web search, code, memory, and a phone-friendly page. It runs on a private Python inside the install folder, and nothing is installed system-wide. |
| **Fixes built in** | Long answers such as webpages no longer stop half-way, and thinking is capped so you always get an answer. These are the same fixes as in the TextGen build. |
| **More models (optional)** | **Qwen4 Heretic v3**, **MedGemma 2** (Google's medical model), **MedGemma 2 abliterated** and **Gemma 4 abliterated**, in the model menu next to Qwen4. One runs at a time; picking one loads it. See *Extra models*. |
| **Access** | Any browser on your home network, at `http://<this PC's IP>:8080`, with Open WebUI's own sign-in. llama-server stays on this PC. |
| **Already have TextGen5090 with Qwen4?** | The installer reuses those model files through hard links, so there's no second 37 GB download and no extra disk space. |

## Install

1. **Update the NVIDIA driver** to a current Game Ready or Studio driver. `nvidia-smi` must show `CUDA Version: 13.x`; the installer checks this for you.
2. Download this `qwen4-openwebui` folder and put it anywhere.
3. Double-click **`INSTALL.bat`** and wait. It sets up:
   - Python and Open WebUI, about 3 GB.
   - llama.cpp, about 0.7 GB.
   - Qwen4, about 37 GB. If TextGen5090 already has Qwen4, the installer links those files instead and downloads nothing.
   - Only if you want it: image generation, about 20 GB more. The installer asks **Add image generation? (y/n)**; see *Making pictures* below.
   - Only if you want them: Qwen4 Heretic v3 (36 GB), MedGemma 2, MedGemma 2 abliterated and Gemma 4 abliterated (about 24 GB each). The installer asks **Add which? (1-6)**; see *Extra models* below.

   Near the end it does three things:
   - It asks you to **choose a password**. You sign in as **`admin@localhost`** with that password.
   - It starts Open WebUI once to create your account and five presets. This takes 1-3 minutes.
   - It asks Windows for permission to **add a firewall rule**, so your phone and laptop can connect. Click **Yes**.
4. Start it with the **"Qwen4 Open WebUI"** desktop shortcut, or with `E:\Software\Qwen4-OpenWebUI\START.bat`. **Keep that window open.** When everything is loaded, it prints:
   ```
   Qwen4 + Open WebUI is ready. Open it in a browser:
   On this PC:        http://127.0.0.1:8080
   On your network:   http://192.168.1.20:8080   (phone, laptop, tablet...)
                      http://GAMING-PC:8080
   Sign in as admin@localhost with your password (RESET-PASSWORD.bat if forgotten).
   ```
5. Open one of those addresses and sign in. The browser stays signed in from then on.

It installs to **`E:\Software\Qwen4-OpenWebUI`**. To use another folder, run for example `INSTALL.bat -InstallDir D:\AI\Qwen4-OpenWebUI`. Use an **NVMe SSD**.

If Windows SmartScreen says "Windows protected your PC", click **More info > Run anyway**. The scripts are unsigned.

**TextGen and this build** can both be installed, but run **one at a time**: each needs the whole 5090. Close the TextGen window before you start this one. They use different ports (TextGen 7860, this one 8080), so bookmarks don't clash.

## Do these two things once, for full speed

1. **NVIDIA Control Panel > Manage 3D settings > CUDA - Sysmem Fallback Policy > "Prefer No Sysmem Fallback".** Without this, Windows quietly moves part of the model into system RAM when VRAM gets tight, and the speed halves with no error.
2. **Keep the 5090's VRAM for the model.** Close games and other GPU apps while chatting.

## Using it

**Pick a preset** in the model menu at the top of a chat. The installer creates five:

| Preset | What it does | Use it for |
|---|---|---|
| **Qwen4 abliterated** (default) | Thinks first, with Qwen's thinking-mode settings (temperature 1.0, top_p 0.95, top_k 20). | Chat, questions, writing. |
| **Qwen4 abliterated - Precise** | Thinks first, temperature 0.6. | **Webpages, code**, maths, exact answers. |
| **Qwen4 abliterated - Quick** | Thinks briefly (reasoning effort *low*). | Faster answers that still reason. |
| **Qwen4 abliterated - No thinking** | Answers at once, with Qwen's non-thinking settings (temperature 0.7, top_p 0.8, presence penalty 1.5). | Quick replies. It also writes the chat titles (with extra models installed, each chat's own model does). |
| **Qwen4 abliterated - Roleplay** | Answers at once and stays in character, with its own story prompt and livelier settings (see *Roleplay and stories*). | Roleplay, stories, characters. |

- **Straight answers:** every preset except Roleplay has a short **system prompt** that tells Qwen4 to answer the question you asked, in plain words, with no warnings and no explaining what a word means or where it comes from, and to read each message with the whole conversation in mind. Without it the abliterated model often dodges a touchy or slang question, for example by giving the Latin origin of a crude word instead of answering. Change or remove the prompt under *Workspace > Models*: edit the preset, change *System Prompt*, then click *Save & Update*. Each preset has its own prompt.
- **Futanari:** every default prompt (all the presets, Roleplay and the extra models included, and the picture tools' translation prompts) explains what futanari means, and tells the model to call futanari characters **she/her**, never he/him. Models often switch to "he" once a penis comes up. Presets from an earlier version get the note at the next `START.bat`: an unchanged prompt is replaced by the new one, and a prompt you wrote yourself keeps your text, with the note added at its end. It is one paragraph at the end of the *System Prompt*, so you can edit or remove it there.
- **The thinking** shows as a fold-out (*Thought for 12 seconds*) above each answer. It is capped at 16,384 tokens; then Qwen4 is told to answer. Change the cap with `INSTALL-or-change-settings.bat -ThinkingBudget 32768`, or `0` for no cap. Qwen4 also sees its own thinking from earlier answers, as it is built to (Qwen calls this *preserve thinking*, on by default). Open WebUI sends it back only when its connection is of type *llama.cpp*, which `START.bat` now sets; before, every earlier answer reached Qwen4 without its thinking, and between a tool call (a web search, a picture tool) and the answer it lost its own plan. Long thinking chats fill the 128K memory a little sooner this way.
- **Images:** drag a photo, screenshot or scanned page into the chat box, or many at once. Qwen4 reads each picture at up to 4.2 megapixels (4,096 image tokens, Qwen-VL's own limit; llama.cpp's default is 2.2 megapixels), so small text on a full page or a big photo stays readable. Small images are enlarged first, so small text and icons come out right. For many pictures, or a whole archive of them, see *Many pictures, and whole archives* below.
- **Web search and web pages:** off in every new chat. Switch on **Web Search** under **+** in the chat box, and the model can search the web and open pages by itself. Search uses DuckDuckGo, with no account or key, or your own SearXNG, which also lets it find pictures (see *Your SearXNG, and pictures from the web*). It can also open pages on your home network, such as a router, NAS or printer page: give it the address, e.g. *"what does http://192.168.1.20 say?"*. Servers on this PC itself (llama-server, ComfyUI) stay out of its reach. To keep it to the public web, run `INSTALL-or-change-settings.bat -NoLanFetch` (`-LanFetch` turns it back on). To have Web Search on in every new chat of a preset: *Workspace > Models*, edit the preset, tick *Web Search* under *Default Features*.
- **Documents:** drop a PDF or text file into the chat, or build a Knowledge base under *Workspace > Knowledge*. The first time, Open WebUI downloads a small model (about 90 MB) for searching documents.
- **Tools:** Open WebUI 0.14 lets the model use tools by itself: the time, your files and knowledge, memory, web search and code. Every tool a preset has is described to Qwen4 with every message, which costs time on each reply, so the presets keep only these. Past-chat search, notes, and the tools meant for teams and automation are off. *Ask the user first* is also off, so a long answer isn't stopped for questions. Change a preset's tools under *Workspace > Models*: edit the preset, then go to *Builtin Tools*.
- **More people:** sign-ups are off. To add family members, open *User Management* in the user menu (bottom left) and click **Add User**. They get their own chats.
- **Settings you change in Open WebUI** (the *System*, *AI* and *Capabilities* parts of *Settings*) are kept, and win over the installer's defaults. The one exception is the connection to llama-server, which `START.bat` keeps pointing at the right port.

Tags, follow-up suggestions and autocomplete are off. llama.cpp answers one request at a time, so they would make you wait after every reply. Turn them on under *Settings > System Model* if you want them.

### Roleplay and stories

Use the **Roleplay** preset. Its system prompt tells Qwen4 to play the characters and narrate, stay in character, skip warnings and summaries, and never act or speak for your character. It doesn't think first, so replies start at once, and its settings make the writing more varied than the assistant presets do.

- **Set the scene** in your first message: the characters, the place, and who you play.
- **Characters you keep:** in *Workspace > Models*, open the **...** menu of *Qwen4 abliterated - Roleplay* and choose **Clone**. In the copy, change the name, and add your character at the end of the *System Prompt*: looks, personality, how they talk, the setting, and who you are. Leave the text that's already there; it keeps Qwen4 in character. Click **Save & Create**, and the character appears in the model menu.
- **Out of character:** write in (brackets) or start with `OOC:`, for example `(make the next scene shorter)`.
- **Pictures of a scene:** with image generation running (below), just ask for one.
- **Very long stories** lose detail. When that happens, start a new chat that opens with a short summary of the story so far.

### Many pictures, and whole archives

**Many pictures in one chat.** Pictures are sent to Qwen4 at full size. Open WebUI sends every picture in a chat again with each message, and that runs into two limits: llama-server refuses any request over 100 MB (the *HTTP 413* error), and Qwen4's memory holds 131,072 tokens, while each picture takes 1,000 to 4,100 of them. The **Pictures and archives for Qwen4** filter keeps every chat inside both, so you can keep adding pictures to the same chat:

- **While a chat fits, nothing changes.** Every picture goes to Qwen4 as it is.
- **Too many megabytes:** the oldest pictures are made smaller, first only to the size Qwen4 reads anyway (llama.cpp scales every picture to 4.2 megapixels before Qwen4 sees it), saved as a high-quality JPEG, so Qwen4 sees the same picture. Only if that isn't enough, they are sent at lower JPEG quality, and as a last resort the oldest are left out. The request always goes through.
- **Too many tokens for Qwen4's memory:** the oldest pictures of earlier messages are left out; the answers about them stay in the chat.
- **Lots of pictures in one message** (about 25 large pages or more, or about 100 small pictures): more than Qwen4 can look at in one go, so the filter hands them to the **Pictures in archives and folders** tool (below), which reads them one at a time, any number of them. Just attach them all and ask, e.g. *Translate the text in all these pictures into English*. If that tool is switched off, Qwen4 gets as many as fit, and says the rest were left out.
- It also turns phone photos that were saved sideways upright, at full size, because llama.cpp ignores that flag.

When the filter steps in, Open WebUI's log in the START window says what it did, in a line starting with `[qwen4 pictures]`. Settings: your name at the bottom left > **Settings > Functions**, then the gear next to the filter. *Keep pictures* sends only that many of the most recent pictures, which keeps long chats quicker.

**A whole archive or folder of pictures.** Attach a **zip, cbz, rar, cbr, 7z or tar** file with **+**, and ask, for example: *Translate all the pictures in this archive into English*, or *Transcribe the text on every page*. Qwen4 hands the job to the **Pictures in archives and folders** tool, the same tool that reads lots of loose pictures attached to one message. The tool unpacks the archive and gives Qwen4 one picture at a time, with your instruction, so each picture gets Qwen4's full attention. The number of pictures has no limit except time; each takes about as long as asking about that picture on its own.

- **The results** fill a panel in the chat while it works, with a thumbnail and the answer for each picture, in page order (*page2* before *page10*). **Save as text** downloads them all. Every run is also saved in the `picture-results` folder.
- **A folder on this PC** works too, for your admin account: *Translate every picture in E:\Manga\Vol 1*. A folder or archive on the PC is not uploaded, so it can be as big as you like.
- **Follow-up questions** about the results work in the same chat; Qwen4 has them all.
- **Settings:** *Workspace > Tools*, the gear next to *Pictures in archives and folders*:
  - **Thinking:** off by default. On is sometimes better on hard pages, but much slower.
  - **Max Answer Tokens:** the longest answer per picture, 4,096.
  - **Max Pictures:** at most this many per run, 2,000.
  - **Results Folder:** where each run is saved.
- **On or off:** the tool is on in every preset except Roleplay. Switch it off in a chat under **+ > Tools**, or in a preset under *Workspace > Models*.
- **RAR and 7z** are opened with 7-Zip. The installer unpacks the official 7-Zip into the `7-zip` folder, unless 7-Zip is already installed. Windows' own unpacker can't open every RAR.
- **Archives inside the archive** are opened too, two levels deep. **Password-protected archives** can't be opened: unpack them yourself, then give the folder.

### Putting translations onto the pictures

Qwen4 can also **write the translation onto the picture itself**, in place of the original text, like a translated manga page (a scanlation). Attach a picture, or several, and ask, for example: *Put the English on this picture*, *Replace the Japanese text with English*, or, after it has translated a page in the chat, *Now put that on the picture*. Qwen4 hands the job to the **Pictures in archives and folders** tool:

1. Open WebUI's own text finder (RapidOCR, which runs on the CPU) finds every line of text on the page and groups the lines into blocks: speech bubbles, captions, signs.
2. Qwen4 gets the page with numbered red boxes around those blocks, and reads and translates each one. It also gets your wishes, what was already agreed in the chat (names, terms) and the previous page's translation, so a chapter stays consistent.
3. The tool erases the original text and writes the translation in its place. On a plain background (most speech bubbles and caption boxes), the text is painted over with the bubble's own colour and the translation is set as large as the bubble allows. On a busy background (text over the drawing), the text is painted out from the surroundings and the translation is written in white or black with an outline.

The new pictures appear in the chat, and are saved in the `picture-results` folder, in a folder named after the source, the language and the time, with a `translation.txt` of every original line and its translation. **Whole archives and folders** work the same way: *Put the English on every page of this cbz*, or *... of E:\Manga\Vol 1*. A finished archive is packed again as a `.cbz` (or `.zip`), so you can open it in a comic reader. Each page takes about as long as asking about it in the chat, a few seconds.

- **Other languages:** name it: *Put the Spanish on these pages*. Chinese, Japanese and Korean translations are written with a Windows font for that script.
- **Settings:** *Workspace > Tools*, the gear next to *Pictures in archives and folders*:
  - **Font:** the font for the translations (default `comicbd.ttf`, Comic Sans Bold, which comes with Windows). Any font in `C:\Windows\Fonts`, or a full path to a `.ttf` or `.otf` file such as a downloaded comic font.
  - **Capitals:** write translations in capitals, as most comics do (off by default).
  - **Sound Effects:** off by default: sound effects drawn into the art (*doki doki*, *ZOOM*) stay as they are. On: they are translated too, which often smudges the drawing.
  - **Show In Chat:** at most this many new pictures appear in the chat per run (20); the rest are only in the folder.
  - **Thinking:** off by default, as for reading pictures.
- **Limits:** very stylised, hand-drawn or tiny text can be missed, and is then left as it is. Erasing text that sits over the drawing leaves a smudge where it was. A long translation in a small bubble gets a smaller font. The result is a good reading copy, not a hand-made scanlation.

Alternatives, for chapters you want to touch up by hand: [BallonsTranslator](https://github.com/dmMaze/BallonsTranslator) and [manga-image-translator](https://github.com/zyddnys/manga-image-translator) do the same with their own editors. Both can use Qwen4 as their translator: choose their OpenAI-compatible (or *ChatGPT*) translator, set the address to `http://127.0.0.1:8081/v1`, any API key, and the model `Qwen4-35B-A3B-abliterated`. Close the START window first if they also run their own models on the GPU.

### Your SearXNG, and pictures from the web

With your own [SearXNG](https://github.com/searxng/searxng) (on your VPS, for example), Web Search uses it instead of DuckDuckGo, and Qwen4 can **find pictures on the web** and show them in the chat. Switch on **Web Search** under **+**, then ask, for example: *Show me pictures of red foxes*, *Find photos of Kyoto in autumn*, *Show me 10 wallpapers of mountains at night*. Qwen4 searches your SearXNG's images, and the pictures appear in the chat like the ones it makes, with their titles and the sites they come from. Click one to see it full size. They are kept with the chat. To make a new picture instead, ask it to *draw* or *make* one (that needs image generation).

Set it up once:

1. Give it your SearXNG's address, the one you open in the browser: run `INSTALL-or-change-settings.bat -SearxngUrl https://search.example.com`. The next `START.bat` sets it in Open WebUI, and the START window says *Web Search now uses your SearXNG*. Or set it yourself: *Admin Panel > Settings > Web Search*, *Web Search Engine* `searxng`, *Searxng Query URL* `https://search.example.com/search?q=<query>`. `-SearxngUrl none` goes back to DuckDuckGo.
2. SearXNG must answer in JSON, which it doesn't by default. On the VPS, add `json` to `formats` in SearXNG's `settings.yml`, then restart SearXNG (`docker compose restart` with the usual Docker setup):
   ```yaml
   search:
     formats:
       - html
       - json
   ```
3. If SearXNG's limiter is on (`limiter: true` under `server:`), it may turn this PC away. Switch it off, or add your home's public IP address to `pass_ip` in SearXNG's `limiter.toml`.

Image search is the **Image search (SearXNG)** tool, on in every preset except Roleplay (add it to any model under *Workspace > Models*, *Tools*). It is offered to the model only while Web Search is on in that chat. Its settings are under *Workspace > Tools*, the gear next to it:

- **Pictures:** how many a search shows (6), unless you ask for a number.
- **Safe Search:** SearXNG's safe search: 0 off (the default), 1 moderate, 2 strict.
- **Min Size:** pictures smaller than this many pixels on their longer side are skipped (200), so icons and logos stay out.
- **Max Download Mb:** larger pictures are skipped (15 MB); SearXNG's small preview is shown instead.
- **Searxng Url:** a different SearXNG for pictures only. Empty: the one in *Admin Panel > Settings > Web Search*.

This PC downloads the pictures from the sites they are on, and Open WebUI keeps them with the chat. Pictures larger than 2048 pixels are made smaller for the chat. Only addresses on the public internet are opened, so a search result can't make Open WebUI open something on your network or on this PC. Qwen4 knows each picture's title and site, not what it shows. To ask about one, save it (right-click, *Save image as*) and drop it into the chat box.

## Extra models: Qwen4 Heretic v3, MedGemma 2 and Gemma 4 abliterated (optional)

Four more models can sit next to Qwen4 in the model menu at the top of a chat:

| Model | What it is | Download |
|---|---|---|
| **Qwen4 Heretic v3** | The same Qwen4-35B-A3B with its refusals removed by another method: [Heretic v3 by OS-Software](https://huggingface.co/OS-Software/Qwen4-35B-A3B-Uncensored-Heretic-v3-GGUF), Apache-2.0. Its model card measures how little it changed the model: MMLU 81.51% against 81.58% for the original Qwen4, a KL divergence of 0.046-0.058 from the original's UD-Q4_K_XL (how far its answers drift; small is good), and 2 refusals in 208 test prompts. huihui-ai's card publishes no such measurements. It runs with exactly the default Qwen4's settings (thinking, MTP, vision, 128K), so you can compare the two on the same question. | UD-Q4_K_XL, about 36 GB; the vision projector is shared with Qwen4 |
| **MedGemma 2 (medical)** | [MedGemma 2 26B-A4B](https://developers.google.com/health-ai-developer-foundations/medgemma), Google's medical model, built on Gemma 4. It reads medical text (questions, notes, lab results, reports) and medical pictures (X-rays, skin photos, pathology slides and the like). It is **not** abliterated: it keeps Google's safety behavior. | Q6_K from [ggml-org](https://huggingface.co/ggml-org/medgemma-2-26B-A4B-it-GGUF), about 24 GB with its vision projector |
| **MedGemma 2 abliterated (medical)** | The same MedGemma 2 with its refusals removed: [xtools-at's Heretic version](https://huggingface.co/xtools-at/medgemma-2-26B-A4B-it-UNCENSORED-heretic), converted by [mradermacher](https://huggingface.co/mradermacher/medgemma-2-26B-A4B-it-UNCENSORED-heretic-GGUF). Its model card reports 5 refusals in 100 test prompts against 100 for Google's original, with a KL divergence of 0.038 (how far its answers drift from the original's; small is good). It reads medical pictures too. | Q6_K, about 24 GB with its vision projector |
| **Gemma 4 abliterated** | Google's Gemma 4 26B-A4B with its refusals removed: the ["ultra-uncensored heretic" version by llmfan46](https://huggingface.co/llmfan46/gemma-4-26B-A4B-it-ultra-uncensored-heretic-GGUF), Apache-2.0. Its model card reports 3 refusals in 100 test prompts, against 100 for Google's original. It reads pictures too. | Q6_K, about 24 GB with its vision projector |

The MedGemma and Gemma models are mixtures of experts with about 4B active parameters, so they're fast on a 5090; Qwen4 Heretic v3 is as fast as Qwen4.

**Add them:** run `INSTALL-or-change-settings.bat`. It asks once: **Add which? (1-6, or several such as 1,4)**. Or name them: `INSTALL-or-change-settings.bat -ExtraModels medgemma,gemma`, `-ExtraModels qwen4-heretic`, or `-ExtraModels all`. A list replaces the one before; **start it with +** to add to the models you already have and keep them: `-ExtraModels +qwen4-heretic`. If TextGen5090 already has MedGemma 2, its files are linked instead of downloaded. `-ExtraModels none` takes them out of the menu again; the files stay in `models\` until you delete them.

**Switch:** pick the model in the menu at the top of a chat and send your message. The first one loads the model in place of Qwen4, which takes about half a minute; going back to Qwen4 loads it again. Only one model runs at a time, because each needs most of the 32 GB. Each chat keeps the model you picked for it. The default Qwen4 stays the default: new chats start with it.

- **Settings of Qwen4 Heretic v3:** the same as the default Qwen4, *Qwen4 abliterated* (thinking first, Qwen's thinking-mode sampling). The Precise, Quick, No thinking and Roleplay presets use the default Qwen4. To have one with Heretic v3, for example Roleplay: *Workspace > Models*, open the **...** menu of the preset, **Clone**, and in the copy choose *Qwen4 Heretic v3* under **Base Model (From)**, give it a name, then **Save & Create**.
- **Settings of the others:** Google's recommended sampling (temperature 1.0, top_p 0.95, top_k 64), 128K context and an fp16 KV cache. Pictures are read at up to 2.6 megapixels (1,120 image tokens, Gemma 4's highest setting; its default of 280 is too few for small text).
- **Qwen4 Heretic v3**, **Gemma 4 abliterated** and **MedGemma 2 abliterated** get the same direct-answer system prompt as the Qwen4 presets. MedGemma gets only the futanari note.
- **The default the other way round:** `INSTALL-or-change-settings.bat -QwenModel heretic` makes Heretic v3 the main Qwen4 instead (then it loads at the start, and the presets use it). That is a separate download if you don't have it; with Heretic v3 as the main one, `qwen4-heretic` isn't added as an extra.
- **Titles:** with extra models installed, each chat's own model writes its title, with thinking off, so a title never loads another model.
- **Pictures, archives, web search and making pictures** work with them as with Qwen4.
- **The API:** with extra models installed, llama-server picks the model by its name. Apps on port 8081 must send `"model": "Qwen4-35B-A3B-abliterated"` (or `qwen4-35b-a3b-heretic-v3`, `medgemma-2-26b-a4b`, `medgemma-2-26b-a4b-abliterated`, `gemma-4-26b-a4b-abliterated`); with no name or another name they get *model not found*. Open WebUI's API (port 8080) works as before.

**Please note:** MedGemma is made for research and for building health apps. Its abliterated version answers what the original would refuse, which doesn't make the answers more correct. It isn't a doctor and isn't cleared for diagnosis or treatment decisions. Check what it says, especially about medication and doses, and talk to a clinician about real health questions. Its use is covered by Google's [Health AI Developer Foundations terms](https://developers.google.com/health-ai-developer-foundations/terms).

## Making pictures (optional)

Qwen4 can make pictures in your chats with **Z-Image Turbo**, a fast image model that is good at photos and at text inside pictures. **ComfyUI** runs it on this PC.

- **Add it:** answer **y** when the installer asks *Add image generation?*, or run `INSTALL-or-change-settings.bat -ImageGen` later. It downloads ComfyUI with its own Python and PyTorch, plus the Z-Image Turbo files, about 20 GB in all, into the `comfyui` folder.
- **Start it** with **`START.bat`** or the *Qwen4 Open WebUI* desktop shortcut, as always: once image generation is installed, START starts it too. When the window says *Images: on*, just ask in any chat, the way you would in ChatGPT: *make a picture of a flower*, or *draw a red fox in the snow at sunset*. Qwen4 writes a detailed picture prompt, and the picture appears in the chat a few seconds later. Then ask for changes (*make it night time*) and Qwen4 makes a new one. The first picture after a start takes longer while the model loads.
- **The Image switch** under **+** in the chat box starts on in every new chat while pictures are running. That lets Qwen4 make pictures when you ask. Switch it off in a chat where it shouldn't, or for good under *Workspace > Models*: edit the preset, then untick *Image Generation* under *Default Features*.
- **Speed:** Qwen4 alone uses most of the 32 GB. With pictures on, 10 GB of VRAM stays free for them, so llama.cpp moves part of Qwen4 to the CPU and Qwen4 writes more slowly. **`START-WITHOUT-IMAGES.bat`** runs Qwen4 at full speed, and switches the Image option off. If a picture fails with *out of memory*, keep more free with `INSTALL-or-change-settings.bat -ImageVram 12`.
- **Uncensored model (optional):** `INSTALL-or-change-settings.bat -ImageModel nsfw` swaps in [Z-Image Turbo NSFW v2](https://huggingface.co/tewea/z_image_turbo_bf16_nsfw), a community fine-tune of Z-Image Turbo (by *tewea* on Hugging Face, Apache-2.0) that draws the nudity the standard model avoids. Ask for pictures the same way. It is a 12.6 GB download, checked against the SHA-256 of the exact file this installer was tested with. In the default 10 GB it runs as fp8, half its size with a little less fine detail; `-ImageVram 16` runs it at full precision, but Qwen4 then writes more slowly. `INSTALL-or-change-settings.bat -ImageModel standard` makes the standard model the main one again. The model you are not using stays in `comfyui\models\diffusion_models` and in the chat's model list (see *Switching picture models* below), so you can switch between the two in any chat without running the installer, or delete it there to free the space. It is not from Tongyi-MAI or Comfy-Org. Keep it to fictional adults: sexual pictures of real people without their consent, or of anyone who looks underage, are illegal in many places.
- **Picture size:** 1536x1536 by default, larger than the usual 1024x1024. Z-Image Turbo makes pictures up to about 2048x2048; bigger ones take longer, and above about 2 megapixels a subject is sometimes drawn twice. `INSTALL-or-change-settings.bat -PictureSize 2048x2048` changes it (any WIDTHxHEIGHT, e.g. `1344x768` for wide pictures); so does *Settings > Images & Videos*. Qwen4 can also pick another size for a picture when you ask for one (*a wide picture of...*). Steps: 8, what Z-Image Turbo is made for.
- **ComfyUI's own page** is at `http://127.0.0.1:8188`, on this PC only, if you want to build your own workflows. Pictures are saved in your chats and in `comfyui\output`.
- **To remove it,** run `INSTALL-or-change-settings.bat -NoImageGen`, then delete the `comfyui` folder.

### Switching picture models

Every Z-Image Turbo model in `comfyui\models\diffusion_models` is a choice in Open WebUI, so you can change models per chat in two clicks.

1. **Add a model:** put its `.safetensors` file directly in `comfyui\models\diffusion_models`. Get fine-tunes made for Z-Image Turbo: on [Civitai](https://civitai.com/models), set the base-model filter to Z-Image Turbo; on Hugging Face, see [the fine-tunes of Z-Image Turbo](https://huggingface.co/models?other=base_model:finetune:Tongyi-MAI/Z-Image-Turbo). Picture-model-only files and all-in-one checkpoints both work (only the picture part of an all-in-one file is used). While `START.bat` runs with pictures, it notices the file within a few seconds (the window says *New picture model*); reload the Open WebUI page.
2. **Pick one in a chat:** click **+** in the chat box, then the small arrow next to **Image**, and choose the model. That chat keeps it; *Default* uses the main one.
3. **Change the main one:**
   - For all chats: your name at the bottom left > **Settings > Images & Videos > Default Generation Model**.
   - For one preset: *Workspace > Models*, edit the preset, and choose its *Default image model* under *Images & Videos*.

Good to know:

- Your LoRA switches work with whichever model you pick.
- The first picture after a switch takes some seconds longer while ComfyUI loads the other model. Only one is in VRAM at a time.
- Full-size models (most fine-tunes, about 12 GB) run as fp8 in the default 10 GB, like NSFW v2 does. With `-ImageVram 16` they run at full precision.
- Only Z-Image models are offered. SDXL, Pony, Flux and SD 1.5 models are skipped, and the window says so once. `.gguf` files are skipped too.
- *Z-Image* (Base) and its fine-tunes also show up, but this setup makes pictures the Turbo way (8 steps, no CFG), so they come out weak with it.
- To remove a model, delete its file; it leaves the list.

### LoRAs: styles, characters and details

A LoRA is a small add-on file (usually 50-400 MB) that teaches the picture model a style, a character, a kind of detail or a concept. Each LoRA you add gets its own on/off switch in Open WebUI.

1. **Get one made for Z-Image Turbo.** On [Civitai](https://civitai.com/models), set the base-model filter to Z-Image Turbo; on Hugging Face, see [the LoRAs for Z-Image Turbo](https://huggingface.co/models?other=base_model:adapter:Tongyi-MAI/Z-Image-Turbo). LoRAs for SDXL, Pony, Flux or SD 1.5 don't work with it. Z-Image Turbo LoRAs also work with the NSFW v2 model, which is built on it.
2. **Put the `.safetensors` file in `comfyui\models\loras`.** While `START.bat` runs with pictures, it notices within a few seconds (the window says *New LoRA switch*); no restart needed. Reload the Open WebUI page.
3. **Switch it on in a chat:** click **+** in the chat box. Each LoRA has a switch there, *LoRA: (its name)*, next to *Image*. Switch on as many as you like; they are combined. Switch one off to unload it. Each chat remembers its own switches.
4. **Settings for each LoRA:** your name at the bottom left > **Settings > Functions** (under *Capabilities*), then the gear next to *LoRA: (its name)*:
   - **Strength:** 1.0 is as trained. Lower it (0.6-0.8) if the LoRA overdoes its look or spoils faces, and when you combine several.
   - **Trigger words:** many LoRAs only switch on with a word or phrase, which their download page gives. What you put here goes in front of every picture prompt while the switch is on, so you and Qwen4 don't have to remember it.
   - **On in new chats:** every new chat starts with this switch on, in all the Qwen4 presets (reload the page after saving). For one preset only, edit it under *Workspace > Models*, click *Filters*, and switch on *Start enabled in new chats* under that LoRA.

   The switch next to the gear hides a LoRA without deleting it. To remove a LoRA for good, delete its file; its switch goes too.

The switches only matter while the chat's **Image** switch is on. The first picture with a new mix of LoRAs takes a moment longer while ComfyUI adds them. Each mix also shows up in the Image model list as *Z-Image Turbo + LoRAs (...)*; those entries are cleared at every start.

## Add-ons: tools, functions, skills and connectors

Open WebUI can do more than chat, and much of it is already in there.

**Built in:**

- **Voice:** the microphone button in the chat box types what you say. The **Voice mode** button next to it starts a spoken conversation. Speech-to-text (Whisper) runs on this PC's CPU and downloads a small model the first time. Replies are read aloud with the browser's own voices; choose one under *Settings > Audio*. Browsers allow the microphone only on this PC or over HTTPS, so from a phone at `http://<this PC's IP>:8080` voice input won't work.
- **Notes, Calendar and Automations** are in the user menu (bottom left). An automation asks Qwen4 something on a schedule, for example a weekly summary. Switch these features on or off under *Settings > Features*.
- **Image generation:** the installer can add it for you; see *Making pictures*.

**Add-ons you can install** (as the admin):

| Kind | What it does | Where |
|---|---|---|
| **Tools** | Python functions Qwen4 calls by itself, such as a calculator, a website lookup or a smart-home switch. | *Workspace > Tools* |
| **Functions** | Change Open WebUI itself. *Filters* edit messages on the way in or out, *Actions* add buttons under replies, and *Pipes* add new entries to the model menu. | *Settings > Functions* |
| **Skills** | Written instructions the model reads when it needs them, such as a house style for webpages. | *Workspace > Skills* |
| **Connectors** | Tools from another program or service that speaks MCP. | *Settings > Integrations > Connectors > +* |
| **Machines** | Open Terminal, a separate program that gives Qwen4 a computer to work on: a terminal, files and a browser. | *Settings > Integrations > Machines > +* |

**Getting them:** the community site [openwebui.com](https://openwebui.com) has thousands of shared tools, functions and skills. Copy the link of the one you want, then on the Tools page, the Skills page or *Settings > Functions*, open the **Create** menu and choose **Import from URL**. To use a tool or skill with a preset, add it under *Workspace > Models*: edit the preset, then go to *Tools* or *Skills*. Add only what you use, because every tool a preset has is sent to Qwen4 with each message. The *Discover* links to the community site inside Open WebUI appear when *Settings > Features > Community Sharing* is on. That switch also adds a button for sharing a chat on openwebui.com, but nothing is shared unless you click it.

**Be careful:** tools and functions are Python programs that run on this PC with the same access as Open WebUI: your files and your network. A listing on the community site is not a security review. Install only ones you trust, and read the code first. *Settings > Features > Tool Sandbox* runs workspace tools in a locked-down worker, which is safer, but tools that need extra Python packages then stop working. Open Terminal runs real commands, so give it a separate folder, a virtual machine or a container rather than your whole PC.

## Opening it from other devices

`START.bat` prints the addresses for your phone, laptop or tablet (`http://192.168.x.x:8080`). Open WebUI's sign-in protects the page. llama-server itself only listens on this PC.

- **Firewall:** the installer adds the rule *Qwen4-OpenWebUI-LAN*. It opens port 8080, and only on **Private** and domain networks, never on public Wi-Fi.
- **Network type:** Windows blocks other devices on networks marked **Public**. If it's your home network, set it to Private: *Settings > Network & internet > Wi-Fi or Ethernet > (your network) > Network profile type > Private*.
- **This PC only:** run `INSTALL-or-change-settings.bat -LocalOnly`. `-Lan` turns network access back on.

## The API

- **On this PC, no key:** llama-server's OpenAI-compatible API is at `http://127.0.0.1:8081/v1`, with the model `Qwen4-35B-A3B-abliterated`. It's the fastest option for scripts and apps on this PC. Any API key works. With the extra models installed, the request must name the model (see *Extra models*). To turn thinking off per request, send `"reasoning_effort": "off"`; `"low"` and `"high"` also work.
- **Subtitle Edit** ([free, Windows](https://github.com/SubtitleEdit/subtitleedit), 5.4 or newer) can translate subtitles with Qwen4. First create a key in Open WebUI: *Settings > Profile*, under *API keys* click **Show** next to *Secrets*, then **Create new secret key**, and copy it with the copy button. Then in Subtitle Edit open *Translate > Auto-translate...*, choose the engine **OpenAI Compatible API**, and set *Url* to `http://127.0.0.1:8080/api/chat/completions`, *API key* to your key, and *Model* to `qwen4-no-thinking`. Pick the languages and click **Translate**. The No-thinking preset makes Qwen4 answer each batch at once with Qwen's recommended settings; going straight to llama-server (port 8081) works too, but there Qwen4 thinks before every batch. To make subtitles from a video's speech first, use *Video > Speech to text...* while the START window is closed: Whisper needs the GPU too.
- **From other devices:** use Open WebUI's API with a key. Create the key in *Settings > Profile > API keys*, and set the base URL to `http://<this PC's IP>:8080/api`. Its endpoints are `/api/chat/completions` and `/api/models`. The model names are `Qwen4-35B-A3B-abliterated`, `qwen4-precise`, `qwen4-quick`, `qwen4-no-thinking` and `qwen4-roleplay`.

## What the installer sets, and why

| Setting | Value | Why |
|---|---|---|
| Download | `huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF`, otherwise mradermacher's, prithivMLmods' or eightman999's copies; with `-ExtraModels qwen4-heretic` (or `-QwenModel heretic`) also `OS-Software/Qwen4-35B-A3B-Uncensored-Heretic-v3-GGUF` | Both are made from Unsloth's quants and carry Qwen4's MTP head. Heretic v3 publishes how close it stays to the original: MMLU 81.51% against 81.58%, a KL divergence of 0.046-0.058 from the original's UD-Q4_K_XL, and 2 refusals in 208 test prompts. huihui-ai's card calls its method a crude proof of concept and publishes no measurements. |
| Quant | **UD-Q4_K_XL** (about 36 GB on disk), otherwise Q4_K_M, then IQ4_XS | About 24.7 GB goes to the GPU. The rest is an 11 GB n-gram table that stays in system RAM; llama.cpp reads a few rows of it per token, so it costs no speed. |
| Context | 131,072 tokens, f16 KV cache, `--parallel 1` | The fastest setup measured with MTP. For more, use `-ContextSize 262144 -CacheType q8_0`. |
| MTP | built-in head, `--spec-type draft-mtp --spec-draft-n-max 2` | +45-65% tokens/s on an RTX 5090 laptop and a 3090. A depth of 2 beat 3 and 4. If the GGUF has no head, Unsloth's separate MTP head is used (`-md`). |
| `--logit-bias 248044-100` | blocks `<\|endoftext\|>` | Qwen4 has two end tokens. Deep into a long reply it sometimes picks `<\|endoftext\|>` and stops mid-webpage ([QwenLM/Qwen4#26](https://github.com/QwenLM/Qwen4/issues/26)). The turn still ends normally on `<\|im_end\|>`. It's -100, not a hard ban (`-inf`): llama.cpp rejects every request with tools while an end token is hard-banned, and Open WebUI sends tools with every message. |
| `--image-min-tokens 1024` | small images are enlarged to at least 1024 image tokens | Qwen's vision reads a small image (an icon, a cropped screenshot) poorly with only a few tokens; llama.cpp warns about it and suggests 1024. Large images are unchanged, and the most VRAM used stays the same, because llama.cpp reserves memory for the largest image. |
| `--reasoning-budget 16384` | at most 16K tokens of thinking | Past about 20K tokens Qwen4 can loop, or end while still thinking, with no answer. At the cap, the thinking is closed with Qwen's own sentence and the model answers. |
| `--fit on --fit-target 1536` | keep 1.5 GB of VRAM free | If a game or browser holds VRAM, llama.cpp moves a few experts to the CPU instead of failing. |
| Samplers | temperature 1.0, top_p 0.95, top_k 20, min_p 0, presence penalty 0 | Qwen's thinking-mode settings (its model card and `generation_config.json`), as the server defaults. The presets override them where needed. |
| Open WebUI connection | type *llama.cpp* (*Admin Panel > Settings > Connections*) | Open WebUI then sends Qwen4's earlier thinking back with the chat (`reasoning_content`), which Qwen4's chat template keeps by default (`preserve_thinking`). Without it, each earlier answer reaches the model with an empty thinking block. It also marks which model is loaded and lets *Continue* carry on a cut-off answer cleanly. A type you chose yourself is kept. |
| Vision | `mmproj-Qwen4-35B-A3B-BF16.gguf` from `unsloth/Qwen4-35B-A3B-GGUF` | Its header is checked against the model before it's downloaded. |
| Pictures in chats | the *Pictures and archives for Qwen4* filter and the *Pictures in archives and folders* tool | Keep chats with many pictures under llama-server's 100 MB request limit, and read archives and folders of pictures one picture at a time. |
| Archives | 7-Zip 26.06, unpacked from its official MSI into `7-zip` (2 MB) | Opens RAR and 7z for the archive tool. Skipped when 7-Zip is already installed. |
| Open WebUI timeout | none | Long webpages and long thinking can take minutes, and Open WebUI never cuts them off. |
| Out of VRAM while loading | context halved, down to 16K | `START.bat` retries by itself and tells you. |
| Roleplay preset | thinking off, temperature 0.85, top_p 0.9, top_k 40, min_p 0.05, presence penalty 1.5, DRY 0.8 | Thinking makes a story partner slow to answer and more like an assistant. A higher temperature and top_k give more varied wording, and min_p cuts off the nonsense words that would come with it. Presence penalty 1.5 is Qwen's own advice against repetition, and DRY stops the same phrases from coming back in long stories. |
| Images (optional) | ComfyUI v0.49.2 with PyTorch for CUDA 13; Z-Image Turbo int8 (6.2 GB) with the Qwen3-4B fp8 text encoder (5.6 GB) | The files and settings of ComfyUI's official Z-Image Turbo template: 8 steps, cfg 1, sampler res_multistep, shift 3. The int8 model is half the size of the full one, so it fits next to Qwen4. `--fit-target` grows by 10 GB while ComfyUI runs. With `-ImageModel nsfw`, the NSFW v2 model (bf16, 12.6 GB) in the same workflow, loaded as fp8 when less than 16 GB is kept free. |

**System RAM:** 32 GB is the comfortable minimum, because of the n-gram table (11 GB) plus Open WebUI (1-2 GB).

## Installer options

Run them with `INSTALL-or-change-settings.bat` in the install folder; they're remembered.

| Option | What it does |
|---|---|
| `-ContextSize 65536` | Context length in tokens (default 131072). |
| `-CacheType q8_0` | KV cache type: `fp16` (default), `q8_0`, `q4_0`. |
| `-ThinkingBudget 32768` | Most thinking tokens before it must answer (default 16384; `0` = no cap). |
| `-Quant UD-Q5_K_XL` | Download another quant. UD-Q5_K_XL is a little more exact but about 3 GB bigger on the GPU (slower, less room for pictures) and 4 GB more in RAM. |
| `-QwenModel heretic` / `-QwenModel huihui` | The main (default) Qwen4: huihui-ai's (the default) or OS-Software's Heretic v3. To have both in the model menu, use `-ExtraModels +qwen4-heretic` instead. Switching downloads the other one if it isn't there (about 36 GB); files no model uses any more stay in `models\` until you delete them, and the installer lists them. Remembered. |
| `-DraftMax 3` / `-NoMtp` / `-Mtp` | MTP depth, MTP off, MTP back on. |
| `-NoVision` / `-Vision` | Text only (saves about 1 GB of VRAM) / images back on. |
| `-ImageGen` / `-NoImageGen` | Add image generation (ComfyUI + Z-Image Turbo, about 20 GB) / switch it off. |
| `-ImageModel nsfw` | The picture model: `standard` (Z-Image Turbo, the default) or `nsfw` (the community Z-Image Turbo NSFW v2, 12.6 GB, uncensored). Switches pictures on. Remembered. |
| `-ImageVram 12` | GB of VRAM kept free for pictures while they run (default 10). |
| `-PictureSize 2048x2048` | Size of the pictures Z-Image makes (default 1536x1536). Remembered. |
| `-ComfyPort 8189` | ComfyUI's port (default 8188). |
| `-ExtraModels medgemma,gemma` | Extra models in the model menu: `qwen4-heretic` (Qwen4 Heretic v3, 36 GB), `medgemma` (MedGemma 2), `medgemma-abliterated` (MedGemma 2 abliterated), `gemma` (Gemma 4 abliterated), several with commas, `all`, or `none`; about 24 GB each. Start with `+` to add to the ones you have (`-ExtraModels +qwen4-heretic`). Remembered. |
| `-NoLanFetch` / `-LanFetch` | With Web Search on, the model opens public web pages only / also pages on your home network (the default). Remembered. |
| `-SearxngUrl https://search.example.com` | Web Search and image search with your own SearXNG instead of DuckDuckGo (see *Your SearXNG, and pictures from the web*). `none` goes back to DuckDuckGo. Remembered. |
| `-Port 8090 -LlamaPort 8091` | Open WebUI's port and llama-server's port. |
| `-LocalOnly` / `-Lan` | This PC only / network access back on. |
| `-OpenBrowser` / `-NoOpenBrowser` | Open the browser on this PC when it's ready (off by default). |
| `-AdminEmail me@home.lan` | The sign-in e-mail. It's used only when the account is created. |
| `-ReuseFrom D:\TextGen5090` | Take the Qwen4 files from that TextGen5090 folder. `-ReuseFrom none` always downloads. |
| `-OpenWebUIVersion latest` | Newest Open WebUI instead of the tested 0.14 line (or a version, e.g. `0.14.2`). |
| `-LlamaCppVersion b13171` | Pin a llama.cpp build. |
| `-Cuda 12.4` | For drivers without CUDA 13 (slower). |
| `-NoFirewallRule`, `-NoShortcut`, `-SkipHashCheck`, `-Yes` | Skip the firewall rule / the desktop shortcut / checksum checks; `-Yes` asks nothing and generates a password. |

**Extra llama-server flags for one start** go after `START.bat`, for example `START.bat -c 65536`. `--host`, `--port` and `--alias` are set by the launcher.

## Updating

Close the START window and run **`UPDATE.bat`**. It fetches the newest llama.cpp and the newest Open WebUI 0.14.x. Your model, chats, account and settings are kept.

## Folder layout

```
E:\Software\Qwen4-OpenWebUI\
  START.bat                       starts llama-server and Open WebUI, plus ComfyUI for pictures
                                  when image generation is installed
  START-WITHOUT-IMAGES.bat        the same without pictures: Qwen4 gets the whole GPU
  RESET-PASSWORD.bat              new password for your account
  UPDATE.bat                      newest llama.cpp and Open WebUI
  INSTALL-or-change-settings.bat  repairs the install or changes settings
  config.json                     ports and llama-server flags (the installer rewrites it)
  data\                           Open WebUI: chats, account, settings, uploads (webui.db),
                                  and llama-models.ini (each model's llama-server settings,
                                  written by START.bat when extra models are installed)
  models\                         Qwen4 (2 files), vision projector, MTP head if separate,
                                  and the extra models if you added them
  llama.cpp\                      llama-server.exe and the CUDA DLLs
  python\  venv\  uv\             Open WebUI's private Python
  comfyui\                        image generation: ComfyUI (app, venv), Z-Image Turbo (models),
                                  pictures (output) and comfyui.log
  comfyui\models\diffusion_models\ picture models: each is a choice next to Image in the + menu
  comfyui\models\loras\            your LoRAs: each gets a switch in the chat's + menu
  picture-results\                the archive tool's results: a text file per run, and the
                                  pictures with translations on them (plus a .cbz)
  7-zip\                          7-Zip, for RAR and 7z archives (unless 7-Zip is installed)
  temp\                           archives being unpacked (emptied after each run)
  setup\                          a copy of this folder, plus state.json
```

To **back up your chats**, copy the `data` folder while it's stopped. To **uninstall**, delete the folder, the desktop shortcut and the firewall rule *Qwen4-OpenWebUI-LAN*. Model files linked from TextGen5090 stay in TextGen's folder.

## Troubleshooting

| Problem | Fix |
|---|---|
| `Port 8080 is in use` | It's already running in another window, or another app uses the port. Close it, or run `INSTALL-or-change-settings.bat -Port 8090 -LlamaPort 8091`. |
| `llama-server stopped while loading the model` | Read the lines above it. *Out of memory*: close other GPU apps (and TextGen), or start with `START.bat -c 65536`. *unknown model architecture*: run `UPDATE.bat`. |
| Open WebUI shows no model | `START.bat` must say *ready*. If you changed *Settings > Connections*, the OpenAI connection must be `http://127.0.0.1:8081/v1`. Restarting `START.bat` puts the port back. |
| Warnings in the START window: `BertModel LOAD REPORT ... UNEXPECTED`, `Qwen-VL models require at minimum 1024 image tokens`, `image max tokens is capped` | All harmless. The first comes from Open WebUI's document-search model; the newest zip hides it. The image lines are llama.cpp notes: the newest installer sets `--image-min-tokens 1024` as suggested. For `--image-max-tokens`, see *Images* under *Using it*. To get both changes, run the newest zip's `INSTALL.bat` (nothing is downloaded again). |
| Forgot the password | Run `RESET-PASSWORD.bat`. It signs out every browser. |
| `EOG tokens cannot be banned when a grammar is set` | Fixed in the newest zip: close the START window and run its `INSTALL.bat` (nothing is downloaded again). Or edit `config.json` in the install folder and change `248044-inf` to `248044-100`. |
| Phone or laptop can't connect | Check four things. (1) The START window says *ready*. (2) Both devices are on the same network; guest Wi-Fi and VPNs usually isolate devices. (3) The network is **Private** (see above). (4) The firewall rule exists: run `INSTALL-or-change-settings.bat` and click **Yes**. If Windows once asked to allow Python and you clicked *Cancel*, it added a blocking rule. Delete the *python* rules with a red icon in *Windows Defender Firewall > Advanced settings > Inbound Rules*. |
| A webpage or long answer stops half-way | The `--logit-bias` fix above handles Qwen4's early stop. If you set **Max Tokens** in the chat controls, the answer stops there: clear it. Use the **Precise** preset for code and webpages. |
| Answers dodge the question, lecture, or explain the word instead | Abliterated models sometimes answer a safer version of the question (see *About "abliterated"*). The presets' system prompt (*Using it*, above) handles most of this. If your presets were made by an older zip, run the newest zip's `INSTALL.bat` (nothing is downloaded again): the next `START.bat` adds the prompt to every preset that has none. If it still dodges: ask again more plainly ("in plain English, what does X mean?"), try the **No thinking** preset, or press **Regenerate**. Your own instructions can go in the preset's *System Prompt* too. |
| Qwen4 misunderstands, or loses track of the conversation | First run the newest zip's `INSTALL.bat` (nothing is downloaded again) and `START.bat`: Qwen4 then sees its own earlier thinking (see *Using it*) and the presets get the updated prompt. Use the default or **Precise** preset for anything tricky: the **Quick** and **No thinking** presets think little or not at all, and misread more. If it still happens, try Qwen4 Heretic v3, the build measured closest to the original Qwen4: add it with `INSTALL-or-change-settings.bat -ExtraModels +qwen4-heretic` (a 36 GB download) and ask it the same question from the model menu. |
| Only thinking, no answer | Start a new chat. If it keeps thinking for ages, use the **Quick** preset, or lower the cap with `-ThinkingBudget 8192`. |
| *HTTP 413* or *Provider returned HTTP 413* | The request was over llama-server's 100 MB limit, which is easy with many pictures in a chat. The *Pictures and archives for Qwen4* filter prevents it. The START window says *Pictures filter on* (or *added* / *updated*) near the top; if it says the filter is off, switch it on under *Settings > Functions*. If there is no such line, the update isn't installed: unzip the newest zip, run its `INSTALL.bat`, then `START.bat`. If it still happens, the START window's lines starting with `[qwen4 pictures]` say what the filter did. |
| *The request exceeds the available context size* | The chat filled Qwen4's memory (131,072 tokens). The pictures filter keeps pictures within it, so this is now mostly long text: start a new chat. |
| Qwen4 doesn't open the archive | Ask with the word *archive*, *zip* or *folder* in it, and check that the tool is on under **+ > Tools**. For RAR and 7z, 7-Zip must be in the `7-zip` folder or installed: run `INSTALL-or-change-settings.bat` once, or install it from [7-zip.org](https://www.7-zip.org/). |
| Translations on pictures miss some text, or the new text is in the wrong place | Very stylised or tiny text isn't found and stays as it is. Check the `translation.txt` next to the pictures: it lists what was found and the translation. Ask again with what is wrong (*the sign at the top was missed*): Qwen4 passes your wishes to the tool. For pages you want perfect, use BallonsTranslator (see *Putting translations onto the pictures*). |
| "Model doesn't support images" | Vision is off. Run `INSTALL-or-change-settings.bat -Vision`. |
| `model name is missing from the request` or `model '...' not found` (an app on port 8081) | With extra models installed, llama-server picks the model by name. Set the app's model to `Qwen4-35B-A3B-abliterated`, `qwen4-35b-a3b-heretic-v3`, `medgemma-2-26b-a4b`, `medgemma-2-26b-a4b-abliterated` or `gemma-4-26b-a4b-abliterated`. |
| The first message to Qwen4 Heretic v3, MedGemma or Gemma waits a while | It loads the model in place of Qwen4: about half a minute, and the START window shows it. If it fails, the lines there say why (*out of memory*: close other GPU apps). |
| MedGemma or Gemma is slower than expected | With pictures on (`START.bat`), 10 GB of VRAM stays free for them, so a few experts run on the CPU; `START-WITHOUT-IMAGES.bat` gives the model the whole GPU. Check the Sysmem Fallback Policy (above). |
| Image search says *403 Forbidden* | SearXNG's JSON answers are off. Add `json` to `formats` in its `settings.yml` and restart it (see *Your SearXNG, and pictures from the web*). Open WebUI's own Web Search needs this too. |
| Image search says *429 Too Many Requests* | SearXNG's limiter turned this PC away. Set `limiter: false` under `server:` in its `settings.yml`, or add your home's public IP address to `pass_ip` in its `limiter.toml`, then restart it. |
| Qwen4 doesn't search for pictures, or says no SearXNG address is set | Switch on **Web Search** under **+** in that chat, and check that *Image search (SearXNG)* is ticked under **+ > Tools**. Ask with the word *pictures*, *photos* or *images* in it. For the address, run `INSTALL-or-change-settings.bat -SearxngUrl https://your.searxng` (or see step 1 of the setup). If it found pictures but none could be downloaded, the sites refused or were too slow: ask again, or with other words. |
| Web Search can't open a page on your network | Check that this PC can open it in a browser. Pages on this PC itself (`127.0.0.1`, `localhost`) are blocked on purpose. If you used `-NoLanFetch`, run `INSTALL-or-change-settings.bat -LanFetch`. |
| No **Image** switch in the chat's **+** menu | Start with `START.bat`; `START-WITHOUT-IMAGES.bat` switches pictures off. If the START window doesn't say *Starting ComfyUI*, image generation isn't installed: run `INSTALL-or-change-settings.bat -ImageGen`. (A `START-WITH-IMAGES.bat` from an earlier version is removed: `START.bat` does that now.) |
| `Images: ComfyUI did not start` | The START window shows the last lines of `comfyui\comfyui.log`. Running `INSTALL-or-change-settings.bat -ImageGen` again checks and repairs ComfyUI. Qwen4 and Open WebUI keep working without pictures. |
| Qwen4 makes pictures you didn't ask for | Switch **Image** off under **+** in that chat. To keep it off, edit the preset in *Workspace > Models* and untick *Image Generation* under *Default Features*. |
| A picture model is missing from the list next to **Image** | It must be a Z-Image Turbo `.safetensors` file directly in `comfyui\models\diffusion_models` (not in a subfolder), pictures must be on (`START.bat`, not `START-WITHOUT-IMAGES.bat`), and the page reloaded. If the window says *is not a Z-Image model*, it was made for another model family, or the download is incomplete. |
| A LoRA has no switch under **+** | It must be a `.safetensors` file directly in `comfyui\models\loras` (not in a subfolder), pictures must be on (`START.bat`, not `START-WITHOUT-IMAGES.bat`), and the page reloaded. If you switched it off next to its gear in *Settings > Functions*, switch it back on there. |
| A LoRA makes no difference, or garbles pictures | It was probably made for another model (SDXL, Flux, Pony...); `comfyui\comfyui.log` then shows *lora key not loaded*. Check its trigger words and try a lower strength (*Settings > Functions*, the gear). The chat's **Image** switch must be on too. |
| A picture fails with *out of memory* | Close other GPU apps, or keep more VRAM free: `INSTALL-or-change-settings.bat -ImageVram 12`. |
| Roleplay replies break character or are bland | Use the **Roleplay** preset, not the others: their assistant prompt pulls Qwen4 out of a story. Put the character and setting in a clone of the Roleplay preset (see *Roleplay and stories*). |
| Much slower than 200 tokens/s | Watch Task Manager > GPU while chatting: nothing should be in *Shared GPU memory*. Set the Sysmem Fallback Policy (above) and close other GPU apps. |
| The first start takes long | Open WebUI's first start sets up its database and downloads its document model. Later starts take about 20-40 seconds. |
| `Drive E:\ is not available on this PC` | Choose another folder: `INSTALL.bat -InstallDir D:\Qwen4-OpenWebUI`. |
| `Your driver supports CUDA 12.x` | Update the NVIDIA driver, or use `-Cuda 12.4`. |
| Moved the install folder | Run `INSTALL-or-change-settings.bat` in the new place; it repairs the Python environment. |

## About "abliterated"

Abliteration removes the model's refusal behavior by projecting out the "refusal direction" from its weights. Heretic does this automatically and tunes it to change the model as little as possible, measured as the KL divergence from the original's answers; that is why its builds publish those numbers. The model will answer requests the original Qwen4 declines. It doesn't remove the model's sense of what is a touchy subject, though. Instead of refusing, it can answer a reinterpreted, harmless version of the question, or add a disclaimer. That is why the presets add a direct-answer system prompt. Everything runs locally: chats stay on your PC. The only things that go out are web searches and the pages the model opens, when you switch Web Search on, and Open WebUI's check for new versions. What you generate and do with it is your responsibility.

## Sources

- Qwen4: [Qwen/Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B) (sampling settings, thinking control and `preserve_thinking` in its model card and chat template), with its refusals removed by [OS-Software (Heretic v3)](https://huggingface.co/OS-Software/Qwen4-35B-A3B-Uncensored-Heretic-v3-GGUF) or [huihui-ai](https://huggingface.co/huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF), quants, MTP head and vision projector from [Unsloth](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF). [Heretic](https://github.com/p-e-w/heretic) is the tool behind the Heretic builds. MTP and context measurements: <https://github.com/sudoingX/qwen4-35b-mtp>.
- Soft refusals in abliterated Qwen4 builds: [salyamq's model card](https://huggingface.co/salyamq/Qwen4-35B-A3B-abliterated), [orcarouter's model card](https://huggingface.co/orcarouter/Qwen4-35B-A3B-abliterated) and [InfoWorld on abliteration](https://www.infoworld.com/article/4247461/the-sketch-qwen-refused-to-write-how-abliteration-restores-local-ai-control.html).
- The early-stop token: [QwenLM/Qwen4#26](https://github.com/QwenLM/Qwen4/issues/26) and [jundot/omlx#6141](https://github.com/jundot/omlx/issues/6141).
- llama.cpp: <https://github.com/ggml-org/llama.cpp>. Flags (`--reasoning-budget`, `--logit-bias`, `--fit`, MTP) were read from `common/arg.cpp` and the server source; the image-token limits from `tools/mtmd/mtmd-model.cpp`.
- Open WebUI: <https://github.com/open-webui/open-webui> and [its environment variables](https://docs.openwebui.com/getting-started/env-configuration). The settings, first-admin creation, model presets and tool switches were read from the 0.14.0 source on PyPI; earlier thinking is sent back only for connections of type llama.cpp (`get_reasoning_format` in `utils/middleware.py`).
- uv (the private Python): <https://github.com/astral-sh/uv>.
- Extra models: [Qwen4 Heretic v3](https://huggingface.co/OS-Software/Qwen4-35B-A3B-Uncensored-Heretic-v3-GGUF) (measurements from its model card; its GGUF header was checked: the same Qwen4 architecture, with the MTP head built in); [MedGemma 2](https://developers.google.com/health-ai-developer-foundations/medgemma) and [its GGUF by ggml-org](https://huggingface.co/ggml-org/medgemma-2-26B-A4B-it-GGUF); [MedGemma 2 abliterated](https://huggingface.co/xtools-at/medgemma-2-26B-A4B-it-UNCENSORED-heretic) and [its GGUF by mradermacher](https://huggingface.co/mradermacher/medgemma-2-26B-A4B-it-UNCENSORED-heretic-GGUF); [Gemma 4 26B-A4B ultra-uncensored heretic](https://huggingface.co/llmfan46/gemma-4-26B-A4B-it-ultra-uncensored-heretic-GGUF) (refusal and KL-divergence figures from their model cards). Gemma 4's picture-token range (70 to 1,120, default 280) is in llama.cpp's `tools/mtmd/mtmd-model.cpp`; the fp16 KV cache follows [llama.cpp issue #24485](https://github.com/ggml-org/llama.cpp/issues/24485). Switching models is llama-server's router mode (`--models-preset`, `--models-max 1`; [server README](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)), tested with the b13171 build. With extra models, ComfyUI runs with `--disable-smart-memory`, so it hands its VRAM back after each picture and a model loaded later gets the room `--fit` counts on.
- Web pages on your network: Open WebUI's `ENABLE_LOCAL_WEB_FETCH` and `WEB_FETCH_FILTER_LIST` (read from the 0.14.0 source, `retrieval/web/utils.py`); the web tools (*search_web*, *fetch_url*) are offered only while Web Search is switched on in the chat.
- SearXNG: [its default `settings.yml`](https://github.com/searxng/searxng/blob/master/searx/settings.yml) (`search: formats`, `server: limiter`), [`limiter.toml`](https://github.com/searxng/searxng/blob/master/searx/limiter.toml) (`pass_ip`) and its image results (`img_src`, `thumbnail_src`); Open WebUI's SearXNG settings and requests from its 0.14.0 source (`retrieval/web/searxng.py`). The image search tool is made by the launcher; the pictures are added to the chat the way Open WebUI adds the pictures it makes (`upload_image` in `routers/images.py`).
- Roleplay settings: Qwen's advice on presence penalty in the [Qwen4-35B-A3B model card](https://huggingface.co/Qwen/Qwen4-35B-A3B), a writing fine-tune's report that presence penalty 1.5 stops Qwen4's repetition loops ([canarybuilds](https://huggingface.co/canarybuilds/Qwen4-35B-A3B-Breakthrough-Writer-GGUF)), and llama-server's DRY sampler ([server README](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)).
- Many pictures: llama-server's 100 MB request limit is cpp-httplib's `CPPHTTPLIB_PAYLOAD_MAX_LENGTH`, which llama.cpp does not change and has no option for. The 46x46-token image default and Qwen-VL's 4,096-token limit are in llama.cpp's `tools/mtmd` code (`mtmd-model.cpp`); `--fit` counts the vision encoder's memory. Z-Image Turbo sizes: [fal.ai's Z-Image Turbo API](https://fal.ai/docs/model-api-reference/image-generation-api/z-image-turbo) (up to 2048x2048). The pictures filter and the archive tool are an Open WebUI filter and tool made by the launcher. Translations onto pictures: text found with [RapidOCR](https://github.com/RapidAI/RapidOCR)'s PP-OCR text detector (it comes with Open WebUI), erased and written with [OpenCV](https://opencv.org/) and [Pillow](https://python-pillow.org/). Archives: [7-Zip](https://github.com/ip7z/7zip/releases) 26.06, from its official MSI, checked against its SHA-256.
- Pictures: [ComfyUI](https://github.com/comfyanonymous/ComfyUI), its [Z-Image Turbo template](https://github.com/Comfy-Org/workflow_templates) and [model files](https://huggingface.co/Comfy-Org/Z-Image-Turbo), and [Z-Image Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo) by Tongyi-MAI. Picture models: the launcher reads each file's header and offers the ones with Z-Image's caption embedder (Qwen3-4B, 2560 wide, into the 3840-wide model), each as its own ComfyUI connection in Open WebUI's image model list. LoRA switches are Open WebUI toggle filters made by the launcher; they add ComfyUI's own *LoraLoaderModelOnly* and *Concatenate Text* nodes to the workflow; ComfyUI 0.49.2 was checked to apply every weight of real Z-Image Turbo LoRAs from Hugging Face. The NSFW option: [tewea/z_image_turbo_bf16_nsfw](https://huggingface.co/tewea/z_image_turbo_bf16_nsfw) (file `z_image_turbo_bf16_nsfw_v2.safetensors`; its author's own workflow uses the same text encoder and VAE, with cfg 1). Open WebUI's ComfyUI connection was read from its 0.14.0 source.

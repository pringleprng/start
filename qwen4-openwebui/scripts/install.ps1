<#
.SYNOPSIS
    One-click abliterated Qwen4 with Open WebUI as the only interface, tuned for an
    RTX 5090 (32 GB) on Windows 11.

.DESCRIPTION
    1. Checks the GPU, driver, RAM and disk.
    2. Sets up a private Python 3.11 (with uv, nothing system-wide) and installs
       Open WebUI into it.
    3. Downloads the official llama.cpp Windows CUDA build (newest; Qwen4 needs b12973+).
    4. Gets the abliterated Qwen4-35B-A3B GGUF: hard-linked from an existing
       TextGen5090 install when it has Qwen4 (no second 37 GB download), otherwise
       straight from Hugging Face.
    5. Turns on Qwen4's built-in MTP head (about 2x faster) and the vision projector.
    6. Writes the llama-server settings (the same tuned flags as TextGen's
       START-qwen4.bat, with the fixes for cut-off replies and endless thinking).
    7. Creates your Open WebUI admin account and four ready presets.
    8. Opens Open WebUI to your local network (its own sign-in) with a Windows
       Firewall rule for private networks. llama-server stays on this PC.
    9. Optional (-ImageGen): ComfyUI with Z-Image Turbo for image generation in
       Open WebUI, started with it by START.bat (START-WITHOUT-IMAGES.bat skips it).
   10. Optional (-ExtraModels): Qwen4 Heretic v3 (a second uncensored Qwen4),
       MedGemma 2 (Google's medical model), MedGemma 2 abliterated and an
       abliterated Gemma 4, switchable in Open WebUI's model list.

.EXAMPLE
    .\install.ps1                           # normal install
    .\install.ps1 -Yes                      # no questions (a password is generated)
    .\install.ps1 -Update                   # newest llama.cpp and Open WebUI 0.14.x, keep everything
    .\install.ps1 -ContextSize 65536        # change a setting (remembered)
    .\install.ps1 -LocalOnly                # this PC only
    .\install.ps1 -ImageGen                 # add image generation (ComfyUI + Z-Image Turbo)
    .\install.ps1 -ImageModel nsfw          # pictures with the community Z-Image Turbo NSFW v2 instead
    .\install.ps1 -ExtraModels medgemma,gemma  # add MedGemma 2 and Gemma 4 abliterated to the model list
    .\install.ps1 -ExtraModels medgemma-abliterated  # MedGemma 2 without refusals
    .\install.ps1 -ExtraModels +qwen4-heretic  # add Qwen4 Heretic v3 to the extra models you have
    .\install.ps1 -QwenModel heretic        # make Heretic v3 the main Qwen4 instead
    .\install.ps1 -SearxngUrl https://search.example.com  # Web Search and image search with your SearXNG
#>
[CmdletBinding()]
param(
    [string]$InstallDir = 'E:\Software\Qwen4-OpenWebUI',

    # A TextGen5090 folder to take the Qwen4 files from (hard links, no extra
    # space on the same drive). Empty: look in the usual places. 'none': download.
    [string]$ReuseFrom = '',

    # Open WebUI version: empty keeps the tested 0.14 line (or what was chosen
    # before), 'latest' takes the newest release, or a version such as 0.14.2.
    # Remembered for later runs.
    [string]$OpenWebUIVersion = '',

    # 13.1 is native for Blackwell. 12.4 only for drivers that cannot run CUDA 13.
    [ValidateSet('13.1', '12.4')]
    [string]$Cuda = '13.1',

    # llama.cpp release: 'latest' or a tag such as b13171.
    [string]$LlamaCppVersion = 'latest',

    # Context length in tokens (default 131072). Remembered.
    [int]$ContextSize = 0,

    # KV cache type (default fp16). Remembered.
    [ValidateSet('', 'fp16', 'q8_0', 'q4_0')]
    [string]$CacheType = '',

    # Quant to download, for example Q5_K_M (default: UD-Q4_K_XL). Remembered.
    [string]$Quant = '',

    # The main (default) Qwen4: 'huihui' (huihui-ai's abliterated build, the
    # default) or 'heretic' (OS-Software's Heretic v3). Switching downloads the
    # other one (about 36 GB). To have both, add the other with -ExtraModels
    # qwen4-heretic instead. Remembered.
    [ValidateSet('', 'heretic', 'huihui')]
    [string]$QwenModel = '',

    # MTP draft depth (1-8, default 2). Remembered.
    [int]$DraftMax = 0,

    # MTP speculative decoding off / back on. Remembered.
    [switch]$NoMtp,
    [switch]$Mtp,

    # Leave out the vision projector (text only, saves about 1 GB of VRAM).
    # -Vision turns it back on. Remembered.
    [switch]$NoVision,
    [switch]$Vision,

    # Most tokens Qwen4 may think before it must answer (default 16384).
    # 0 = no cap. Remembered.
    [int]$ThinkingBudget = -1,

    # Open WebUI's port (default 8080) and llama-server's port on 127.0.0.1
    # (default 8081). Remembered.
    [ValidateRange(1024, 65535)]
    [int]$Port = 0,
    [ValidateRange(1024, 65535)]
    [int]$LlamaPort = 0,

    # Only this PC may open Open WebUI: no network access, no firewall rule.
    # -Lan switches network access back on. Remembered.
    [switch]$LocalOnly,
    [switch]$Lan,

    # Also open the browser on this PC when it is ready (off by default).
    # -NoOpenBrowser turns it off again. Remembered.
    [switch]$OpenBrowser,
    [switch]$NoOpenBrowser,

    # The e-mail you sign in with (default admin@localhost). Used when the
    # account is created; change it later in Open WebUI (Admin Panel > Users).
    [string]$AdminEmail = '',

    # Do not add the Windows Firewall rule for network access.
    [switch]$NoFirewallRule,

    # Image generation: ComfyUI with Z-Image Turbo (about 20 GB on disk),
    # started by START.bat with the rest. -NoImageGen switches it off again
    # (the files stay). Remembered.
    [switch]$ImageGen,
    [switch]$NoImageGen,

    # The picture model: 'standard' (Comfy-Org's Z-Image Turbo, default) or
    # 'nsfw' (the community "Z-Image Turbo NSFW v2", uncensored, 12.6 GB).
    # Implies -ImageGen. Remembered.
    [ValidateSet('', 'standard', 'nsfw')]
    [string]$ImageModel = '',

    # GB of VRAM Qwen4 leaves free for the image model (default 10).
    # Remembered.
    [ValidateRange(0, 24)]
    [int]$ImageVram = 0,

    # Size of the pictures Z-Image makes: 1536x1536 (default), up to
    # 2048x2048, or another shape such as 1344x768. Remembered.
    [ValidatePattern('^$|^\d{3,4}x\d{3,4}$')]
    [string]$PictureSize = '',

    # ComfyUI's port on 127.0.0.1 (default 8188). Remembered.
    [ValidateRange(0, 65535)]
    [int]$ComfyPort = 0,

    # Extra models you can switch to in Open WebUI's model list (one runs at a
    # time): 'qwen4-heretic' (Qwen4 Heretic v3, 36 GB), 'medgemma' (MedGemma 2,
    # Google's medical model), 'medgemma-abliterated' (MedGemma 2 without
    # refusals), 'gemma' (Gemma 4 abliterated), several with commas
    # ('medgemma,gemma'), 'all' or 'none'; about 24 GB each. The list replaces
    # the one before; start it with + to add to it ('+qwen4-heretic').
    # Remembered; asked once if not given.
    [string]$ExtraModels = '',

    # With Web Search switched on in a chat, the model can also open pages on
    # your local network (192.168.x.x and the like; on by default).
    # -NoLanFetch: the public web only. -LanFetch: back on. Remembered.
    [switch]$NoLanFetch,
    [switch]$LanFetch,

    # Your own SearXNG (such as https://search.example.com) for Web Search and
    # image search in Open WebUI, instead of DuckDuckGo. 'none': back to
    # DuckDuckGo. Remembered.
    [ValidatePattern('^$|^(?i:none)$|^(?i:https?://)?[^\s/?#:]+(:\d+)?(/\S*)?$')]
    [string]$SearxngUrl = '',

    # Newest llama.cpp and Open WebUI (within the chosen line); keeps the
    # model, chats, account and settings.
    [switch]$Update,

    [switch]$SkipModelDownload,
    [switch]$SkipHashCheck,
    [switch]$NoShortcut,
    [switch]$Yes
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch { }

$ScriptVersion = '1.0'
$SetupSource = Split-Path -Parent $PSScriptRoot          # the qwen4-openwebui folder
$UserAgent = "qwen4-openwebui-installer/$ScriptVersion"
$OpenWebUILine = '0.14'                                  # the tested release line

# ---------------------------------------------------------------------------
# The model. Every number here is chosen for 32 GB of VRAM on Windows, leaving
# room for the desktop, the browser and the MTP draft context.
# ---------------------------------------------------------------------------
# Qwen's thinking-mode sampling (model card). Set on llama-server, so every
# app that sends none of its own gets them.
$Sampling = [ordered]@{
    temperature      = 1.0
    top_p            = 0.95
    top_k            = 20
    min_p            = 0.0
    presence_penalty = 0.0
}

# The two abliterated Qwen4 builds: the main one (-QwenModel, huihui-ai's by
# default) and the other as an extra model (-ExtraModels qwen4-heretic). Both
# are Qwen4-35B-A3B with its refusals removed, in Unsloth's UD formats, so
# every setting below fits both, and they share the vision projector. Heretic v3 publishes its measurements (model card): MMLU 81.51% against
# 81.58% for the original, KL divergence 0.046 to 0.058 from the original's
# UD-Q4_K_XL, 2 refusals in 208 test prompts. Huihui's card calls its method
# a crude proof of concept and publishes none.
$QwenVariants = [ordered]@{
    heretic = [ordered]@{
        Short     = 'Qwen4-35B-A3B Uncensored Heretic v3'
        Repos     = @('OS-Software/Qwen4-35B-A3B-Uncensored-Heretic-v3-GGUF')
        # Older versions (v1/, v2/) and a LoRA sit in folders beside it.
        SkipPaths = '(?i)patch|^v\d+/|^lora/'
    }
    huihui  = [ordered]@{
        Short     = 'Qwen4-35B-A3B abliterated (Huihui)'
        Repos     = @(
            'huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF',
            'mradermacher/Huihui-Qwen4-35B-A3B-abliterated-i1-GGUF',
            'mradermacher/Huihui-Qwen4-35B-A3B-abliterated-GGUF',
            'prithivMLmods/Huihui-Qwen4-35B-A3B-abliterated-GGUF',
            'eightman999/Huihui-Qwen4-35B-A3B-abliterated-GGUF'
        )
        # huihui-ai also ships per-layer patch files; only whole models count.
        SkipPaths = '(?i)patch'
    }
}

$Spec = [ordered]@{
    # Short, Repos and SkipPaths come from $QwenVariants (-QwenModel).
    Short        = ''
    Repos        = @()
    SkipPaths    = ''
    # UD-Q4_K_XL: about 24.7 GB on the GPU. Its 11 GB n-gram table stays in
    # system RAM (llama.cpp reads a few rows per token), so it leaves room for
    # the vision projector, MTP and a 128K f16 cache on 32 GB.
    Quants       = @('UD-Q4_K_XL', 'Q4_K_XL', 'Q4_K_M', 'UD-IQ4_XS', 'IQ4_XS', 'Q4_K_S')
    Mtp          = $true
    MtpHeadRepos = @('unsloth/Qwen4-35B-A3B-GGUF')
    VisionRepos  = @('unsloth/Qwen4-35B-A3B-GGUF')
    VisionTag    = 'Qwen4-35B-A3B'
    # The model's name in Open WebUI and the API.
    Alias        = 'Qwen4-35B-A3B-abliterated'
    CtxSize      = 131072
    CacheType    = 'fp16'
    # 2 drafted tokens per step measured best on RTX 5090/3090 (3 is slower).
    DraftMax     = 2
    # --fit keeps this much VRAM free and moves a few experts to the CPU only
    # if the model would not fit otherwise (e.g. a game holds VRAM).
    FitTarget    = '1536'
    # Long replies (webpages, code) can stop half-written: Qwen4 lists two end
    # tokens, and deep into a reply it picks <|endoftext|> (248044) instead of
    # ending its turn with <|im_end|>. Block that one; the turn still ends on
    # <|im_end|>. (QwenLM/Qwen4 issue 26, jundot/omlx issue 6141.)
    # -100, not -inf: llama.cpp refuses every request with a grammar (Open
    # WebUI's tool calls) while an end token is banned with -inf. -100 is the
    # usual "never pick it" value and passes that check.
    LogitBias    = '248044-100'
    # Qwen-VL reads a small image (an icon, a cropped screenshot) with very
    # few tokens and gets its details wrong; llama.cpp warns about it and
    # suggests 1024 (issue 16842). Small images are scaled up to that.
    ImageMinTokens = 1024
    # Large pictures: llama.cpp scales each one to at most 46x46 tokens
    # (2.2 megapixels) unless told otherwise; 4096 is Qwen-VL's own limit
    # (4.2 megapixels), so small text in a big scan or photo stays readable.
    # Costs more tokens per picture; llama.cpp's --fit counts the memory.
    ImageMaxTokens = 4096
    # Past about 20K tokens of thinking Qwen4 can loop, or end its turn while
    # still thinking (no answer). Cap the thinking and close it with Qwen's own
    # sentence, so the model writes its answer.
    ReasoningBudget  = 16384
    ReasoningMessage = ' Considering the limited time by the user, I have to give the solution based on the thinking directly now.'
    Speed        = 'about 200-250 tokens/s with MTP'
}

# Image generation (optional). Comfy-Org's own Z-Image Turbo files, the INT8
# model and FP8 text encoder of its "image_z_image_turbo_int8" template: about
# 11 GB, and they run in the VRAM Qwen4 leaves free.
$ImageSpec = [ordered]@{
    ComfyVersion = 'v0.49.2'        # tested release of github.com/comfyanonymous/ComfyUI
    Python       = '3.12'
    Files        = @(
        [ordered]@{ Key = 'clip'; Dir = 'text_encoders'; Repo = 'Comfy-Org/Z-Image-Turbo'; Path = 'split_files/text_encoders/qwen_3_4b_fp8_mixed.safetensors' },
        [ordered]@{ Key = 'vae'; Dir = 'vae'; Repo = 'Comfy-Org/Z-Image-Turbo'; Path = 'split_files/vae/ae.safetensors' }
    )
    ReserveGB    = 10
    Port         = 8188
    # Larger than the usual 1024x1024 (2.4 megapixels); Z-Image Turbo makes
    # pictures up to about 2048x2048. -PictureSize changes it.
    Size         = '1536x1536'
}

# The picture model itself (-ImageModel). Both are Z-Image Turbo diffusion
# models for the same text encoder and VAE. The NSFW v2 fine-tune is a
# community upload (Apache-2.0) in bf16; its size and SHA-256 are fixed here,
# so only the file this installer was checked with is accepted. Full-size
# models are loaded as fp8 unless -ImageVram leaves room for them (FullVramGB).
$ImageModels = [ordered]@{
    standard = [ordered]@{
        Label = 'Z-Image Turbo'; Repo = 'Comfy-Org/Z-Image-Turbo'
        Path = 'split_files/diffusion_models/z_image_turbo_int8_convrot.safetensors'; Full = $false
    }
    nsfw     = [ordered]@{
        Label = 'Z-Image Turbo NSFW v2'; Repo = 'tewea/z_image_turbo_bf16_nsfw'
        Path = 'z_image_turbo_bf16_nsfw_v2.safetensors'; Full = $true
        Size = 12566033952L; Sha256 = 'c011d23d83978ec8e6363ee619f142b5ab3b2bf4d3f5182579ffff603c5a8e9a'
    }
}
$FullVramGB = 16

$LlamaCppMinBuild = 12973      # first build that runs Qwen4 (architecture qwen4exp)
$LlamaCppKnownGood = 'b13171'  # used when GitHub's API cannot be reached

# Extra models (-ExtraModels). Qwen4 Heretic v3 runs with the main Qwen4's own
# settings (Qwen = $true: Install-QwenExtra). The others are Gemma 4 26B-A4B mixtures of experts
# (about 4B active, fast on a 5090) at Q6_K, about 23 GB, plus a 1.2 GB vision
# projector. llama-server loads one model at a time and swaps on request.
# Google's sampling (temperature 1.0, top_p 0.95, top_k 64) and an fp16 KV
# cache: Gemma 4's 512-wide attention heads have no quantized flash-attention
# kernel in every CUDA build (llama.cpp issue 24485), and its sliding-window
# layers keep the fp16 cache small (about 3 GB at 128K).
$ExtraModelCatalog = [ordered]@{
    'qwen4-heretic' = [ordered]@{
        Id = 'qwen4-35b-a3b-heretic-v3'; Name = 'Qwen4 Heretic v3'
        Label = 'Qwen4-35B-A3B Uncensored Heretic v3 (OS-Software, Apache-2.0)'
        Qwen = $true; Variant = 'heretic'; Repo = $null; TextGenProfile = ''; Terms = ''
    }
    medgemma = [ordered]@{
        Id = 'medgemma-2-26b-a4b'; Name = 'MedGemma 2 (medical)'
        Label = 'MedGemma 2 26B-A4B, Google''s medical model'
        # The llama.cpp project's own conversion of google/medgemma-2-26B-A4B-it.
        Repo = 'ggml-org/medgemma-2-26B-A4B-it-GGUF'; TextGenProfile = 'medgemma'
        Terms = 'https://developers.google.com/health-ai-developer-foundations/terms'
    }
    'medgemma-abliterated' = [ordered]@{
        Id = 'medgemma-2-26b-a4b-abliterated'; Name = 'MedGemma 2 abliterated (medical)'
        Label = 'MedGemma 2 26B-A4B abliterated (Heretic "UNCENSORED")'
        # xtools-at's Heretic version of google/medgemma-2-26B-A4B-it: 5 refusals
        # in 100 test prompts against 100 for Google's original, KL divergence
        # 0.038 (model card). GGUF files and vision projector by mradermacher.
        Repo = 'mradermacher/medgemma-2-26B-A4B-it-UNCENSORED-heretic-GGUF'; TextGenProfile = ''
        Terms = 'https://developers.google.com/health-ai-developer-foundations/terms'
    }
    gemma    = [ordered]@{
        Id = 'gemma-4-26b-a4b-abliterated'; Name = 'Gemma 4 abliterated'
        Label = 'Gemma 4 26B-A4B abliterated (Heretic "ultra-uncensored", Apache-2.0)'
        # 3 refusals in 100 test prompts against 100 for Google's original (model card).
        Repo = 'llmfan46/gemma-4-26B-A4B-it-ultra-uncensored-heretic-GGUF'; TextGenProfile = ''
        Terms = ''
    }
}
$ExtraSpec = [ordered]@{
    Quants         = @('Q6_K', 'Q5_K_M', 'Q4_K_M')
    CtxSize        = 131072
    FitTarget      = '2048'
    # Gemma 4 reads a picture with 70 to 1120 tokens of 48x48 pixels; the
    # default 280 is only 0.6 megapixels, too little for small text.
    ImageMinTokens = 70
    ImageMaxTokens = 1120
}

# ---------------------------------------------------------------------------
# Output helpers
# ---------------------------------------------------------------------------
function Write-Step([string]$Text) { Write-Host ''; Write-Host "==> $Text" -ForegroundColor Cyan }
function Write-Info([string]$Text) { Write-Host "    $Text" }
function Write-Good([string]$Text) { Write-Host "    [ok] $Text" -ForegroundColor Green }
function Write-Note([string]$Text) { Write-Host "    [!] $Text" -ForegroundColor Yellow }
function Stop-Install([string]$Text) {
    Write-Host ''
    Write-Host "ERROR: $Text" -ForegroundColor Red
    exit 1
}

function Format-Size([double]$Bytes) {
    if ($Bytes -ge 1GB) { return ('{0:N1} GB' -f ($Bytes / 1GB)) }
    if ($Bytes -ge 1MB) { return ('{0:N0} MB' -f ($Bytes / 1MB)) }
    return ('{0:N0} KB' -f ($Bytes / 1KB))
}

function Format-Num($Value) {
    # Numbers for llama.cpp flags: always a dot, whatever the Windows language.
    return ([double]$Value).ToString([Globalization.CultureInfo]::InvariantCulture)
}

function Read-Choice([string]$Prompt, [string[]]$Allowed, [string]$Default) {
    if ($Yes) { return $Default }
    while ($true) {
        $answer = Read-Host "$Prompt [$Default]"
        if ([string]::IsNullOrWhiteSpace($answer)) { return $Default }
        $answer = ($answer -replace '\s', '').ToLowerInvariant()
        if ($Allowed -contains $answer) { return $answer }
        Write-Host "    Please type one of: $($Allowed -join ', ')"
    }
}

function Write-Utf8NoBom([string]$Path, [string]$Text) {
    [System.IO.File]::WriteAllText($Path, $Text, (New-Object System.Text.UTF8Encoding $false))
}

function Write-Ascii([string]$Path, [string]$Text) {
    # .bat files must be plain ASCII with CRLF line endings.
    $Text = $Text -replace "`r?`n", "`r`n"
    [System.IO.File]::WriteAllText($Path, $Text, [System.Text.Encoding]::ASCII)
}

function Read-Secret([string]$Prompt) {
    $secure = Read-Host $Prompt -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return "$([Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr))" }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

function New-RandomPassword {
    # 16 characters without look-alikes (no 0/O, 1/l/I).
    $alphabet = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    $bytes = New-Object byte[] 16
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return -join ($bytes | ForEach-Object { $alphabet[$_ % $alphabet.Length] })
}

# ---------------------------------------------------------------------------
# Checks
# ---------------------------------------------------------------------------
function Get-GpuInfo {
    $ErrorActionPreference = 'Continue'
    $smi = Get-Command nvidia-smi.exe -ErrorAction SilentlyContinue
    if (-not $smi) {
        $fallback = Join-Path $env:SystemRoot 'System32\nvidia-smi.exe'
        if (Test-Path $fallback) { $smi = Get-Item $fallback }
    }
    if (-not $smi) { return $null }
    $path = if ($smi.PSObject.Properties['Source']) { $smi.Source } else { $smi.FullName }

    $csv = & $path --query-gpu=name,memory.total,memory.used,driver_version --format=csv,noheader,nounits 2>$null
    if ($LASTEXITCODE -ne 0 -or -not $csv) { return $null }
    $gpus = @()
    foreach ($line in @($csv)) {
        $f = $line -split ',\s*'
        if ($f.Count -ge 4) {
            $gpus += [pscustomobject]@{
                Name     = $f[0].Trim()
                TotalMiB = [int](('0' + ($f[1] -replace '[^0-9]', '')))
                UsedMiB  = [int](('0' + ($f[2] -replace '[^0-9]', '')))
                Driver   = $f[3].Trim()
            }
        }
    }
    $header = (& $path 2>$null) -join "`n"
    $cudaVersion = $null
    if ($header -match 'CUDA Version:\s*([0-9]+\.[0-9]+)') { $cudaVersion = [version]$Matches[1] }
    $script:DriverCuda = $cudaVersion
    return [pscustomobject]@{ Gpus = $gpus; Cuda = $cudaVersion }
}

function Test-Prerequisites {
    Write-Step 'Checking this PC'

    $os = Get-CimInstance Win32_OperatingSystem
    $build = [int]$os.BuildNumber
    if ($build -ge 22000) { Write-Good "$($os.Caption) (build $build)" }
    else { Write-Note "$($os.Caption) (build $build). This build is made for Windows 11; continuing." }
    if (-not [Environment]::Is64BitOperatingSystem) { Stop-Install 'A 64-bit Windows is required.' }

    foreach ($tool in 'curl.exe', 'tar.exe') {
        if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
            Stop-Install "$tool was not found. It ships with Windows 10 1803 and later; please update Windows."
        }
    }

    $info = Get-GpuInfo
    if (-not $info -or $info.Gpus.Count -eq 0) {
        Stop-Install 'No NVIDIA GPU found (nvidia-smi failed). Install the latest NVIDIA Game Ready or Studio driver first: https://www.nvidia.com/Download/index.aspx'
    }
    $gpu = $info.Gpus | Sort-Object TotalMiB -Descending | Select-Object -First 1
    Write-Good ("GPU: {0}, {1:N1} GB VRAM, driver {2}, CUDA {3}" -f $gpu.Name, ($gpu.TotalMiB / 1024), $gpu.Driver, $info.Cuda)
    if ($info.Gpus.Count -gt 1) { Write-Note "$($info.Gpus.Count) NVIDIA GPUs found. The settings are tuned for one 32 GB card." }
    if ($gpu.Name -notmatch '5090') {
        Write-Note "This build is tuned for an RTX 5090. On '$($gpu.Name)' the context size may not fit."
    }
    if ($gpu.TotalMiB -lt 30000) {
        Write-Note 'Less than 32 GB of VRAM: use -ContextSize 32768 if loading fails.'
    }
    if ($gpu.UsedMiB -gt 2500) {
        Write-Note ("{0:N1} GB of VRAM is already in use. Close games, browsers with many tabs and other GPU apps before chatting." -f ($gpu.UsedMiB / 1024))
    }

    if ($Cuda -eq '13.1') {
        if (-not $info.Cuda) {
            Write-Note 'Could not read the CUDA version your driver supports. Continuing with the CUDA 13 build.'
        }
        elseif ($info.Cuda -lt [version]'13.0') {
            Stop-Install ("Your driver supports CUDA {0}, but the RTX 5090 build needs CUDA 13. Update the NVIDIA driver (https://www.nvidia.com/Download/index.aspx) and run INSTALL.bat again. To use the slower CUDA 12.4 build instead, run: INSTALL.bat -Cuda 12.4" -f $info.Cuda)
        }
    }

    # Qwen4 keeps its n-gram table (about 11 GB) in system RAM; Open WebUI
    # needs about 1-2 GB more.
    $ramBytes = [double](Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory
    if ($ramBytes -lt 30GB) {
        Write-Note ("This PC has {0} of RAM. Qwen4 keeps about 11 GB in RAM besides the GPU and Open WebUI uses 1-2 GB; 32 GB is the comfortable minimum." -f (Format-Size $ramBytes))
    }
    else {
        Write-Good ("RAM: {0}" -f (Format-Size $ramBytes))
    }
    return $gpu
}

function Test-FreeSpace([string]$Dir, [double]$NeededBytes) {
    $root = [System.IO.Path]::GetPathRoot((Resolve-Path $Dir).Path)
    $drive = New-Object System.IO.DriveInfo $root
    if ($drive.AvailableFreeSpace -lt $NeededBytes) {
        Stop-Install ("Not enough free space on {0}: need {1}, have {2}. Free some space or install on another drive, e.g. INSTALL.bat -InstallDir D:\Qwen4-OpenWebUI" -f $root, (Format-Size $NeededBytes), (Format-Size $drive.AvailableFreeSpace))
    }
}

function Test-PortInUse([int]$PortNumber) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $wait = $client.BeginConnect('127.0.0.1', $PortNumber, $null, $null)
        if ($wait.AsyncWaitHandle.WaitOne(500)) {
            try { $client.EndConnect($wait); return $true } catch { return $false }
        }
        return $false
    }
    catch { return $false }
    finally { $client.Close() }
}

# ---------------------------------------------------------------------------
# Downloads
# ---------------------------------------------------------------------------
function Get-HfHeaderArgs {
    if ($env:HF_TOKEN) { return @('-H', "Authorization: Bearer $($env:HF_TOKEN)") }
    return @()
}

function Get-HfUrl([string]$Repo, [string]$File) {
    $escaped = ($File -split '/' | ForEach-Object { [uri]::EscapeDataString($_) }) -join '/'
    return "https://huggingface.co/$Repo/resolve/main/$escaped"
}

function Invoke-Download {
    param([string]$Url, [string]$Destination, [Nullable[long]]$ExpectedSize, [string[]]$ExtraArgs = @())

    if ((Test-Path $Destination) -and $ExpectedSize -and ((Get-Item $Destination).Length -eq $ExpectedSize)) {
        Write-Good "Already downloaded: $(Split-Path $Destination -Leaf)"
        return
    }
    $part = "$Destination.part"
    if ((Test-Path $Destination) -and -not (Test-Path $part)) { Move-Item $Destination $part }

    for ($attempt = 1; $attempt -le 30; $attempt++) {
        $have = 0
        if (Test-Path $part) { $have = (Get-Item $part).Length }
        if ($ExpectedSize -and $have -eq $ExpectedSize) { break }
        if ($ExpectedSize -and $have -gt $ExpectedSize) { Remove-Item $part -Force; $have = 0 }

        $curlArgs = @('-L', '--fail', '--connect-timeout', '30', '--speed-time', '60', '--speed-limit', '10240',
            '-A', $UserAgent, '-C', '-', '-o', $part)
        if ($ExtraArgs) { $curlArgs += $ExtraArgs }
        $curlArgs += $Url
        & curl.exe @curlArgs
        $code = $LASTEXITCODE
        if ($code -eq 0) {
            if (-not $ExpectedSize -or ((Get-Item $part).Length -eq $ExpectedSize)) { break }
        }
        if ($code -eq 22 -and $have -eq 0) { Stop-Install "Download failed (HTTP error) for $Url" }
        if ($attempt -eq 30) { Stop-Install "Download kept failing for $Url (curl exit code $code)." }
        Write-Note "Download interrupted (curl exit code $code). Resuming in 5 seconds (attempt $($attempt + 1) of 30)..."
        Start-Sleep -Seconds 5
    }
    Move-Item $part $Destination -Force
}

# ---------------------------------------------------------------------------
# Python and Open WebUI (uv keeps both inside the install folder)
# ---------------------------------------------------------------------------
function Install-Uv {
    $uvDir = Join-Path $InstallDir 'uv'
    $uvExe = Join-Path $uvDir 'uv.exe'
    if ((Test-Path $uvExe) -and -not $Update) { return $uvExe }
    Write-Info 'Downloading uv (the Python installer from Astral)...'
    New-Item -ItemType Directory -Force -Path $uvDir, $TempDir | Out-Null
    $zip = Join-Path $TempDir 'uv-x86_64-pc-windows-msvc.zip'
    Remove-Item $zip, "$zip.part" -Force -ErrorAction SilentlyContinue
    Invoke-Download -Url 'https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-pc-windows-msvc.zip' -Destination $zip -ExpectedSize $null
    $staging = Join-Path $TempDir 'uv-extract'
    if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $staging | Out-Null
    & tar.exe -xf $zip -C $staging
    if ($LASTEXITCODE -ne 0) { Expand-Archive -Path $zip -DestinationPath $staging -Force }
    $found = Get-ChildItem -Path $staging -Filter 'uv.exe' -Recurse | Select-Object -First 1
    if (-not $found) { Stop-Install 'The uv download does not contain uv.exe.' }
    Get-ChildItem -Path $found.DirectoryName -Filter '*.exe' -File | ForEach-Object { Copy-Item $_.FullName $uvDir -Force }
    Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item $zip -Force -ErrorAction SilentlyContinue
    return $uvExe
}

function Invoke-Uv([string[]]$UvArgs) {
    # Out-Host: uv's output goes to the window, so only the exit code is returned.
    $ErrorActionPreference = 'Continue'
    & $script:UvExe @UvArgs | Out-Host
    return $LASTEXITCODE
}

function Install-PythonEnv {
    Write-Step 'Setting up Python 3.11 for Open WebUI (a private copy, nothing system-wide)'
    $script:UvExe = Install-Uv
    # Everything uv makes stays in the install folder.
    $env:UV_CACHE_DIR = Join-Path $InstallDir 'uv\cache'
    $env:UV_PYTHON_INSTALL_DIR = Join-Path $InstallDir 'python'
    $env:UV_PYTHON_PREFERENCE = 'only-managed'
    $env:UV_LINK_MODE = 'copy'
    $env:UV_NO_CONFIG = '1'
    Remove-Item Env:VIRTUAL_ENV, Env:PYTHONPATH, Env:PYTHONHOME -ErrorAction SilentlyContinue

    $venvDir = Join-Path $InstallDir 'venv'
    $venvPy = Join-Path $venvDir 'Scripts\python.exe'
    if (Test-Path $venvPy) {
        $ErrorActionPreference = 'Continue'
        & $venvPy -I -c 'import sys; sys.exit(0 if sys.version_info[:2] == (3, 11) else 1)' 2>$null
        $ok = ($LASTEXITCODE -eq 0)
        $ErrorActionPreference = 'Stop'
        if ($ok) { Write-Good 'Python 3.11 is ready.'; return $venvPy }
        Write-Note 'The Python environment is broken (was the folder moved?); making it again.'
    }
    if ((Invoke-Uv @('python', 'install', '3.11', '--no-bin', '--no-registry')) -ne 0) {
        Stop-Install 'Installing Python 3.11 with uv failed (see the lines above). Check your internet connection and run INSTALL.bat again.'
    }
    if ((Invoke-Uv @('venv', '--clear', '--python', '3.11', $venvDir)) -ne 0) {
        Stop-Install 'Creating the Python environment failed (see the lines above).'
    }
    if (-not (Test-Path $venvPy)) { Stop-Install "uv did not create $venvPy." }
    Write-Good 'Python 3.11 is ready.'
    return $venvPy
}

function Get-OpenWebUIVersion([string]$VenvPython) {
    $ErrorActionPreference = 'Continue'
    $v = & $VenvPython -I -c "import importlib.metadata as m; print(m.version('open-webui'))" 2>$null
    if ($LASTEXITCODE -ne 0) { return $null }
    return "$v".Trim()
}

function Install-OpenWebUI([string]$VenvPython, [string]$Choice) {
    Write-Step 'Installing Open WebUI'
    if ($Choice -eq 'latest') { $req = 'open-webui'; $label = 'the newest Open WebUI' }
    elseif ($Choice) { $req = "open-webui==$Choice"; $label = "Open WebUI $Choice" }
    else { $req = "open-webui~=$OpenWebUILine.0"; $label = "Open WebUI $OpenWebUILine.x" }

    $have = Get-OpenWebUIVersion $VenvPython
    $fits = $false
    if ($have) {
        if ($Choice -eq 'latest') { $fits = $true }
        elseif ($Choice) { $fits = ($have -eq $Choice) }
        else { $fits = $have.StartsWith("$OpenWebUILine.") }
    }
    if ($fits -and -not $Update) {
        Write-Good "Open WebUI $have is installed."
        return $have
    }

    Test-FreeSpace $InstallDir 8GB
    Write-Info "Downloading $label and its parts (about 3 GB; a few minutes)..."
    $uvArgs = @('pip', 'install', '--python', $VenvPython, $req)
    if ($Update -or ($have -and -not $fits)) { $uvArgs += '--upgrade' }
    if ((Invoke-Uv $uvArgs) -ne 0) {
        Stop-Install 'Installing Open WebUI failed (see the lines above). Check your internet connection and run INSTALL.bat again.'
    }
    $now = Get-OpenWebUIVersion $VenvPython
    if (-not $now) { Stop-Install 'Open WebUI was installed but does not load.' }
    # The downloaded wheels are not needed any more (about 3 GB).
    Invoke-Uv @('cache', 'clean') | Out-Null
    if ($have -and $have -ne $now) { Write-Good "Open WebUI $have -> $now" }
    else { Write-Good "Open WebUI $now installed." }
    return $now
}

# ---------------------------------------------------------------------------
# llama.cpp
# ---------------------------------------------------------------------------
function Get-LlamaCppRelease {
    # Nightly builds are tagged b<number> and marked as pre-releases on GitHub;
    # the newest one with Windows CUDA files is used.
    $headers = @{ 'User-Agent' = $UserAgent; 'Accept' = 'application/vnd.github+json' }
    if ($LlamaCppVersion -eq 'latest') {
        $releases = Invoke-RestMethod -Uri 'https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=40' -Headers $headers -TimeoutSec 60
    }
    else {
        $releases = @(Invoke-RestMethod -Uri "https://api.github.com/repos/ggml-org/llama.cpp/releases/tags/$LlamaCppVersion" -Headers $headers -TimeoutSec 60)
    }
    $major = if ($Cuda -eq '12.4') { '12' } else { '13' }
    foreach ($release in @($releases)) {
        if ($release.draft) { continue }
        $tag = "$($release.tag_name)"
        if ($tag -notmatch '^b(\d+)$') { continue }
        if ([int]$Matches[1] -lt $LlamaCppMinBuild) { continue }
        $pattern = '^llama-' + [regex]::Escape($tag) + '-bin-win-cuda-(' + $major + '\.\d+)-x64\.zip$'
        $builds = @($release.assets | Where-Object { $_.name -match $pattern } |
            Sort-Object { [version](($_.name -replace '^.*-cuda-', '') -replace '-x64\.zip$', '') } -Descending)
        foreach ($build in $builds) {
            $cudaVersion = ($build.name -replace '^.*-cuda-', '') -replace '-x64\.zip$', ''
            $runtime = @($release.assets | Where-Object { $_.name -eq "cudart-llama-bin-win-cuda-$cudaVersion-x64.zip" }) | Select-Object -First 1
            if (-not $runtime) { continue }
            return [pscustomobject]@{
                Tag = $tag; CudaVersion = $cudaVersion
                Name = $build.name; Url = $build.browser_download_url; Size = [Nullable[long]][long]$build.size
                RuntimeName = $runtime.name; RuntimeUrl = $runtime.browser_download_url; RuntimeSize = [Nullable[long]][long]$runtime.size
            }
        }
    }
    return $null
}

function Get-LlamaCppReleaseFallback {
    # Without the API (rate limit): a build known to run Qwen4, named the way
    # llama.cpp names its Windows files.
    $tag = if ($LlamaCppVersion -ne 'latest') { $LlamaCppVersion } else { $LlamaCppKnownGood }
    $cudaVersion = if ($Cuda -eq '12.4') { '12.4' } else { '13.5' }
    $base = "https://github.com/ggml-org/llama.cpp/releases/download/$tag"
    $name = "llama-$tag-bin-win-cuda-$cudaVersion-x64.zip"
    $runtime = "cudart-llama-bin-win-cuda-$cudaVersion-x64.zip"
    return [pscustomobject]@{
        Tag = $tag; CudaVersion = $cudaVersion
        Name = $name; Url = "$base/$name"; Size = $null
        RuntimeName = $runtime; RuntimeUrl = "$base/$runtime"; RuntimeSize = $null
    }
}

function Install-LlamaCpp {
    # The official llama.cpp build for Windows + CUDA, in <InstallDir>\llama.cpp.
    # Refreshed to the newest build on every run; the model is not touched.
    Write-Step 'Getting llama.cpp (official Windows CUDA build)'
    $dir = Join-Path $InstallDir 'llama.cpp'
    $marker = Join-Path $dir 'qwen4-openwebui-version.txt'
    $have = $null
    if ((Test-Path (Join-Path $dir 'llama-server.exe')) -and (Test-Path $marker)) { $have = "$(Get-Content $marker -Raw)".Trim() }

    $release = $null
    try { $release = Get-LlamaCppRelease } catch { Write-Note "GitHub lookup failed: $($_.Exception.Message)" }
    if (-not $release) {
        if ($have) {
            Write-Note "Could not look up the newest llama.cpp; keeping $have."
            return ($have -split ' ')[0]
        }
        $release = Get-LlamaCppReleaseFallback
        Write-Note "Using llama.cpp $($release.Tag), a build known to run Qwen4."
    }
    $wanted = "$($release.Tag) cuda-$($release.CudaVersion)"
    if ($have -eq $wanted) {
        Write-Good "llama.cpp $($release.Tag) (CUDA $($release.CudaVersion)) is up to date."
        return $release.Tag
    }

    Write-Info "Release $($release.Tag): $($release.Name) + CUDA $($release.CudaVersion) runtime"
    Test-FreeSpace $InstallDir 3GB
    New-Item -ItemType Directory -Force -Path $TempDir | Out-Null
    $zip = Join-Path $TempDir $release.Name
    $runtimeZip = Join-Path $TempDir $release.RuntimeName
    Invoke-Download -Url $release.Url -Destination $zip -ExpectedSize $release.Size
    Invoke-Download -Url $release.RuntimeUrl -Destination $runtimeZip -ExpectedSize $release.RuntimeSize

    Write-Info 'Extracting...'
    $staging = Join-Path $InstallDir '_extract-llama.cpp'
    if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $staging | Out-Null
    foreach ($archive in $zip, $runtimeZip) {
        & tar.exe -xf $archive -C $staging
        if ($LASTEXITCODE -ne 0) { Expand-Archive -Path $archive -DestinationPath $staging -Force }
    }
    $server = Get-ChildItem -Path $staging -Filter 'llama-server.exe' -Recurse -Depth 2 | Select-Object -First 1
    if (-not $server) { Stop-Install "The archive $($release.Name) does not contain llama-server.exe. llama.cpp's layout may have changed." }
    $root = $server.DirectoryName
    if ($root -ne $staging) {
        # Keep the CUDA runtime DLLs next to llama-server.exe.
        Get-ChildItem -Path $staging -Filter '*.dll' -File | ForEach-Object { Move-Item $_.FullName $root -Force }
    }
    if (-not (Get-ChildItem -Path $root -Filter 'cudart64_*.dll' -File)) {
        Stop-Install "The CUDA runtime ($($release.RuntimeName)) is missing its DLLs."
    }
    Set-Content -Path (Join-Path $root 'qwen4-openwebui-version.txt') -Value $wanted -Encoding ASCII

    if (Test-Path $dir) {
        $old = Join-Path $InstallDir '_old-llama.cpp'
        if (Test-Path $old) { Remove-Item $old -Recurse -Force -ErrorAction SilentlyContinue }
        try { Rename-Item -Path $dir -NewName '_old-llama.cpp' -ErrorAction Stop }
        catch { Stop-Install 'llama.cpp is in use. Close the Qwen4 + Open WebUI window (START.bat) and run this again.' }
        Remove-Item $old -Recurse -Force -ErrorAction SilentlyContinue
    }
    Move-Item $root $dir
    Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item $zip, $runtimeZip -Force -ErrorAction SilentlyContinue
    Write-Good "llama.cpp $($release.Tag) (CUDA $($release.CudaVersion)) installed in $dir"
    return $release.Tag
}

# ---------------------------------------------------------------------------
# Hugging Face model selection
# ---------------------------------------------------------------------------
$HfGated = @{}   # repo -> $true when Hugging Face asks you to accept terms first
$script:DriverCuda = $null   # the CUDA version the driver supports (Get-GpuInfo)

function Get-HfRepoFiles([string]$Repo) {
    $headers = @{ 'User-Agent' = $UserAgent }
    if ($env:HF_TOKEN) { $headers['Authorization'] = "Bearer $($env:HF_TOKEN)" }
    try {
        $info = Invoke-RestMethod -Uri ("https://huggingface.co/api/models/$Repo" + '?blobs=true') -Headers $headers -TimeoutSec 60
    }
    catch {
        return $null
    }
    # 'gated' is false, or 'auto' / 'manual' for repos that need a login and accepted terms.
    $HfGated[$Repo] = [bool]($info.PSObject.Properties['gated'] -and $info.gated -and "$($info.gated)" -ne 'False')
    $files = @()
    foreach ($s in @($info.siblings)) {
        $size = $null
        $sha = $null
        if ($s.PSObject.Properties['lfs'] -and $s.lfs) {
            $size = [long]$s.lfs.size
            if ($s.lfs.PSObject.Properties['sha256']) { $sha = $s.lfs.sha256 }
        }
        elseif ($s.PSObject.Properties['size'] -and $s.size) {
            $size = [long]$s.size
        }
        $files += [pscustomobject]@{ Path = $s.rfilename; Size = $size; Sha256 = $sha }
    }
    return $files
}

function Test-HfAccess([string]$Repo, [string]$File) {
    # A 1-byte request tells whether this PC may download the file: gated repos
    # answer 401/403 until you accept their terms and use a Hugging Face token.
    if (-not $HfGated[$Repo]) { return $true }
    $ErrorActionPreference = 'Continue'
    $curlArgs = @('-L', '-s', '-o', 'NUL', '-w', '%{http_code}', '-r', '0-0', '--connect-timeout', '30', '-A', $UserAgent)
    $auth = Get-HfHeaderArgs
    if ($auth) { $curlArgs += $auth }
    $curlArgs += (Get-HfUrl $Repo $File)
    $code = "$(& curl.exe @curlArgs 2>$null)".Trim()
    return ($code -eq '200' -or $code -eq '206')
}

function Request-HfToken([string[]]$Repos) {
    # Asks for a Hugging Face access token, for this run only (it is not saved).
    Write-Note 'These downloads need a free Hugging Face account that has accepted the model terms:'
    foreach ($r in $Repos) { Write-Info "  https://huggingface.co/$r" }
    Write-Info '1. Log in on huggingface.co, open the link above and accept the terms.'
    Write-Info '2. Create a "Read" token at https://huggingface.co/settings/tokens'
    if ($Yes) {
        Stop-Install 'Set the token in HF_TOKEN (for example: setx HF_TOKEN hf_...) and run the installer again.'
    }
    $plain = (Read-Secret '    3. Paste the token here (hidden; Enter alone cancels)').Trim()
    if (-not $plain) { return $false }
    $env:HF_TOKEN = $plain
    return $true
}

function Find-QuantFiles($Files, [string]$QuantName) {
    $q = [regex]::Escape($QuantName)
    $rx = '(?i)(^|[-_./])' + $q + '(\.gguf|-\d{5}-of-\d{5}\.gguf)$'
    $matched = @($Files | Where-Object {
            $leaf = ($_.Path -split '/')[-1]
            ($_.Path -match $rx) -and ($leaf -notmatch '(?i)mmproj') -and ($leaf -notmatch '(?i)^mtp-')
        })
    if ($matched.Count -eq 0) { return $null }
    # Several variants can share a quant (e.g. experimental merges): take the
    # plainest, i.e. the shortest base name.
    $groups = @($matched | Group-Object { $_.Path -replace '-\d{5}-of-\d{5}\.gguf$', '.gguf' } |
        Sort-Object { $_.Name.Length }, Name)
    return @($groups[0].Group | Sort-Object Path)
}

function Invoke-Helper([string[]]$HelperArgs) {
    $ErrorActionPreference = 'Continue'
    $output = & $Python -I -X utf8 $Helper @HelperArgs 2>&1
    $text = ($output | ForEach-Object { "$_" }) -join "`n"
    $jsonLine = ($text -split "`n" | Where-Object { $_.TrimStart().StartsWith('{') } | Select-Object -Last 1)
    if (-not $jsonLine) { return [pscustomobject]@{ ok = $false; error = $text } }
    return ($jsonLine | ConvertFrom-Json)
}

function Get-PartialProbe([string]$Repo, $File) {
    # Fetch only the first 32 MB (the GGUF header) to learn whether the file
    # carries the MTP head, before committing to a 20+ GB download.
    $ErrorActionPreference = 'Continue'
    New-Item -ItemType Directory -Force -Path $TempDir | Out-Null
    $tmp = Join-Path $TempDir ('probe-' + [guid]::NewGuid().ToString('N') + '.gguf')
    $url = Get-HfUrl $Repo $File.Path
    $curlArgs = @('-L', '-s', '--fail', '-A', $UserAgent, '--max-filesize', '67108864',
        '-r', '0-33554431', '-o', $tmp)
    $auth = Get-HfHeaderArgs
    if ($auth) { $curlArgs += $auth }
    $curlArgs += $url
    & curl.exe @curlArgs 2>$null
    $ok = ($LASTEXITCODE -eq 0) -and (Test-Path $tmp)
    $result = $null
    if ($ok) { $result = Invoke-Helper @('probe', $tmp) }
    Remove-Item $tmp -Force -ErrorAction SilentlyContinue
    return $result
}

function Resolve-Model {
    Write-Step "Finding the best download for: $($Spec.Short)"
    $quants = $Spec.Quants
    if ($ModelQuant) { $quants = @($ModelQuant) }

    $candidates = @()
    $repoIndex = 0
    foreach ($repo in $Spec.Repos) {
        $files = Get-HfRepoFiles $repo
        if ($files -and $Spec.SkipPaths) { $files = @($files | Where-Object { $_.Path -notmatch $Spec.SkipPaths }) }
        if (-not $files) { Write-Info "not available: $repo"; $repoIndex++; continue }
        for ($i = 0; $i -lt $quants.Count; $i++) {
            $parts = Find-QuantFiles $files $quants[$i]
            if ($parts) {
                $parts = @($parts)
                $total = 0L
                $known = $true
                foreach ($p in $parts) { if ($p.Size) { $total += $p.Size } else { $known = $false } }
                $candidates += [pscustomobject]@{
                    Repo = $repo; RepoIndex = $repoIndex; Quant = $quants[$i]; Rank = $i
                    Parts = $parts; Size = $(if ($known) { $total } else { $null })
                }
                Write-Info ("found {0} in {1}{2}" -f $quants[$i], $repo, $(if ($known) { " ($(Format-Size $total))" } else { '' }))
                break
            }
        }
        $repoIndex++
    }
    if ($candidates.Count -eq 0) {
        Stop-Install ("None of these Hugging Face repos has a {0} GGUF right now: {1}. Check your internet connection, or set HF_TOKEN if Hugging Face asks you to log in." -f ($quants -join '/'), ($Spec.Repos -join ', '))
    }

    # Gated repos only count once this PC may download them.
    $open = @($candidates | Where-Object { Test-HfAccess $_.Repo $_.Parts[0].Path })
    while ($open.Count -eq 0) {
        $locked = @($candidates | ForEach-Object { $_.Repo })
        if (-not (Request-HfToken $locked)) { Stop-Install 'No Hugging Face token was given.' }
        $open = @($candidates | Where-Object { Test-HfAccess $_.Repo $_.Parts[0].Path })
        if ($open.Count -eq 0) { Write-Note 'That token cannot download these files yet. Check that the terms are accepted on each page, then try again.' }
    }
    $candidates = $open

    $bestRank = ($candidates | Measure-Object Rank -Minimum).Minimum
    $top = @($candidates | Where-Object { $_.Rank -eq $bestRank } | Sort-Object RepoIndex)
    $chosen = $null
    if ($UseMtp) {
        foreach ($c in $top) {
            $probe = Get-PartialProbe $c.Repo $c.Parts[0]
            if ($probe -and $probe.ok -and $probe.has_mtp) {
                Write-Good "$($c.Repo) carries the built-in MTP head."
                $chosen = $c
                break
            }
            elseif ($probe -and $probe.ok -and $probe.metadata_complete) {
                Write-Info "$($c.Repo): no MTP head inside this GGUF."
            }
        }
    }
    if (-not $chosen) { $chosen = $top[0] }
    Write-Good ("Using {0} {1} from {2}" -f $Spec.Short, $chosen.Quant, $chosen.Repo)
    return $chosen
}

function Save-ModelFiles($Candidate) {
    $needed = 0L
    foreach ($p in $Candidate.Parts) {
        $dest = Join-Path $ModelsDir (($p.Path -split '/')[-1])
        if ($p.Size) {
            $have = 0L
            if (Test-Path $dest) { $have = (Get-Item $dest).Length }
            elseif (Test-Path "$dest.part") { $have = (Get-Item "$dest.part").Length }
            # Plain 64-bit arithmetic: [math]::Max(0, ...) picks the Int32 overload in
            # Windows PowerShell 5.1 and fails on files larger than 2 GB.
            $missing = [long]$p.Size - [long]$have
            if ($missing -gt 0) { $needed += $missing }
        }
    }
    if ($needed -gt 0) { Test-FreeSpace $ModelsDir ($needed + 2GB) }

    $local = @()
    foreach ($p in $Candidate.Parts) {
        $leaf = ($p.Path -split '/')[-1]
        $dest = Join-Path $ModelsDir $leaf
        $fresh = -not ((Test-Path $dest) -and $p.Size -and ((Get-Item $dest).Length -eq $p.Size))
        if ($fresh) {
            $sizeText = ''
            if ($p.Size) { $sizeText = ' (' + (Format-Size $p.Size) + ')' }
            Write-Info "Downloading $leaf$sizeText"
        }
        Invoke-Download -Url (Get-HfUrl $Candidate.Repo $p.Path) -Destination $dest -ExpectedSize $p.Size -ExtraArgs @(Get-HfHeaderArgs)
        if ($fresh -and $p.Sha256 -and -not $SkipHashCheck) {
            Write-Info "Verifying SHA-256 of $leaf (about a minute)..."
            $hash = (Get-FileHash -Path $dest -Algorithm SHA256).Hash.ToLowerInvariant()
            if ($hash -ne $p.Sha256.ToLowerInvariant()) {
                Remove-Item $dest -Force
                Stop-Install "Checksum mismatch for $leaf; the corrupt file was deleted. Run INSTALL.bat again to re-download it."
            }
            Write-Good 'Checksum OK'
        }
        $local += $dest
    }
    return $local
}

function Get-MtpHead {
    foreach ($repo in $Spec.MtpHeadRepos) {
        $files = Get-HfRepoFiles $repo
        if (-not $files) { continue }
        $heads = @($files | Where-Object { (($_.Path -split '/')[-1]) -match '(?i)^mtp-.*\.gguf$' })
        if ($heads.Count -eq 0) { continue }
        $pick = $null
        foreach ($pref in 'Q8_0', 'Q6_K', 'BF16', 'F16', 'Q4_0') {
            $pick = $heads | Where-Object { $_.Path -match ('(?i)[-_.]' + $pref + '\.gguf$') } | Select-Object -First 1
            if ($pick) { break }
        }
        if (-not $pick) { $pick = $heads[0] }
        $leaf = ($pick.Path -split '/')[-1]
        $sizeText = ''
        if ($pick.Size) { $sizeText = ' (' + (Format-Size $pick.Size) + ')' }
        Write-Info "Downloading the separate MTP head $leaf from $repo$sizeText"
        $dest = Join-Path $ModelsDir $leaf
        Invoke-Download -Url (Get-HfUrl $repo $pick.Path) -Destination $dest -ExpectedSize $pick.Size -ExtraArgs @(Get-HfHeaderArgs)
        return $leaf
    }
    return $null
}

$VisionPrecisions = @('BF16', 'F16', 'Q8_0', 'F32')   # best first

function Get-PrecisionRank([string]$Name) {
    for ($i = 0; $i -lt $VisionPrecisions.Count; $i++) {
        if ($Name -match ('(?i)[-_.]' + $VisionPrecisions[$i] + '\.gguf$')) { return $i }
    }
    return $VisionPrecisions.Count
}

function Get-VisionProjector([string]$ModelRepo, [long]$ModelEmbd) {
    # Qwen4 reads images through a separate vision projector (mmproj).
    # Abliteration only edits the language weights, so the original Qwen4
    # projector fits as well. A projector made for another model size would stop
    # the model from loading, so its header is checked before anything is downloaded.
    $repos = @(@($ModelRepo) + @($Spec.Repos) + @($Spec.VisionRepos) | Where-Object { $_ } | Select-Object -Unique)
    foreach ($repo in $repos) {
        $files = Get-HfRepoFiles $repo
        if (-not $files) { continue }
        $projs = @($files | Where-Object { (($_.Path -split '/')[-1]) -match '(?i)mmproj.*\.gguf$' } |
            Sort-Object { Get-PrecisionRank (($_.Path -split '/')[-1]) })
        if ($projs.Count -eq 0) { continue }
        $pick = $projs[0]
        $leaf = ($pick.Path -split '/')[-1]
        if (-not (Test-HfAccess $repo $pick.Path)) {
            Write-Info "skipping ${repo}: needs a login and accepted terms"
            continue
        }
        $probe = Get-PartialProbe $repo $pick
        if ($probe -and $probe.ok) {
            if ($probe.architecture -and $probe.architecture -ne 'clip') {
                Write-Info "skipping $leaf in ${repo}: not a vision projector"
                continue
            }
            if ($ModelEmbd -gt 0 -and $probe.projection_dim -and [long]$probe.projection_dim -ne $ModelEmbd) {
                Write-Info "skipping $leaf in ${repo}: made for a different model size"
                continue
            }
        }
        $rank = Get-PrecisionRank $leaf
        $tag = if ($rank -lt $VisionPrecisions.Count) { $VisionPrecisions[$rank] } else { [IO.Path]::GetFileNameWithoutExtension($leaf) }
        # A name of our own (Unsloth calls every projector mmproj-BF16.gguf).
        $destName = "mmproj-$($Spec.VisionTag)-$tag.gguf"
        $dest = Join-Path $ModelsDir $destName
        $fresh = -not ((Test-Path $dest) -and $pick.Size -and ((Get-Item $dest).Length -eq $pick.Size))
        if ($fresh -and $pick.Size) { Test-FreeSpace $ModelsDir ([double]$pick.Size + 1GB) }
        $sizeText = ''
        if ($pick.Size) { $sizeText = ' (' + (Format-Size $pick.Size) + ')' }
        Write-Info "Vision projector: $leaf from $repo$sizeText"
        Invoke-Download -Url (Get-HfUrl $repo $pick.Path) -Destination $dest -ExpectedSize $pick.Size -ExtraArgs @(Get-HfHeaderArgs)
        if ($fresh -and $pick.Sha256 -and -not $SkipHashCheck) {
            $hash = (Get-FileHash -Path $dest -Algorithm SHA256).Hash.ToLowerInvariant()
            if ($hash -ne $pick.Sha256.ToLowerInvariant()) {
                Remove-Item $dest -Force
                Write-Note "Checksum mismatch for $leaf; the file was deleted. Run the installer again to retry."
                return $null
            }
            Write-Good 'Checksum OK'
        }
        return $destName
    }
    return $null
}

# ---------------------------------------------------------------------------
# Reusing the Qwen4 files of a TextGen5090 install
# ---------------------------------------------------------------------------
function Find-TextGenQwen4 { return (Find-TextGenModel 'qwen4' 'Qwen4') }

function Find-TextGenModel([string]$TgProfile, [string]$What) {
    $dirs = @()
    if ($ReuseFrom) { $dirs += $ReuseFrom }
    else {
        $dirs += 'E:\Software\TextGen5090'
        $dirs += (Join-Path (Split-Path $InstallDir -Parent) 'TextGen5090')
        $dirs += (Join-Path $env:SystemDrive 'TextGen5090')
    }
    foreach ($dir in @($dirs | Select-Object -Unique)) {
        $tgState = Join-Path $dir 'setup\state.json'
        if (-not (Test-Path -LiteralPath $tgState)) { continue }
        try { $tg = Get-Content -LiteralPath $tgState -Raw | ConvertFrom-Json } catch { continue }
        $e = @($tg.installed | Where-Object { $_.profile -eq $TgProfile }) | Select-Object -First 1
        if (-not $e) { continue }
        $models = Join-Path $dir 'user_data\models'
        $parts = @($e.model_parts | ForEach-Object { Join-Path $models $_ })
        if ($parts.Count -eq 0 -or @($parts | Where-Object { -not (Test-Path -LiteralPath $_) }).Count -gt 0) { continue }
        $draft = $null
        if ($e.draft_file -and $e.draft_file -ne 'None') {
            $p = Join-Path $models $e.draft_file
            if (Test-Path -LiteralPath $p) { $draft = $p }
        }
        $proj = $null
        if ($e.PSObject.Properties['mmproj_file'] -and $e.mmproj_file -and $e.mmproj_file -ne 'None') {
            $p = Join-Path $dir "user_data\mmproj\$($e.mmproj_file)"
            if (Test-Path -LiteralPath $p) { $proj = $p }
        }
        return [pscustomobject]@{ Dir = $dir; Repo = $e.repo; Quant = $e.quant; Parts = $parts; Draft = $draft; Mmproj = $proj }
    }
    if ($ReuseFrom) { Write-Note "No $What files of TextGen5090 were found in $ReuseFrom." }
    return $null
}

function Copy-ModelFile([string]$Source) {
    # A hard link: the same file under two names, no extra space. Deleting one
    # install keeps the file for the other. Another drive needs a real copy.
    $leaf = Split-Path $Source -Leaf
    $dest = Join-Path $ModelsDir $leaf
    $size = (Get-Item -LiteralPath $Source).Length
    if ((Test-Path -LiteralPath $dest) -and (Get-Item -LiteralPath $dest).Length -eq $size) { return $dest }
    if (Test-Path -LiteralPath $dest) { Remove-Item -LiteralPath $dest -Force }
    try {
        New-Item -ItemType HardLink -Path $dest -Value $Source -ErrorAction Stop | Out-Null
        Write-Good "Linked $leaf (no extra disk space)"
    }
    catch {
        Test-FreeSpace $ModelsDir ([double]$size + 2GB)
        Write-Info "Copying $leaf ($(Format-Size $size)), another drive..."
        Copy-Item -LiteralPath $Source -Destination $dest -Force
        Write-Good "Copied $leaf"
    }
    return $dest
}

# ---------------------------------------------------------------------------
# Extra models
# ---------------------------------------------------------------------------
function ConvertTo-ExtraList([string]$Text) {
    # 'medgemma,gemma', 'all', 'none' -> the catalog keys, in catalog order.
    $words = @($Text.ToLowerInvariant() -split '[,;+\s]+' | Where-Object { $_ })
    $keys = @()
    foreach ($w in $words) {
        if ($w -eq 'none') { continue }
        elseif ($w -eq 'both' -or $w -eq 'all') { $keys += @($ExtraModelCatalog.Keys) }
        elseif ($ExtraModelCatalog.Contains($w)) { $keys += $w }
        else { Stop-Install ("-ExtraModels: '$w' is not one of {0}, all, none." -f (@($ExtraModelCatalog.Keys) -join ', ')) }
    }
    return @($ExtraModelCatalog.Keys | Where-Object { $keys -contains $_ })
}

function Install-QwenExtra([string]$Key) {
    # The other Qwen4 build next to the main one: the main one's llama-server
    # settings ($la) with its own weights. The vision projector and a separate
    # MTP head, if any, are the main model's (both builds are Qwen4-35B-A3B).
    $x = $ExtraModelCatalog[$Key]
    $v = $QwenVariants[$x.Variant]
    Write-Step "Extra model: $($x.Label)"
    if ($QwenChoice -eq $x.Variant) {
        Write-Note "$($v.Short) is already the main Qwen4 (-QwenModel $QwenChoice); it is not added twice."
        return $null
    }
    $parts = @()
    $prev = Get-SavedSetting 'extra_files'
    if ($prev -and $prev.PSObject.Properties[$Key] -and $prev.$Key.PSObject.Properties['parts']) {
        $parts = @($prev.$Key.parts | Where-Object { $_ } | ForEach-Object { Join-Path $ModelsDir $_ })
        if (@($parts | Where-Object { -not (Test-Path -LiteralPath $_) }).Count -gt 0) { $parts = @() }
    }
    if ($parts.Count -gt 0) {
        Write-Good "Keeping the downloaded model ($(Split-Path $parts[0] -Leaf))"
    }
    elseif ($SkipModelDownload) {
        Write-Note "$($x.Name) is not downloaded (-SkipModelDownload); it is left out."
        return $null
    }
    else {
        $quants = if ($ModelQuant) { @($ModelQuant) } else { $Spec.Quants }
        $found = $null
        foreach ($repo in $v.Repos) {
            $files = Get-HfRepoFiles $repo
            if ($files -and $v.SkipPaths) { $files = @($files | Where-Object { $_.Path -notmatch $v.SkipPaths }) }
            if (-not $files) { Write-Info "not available: $repo"; continue }
            foreach ($q in $quants) {
                $p = Find-QuantFiles $files $q
                if ($p) { $found = [pscustomobject]@{ Repo = $repo; Parts = @($p); Quant = $q }; break }
            }
            if ($found) { break }
        }
        if (-not $found) {
            Write-Note "No $($quants -join '/') GGUF of $($v.Short) could be found right now; $($x.Name) is left out."
            return $null
        }
        while (-not (Test-HfAccess $found.Repo $found.Parts[0].Path)) {
            if (-not (Request-HfToken @($found.Repo))) { Write-Note "$($x.Name) is left out."; return $null }
        }
        Write-Info ("Downloading {0} {1} from {2} (about 36 GB)" -f $v.Short, $found.Quant, $found.Repo)
        $parts = @(Save-ModelFiles $found)
    }
    $xprobe = Invoke-Helper (@('probe') + $parts)
    if (-not $xprobe.ok) {
        Write-Note "Could not read $(Split-Path $parts[0] -Leaf): $($xprobe.error). $($x.Name) is left out."
        return $null
    }
    $file = Split-Path $parts[0] -Leaf
    $xa = @('-m', "{root}\models\$file")
    $drop = @('-m', '--model', '-md', '--model-draft')
    if ($mtpMode -ne 'off' -and -not $xprobe.has_mtp -and $draftFile -eq 'None') {
        # No MTP head inside and none separate: this one runs without MTP.
        $drop += @('--spec-type', '--spec-draft-n-max')
    }
    for ($i = 0; $i -lt $la.Count; $i++) {
        if ($drop -contains $la[$i]) { $i++; continue }
        $xa += $la[$i]
    }
    $xmtp = 'off'
    if ($mtpMode -ne 'off') {
        if ($xprobe.has_mtp) { $xmtp = 'built-in' }
        elseif ($draftFile -ne 'None') { $xa += @('-md', "{root}\models\$draftFile"); $xmtp = 'separate head' }
    }
    $hasVision = ($mmprojFile -ne 'None')
    Write-Good ("{0}: Qwen4's settings, MTP {1}, vision {2}" -f $file, $xmtp, $(if ($hasVision) { 'on' } else { 'off' }))
    $ExtraFiles[$Key] = [ordered]@{ file = $file; parts = @($parts | ForEach-Object { Split-Path $_ -Leaf }); mmproj = $null }
    return [ordered]@{ id = $x.Id; name = $x.Name; kind = $Key; vision = $hasVision; llama_args = $xa }
}

function Install-ExtraModel([string]$Key) {
    # Returns the model's entry for config.json, or $null if it could not be set up.
    $x = $ExtraModelCatalog[$Key]
    if ($x.Qwen) { return (Install-QwenExtra $Key) }
    Write-Step "Extra model: $($x.Label)"
    $file = $null
    $proj = $null
    $prev = Get-SavedSetting 'extra_files'
    if ($prev -and $prev.PSObject.Properties[$Key]) {
        $p = $prev.$Key
        if ($p.file -and (Test-Path -LiteralPath (Join-Path $ModelsDir $p.file))) { $file = [string]$p.file }
        if ($p.mmproj -and (Test-Path -LiteralPath (Join-Path $ModelsDir $p.mmproj))) { $proj = [string]$p.mmproj }
    }
    if ($file) { Write-Good "Keeping the downloaded model ($file)" }
    if (-not $file -and $x.TextGenProfile -and $ReuseFrom -ne 'none') {
        $tg = Find-TextGenModel $x.TextGenProfile $x.Name
        if ($tg) {
            Write-Info "Using the files TextGen5090 already has ($($tg.Dir))"
            $file = Split-Path (@($tg.Parts | ForEach-Object { Copy-ModelFile $_ })[0]) -Leaf
            if (-not $proj -and $tg.Mmproj -and $UseVision) { $proj = Split-Path (Copy-ModelFile $tg.Mmproj) -Leaf }
        }
    }
    if ((-not $file -or (-not $proj -and $UseVision)) -and -not $SkipModelDownload) {
        $files = Get-HfRepoFiles $x.Repo
        if (-not $files) {
            Write-Note "https://huggingface.co/$($x.Repo) could not be reached; $($x.Name) is left out this time."
            return $null
        }
        if (-not $file) {
            $parts = $null
            foreach ($q in $ExtraSpec.Quants) {
                $parts = Find-QuantFiles $files $q
                if ($parts) { break }
            }
            if (-not $parts) {
                Write-Note "No $($ExtraSpec.Quants -join '/') GGUF in $($x.Repo) right now; $($x.Name) is left out."
                return $null
            }
            $parts = @($parts)
            while (-not (Test-HfAccess $x.Repo $parts[0].Path)) {
                if (-not (Request-HfToken @($x.Repo))) { Write-Note "$($x.Name) is left out."; return $null }
            }
            $file = Split-Path (@(Save-ModelFiles ([pscustomobject]@{ Repo = $x.Repo; Parts = $parts }))[0]) -Leaf
        }
        if (-not $proj -and $UseVision) {
            $projs = @($files | Where-Object { (($_.Path -split '/')[-1]) -match '(?i)mmproj.*\.gguf$' } |
                Sort-Object { Get-PrecisionRank (($_.Path -split '/')[-1]) })
            if ($projs.Count -gt 0) {
                $proj = Split-Path (@(Save-ModelFiles ([pscustomobject]@{ Repo = $x.Repo; Parts = @($projs[0]) }))[0]) -Leaf
            }
            else { Write-Note "No vision projector in $($x.Repo); $($x.Name) runs text-only." }
        }
    }
    if (-not $file) {
        Write-Note "$($x.Name) is not downloaded (-SkipModelDownload); it is left out."
        return $null
    }
    $xctx = if ($SavedCtx -gt 0) { [Math]::Min($SavedCtx, 262144) } else { $ExtraSpec.CtxSize }
    $xa = @('-m', "{root}\models\$file")
    if ($proj) {
        $xa += @('--mmproj', "{root}\models\$proj", '--image-min-tokens', "$($ExtraSpec.ImageMinTokens)",
                 '--image-max-tokens', "$($ExtraSpec.ImageMaxTokens)")
    }
    $xa += @('-fa', 'on', '-c', "$xctx", '--parallel', '1', '--fit', 'on', '--fit-target', $ExtraSpec.FitTarget,
             '--jinja', '--temp', '1.0', '--top-p', '0.95', '--top-k', '64', '--min-p', '0.0')
    $visionText = if ($proj) { 'on' } else { 'off' }
    Write-Good ("{0}: context {1} tokens, vision {2}" -f $file, $xctx, $visionText)
    if ($x.Terms) { Write-Info "Its use is covered by Google's terms: $($x.Terms)" }
    $ExtraFiles[$Key] = [ordered]@{ file = $file; mmproj = $(if ($proj) { $proj } else { $null }) }
    return [ordered]@{ id = $x.Id; name = $x.Name; kind = $Key; vision = [bool]$proj; llama_args = $xa }
}

# ---------------------------------------------------------------------------
# Network access
# ---------------------------------------------------------------------------
function Get-SavedSetting([string]$Name) {
    if ($state -and $state.PSObject.Properties[$Name]) { return $state.$Name }
    return $null
}

function Set-FirewallRule([int]$LocalPort) {
    # Allows inbound connections to Open WebUI's port only, and only on private
    # and domain networks (never on public Wi-Fi). llama-server stays on 127.0.0.1.
    # By port, not program: the Python that serves Open WebUI is started through
    # the environment's python.exe, so a program rule could miss it.
    $ruleName = 'Qwen4-OpenWebUI-LAN'
    $wanted = "port $LocalPort"
    if ((Get-SavedSetting 'firewall_rule') -eq $wanted) {
        & cmd.exe /c "netsh advfirewall firewall show rule name=$ruleName >nul 2>&1"
        if ($LASTEXITCODE -eq 0) {
            Write-Good "Windows Firewall already lets your devices reach port $LocalPort (private networks)"
            return $wanted
        }
    }
    Write-Info 'Adding a Windows Firewall rule so your other devices can connect.'
    Write-Info 'Windows asks for permission (it is a system setting); click Yes.'
    $netsh = "netsh advfirewall firewall delete rule name=$ruleName >nul 2>&1 & " +
        "netsh advfirewall firewall add rule name=$ruleName dir=in action=allow protocol=TCP " +
        "localport=$LocalPort profile=private,domain " +
        "description=`"Open WebUI for Qwen4 (qwen4-openwebui), sign-in required`""
    try {
        $proc = Start-Process -FilePath 'cmd.exe' -ArgumentList "/c $netsh" -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop
        if ($proc.ExitCode -eq 0) {
            Write-Good "Windows Firewall: port $LocalPort open to private networks"
            return $wanted
        }
        Write-Note "Adding the firewall rule failed (netsh exit code $($proc.ExitCode))."
    }
    catch {
        Write-Note 'The firewall rule was not added (permission was declined).'
    }
    Write-Note 'Other devices may not connect until it is: run INSTALL-or-change-settings.bat again,'
    Write-Note 'or click "Allow" for Private networks if Windows asks when it starts.'
    return $null
}

function Test-NetworkProfile {
    # Windows blocks incoming connections on networks marked Public.
    try { $public = @(Get-NetConnectionProfile -ErrorAction Stop | Where-Object { "$($_.NetworkCategory)" -eq 'Public' }) }
    catch { return }
    foreach ($net in $public) {
        Write-Note "The network '$($net.Name)' is set to Public, so other devices on it cannot connect."
    }
    if ($public.Count -gt 0) {
        Write-Note 'If it is your home network, make it Private: Settings > Network & internet >'
        Write-Note 'Wi-Fi or Ethernet > (your network) > Network profile type > Private.'
    }
}

# ---------------------------------------------------------------------------
# Image generation (optional): ComfyUI with Z-Image Turbo
# ---------------------------------------------------------------------------
# 7-Zip opens the RAR and 7z archives the archive tool reads (Windows' own
# tar.exe cannot open solid RAR files). It is unpacked from the official MSI
# into the install folder (msiexec /a): nothing is installed in Windows.
$SevenZip = @{
    Version = '26.06'; File = '7z2606-x64.msi'; Size = 2003456L
    Sha256  = '6dc822569e777d9a3ecd5ffcbc22b55600af87e6c5d9810a64e8566cf5a4af9f'
    Url     = 'https://github.com/ip7z/7zip/releases/download/26.06/7z2606-x64.msi'
}

function Install-SevenZip([string]$Dir) {
    $installed = @("$env:ProgramFiles\7-Zip\7z.exe", "${env:ProgramFiles(x86)}\7-Zip\7z.exe") |
        Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
    if ($installed) { Write-Good "Archives in chats: uses your 7-Zip ($installed)"; return }
    $exe = Get-ChildItem -Path $Dir -Filter 7z.exe -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($exe) { Write-Good "Archives in chats: 7-Zip in $Dir"; return }
    Write-Step 'Getting 7-Zip, so Qwen4 can open RAR and 7z archives in chats'
    $msi = Join-Path ([System.IO.Path]::GetTempPath()) $SevenZip.File
    try {
        & curl.exe -L --fail --connect-timeout 30 -A $UserAgent -o $msi $SevenZip.Url
        if ($LASTEXITCODE -ne 0) { throw "download failed (curl exit code $LASTEXITCODE)" }
        $hash = (Get-FileHash -Path $msi -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($hash -ne $SevenZip.Sha256) { throw 'the download is not the file this installer was tested with' }
        New-Item -ItemType Directory -Force -Path $Dir | Out-Null
        $proc = Start-Process -FilePath 'msiexec.exe' -Wait -PassThru -WindowStyle Hidden `
            -ArgumentList @('/a', "`"$msi`"", '/qn', "TARGETDIR=`"$Dir`"")
        $exe = Get-ChildItem -Path $Dir -Filter 7z.exe -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
        if (-not $exe) { throw "msiexec exit code $($proc.ExitCode)" }
        Write-Good "7-Zip $($SevenZip.Version): $($exe.FullName)"
    } catch {
        Write-Note "Could not get 7-Zip ($_). Zip and tar archives still work; for RAR and 7z, install 7-Zip from 7-zip.org."
    } finally {
        Remove-Item $msi -Force -ErrorAction SilentlyContinue
    }
}

function Install-ComfyUIApp([string]$ComfyDir) {
    # ComfyUI's code goes to comfyui\app; its models, outputs and settings live
    # beside it (--base-directory), so a new version replaces only the code.
    $appDir = Join-Path $ComfyDir 'app'
    $want = $ImageSpec.ComfyVersion.TrimStart('v')
    $verFile = Join-Path $appDir 'comfyui_version.py'
    if (Test-Path $verFile) {
        $m = Select-String -Path $verFile -Pattern '__version__\s*=\s*"([^"]+)"' | Select-Object -First 1
        if ($m -and $m.Matches[0].Groups[1].Value -eq $want) { Write-Good "ComfyUI $want is installed."; return $appDir }
    }
    Write-Info "Downloading ComfyUI $want..."
    New-Item -ItemType Directory -Force -Path $TempDir | Out-Null
    $zip = Join-Path $TempDir "ComfyUI-$want.zip"
    Remove-Item $zip, "$zip.part" -Force -ErrorAction SilentlyContinue
    Invoke-Download -Url "https://github.com/comfyanonymous/ComfyUI/archive/refs/tags/$($ImageSpec.ComfyVersion).zip" -Destination $zip -ExpectedSize $null
    $staging = Join-Path $TempDir 'comfyui-extract'
    if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $staging | Out-Null
    & tar.exe -xf $zip -C $staging
    if ($LASTEXITCODE -ne 0) { Expand-Archive -Path $zip -DestinationPath $staging -Force }
    $inner = Get-ChildItem -Path $staging -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'main.py') } | Select-Object -First 1
    if (-not $inner) { Stop-Install 'The ComfyUI download does not contain main.py.' }
    if (Test-Path $appDir) { Remove-Item $appDir -Recurse -Force }
    Move-Item $inner.FullName $appDir
    Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item $zip -Force -ErrorAction SilentlyContinue
    Write-Good "ComfyUI $want downloaded."
    return $appDir
}

function Test-ComfyTorch([string]$Py) {
    # "2.x.y+cu130 13.0 True": the version, its CUDA and whether it sees the GPU.
    $ErrorActionPreference = 'Continue'
    $out = & $Py -I -c "import torch; print(torch.__version__, torch.version.cuda or 'cpu', torch.cuda.is_available())" 2>$null
    $code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($code -ne 0) { return $null }
    return "$out".Trim()
}

function Install-ComfyUIEnv([string]$ComfyDir, [string]$AppDir) {
    # Its own Python 3.12 and PyTorch for CUDA; Open WebUI's environment is
    # not touched. uv takes torch from PyTorch's CUDA index (--torch-backend):
    # PyPI only has CPU builds for Windows.
    $venvDir = Join-Path $ComfyDir 'venv'
    $py = Join-Path $venvDir 'Scripts\python.exe'
    # PyTorch's newest Windows builds are for CUDA 13.2; its CUDA 13.0 builds
    # stop at 2.14, which ComfyUI still supports (it needs 2.10 or newer).
    $backend = if ($Cuda -like '12*') { 'cu128' }
    elseif ($script:DriverCuda -and $script:DriverCuda -ge [version]'13.2') { 'cu132' }
    else { 'cu130' }
    $stamp = Join-Path $venvDir 'qwen4-setup.txt'
    $want = "$($ImageSpec.ComfyVersion) $backend"
    if ((Test-Path $py) -and (Test-Path $stamp) -and -not $Update) {
        if (((Get-Content $stamp -Raw).Trim() -eq $want) -and (Test-ComfyTorch $py)) {
            Write-Good 'ComfyUI''s Python environment is ready.'
            return $py
        }
    }
    if ((Invoke-Uv @('python', 'install', $ImageSpec.Python, '--no-bin', '--no-registry')) -ne 0) {
        Stop-Install "Installing Python $($ImageSpec.Python) with uv failed (see the lines above)."
    }
    if (-not (Test-Path $py) -or -not (Test-ComfyTorch $py)) {
        if ((Invoke-Uv @('venv', '--clear', '--python', $ImageSpec.Python, $venvDir)) -ne 0) {
            Stop-Install 'Creating ComfyUI''s Python environment failed (see the lines above).'
        }
    }
    Test-FreeSpace $ComfyDir 10GB
    Write-Info "Installing PyTorch ($backend) and ComfyUI's parts (about 5 GB; a few minutes)..."
    $uvArgs = @('pip', 'install', '--python', $py, '--torch-backend', $backend, '-r', (Join-Path $AppDir 'requirements.txt'))
    # A changed stamp means a new ComfyUI release or a new PyTorch build: upgrade.
    if ($Update -or (Test-Path $stamp)) { $uvArgs += '--upgrade' }
    if ((Invoke-Uv $uvArgs) -ne 0) {
        Stop-Install 'Installing ComfyUI''s Python parts failed (see the lines above). Check your internet connection and run INSTALL-or-change-settings.bat -ImageGen again.'
    }
    Invoke-Uv @('cache', 'clean') | Out-Null
    $torch = Test-ComfyTorch $py
    if (-not $torch) { Stop-Install 'PyTorch was installed for ComfyUI but does not load (see the lines above).' }
    $parts = $torch -split ' '
    if ($parts.Count -ge 2 -and $parts[1] -eq 'cpu') {
        Stop-Install "uv installed a CPU-only PyTorch ($torch) for ComfyUI. Run INSTALL-or-change-settings.bat -ImageGen again."
    }
    if ($parts.Count -ge 3 -and $parts[2] -ne 'True') {
        Write-Note "PyTorch $($parts[0]) does not see the GPU right now (driver busy or too old?). ComfyUI may fail to start."
    }
    else { Write-Good "PyTorch $($parts[0]) (CUDA $($parts[1])) for ComfyUI." }
    Write-Ascii $stamp $want
    return $py
}

function Save-ImageModels([string]$ComfyDir, $PictureModel) {
    $files = @([ordered]@{ Key = 'unet'; Dir = 'diffusion_models'; Repo = $PictureModel.Repo; Path = $PictureModel.Path;
            Size = $PictureModel['Size']; Sha256 = $PictureModel['Sha256'] }) + @($ImageSpec.Files)
    $listings = @{}
    $plan = @()
    $needed = 0L
    foreach ($f in $files) {
        $repo = $f.Repo
        if (-not $listings.ContainsKey($repo)) {
            $listings[$repo] = Get-HfRepoFiles $repo
            if (-not $listings[$repo]) { Write-Note "Could not list $repo on Hugging Face; downloading without its size and checksum checks." }
        }
        $listed = $listings[$repo]
        $info = $null
        if ($listed) {
            $info = $listed | Where-Object { $_.Path -eq $f.Path } | Select-Object -First 1
            if (-not $info) { Stop-Install "$($f.Path) is no longer in $repo on Hugging Face. Look for a newer version of this installer." }
        }
        $dir = Join-Path $ComfyDir "models\$($f.Dir)"
        $leaf = ($f.Path -split '/')[-1]
        $dest = Join-Path $dir $leaf
        # A size and checksum fixed in $ImageModels win over the listing.
        $size = if ($f['Size']) { [long]$f['Size'] } elseif ($info) { $info.Size } else { $null }
        $sha = if ($f['Sha256']) { $f['Sha256'] } elseif ($info) { $info.Sha256 } else { $null }
        if ($f['Sha256'] -and $info -and $info.Sha256 -and $info.Sha256 -ne $f['Sha256']) {
            Stop-Install "$leaf on Hugging Face ($repo) has changed since this installer was made, so it is not downloaded. Use -ImageModel standard, or look for a newer version of this installer."
        }
        if ($size) {
            $have = 0L
            if (Test-Path $dest) { $have = (Get-Item $dest).Length }
            elseif (Test-Path "$dest.part") { $have = (Get-Item "$dest.part").Length }
            $missing = [long]$size - [long]$have
            if ($missing -gt 0) { $needed += $missing }
        }
        $plan += [pscustomobject]@{ Key = $f.Key; Dir = $dir; Leaf = $leaf; Dest = $dest; Repo = $repo; Path = $f.Path; Size = $size; Sha256 = $sha }
    }
    if ($needed -gt 0) { Test-FreeSpace $ComfyDir ($needed + 2GB) }

    $names = [ordered]@{}
    foreach ($item in $plan) {
        New-Item -ItemType Directory -Force -Path $item.Dir | Out-Null
        $fresh = -not ((Test-Path $item.Dest) -and $item.Size -and ((Get-Item $item.Dest).Length -eq $item.Size))
        if ($fresh) {
            $sizeText = ''
            if ($item.Size) { $sizeText = ' (' + (Format-Size $item.Size) + ')' }
            Write-Info "Downloading $($item.Leaf)$sizeText"
        }
        Invoke-Download -Url (Get-HfUrl $item.Repo $item.Path) -Destination $item.Dest -ExpectedSize $item.Size -ExtraArgs @(Get-HfHeaderArgs)
        if ($fresh -and $item.Sha256 -and -not $SkipHashCheck) {
            Write-Info "Verifying SHA-256 of $($item.Leaf)..."
            $hash = (Get-FileHash -Path $item.Dest -Algorithm SHA256).Hash.ToLowerInvariant()
            if ($hash -ne $item.Sha256.ToLowerInvariant()) {
                Remove-Item $item.Dest -Force
                Stop-Install "Checksum mismatch for $($item.Leaf); the corrupt file was deleted. Run the installer again to re-download it."
            }
            Write-Good 'Checksum OK'
        }
        $names[$item.Key] = $item.Leaf
    }
    return $names
}

function Install-ImageGen {
    $pictureModel = $ImageModels[$ImgModel]
    Write-Step "Image generation: ComfyUI with $($pictureModel.Label)"
    $comfyDir = Join-Path $InstallDir 'comfyui'
    New-Item -ItemType Directory -Force -Path $comfyDir | Out-Null
    $appDir = Install-ComfyUIApp $comfyDir
    Install-ComfyUIEnv $comfyDir $appDir | Out-Null
    $names = Save-ImageModels $comfyDir $pictureModel
    # A full-size (bf16) model needs about 15 GB of VRAM; in less, ComfyUI
    # loads it as fp8 (about half), which costs a little detail.
    $weightDtype = if ($pictureModel.Full -and $ImgReserveGB -lt $FullVramGB) { 'fp8_e4m3fn' } else { 'default' }
    Write-Good "$($pictureModel.Label) is ready ($PicSize pictures); START.bat keeps $ImgReserveGB GB of VRAM free for it."
    if ($weightDtype -ne 'default') {
        Write-Info "It runs as fp8 in that room. -ImageVram $FullVramGB runs it at full precision, but Qwen4 gets slower."
    }
    foreach ($other in $ImageModels.Values) {
        $otherFile = Join-Path $comfyDir ('models\diffusion_models\' + ($other.Path -split '/')[-1])
        if ($other.Path -ne $pictureModel.Path -and (Test-Path $otherFile)) {
            Write-Info "$($other.Label) is still in $otherFile ($(Format-Size (Get-Item $otherFile).Length)): keep it to pick it in a chat (the arrow next to Image under +), or delete it to free the space."
        }
    }
    return [ordered]@{
        python     = '{root}\comfyui\venv\Scripts\python.exe'
        main       = '{root}\comfyui\app\main.py'
        base_dir   = '{root}\comfyui'
        port       = $ImgPort
        reserve_mb = $ImgReserveGB * 1024
        unet         = $names['unet']
        weight_dtype = $weightDtype
        clip         = $names['clip']
        vae          = $names['vae']
        label        = $pictureModel.Label
        size         = $PicSize
    }
}

# ---------------------------------------------------------------------------
# Account
# ---------------------------------------------------------------------------
function New-WebUIAccount([string]$Email) {
    Write-Step 'Creating your Open WebUI account'
    Write-Info "You sign in with: $Email"
    $generated = $null
    if ($Yes) {
        $plain = New-RandomPassword
        $generated = $plain
    }
    else {
        Write-Info 'Pick a password. You need it in every browser (phone, laptop...) that opens Open WebUI.'
        while ($true) {
            $plain = Read-Secret '    Password (at least 8 characters, hidden)'
            if ($plain.Length -lt 8) { Write-Note 'Use at least 8 characters.'; continue }
            if ([Text.Encoding]::UTF8.GetByteCount($plain) -gt 72) { Write-Note 'Use at most 72 characters.'; continue }
            if ((Read-Secret '    Type it again') -ne $plain) { Write-Note 'The two did not match. Try again.'; continue }
            break
        }
    }
    $name = if ($env:USERNAME) { $env:USERNAME } else { 'Admin' }
    Write-Info 'Starting Open WebUI once to create the account and the presets (the first start takes 1-3 minutes)...'
    $ErrorActionPreference = 'Continue'
    # UTF-8 into the pipe (a name or password may hold any letter); this
    # function only. The password goes to the helper through the pipe, never to a file.
    $OutputEncoding = New-Object System.Text.UTF8Encoding $false
    $output = "$Email`n$name`n$plain`n" | & $Python -I -X utf8 $Helper first-run --config $ConfigPath 2>&1
    $plain = $null
    $text = ($output | ForEach-Object { "$_" }) -join "`n"
    $jsonLine = ($text -split "`n" | Where-Object { $_.TrimStart().StartsWith('{') } | Select-Object -Last 1)
    $result = if ($jsonLine) { $jsonLine | ConvertFrom-Json } else { $null }
    if (-not $result -or -not $result.ok) {
        $why = if ($result) { $result.error } else { $text }
        Stop-Install "Creating the account failed: $why"
    }
    if ($result.created) { Write-Good ("Account created. Presets: {0}" -f (@($result.presets) -join ', ')) }
    else { Write-Good 'An account exists already.' }
    return $generated
}

# ---------------------------------------------------------------------------
# Launchers
# ---------------------------------------------------------------------------
function Write-Launchers {
    $plain = @"
@echo off
rem Starts Qwen4 (llama.cpp, on the GPU) and Open WebUI. Keep this window open;
rem Ctrl+C or closing it stops both. Extra llama-server flags can be added,
rem e.g.  START.bat -c 65536
setlocal
cd /d "%~dp0"
title Qwen4 + Open WebUI
"%~dp0venv\Scripts\python.exe" -I -X utf8 "%~dp0setup\scripts\qwen4_webui.py" launch --config "%~dp0config.json" -- %*
echo.
echo Qwen4 + Open WebUI has stopped.
pause
"@
    $withoutImages = Join-Path $InstallDir 'START-WITHOUT-IMAGES.bat'
    $oldWithImages = Join-Path $InstallDir 'START-WITH-IMAGES.bat'  # earlier versions; START.bat does it now
    if (Test-Path $oldWithImages) { Remove-Item $oldWithImages -Force }
    if ($UseImages) {
        $start = @"
@echo off
rem Starts Qwen4 (llama.cpp, on the GPU), Open WebUI and ComfyUI (Z-Image Turbo)
rem for image generation. Qwen4 leaves $ImgReserveGB GB of VRAM free for the image
rem model; START-WITHOUT-IMAGES.bat gives Qwen4 the whole GPU. Keep this window
rem open; Ctrl+C or closing it stops all. Extra llama-server flags can be
rem added, e.g.  START.bat -c 65536
setlocal
cd /d "%~dp0"
title Qwen4 + Open WebUI + images
"%~dp0venv\Scripts\python.exe" -I -X utf8 "%~dp0setup\scripts\qwen4_webui.py" launch --config "%~dp0config.json" --images -- %*
echo.
echo Qwen4 + Open WebUI has stopped.
pause
"@
        Write-Ascii (Join-Path $InstallDir 'START.bat') $start
        Write-Ascii $withoutImages ($plain -replace 'rem e\.g\.  START\.bat', 'rem e.g.  START-WITHOUT-IMAGES.bat' -replace '(?m)^rem Starts Qwen4 \(llama\.cpp, on the GPU\) and Open WebUI\.', 'rem Starts Qwen4 and Open WebUI without image generation (Qwen4 gets the whole GPU).')
    }
    else {
        Write-Ascii (Join-Path $InstallDir 'START.bat') $plain
        if (Test-Path $withoutImages) { Remove-Item $withoutImages -Force }
    }

    $reset = @"
@echo off
rem Sets a new password for your Open WebUI account and signs out every browser.
rem Works while Open WebUI runs.
cd /d "%~dp0"
"%~dp0venv\Scripts\python.exe" -I -X utf8 "%~dp0setup\scripts\qwen4_webui.py" reset-password --config "%~dp0config.json"
pause
"@
    Write-Ascii (Join-Path $InstallDir 'RESET-PASSWORD.bat') $reset

    $update = @"
@echo off
rem Updates llama.cpp and Open WebUI. The model, chats, account and settings are kept.
set "HERE=%~dp0"
set "HERE=%HERE:~0,-1%"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%HERE%\setup\scripts\install.ps1" -InstallDir "%HERE%" -Update %*
pause
"@
    Write-Ascii (Join-Path $InstallDir 'UPDATE.bat') $update

    $reinstall = @"
@echo off
rem Runs the installer again: repairs the install, or changes settings, e.g.
rem   INSTALL-or-change-settings.bat -ContextSize 65536
rem   INSTALL-or-change-settings.bat -LocalOnly
set "HERE=%~dp0"
set "HERE=%HERE:~0,-1%"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%HERE%\setup\scripts\install.ps1" -InstallDir "%HERE%" %*
pause
"@
    Write-Ascii (Join-Path $InstallDir 'INSTALL-or-change-settings.bat') $reinstall

    if (-not $NoShortcut) {
        try {
            $shell = New-Object -ComObject WScript.Shell
            $lnk = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Qwen4 Open WebUI.lnk'))
            $lnk.TargetPath = Join-Path $InstallDir 'START.bat'
            $lnk.WorkingDirectory = $InstallDir
            $lnk.Description = 'Qwen4 abliterated with Open WebUI, tuned for RTX 5090'
            $icon = Join-Path $InstallDir 'venv\Lib\site-packages\open_webui\static\favicon.ico'
            if (Test-Path $icon) { $lnk.IconLocation = "$icon,0" }
            $lnk.Save()
            Write-Good 'Desktop shortcut: "Qwen4 Open WebUI"'
            # Earlier versions had a second shortcut for pictures; START.bat starts them now.
            $imgLnkPath = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Qwen4 Open WebUI + Images.lnk'
            if (Test-Path $imgLnkPath) { Remove-Item $imgLnkPath -Force }
        }
        catch {
            Write-Note "Could not create the desktop shortcut: $($_.Exception.Message)"
        }
    }
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
Write-Host ''
Write-Host '  ================================================================' -ForegroundColor Magenta
Write-Host '   Qwen4 abliterated + Open WebUI  |  tuned for RTX 5090 (32 GB)' -ForegroundColor Magenta
Write-Host '  ================================================================' -ForegroundColor Magenta
Write-Host "   Install folder: $InstallDir"

$driveRoot = [System.IO.Path]::GetPathRoot($InstallDir)
if ($driveRoot -and -not (Test-Path -LiteralPath $driveRoot)) {
    Stop-Install "Drive $driveRoot is not available on this PC. Install somewhere else, for example: INSTALL.bat -InstallDir D:\Qwen4-OpenWebUI"
}
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
$InstallDir = (Resolve-Path $InstallDir).Path
$SetupDir = Join-Path $InstallDir 'setup'
$StatePath = Join-Path $SetupDir 'state.json'
$ConfigPath = Join-Path $InstallDir 'config.json'
$ModelsDir = Join-Path $InstallDir 'models'
$TempDir = Join-Path $InstallDir 'downloads'

$state = $null
if (Test-Path $StatePath) {
    try { $state = Get-Content $StatePath -Raw | ConvertFrom-Json } catch { $state = $null }
}
if ($Update -and -not $state) { Stop-Install "Nothing to update in $InstallDir yet. Run INSTALL.bat first." }

# Settings: a value given now wins, then the one saved by the last run, then the default.
if (-not $PSBoundParameters.ContainsKey('Cuda') -and (Get-SavedSetting 'cuda')) { $Cuda = [string](Get-SavedSetting 'cuda') }
$WebPort = if ($Port -gt 0) { $Port } elseif (Get-SavedSetting 'port') { [int](Get-SavedSetting 'port') } else { 8080 }
$ServerPort = if ($LlamaPort -gt 0) { $LlamaPort } elseif (Get-SavedSetting 'llama_port') { [int](Get-SavedSetting 'llama_port') } else { 8081 }
if ($WebPort -eq $ServerPort) { Stop-Install "Open WebUI and llama-server cannot share port $WebPort. Pick others with -Port and -LlamaPort." }
$IsLocalOnly = if ($LocalOnly) { $true } elseif ($Lan) { $false } else { [bool](Get-SavedSetting 'local_only') }
$DoOpenBrowser = if ($OpenBrowser) { $true } elseif ($NoOpenBrowser) { $false } else { [bool](Get-SavedSetting 'open_browser') }
$UseVision = if ($NoVision) { $false } elseif ($Vision) { $true } elseif ($null -ne (Get-SavedSetting 'vision')) { [bool](Get-SavedSetting 'vision') } else { $true }
$UseMtp = if ($NoMtp) { $false } elseif ($Mtp) { $true } elseif ($null -ne (Get-SavedSetting 'mtp')) { [bool](Get-SavedSetting 'mtp') } else { $true }
# Overrides are saved only when given, so later improvements to the defaults still arrive.
$SavedCtx = if ($ContextSize -gt 0) { $ContextSize } elseif (Get-SavedSetting 'context_size') { [int](Get-SavedSetting 'context_size') } else { 0 }
$SavedCache = if ($CacheType) { $CacheType } elseif (Get-SavedSetting 'cache_type') { [string](Get-SavedSetting 'cache_type') } else { '' }
$SavedDepth = if ($DraftMax -gt 0) { $DraftMax } elseif (Get-SavedSetting 'draft_max') { [int](Get-SavedSetting 'draft_max') } else { 0 }
$SavedBudget = if ($ThinkingBudget -ge 0) { $ThinkingBudget } elseif ($null -ne (Get-SavedSetting 'thinking_budget')) { [int](Get-SavedSetting 'thinking_budget') } else { -1 }
$ModelQuant = if ($Quant) { $Quant } elseif (Get-SavedSetting 'quant') { [string](Get-SavedSetting 'quant') } else { '' }
# The main Qwen4: huihui-ai's unless chosen otherwise.
$savedQwen = [string](Get-SavedSetting 'qwen_model')
$QwenChoice = if ($QwenModel) { $QwenModel } elseif ($QwenVariants.Contains($savedQwen)) { $savedQwen } else { 'huihui' }
foreach ($k in 'Short', 'Repos', 'SkipPaths') { $Spec[$k] = $QwenVariants[$QwenChoice][$k] }
$WebUIChoice = if ($OpenWebUIVersion) { $OpenWebUIVersion.Trim().TrimStart('v') } elseif (Get-SavedSetting 'open_webui_choice') { [string](Get-SavedSetting 'open_webui_choice') } else { '' }
if ($WebUIChoice -eq 'default' -or $WebUIChoice -eq "$OpenWebUILine") { $WebUIChoice = '' }
$SavedImages = Get-SavedSetting 'image_gen'
if ($ImageModel -and $NoImageGen) { Stop-Install '-ImageModel and -NoImageGen do not go together.' }
$UseImages = if ($ImageGen -or $ImageModel) { $true } elseif ($NoImageGen) { $false } elseif ($null -ne $SavedImages) { [bool]$SavedImages } else { $null }
$ImgModel = if ($ImageModel) { $ImageModel } elseif ($ImageModels.Contains([string](Get-SavedSetting 'image_model'))) { [string](Get-SavedSetting 'image_model') } else { 'standard' }
$ImgReserveGB = if ($ImageVram -gt 0) { $ImageVram } elseif (Get-SavedSetting 'image_vram') { [int](Get-SavedSetting 'image_vram') } else { $ImageSpec.ReserveGB }
$PicSize = if ($PictureSize) { $PictureSize } elseif ([string](Get-SavedSetting 'picture_size') -match '^\d{3,4}x\d{3,4}$') { [string](Get-SavedSetting 'picture_size') } else { $ImageSpec.Size }
$ImgPort = if ($ComfyPort -gt 0) { $ComfyPort } elseif (Get-SavedSetting 'comfy_port') { [int](Get-SavedSetting 'comfy_port') } else { $ImageSpec.Port }
if ($null -eq $UseImages) {
    # Not chosen yet: ask once (no questions with -Yes, and none on -Update).
    $UseImages = $false
    if (-not $Yes -and -not $Update) {
        Write-Host ''
        Write-Host '   Image generation (optional): ComfyUI with Z-Image Turbo, used from Open WebUI.'
        Write-Host '   About 20 GB on disk. START.bat then runs it beside Qwen4, which writes a little'
        Write-Host '   slower while it leaves room on the GPU (START-WITHOUT-IMAGES.bat: full speed).'
        $answer = Read-Choice '  Add image generation? (y/n)' @('y', 'n', 'yes', 'no') 'n'
        $UseImages = ($answer -like 'y*')
    }
}
$UseLanFetch = if ($NoLanFetch) { $false } elseif ($LanFetch) { $true } elseif ($null -ne (Get-SavedSetting 'lan_fetch')) { [bool](Get-SavedSetting 'lan_fetch') } else { $true }
$UseSearxng = if ($SearxngUrl -eq 'none') { '' } elseif ($SearxngUrl) { $SearxngUrl.Trim() } else { [string](Get-SavedSetting 'searxng_url') }
$SavedExtras = Get-SavedSetting 'extra_models'
if ($ExtraModels) {
    $ExtraKeys = @(ConvertTo-ExtraList $ExtraModels)
    # '+name': added to the models chosen before, which stay.
    if ($ExtraModels.Trim().StartsWith('+') -and $SavedExtras) {
        $ExtraKeys = @(ConvertTo-ExtraList (([string]$SavedExtras) + ',' + ($ExtraKeys -join ',')))
    }
}
elseif ($null -ne $SavedExtras) { $ExtraKeys = @(ConvertTo-ExtraList ([string]$SavedExtras)) }
else {
    # Not chosen yet: ask once (no questions with -Yes, and none on -Update).
    $ExtraKeys = @()
    if (-not $Yes -and -not $Update) {
        Write-Host ''
        Write-Host '   Extra models (optional), to switch to in Open WebUI''s model list. One runs at a time;'
        Write-Host '   picking one loads it in place of Qwen4 in about half a minute.'
        Write-Host '     1) Qwen4 Heretic v3: a second uncensored Qwen4, measured closest to the original (36 GB)'
        Write-Host '     2) MedGemma 2 26B-A4B: Google''s medical model (questions, reports, X-rays...) (24 GB)'
        Write-Host '     3) MedGemma 2 abliterated: the same medical model without refusals (24 GB)'
        Write-Host '     4) Gemma 4 26B-A4B abliterated: Google''s Gemma 4 without refusals (24 GB)'
        Write-Host '     5) all four'
        Write-Host '     6) none'
        $combos = @('5', '6')
        for ($m = 1; $m -lt 16; $m++) { $combos += ((@(1..4 | Where-Object { $m -band (1 -shl ($_ - 1)) })) -join ',') }
        $answer = Read-Choice '  Add which? (1-6, or several such as 1,4)' $combos '6'
        $pick = @{ '1' = 'qwen4-heretic'; '2' = 'medgemma'; '3' = 'medgemma-abliterated'; '4' = 'gemma'; '5' = 'all'; '6' = 'none' }
        $ExtraKeys = @(ConvertTo-ExtraList ((@($answer -split ',') | ForEach-Object { $pick[$_.Trim()] }) -join ','))
    }
}
$ExtraFiles = [ordered]@{}
$prevExtraFiles = Get-SavedSetting 'extra_files'
if ($prevExtraFiles) {
    foreach ($k in $prevExtraFiles.PSObject.Properties.Name) { $ExtraFiles[$k] = $prevExtraFiles.$k }
}
if ($UseImages -and ($ImgPort -eq $WebPort -or $ImgPort -eq $ServerPort)) {
    Stop-Install "ComfyUI cannot use port $ImgPort, which Open WebUI or llama-server uses. Pick another with -ComfyPort."
}

# Updating files in use fails half-way: make sure it is not running.
$checkPorts = @($WebPort, $ServerPort)
if ($UseImages) { $checkPorts += $ImgPort }
foreach ($p in $checkPorts) {
    if (Test-PortInUse $p) {
        Stop-Install "Port $p is in use. If Qwen4 + Open WebUI is running, close its window (START.bat) first. Otherwise another program uses it: pick other ports with -Port, -LlamaPort and -ComfyPort."
    }
}

$gpu = Test-Prerequisites

# Keep a copy of this setup next to the install so UPDATE.bat works even if
# the downloaded folder is deleted.
if ((Resolve-Path $SetupSource).Path -ne $SetupDir) {
    New-Item -ItemType Directory -Force -Path $SetupDir | Out-Null
    & robocopy.exe $SetupSource $SetupDir /E /NFL /NDL /NJH /NJS /NP /XF state.json /XD __pycache__ | Out-Null
    if ($LASTEXITCODE -ge 8) { Stop-Install "Copying the setup files failed (robocopy exit code $LASTEXITCODE)." }
}
$Helper = Join-Path $SetupDir 'scripts\qwen4_webui.py'
New-Item -ItemType Directory -Force -Path $ModelsDir, $TempDir | Out-Null

# --- Python, Open WebUI and llama.cpp ---------------------------------------
$Python = Install-PythonEnv
$WebUIVersion = Install-OpenWebUI $Python $WebUIChoice
$LlamaCppTag = Install-LlamaCpp
Install-SevenZip (Join-Path $InstallDir '7-zip')

# --- The model --------------------------------------------------------------
$prevModel = Get-SavedSetting 'model'
$prevVariant = if ($prevModel -and ($QwenVariants.heretic.Repos -contains [string]$prevModel.repo)) { 'heretic' } else { 'huihui' }
$model = $null
if ($prevModel -and $prevVariant -eq $QwenChoice -and (-not $ModelQuant -or $ModelQuant -eq $prevModel.quant)) {
    $parts = @($prevModel.parts | ForEach-Object { Join-Path $ModelsDir $_ })
    if ($parts.Count -gt 0 -and @($parts | Where-Object { -not (Test-Path -LiteralPath $_) }).Count -eq 0) {
        $model = [pscustomobject]@{ File = $prevModel.file; Parts = $parts; Repo = $prevModel.repo; Quant = $prevModel.quant }
        Write-Step "Keeping the downloaded model ($($prevModel.file))"
    }
}
$fromTextGen = $null
if (-not $model -and $ReuseFrom -ne 'none') {
    $fromTextGen = Find-TextGenQwen4
    if ($fromTextGen -and -not ($Spec.Repos -contains [string]$fromTextGen.Repo)) {
        Write-Note "TextGen5090 has another build of Qwen4 ($($fromTextGen.Repo)); downloading $($Spec.Short) instead."
        $fromTextGen = $null
    }
    if ($fromTextGen -and $ModelQuant -and $ModelQuant -ne $fromTextGen.Quant) {
        Write-Note "TextGen5090 has Qwen4 $($fromTextGen.Quant), not $ModelQuant; downloading instead."
        $fromTextGen = $null
    }
    if ($fromTextGen) {
        Write-Step "Using the Qwen4 files TextGen5090 already has ($($fromTextGen.Dir))"
        $local = @($fromTextGen.Parts | ForEach-Object { Copy-ModelFile $_ })
        $model = [pscustomobject]@{ File = (Split-Path $local[0] -Leaf); Parts = $local; Repo = $fromTextGen.Repo; Quant = $fromTextGen.Quant }
    }
}
if (-not $model) {
    if ($SkipModelDownload) { Stop-Install "-SkipModelDownload was given but no downloaded model was found in $ModelsDir." }
    $candidate = Resolve-Model
    Write-Step "Downloading $($Spec.Short) $($candidate.Quant) (about 37 GB)"
    $local = @(Save-ModelFiles $candidate)
    $model = [pscustomobject]@{ File = (Split-Path $local[0] -Leaf); Parts = $local; Repo = $candidate.Repo; Quant = $candidate.Quant }
}

# Read the real file to decide how MTP runs.
$probe = Invoke-Helper (@('probe') + $model.Parts)
if (-not $probe.ok) { Stop-Install "Could not read $($model.File): $($probe.error)" }
$mtpMode = 'off'
$draftFile = 'None'
if ($UseMtp) {
    if ($probe.has_mtp) {
        $mtpMode = 'built-in'
    }
    else {
        $prevDraft = if ($prevModel -and $prevModel.PSObject.Properties['draft_file']) { [string]$prevModel.draft_file } else { '' }
        if ($prevDraft -and $prevDraft -ne 'None' -and (Test-Path -LiteralPath (Join-Path $ModelsDir $prevDraft))) {
            $draftFile = $prevDraft
        }
        elseif ($fromTextGen -and $fromTextGen.Draft) {
            $draftFile = Split-Path (Copy-ModelFile $fromTextGen.Draft) -Leaf
        }
        elseif (-not $SkipModelDownload) {
            Write-Note 'This GGUF has no MTP head; fetching the separate head file so MTP still works.'
            $head = Get-MtpHead
            if ($head) { $draftFile = $head }
        }
        if ($draftFile -ne 'None') { $mtpMode = 'separate head' }
        else { Write-Note 'No MTP head was found; running without MTP (about half the speed).' }
    }
}

# Vision: keep the projector from an earlier run, or TextGen's, or download one.
$mmprojFile = 'None'
if ($UseVision) {
    $prevProj = if ($prevModel -and $prevModel.PSObject.Properties['mmproj_file']) { [string]$prevModel.mmproj_file } else { '' }
    if ($prevProj -and $prevProj -ne 'None' -and (Test-Path -LiteralPath (Join-Path $ModelsDir $prevProj))) {
        $mmprojFile = $prevProj
    }
    elseif ($fromTextGen -and $fromTextGen.Mmproj) {
        $mmprojFile = Split-Path (Copy-ModelFile $fromTextGen.Mmproj) -Leaf
    }
    elseif (-not $SkipModelDownload) {
        Write-Step 'Finding the vision projector'
        $embd = 0L
        if ($probe.embedding_length) { $embd = [long]$probe.embedding_length }
        $found = @(Get-VisionProjector $model.Repo $embd) | Select-Object -Last 1
        if ($found) { $mmprojFile = $found }
        else { Write-Note 'No vision projector was found; Qwen4 runs text-only.' }
    }
}
$visionText = if ($mmprojFile -ne 'None') { 'on' } else { 'off' }
Write-Good ("{0}: native context {1} tokens, MTP {2}, vision {3}" -f $model.File, $probe.context_length, $mtpMode, $visionText)

# --- llama-server settings --------------------------------------------------
$ctx = if ($SavedCtx -gt 0) { $SavedCtx } else { $Spec.CtxSize }
if ($probe.context_length -and [long]$probe.context_length -gt 0 -and $ctx -gt [long]$probe.context_length) { $ctx = [int]$probe.context_length }
$cache = if ($SavedCache) { $SavedCache } else { $Spec.CacheType }
if ($cache -eq 'fp16') { $cache = 'f16' }
$depth = if ($SavedDepth -gt 0) { $SavedDepth } else { $Spec.DraftMax }
$budget = if ($SavedBudget -ge 0) { $SavedBudget } else { $Spec.ReasoningBudget }

# Paths start with {root}, the install folder, so a moved install still works.
$la = @('-m', "{root}\models\$($model.File)")
if ($mmprojFile -ne 'None') {
    $la += @('--mmproj', "{root}\models\$mmprojFile", '--image-min-tokens', "$($Spec.ImageMinTokens)",
             '--image-max-tokens', "$($Spec.ImageMaxTokens)")
}
$la += @('-fa', 'on', '-c', "$ctx", '--parallel', '1')
if ($cache -ne 'f16') { $la += @('-ctk', $cache, '-ctv', $cache) }
$la += @('--fit', 'on', '--fit-target', $Spec.FitTarget)
if ($mtpMode -ne 'off') {
    $la += @('--spec-type', 'draft-mtp', '--spec-draft-n-max', "$depth")
    if ($draftFile -ne 'None') { $la += @('-md', "{root}\models\$draftFile") }
}
$la += @('--logit-bias', $Spec.LogitBias)
if ($budget -gt 0) { $la += @('--reasoning-budget', "$budget", '--reasoning-budget-message', $Spec.ReasoningMessage) }
$la += @('--jinja',
    '--temp', (Format-Num $Sampling.temperature), '--top-p', (Format-Num $Sampling.top_p),
    '--top-k', (Format-Num $Sampling.top_k), '--min-p', (Format-Num $Sampling.min_p),
    '--presence-penalty', (Format-Num $Sampling.presence_penalty))

# --- Extra models (optional) -----------------------------------------------
$extraCfg = @()
foreach ($k in $ExtraKeys) {
    $entry = Install-ExtraModel $k
    if ($entry) { $extraCfg += $entry }
}
$removedExtras = @($ExtraFiles.Keys | Where-Object { $ExtraKeys -notcontains $_ })
foreach ($k in $removedExtras) {
    $f = $ExtraFiles[$k]
    if ($f -and $f.file -and (Test-Path -LiteralPath (Join-Path $ModelsDir $f.file))) {
        Write-Note "$($ExtraModelCatalog[$k].Name) is out of the model list; its files stay in $ModelsDir ($($f.file)). Delete them to free the space, or use -ExtraModels to add it back."
    }
}
# A main Qwen4 used before stays on disk (unless an extra model uses it), so
# going back needs no download.
if ($prevModel -and $prevModel.parts) {
    $inUse = @($model.Parts | ForEach-Object { Split-Path $_ -Leaf })
    foreach ($k in $ExtraKeys) {
        $f = $ExtraFiles[$k]
        if ($f -and $f.file) { $inUse += [string]$f.file }
        if ($f -and $f.parts) { $inUse += @($f.parts | ForEach-Object { [string]$_ }) }
    }
    $oldParts = @($prevModel.parts | Where-Object { $_ -and ($inUse -notcontains [string]$_) } |
        ForEach-Object { Join-Path $ModelsDir $_ } | Where-Object { Test-Path -LiteralPath $_ })
    if ($oldParts.Count -gt 0) {
        $oldSize = 0L
        foreach ($f in $oldParts) { $oldSize += (Get-Item -LiteralPath $f).Length }
        Write-Note ("The Qwen4 used before is still in {0} ({1}); delete these files to free the space:" -f $ModelsDir, (Format-Size $oldSize))
        foreach ($f in $oldParts) { Write-Info "  $(Split-Path $f -Leaf)" }
    }
}

# --- Image generation (optional) ------------------------------------------
$imagesCfg = $null
if ($UseImages) {
    $imagesCfg = Install-ImageGen
}
elseif ($NoImageGen -and (Test-Path (Join-Path $InstallDir 'comfyui'))) {
    Write-Note "Image generation is off. Its files stay in $InstallDir\comfyui (20 GB or more): delete that folder to free the space, or use -ImageGen to switch it back on."
}

$Email = if ($AdminEmail) { $AdminEmail.Trim().ToLowerInvariant() } elseif (Get-SavedSetting 'admin_email') { [string](Get-SavedSetting 'admin_email') } else { 'admin@localhost' }
if ($Email -notmatch '^[^@\s]+@[^@\s]+$') { Stop-Install "'$Email' is not an e-mail address. Use something like admin@localhost." }

$config = [ordered]@{
    llama_server = '{root}\llama.cpp\llama-server.exe'
    llama_args   = $la
    alias        = $Spec.Alias
    llama_port   = $ServerPort
    webui_port   = $WebPort
    listen_host  = $(if ($IsLocalOnly) { '127.0.0.1' } else { '0.0.0.0' })
    data_dir     = '{root}\data'
    vision       = ($mmprojFile -ne 'None')
    admin_email  = $Email
    webui_name   = 'Qwen4'
    open_browser = $DoOpenBrowser
    lan_fetch    = $UseLanFetch
}
if ($UseSearxng) { $config['searxng_url'] = $UseSearxng }
if ($extraCfg.Count -gt 0) { $config['extra_models'] = @($extraCfg) }
if ($imagesCfg) { $config['images'] = $imagesCfg }
Write-Utf8NoBom $ConfigPath ($config | ConvertTo-Json -Depth 6)
Write-Good "Settings written to $ConfigPath"

# --- Account ----------------------------------------------------------------
$GeneratedPassword = $null
$ErrorActionPreference = 'Continue'
& $Python -I -X utf8 $Helper has-account --config $ConfigPath
$hasAccount = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = 'Stop'
if ($hasAccount) {
    Write-Step 'Open WebUI account'
    Write-Good 'Your account and chats are kept (RESET-PASSWORD.bat sets a new password).'
    if ($AdminEmail) { Write-Note '-AdminEmail only applies to a new account; change the e-mail in Open WebUI (Admin Panel > Users).' }
}
else {
    $GeneratedPassword = New-WebUIAccount $Email
}

# --- Launchers, network, state ----------------------------------------------
Write-Step 'Creating launchers'
Write-Launchers
Write-Good 'START.bat, RESET-PASSWORD.bat, UPDATE.bat, INSTALL-or-change-settings.bat'
if ($UseImages) { Write-Good "START.bat starts ComfyUI with $($ImageModels[$ImgModel].Label) too; START-WITHOUT-IMAGES.bat skips it" }

Write-Step 'Network access'
$firewallRule = Get-SavedSetting 'firewall_rule'
if ($IsLocalOnly) {
    Write-Good "Local only: http://127.0.0.1:$WebPort works on this PC; other devices cannot connect."
}
else {
    if ($NoFirewallRule) { Write-Note 'Skipping the firewall rule (-NoFirewallRule).' }
    else { $firewallRule = Set-FirewallRule $WebPort }
    Test-NetworkProfile
}

$partNames = @()
foreach ($partPath in @($model.Parts)) { $partNames += (Split-Path $partPath -Leaf) }
$stateOut = [ordered]@{
    script_version    = $ScriptVersion
    cuda              = $Cuda
    port              = $WebPort
    llama_port        = $ServerPort
    local_only        = $IsLocalOnly
    open_browser      = $DoOpenBrowser
    vision            = $UseVision
    mtp               = $UseMtp
    context_size      = $SavedCtx
    cache_type        = $SavedCache
    draft_max         = $SavedDepth
    thinking_budget   = $(if ($SavedBudget -ge 0) { $SavedBudget } else { $null })
    quant             = $(if ($Quant) { $Quant } else { [string](Get-SavedSetting 'quant') })
    qwen_model        = $QwenChoice
    open_webui_choice = $WebUIChoice
    open_webui        = $WebUIVersion
    llama_cpp         = $LlamaCppTag
    admin_email       = $Email
    firewall_rule     = $firewallRule
    image_gen         = [bool]$UseImages
    image_model       = $ImgModel
    image_vram        = $(if ($ImageVram -gt 0) { $ImageVram } else { Get-SavedSetting 'image_vram' })
    picture_size      = $(if ($PictureSize) { $PictureSize } else { Get-SavedSetting 'picture_size' })
    comfy_port        = $(if ($ComfyPort -gt 0) { $ComfyPort } else { Get-SavedSetting 'comfy_port' })
    extra_models      = ($ExtraKeys -join ',')
    extra_files       = $ExtraFiles
    lan_fetch         = $UseLanFetch
    searxng_url       = $UseSearxng
    model             = [ordered]@{
        file           = $model.File
        parts          = $partNames
        repo           = $model.Repo
        quant          = $model.Quant
        mtp_mode       = $mtpMode
        draft_file     = $draftFile
        context_length = $probe.context_length
        mmproj_file    = $mmprojFile
    }
}
Write-Utf8NoBom $StatePath ($stateOut | ConvertTo-Json -Depth 10)
if ((Test-Path $TempDir) -and -not (Get-ChildItem $TempDir -Force | Select-Object -First 1)) { Remove-Item $TempDir -Force }

# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------
$mtpText = if ($mtpMode -ne 'off') { "MTP $mtpMode (depth $depth)" } else { 'MTP off' }
$budgetText = if ($budget -gt 0) { "thinking capped at $budget tokens" } else { 'thinking not capped' }
Write-Host ''
Write-Host '  ================================================================' -ForegroundColor Green
Write-Host '   Done.' -ForegroundColor Green
Write-Host '  ================================================================' -ForegroundColor Green
Write-Host "   Model:    $($model.File)  ($($Spec.Short))"
Write-Host ("             llama.cpp {0}, context {1:N0} tokens, KV cache {2}, {3}, expected {4}" -f $LlamaCppTag, $ctx, $cache, $mtpText, $Spec.Speed)
Write-Host ("             vision {0}, {1}" -f $visionText, $budgetText)
if ($extraCfg.Count -gt 0) {
    Write-Host ("   Extra:    {0}, in Open WebUI's model list (one runs at a time)" -f (($extraCfg | ForEach-Object { $_.name }) -join ', '))
}
Write-Host "   Open WebUI $WebUIVersion"
Write-Host ''
Write-Host "   Start:    $InstallDir\START.bat  (or the desktop shortcut). Keep its window open."
if ($UseImages) {
    Write-Host "             It starts image generation too ($($ImageModels[$ImgModel].Label), $PicSize; Qwen4 leaves $ImgReserveGB GB"
    Write-Host '             of VRAM free): ask for a picture in any chat, e.g. "make a picture of a flower".'
    Write-Host '             START-WITHOUT-IMAGES.bat gives Qwen4 the whole GPU.'
}
Write-Host "   Then open http://127.0.0.1:$WebPort in a browser (nothing opens by itself)."
if (-not $IsLocalOnly) { Write-Host '             Other devices: the "On your network" address that START.bat shows.' }
Write-Host "   Sign in:  $Email"
if ($GeneratedPassword) { Write-Host "             Password: $GeneratedPassword   (RESET-PASSWORD.bat changes it)" -ForegroundColor Yellow }
else { Write-Host '             with the password you chose (RESET-PASSWORD.bat if forgotten).' }
Write-Host "   API:      http://127.0.0.1:$ServerPort/v1 on this PC, no key (model: $($Spec.Alias))."
if ($extraCfg.Count -gt 0) { Write-Host ("             Apps must name the model; the others: {0}." -f (($extraCfg | ForEach-Object { $_.id }) -join ', ')) }
Write-Host '             Other devices: Open WebUI''s API with a key from Settings > Profile.'
Write-Host "   Update:   $InstallDir\UPDATE.bat"
Write-Host ''
Write-Host '   For full speed, set NVIDIA Control Panel > Manage 3D settings >' -ForegroundColor Yellow
Write-Host '   "CUDA - Sysmem Fallback Policy" to "Prefer No Sysmem Fallback" (see README).' -ForegroundColor Yellow
Write-Host ''

if (-not $Yes) {
    $go = Read-Choice '  Start it now? (y/n)' @('y', 'n', 'yes', 'no') 'y'
    $startBat = 'START.bat'
    if ($go -like 'y*') { Start-Process -FilePath (Join-Path $InstallDir $startBat) -WorkingDirectory $InstallDir }
}

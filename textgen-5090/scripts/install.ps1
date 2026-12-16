<#
.SYNOPSIS
    One-click TextGen + abliterated Qwen (and optionally Google's MedGemma 2) build,
    plus an abliterated Qwen4 launcher on llama.cpp's own server, tuned for an
    RTX 5090 (32 GB) on Windows 11.

.DESCRIPTION
    1. Checks the GPU, driver and disk.
    2. Downloads the newest TextGen portable build for CUDA 13.1 (native Blackwell kernels).
    3. Downloads the abliterated Qwen GGUF that fits the 5090 best, straight from Hugging Face
       (or MedGemma 2, Google's medical model, if you pick it).
    4. Detects Qwen's built-in MTP head and switches on draft-mtp speculative decoding
       (about 2x faster on a 5090); pairs a separate MTP head file if the GGUF lacks one.
    5. Downloads the vision projector (mmproj) so the model can read images.
    6. Writes the loader settings, sampler presets and UI defaults, and creates launchers.
    7. Puts the web UI on your local network behind a password (lan_gate.py), with a
       "Remember me" option, and adds a Windows Firewall rule for private networks.
       The OpenAI-compatible API is served on the same port under /v1, without the
       password unless -NoOpenApi is given.
    8. Qwen4 (optional): TextGen's bundled llama.cpp is too old for Qwen4, so the
       official llama.cpp Windows CUDA build is downloaded next to it and
       START-qwen4.bat runs llama-server behind the same password gate. The same
       build replaces TextGen's own, so Qwen4 also loads from TextGen's Model tab
       (-TextGenLlamaCpp own keeps or restores TextGen's own build).

    Models and settings live in <InstallDir>\user_data, shared by every TextGen version,
    so updating TextGen never touches them.

.EXAMPLE
    .\install.ps1                       # interactive menu
    .\install.ps1 -Model best -Yes      # no questions
    .\install.ps1 -Model medgemma       # add MedGemma 2 next to what is installed
    .\install.ps1 -Model qwen4          # add Qwen4 (llama.cpp launcher) next to what is installed
    .\install.ps1 -NoOpenApi            # the API needs the password too
    .\install.ps1 -Update               # newest TextGen, keep models and settings
    .\install.ps1 -LocalOnly            # this PC only, no network access
#>
[CmdletBinding()]
param(
    [string]$InstallDir = 'E:\Software\TextGen5090',

    # best / fast: abliterated Qwen. medgemma: Google's MedGemma 2 (medical).
    # qwen4: abliterated Qwen4-35B-A3B on llama.cpp's own server (START-qwen4.bat).
    # both = best + fast. all = every model. Installed models are kept.
    [ValidateSet('ask', 'best', 'fast', 'both', 'medgemma', 'qwen4', 'all')]
    [string]$Model = 'ask',

    # A TextGen release tag such as v4.9, or 'latest'.
    [string]$TextGenVersion = 'latest',

    # 13.1 is native for Blackwell. 12.4 only for drivers that cannot run CUDA 13.
    [ValidateSet('13.1', '12.4')]
    [string]$Cuda = '13.1',

    # llama.cpp release for the Qwen4 launcher: 'latest' or a tag such as b13171.
    [string]$LlamaCppVersion = 'latest',

    # Which llama.cpp TextGen runs when Qwen4 is installed: 'new' (default) gives it
    # the same newer build as START-qwen4.bat, so TextGen loads Qwen4 too. 'own'
    # keeps (or puts back) TextGen's bundled build; TextGen then can't load Qwen4.
    # Remembered for later runs.
    [ValidateSet('', 'new', 'own')]
    [string]$TextGenLlamaCpp = '',

    # Override the profile's context length (tokens).
    [int]$ContextSize = 0,

    # Override the profile's KV cache type.
    [ValidateSet('', 'fp16', 'q8_0', 'q4_0')]
    [string]$CacheType = '',

    # Override the quant to download, for example Q8_0 or Q5_K_M.
    [string]$Quant = '',

    # MTP draft depth override (1-8).
    [int]$DraftMax = 0,

    # Turn MTP speculative decoding off.
    [switch]$NoMtp,

    # Leave out the vision projector (text only, saves about 1 GB of VRAM).
    # -Vision turns it back on. Remembered for later runs.
    [switch]$NoVision,
    [switch]$Vision,

    # Port of the web UI, on this PC and on your network (default 7860).
    # TextGen itself runs on the next port, reachable from this PC only.
    [ValidateRange(1024, 65534)]
    [int]$Port = 0,

    # Only this PC may open the web UI: no network access, no firewall rule.
    # -Lan switches network access back on. Both are remembered for later runs.
    [switch]$LocalOnly,
    [switch]$Lan,

    # Also open the browser on this PC when TextGen is ready (off by default).
    # -NoOpenBrowser turns it off again. Remembered for later runs.
    [switch]$OpenBrowser,
    [switch]$NoOpenBrowser,

    # Ask for a new web UI password even though one is set.
    [switch]$ChangePassword,

    # The API (http://<this PC>:7860/v1) works without the password (default):
    # for apps such as SillyTavern or Open WebUI on other devices. Loading and
    # unloading models still needs it. -NoOpenApi puts the API behind the
    # password too. Remembered for later runs.
    [switch]$OpenApi,
    [switch]$NoOpenApi,

    # TextGen's own API port on 127.0.0.1 (default 5000). Other devices use the
    # web UI port with /v1; this one is for programs on this PC.
    [ValidateRange(1024, 65535)]
    [int]$ApiPort = 0,

    # Do not add the Windows Firewall rule for network access.
    [switch]$NoFirewallRule,

    # Update TextGen to the newest release and re-apply settings. Keeps models.
    [switch]$Update,

    [switch]$SkipModelDownload,
    [switch]$SkipHashCheck,
    [switch]$ResetSettings,
    [switch]$NoShortcut,
    [switch]$Yes
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch { }

$ScriptVersion = '1.3'
$SetupSource = Split-Path -Parent $PSScriptRoot          # the textgen-5090 folder
$UserAgent = "textgen-5090-installer/$ScriptVersion"

# ---------------------------------------------------------------------------
# Sampling. Used for the UI default preset and as the API defaults for clients
# that send no sampling parameters.
# ---------------------------------------------------------------------------
# Qwen3.8 model card, thinking mode.
$QwenSampling = [ordered]@{
    temperature        = 1.0
    top_p              = 0.95
    top_k              = 20
    min_p              = 0.0
    presence_penalty   = 0.0
    repetition_penalty = 1.0
}
# Google's recommended sampling for MedGemma 2 (the Gemma 4 defaults).
$GemmaSampling = [ordered]@{
    temperature        = 1.0
    top_p              = 0.95
    top_k              = 64
    min_p              = 0.0
    presence_penalty   = 0.0
    repetition_penalty = 1.0
}

# ---------------------------------------------------------------------------
# Model profiles. Every number here is chosen for 32 GB of VRAM on Windows,
# leaving room for the desktop, the browser and the MTP draft context.
# ---------------------------------------------------------------------------
$Catalog = [ordered]@{
    best = [ordered]@{
        Title        = 'Qwen3.8-27B abliterated  (dense 27B, Q6_K)  - smartest model that fits'
        Short        = 'Qwen3.8-27B abliterated'
        Repos        = @(
            'huihui-ai/Huihui-Qwen3.8-27B-abliterated-MTP-GGUF',
            'huihui-ai/Huihui-Qwen3.8-27B-abliterated-GGUF',
            'mradermacher/Huihui-Qwen3.8-27B-abliterated-i1-GGUF',
            'mradermacher/Huihui-Qwen3.8-27B-abliterated-GGUF'
        )
        Quants       = @('Q6_K', 'Q5_K_M', 'Q5_K_S')
        Mtp          = $true
        MtpHeadRepos = @('unsloth/Qwen3.8-27B-GGUF')
        # Vision projector (mmproj): tried in the model's own repo and the repos
        # above first, then the original Qwen conversion.
        VisionRepos  = @('unsloth/Qwen3.8-27B-GGUF')
        VisionTag    = 'Qwen3.8-27B'
        CtxSize      = 131072
        CacheType    = 'q8_0'
        DraftMax     = 3
        FitTarget    = '2048'
        Preset       = 'Qwen3.8 - Thinking'
        Sampling     = $QwenSampling
        Shortcut     = 'Qwen 5090 (TextGen)'
        Speed        = '~60 tok/s plain, ~120-130 tok/s with MTP (more on code)'
    }
    fast = [ordered]@{
        Title        = 'Qwen3.6-35B-A3B abliterated (MoE, 3B active, Q5_K_M) - fastest'
        Short        = 'Qwen3.6-35B-A3B abliterated'
        Repos        = @(
            'huihui-ai/Huihui-Qwen3.6-35B-A3B-abliterated-MTP-GGUF',
            'huihui-ai/Huihui-Qwen3.6-35B-A3B-abliterated-GGUF',
            'mradermacher/Huihui-Qwen3.6-35B-A3B-abliterated-i1-GGUF',
            'mradermacher/Huihui-Qwen3.6-35B-A3B-abliterated-GGUF'
        )
        Quants       = @('Q5_K_M', 'Q5_K_S', 'Q5_K', 'Q4_K_M', 'Q4_K', 'Q4_K_S')
        Mtp          = $true
        MtpHeadRepos = @('unsloth/Qwen3.6-35B-A3B-GGUF')
        VisionRepos  = @('unsloth/Qwen3.6-35B-A3B-GGUF')
        VisionTag    = 'Qwen3.6-35B-A3B'
        CtxSize      = 131072
        CacheType    = 'q8_0'
        DraftMax     = 2
        FitTarget    = '2048'
        Preset       = 'Qwen3.8 - Thinking'
        Sampling     = $QwenSampling
        Shortcut     = 'Qwen 5090 (TextGen)'
        Speed        = '~150-200 tok/s (community figures)'
    }
    medgemma = [ordered]@{
        Title        = 'MedGemma 2 26B-A4B (Google, medical; MoE, 4B active, Q6_K)'
        Short        = 'MedGemma 2 26B-A4B'
        # Google's own repo (google/medgemma-2-26B-A4B-it) holds safetensors only
        # and needs a Hugging Face login; these are the llama.cpp conversions.
        # ggml-org is the llama.cpp project's own conversion.
        Repos        = @(
            'ggml-org/medgemma-2-26B-A4B-it-GGUF',
            'unsloth/medgemma-2-26B-A4B-it-GGUF',
            'AtomicChat/medgemma-2-26B-A4B-it-GGUF'
        )
        # Q6_K (about 23 GB) leaves room for the vision projector and 128K context.
        Quants       = @('Q6_K', 'UD-Q6_K_XL', 'Q5_K_M', 'UD-Q5_K_XL', 'Q4_K_M', 'UD-Q4_K_XL')
        # llama.cpp has no MTP for Gemma 4 models yet. MedGemma 2 is a MoE with
        # about 4B active parameters, so it is fast without it.
        Mtp          = $false
        MtpHeadRepos = @()
        VisionRepos  = @()
        VisionTag    = 'MedGemma-2-26B-A4B'
        # 128K is the context Google validated (the architecture allows 256K).
        CtxSize      = 131072
        # fp16 on purpose: Gemma 4's 512-wide attention heads have no quantized
        # flash-attention kernel on CUDA in every llama.cpp build, and a q8_0 cache
        # can silently fall back to the CPU. Sliding-window layers keep the fp16
        # cache small anyway (about 3 GB at 128K).
        CacheType    = 'fp16'
        DraftMax     = 0
        FitTarget    = '2048'
        Preset       = 'MedGemma 2'
        Sampling     = $GemmaSampling
        Shortcut     = 'MedGemma 5090 (TextGen)'
        Speed        = '~120-170 tok/s (estimate: MoE, 4B active)'
        Terms        = 'https://developers.google.com/health-ai-developer-foundations/terms'
    }
    qwen4 = [ordered]@{
        Title        = 'Qwen4-35B-A3B abliterated (MoE, 3B active, Q4_K_XL) - newest, on llama.cpp'
        Short        = 'Qwen4-35B-A3B abliterated'
        # TextGen's bundled llama.cpp cannot load Qwen4 (architecture qwen4exp,
        # llama.cpp b12973 and later). It gets its own launcher on the official
        # llama.cpp server (START-qwen4.bat), and the same build replaces
        # TextGen's, so TextGen's Model tab loads it too.
        Engine       = 'llama.cpp'
        Repos        = @(
            'huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF',
            'mradermacher/Huihui-Qwen4-35B-A3B-abliterated-i1-GGUF',
            'mradermacher/Huihui-Qwen4-35B-A3B-abliterated-GGUF',
            'prithivMLmods/Huihui-Qwen4-35B-A3B-abliterated-GGUF',
            'eightman999/Huihui-Qwen4-35B-A3B-abliterated-GGUF'
        )
        # huihui-ai also ships per-layer patch files; only whole models count.
        SkipPaths    = '(?i)patch'
        # UD-Q4_K_XL: about 24.7 GB on the GPU. Its 11 GB n-gram table stays in
        # system RAM (llama.cpp reads a few rows per token), so it leaves room for
        # the vision projector, MTP and a 128K f16 cache on 32 GB.
        Quants       = @('UD-Q4_K_XL', 'Q4_K_XL', 'Q4_K_M', 'UD-IQ4_XS', 'IQ4_XS', 'Q4_K_S')
        Mtp          = $true
        MtpHeadRepos = @('unsloth/Qwen4-35B-A3B-GGUF')
        VisionRepos  = @('unsloth/Qwen4-35B-A3B-GGUF')
        VisionTag    = 'Qwen4-35B-A3B'
        Alias        = 'Qwen4-35B-A3B-abliterated'
        CtxSize      = 131072
        CacheType    = 'fp16'
        # 2 drafted tokens per step measured best on RTX 5090/3090 (3 is slower).
        DraftMax     = 2
        # --fit keeps this much VRAM free and moves a few experts to the CPU only
        # if the model would not fit otherwise (e.g. a game holds VRAM).
        FitTarget    = '1536'
        # Sampling on the GPU (-bs) is off: llama.cpp turns it off anyway for
        # every request that has a thinking budget (below).
        BackendSampling = $false
        # Long replies (webpages, code) can stop half-written: Qwen4 lists two
        # end tokens, and deep into a reply it picks <|endoftext|> (248044)
        # instead of ending its turn with <|im_end|>. Block that one; the turn
        # still ends on <|im_end|>. (QwenLM/Qwen4 issue 26, jundot/omlx issue 6141.)
        # TextGen gets the same through the template_compat extension.
        # -100, not -inf: llama.cpp refuses every request with a grammar (tool
        # calls from apps such as Open WebUI) while an end token is banned with
        # -inf. -100 is the usual "never pick it" value and passes that check.
        LogitBias    = '248044-100'
        # Past about 20K tokens of thinking Qwen4 can loop, or end its turn
        # while still thinking (no answer). Cap the thinking and close it with
        # this sentence, so the model writes its answer.
        ReasoningBudget  = 16384
        ReasoningMessage = ' Considering the limited time by the user, I have to give the solution based on the thinking directly now.'
        # In TextGen: Qwen4's <think> and </think> are control tokens, which
        # llama-server leaves out of the text it returns unless --special is set.
        # Without them TextGen never sees the thinking end. The end-of-turn
        # token that --special also returns is cut by TextGen's stop strings.
        TextGenExtraFlags = '--special'
        Preset       = 'llama.cpp server defaults (Qwen4 thinking mode)'
        Sampling     = $QwenSampling
        Shortcut     = 'Qwen4 5090 (llama.cpp)'
        Speed        = '~200-250 tok/s with MTP (a 24 GB RTX 5090 laptop: 241 tok/s)'
    }
}

# Which installed model START.bat loads: the first of these that is installed.
# Qwen4 has its own launcher (START-qwen4.bat); START.bat runs it only when no
# TextGen model is installed.
$DefaultOrder = @('best', 'fast', 'medgemma')

# llama.cpp for the Qwen4 launcher: the official Windows CUDA release.
$LlamaCppMinBuild = 12973      # first build that runs Qwen4 (architecture qwen4exp)
$LlamaCppKnownGood = 'b13171'  # used when GitHub's API cannot be reached

function Test-LlamaProfile([string]$Name) { return ($Catalog[$Name].Engine -eq 'llama.cpp') }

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

function Read-Choice([string]$Prompt, [string[]]$Allowed, [string]$Default) {
    if ($Yes) { return $Default }
    while ($true) {
        $answer = Read-Host "$Prompt [$Default]"
        if ([string]::IsNullOrWhiteSpace($answer)) { return $Default }
        $answer = $answer.Trim().ToLowerInvariant()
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
        Write-Note "This build is tuned for an RTX 5090. On '$($gpu.Name)' the context sizes may not fit."
    }
    if ($gpu.TotalMiB -lt 30000) {
        Write-Note 'Less than 32 GB of VRAM: use -ContextSize 32768 or a smaller -Quant if loading fails.'
    }
    if ($gpu.UsedMiB -gt 2500) {
        Write-Note ("{0:N1} GB of VRAM is already in use. Close games, browsers with many tabs and other GPU apps before chatting." -f ($gpu.UsedMiB / 1024))
    }

    if ($Cuda -eq '13.1') {
        if (-not $info.Cuda) {
            Write-Note 'Could not read the CUDA version your driver supports. Continuing with the CUDA 13.1 build.'
        }
        elseif ($info.Cuda -lt [version]'13.0') {
            Stop-Install ("Your driver supports CUDA {0}, but the RTX 5090 build needs CUDA 13. Update the NVIDIA driver (https://www.nvidia.com/Download/index.aspx) and run INSTALL.bat again. To use the slower CUDA 12.4 build instead, run: INSTALL.bat -Cuda 12.4" -f $info.Cuda)
        }
        elseif ($info.Cuda -lt [version]'13.1') {
            Write-Note "Driver supports CUDA $($info.Cuda). 13.1 is recommended; update the NVIDIA driver if loading fails."
        }
    }
    return $gpu
}

function Test-FreeSpace([string]$Dir, [double]$NeededBytes) {
    $root = [System.IO.Path]::GetPathRoot((Resolve-Path $Dir).Path)
    $drive = New-Object System.IO.DriveInfo $root
    if ($drive.AvailableFreeSpace -lt $NeededBytes) {
        Stop-Install ("Not enough free space on {0}: need {1}, have {2}. Free some space or install on another drive, e.g. INSTALL.bat -InstallDir D:\TextGen5090" -f $root, (Format-Size $NeededBytes), (Format-Size $drive.AvailableFreeSpace))
    }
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

function Get-TextGenRelease {
    $headers = @{ 'User-Agent' = $UserAgent; 'Accept' = 'application/vnd.github+json' }
    if ($TextGenVersion -eq 'latest') {
        $releases = Invoke-RestMethod -Uri 'https://api.github.com/repos/oobabooga/textgen/releases?per_page=20' -Headers $headers -TimeoutSec 60
    }
    else {
        $releases = @(Invoke-RestMethod -Uri "https://api.github.com/repos/oobabooga/textgen/releases/tags/$TextGenVersion" -Headers $headers -TimeoutSec 60)
    }
    $pattern = '^textgen-portable-\d[0-9A-Za-z.]*-windows-cuda' + [regex]::Escape($Cuda) + '\.zip$'
    foreach ($release in @($releases)) {
        if ($release.draft) { continue }
        if ($release.prerelease -and $TextGenVersion -eq 'latest') { continue }
        $asset = @($release.assets | Where-Object { $_.name -match $pattern }) | Select-Object -First 1
        if ($asset) {
            return [pscustomobject]@{
                Tag  = $release.tag_name
                Name = $asset.name
                Url  = $asset.browser_download_url
                Size = [Nullable[long]][long]$asset.size
            }
        }
    }
    return $null
}

function Get-TextGenReleaseFallback {
    # Without the API (rate limit): follow the "latest release" redirect and
    # build the asset URL from TextGen's fixed naming scheme.
    $ErrorActionPreference = 'Continue'
    $location = & curl.exe -s -I -o NUL -A $UserAgent -w '%{redirect_url}' 'https://github.com/oobabooga/textgen/releases/latest' 2>$null
    if ($LASTEXITCODE -ne 0 -or "$location" -notmatch '/releases/tag/(v?([0-9][0-9A-Za-z.]*))$') { return $null }
    $tag = $Matches[1]
    $version = $Matches[2]
    $name = "textgen-portable-$version-windows-cuda$Cuda.zip"
    return [pscustomobject]@{
        Tag  = $tag
        Name = $name
        Url  = "https://github.com/oobabooga/textgen/releases/download/$tag/$name"
        Size = $null
    }
}

function Get-AppDir([string]$TextGenDir) {
    if (Test-Path (Join-Path $TextGenDir 'app\portable_env\python.exe')) { return (Join-Path $TextGenDir 'app') }
    if (Test-Path (Join-Path $TextGenDir 'portable_env\python.exe')) { return $TextGenDir }
    return $null
}

function Find-InstalledTextGen {
    $dirs = @(Get-ChildItem -Path $InstallDir -Directory -Filter 'textgen-*' -ErrorAction SilentlyContinue |
        Where-Object { (Test-Path (Join-Path $_.FullName 'textgen.bat')) -and (Get-AppDir $_.FullName) })
    if ($dirs.Count -eq 0) { return $null }
    $sorted = @($dirs | Sort-Object @{ Expression = {
            $v = $_.Name -replace '^textgen-', ''
            $parsed = $null
            if ([version]::TryParse(($v -replace '[^0-9.].*$', ''), [ref]$parsed)) { $parsed } else { [version]'0.0' }
        }
    }, LastWriteTime -Descending)
    return $sorted[0].FullName
}

function Install-TextGen {
    Write-Step "Getting TextGen (portable, CUDA $Cuda)"
    $release = $null
    try { $release = Get-TextGenRelease } catch { Write-Note "GitHub lookup failed: $($_.Exception.Message)" }

    if (-not $release -and $TextGenVersion -eq 'latest') { $release = Get-TextGenReleaseFallback }
    $installed = Find-InstalledTextGen
    if (-not $release) {
        if ($installed) {
            Write-Note "Could not reach GitHub; keeping the installed $(Split-Path $installed -Leaf)."
            return $installed
        }
        Stop-Install "Could not find a TextGen portable release for Windows + CUDA $Cuda at https://github.com/oobabooga/textgen/releases"
    }

    $version = $release.Name -replace '^textgen-portable-', '' -replace '-windows-cuda.*$', ''
    $target = Join-Path $InstallDir "textgen-$version"
    if ((Test-Path (Join-Path $target 'textgen.bat')) -and (Get-AppDir $target)) {
        Write-Good "TextGen $version is already installed."
        return $target
    }

    if ($release.Size) {
        Write-Info "Release $($release.Tag): $($release.Name) ($(Format-Size $release.Size))"
        Test-FreeSpace $InstallDir ($release.Size * 3 + 1GB)
    }
    else {
        Write-Info "Release $($release.Tag): $($release.Name)"
        Test-FreeSpace $InstallDir 8GB
    }
    $downloads = Join-Path $InstallDir 'downloads'
    New-Item -ItemType Directory -Force -Path $downloads | Out-Null
    $zip = Join-Path $downloads $release.Name
    Invoke-Download -Url $release.Url -Destination $zip -ExpectedSize $release.Size

    Write-Info 'Extracting...'
    $staging = Join-Path $InstallDir "_extract-$version"
    if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $staging | Out-Null
    & tar.exe -xf $zip -C $staging
    if ($LASTEXITCODE -ne 0) {
        Write-Note 'tar.exe could not extract the archive; trying Expand-Archive (slower).'
        Remove-Item $staging -Recurse -Force
        Expand-Archive -Path $zip -DestinationPath $staging -Force
    }
    $launcher = Get-ChildItem -Path $staging -Filter 'textgen.bat' -Recurse -Depth 2 | Select-Object -First 1
    if (-not $launcher) { Stop-Install "The archive $($release.Name) does not contain textgen.bat. TextGen's layout may have changed." }
    if (Test-Path $target) { Remove-Item $target -Recurse -Force }
    Move-Item $launcher.DirectoryName $target
    Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue
    if (-not (Get-AppDir $target)) { Stop-Install "TextGen was extracted to $target but its Python was not found." }
    Remove-Item $zip -Force -ErrorAction SilentlyContinue
    Write-Good "TextGen $version installed in $target"
    return $target
}

function Initialize-UserData([string]$TextGenDir) {
    # A user_data folder next to the textgen-<version> folders is picked up by
    # every TextGen version, so models and chats survive updates.
    $shared = Join-Path $InstallDir 'user_data'
    $bundled = Join-Path $TextGenDir 'user_data'
    New-Item -ItemType Directory -Force -Path $shared | Out-Null
    if (Test-Path $bundled) {
        # /XC /XN /XO: copy only files that do not exist yet; never overwrite.
        & robocopy.exe $bundled $shared /E /XC /XN /XO /NFL /NDL /NJH /NJS /NP | Out-Null
        if ($LASTEXITCODE -ge 8) { Stop-Install "Copying the default user_data failed (robocopy exit code $LASTEXITCODE)." }
    }
    foreach ($sub in 'models', 'mmproj', 'presets', 'cache') {
        New-Item -ItemType Directory -Force -Path (Join-Path $shared $sub) | Out-Null
    }
    return $shared
}

# ---------------------------------------------------------------------------
# llama.cpp (for the Qwen4 launcher)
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
    # Refreshed to the newest build on every run; models are not touched.
    Write-Step 'Getting llama.cpp for Qwen4 (official Windows CUDA build)'
    $dir = Join-Path $InstallDir 'llama.cpp'
    $marker = Join-Path $dir 'textgen-5090-version.txt'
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
    $downloads = Join-Path $InstallDir 'downloads'
    New-Item -ItemType Directory -Force -Path $downloads | Out-Null
    $zip = Join-Path $downloads $release.Name
    $runtimeZip = Join-Path $downloads $release.RuntimeName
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
    Set-Content -Path (Join-Path $root 'textgen-5090-version.txt') -Value $wanted -Encoding ASCII

    if (Test-Path $dir) {
        $old = Join-Path $InstallDir '_old-llama.cpp'
        if (Test-Path $old) { Remove-Item $old -Recurse -Force -ErrorAction SilentlyContinue }
        try { Rename-Item -Path $dir -NewName '_old-llama.cpp' -ErrorAction Stop }
        catch { Stop-Install 'llama.cpp is in use. Close the Qwen4 window (START-qwen4.bat) and run the installer again.' }
        Remove-Item $old -Recurse -Force -ErrorAction SilentlyContinue
    }
    Move-Item $root $dir
    Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item $zip, $runtimeZip -Force -ErrorAction SilentlyContinue
    Write-Good "llama.cpp $($release.Tag) (CUDA $($release.CudaVersion)) installed in $dir"
    return $release.Tag
}

# TextGen starts llama.cpp's llama-server from its llama_cpp_binaries package.
# Its bundled build predates Qwen4, so the newer build from <InstallDir>\llama.cpp
# goes in its place (TextGen passes flags this build accepts). TextGen's own build
# is kept in bin-textgen next to it, and -TextGenLlamaCpp own puts it back.
function Get-TextGenLlamaPackage([string]$AppDir) {
    $pkg = Join-Path $AppDir 'portable_env\Lib\site-packages\llama_cpp_binaries'
    if (Test-Path (Join-Path $pkg '__init__.py')) { return $pkg }
    return $null
}

function Set-TextGenLlamaCpp([string]$AppDir) {
    $src = Join-Path $InstallDir 'llama.cpp'
    $pkg = Get-TextGenLlamaPackage $AppDir
    if (-not $pkg -or -not (Test-Path (Join-Path $pkg 'bin\llama-server.exe'))) {
        Write-Note "TextGen's llama.cpp was not found, so TextGen keeps its own and runs Qwen4 only through START-qwen4.bat."
        return $false
    }
    $bin = Join-Path $pkg 'bin'
    $want = "$(Get-Content (Join-Path $src 'textgen-5090-version.txt') -Raw)".Trim()
    $marker = Join-Path $bin 'textgen-5090-version.txt'
    if ((Test-Path $marker) -and "$(Get-Content $marker -Raw)".Trim() -eq $want) {
        Write-Good "TextGen uses llama.cpp $(($want -split ' ')[0]) as well, so it loads Qwen4."
        return $true
    }
    Test-FreeSpace $InstallDir 2GB
    $staging = Join-Path $pkg 'bin-new'
    $old = Join-Path $pkg 'bin-old'
    foreach ($d in $staging, $old) { if (Test-Path $d) { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue } }
    Copy-Item -Path $src -Destination $staging -Recurse -Force
    New-Item -ItemType File -Force -Path (Join-Path $staging '__init__.py') | Out-Null
    # A folder can't be renamed while llama-server.exe runs from it.
    $keepAs = if (Test-Path (Join-Path $pkg 'bin-textgen')) { 'bin-old' } else { 'bin-textgen' }
    try { Rename-Item -Path $bin -NewName $keepAs -ErrorAction Stop }
    catch {
        Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue
        Stop-Install 'TextGen is running. Close the TextGen window and run the installer again.'
    }
    Rename-Item -Path $staging -NewName 'bin'
    Remove-Item $old -Recurse -Force -ErrorAction SilentlyContinue
    Write-Good "TextGen now runs llama.cpp $(($want -split ' ')[0]) too, so Qwen4 also loads from its Model tab."
    return $true
}

function Restore-TextGenLlamaCpp([string]$AppDir) {
    $pkg = Get-TextGenLlamaPackage $AppDir
    if (-not $pkg) { return }
    $orig = Join-Path $pkg 'bin-textgen'
    if (-not (Test-Path (Join-Path $orig 'llama-server.exe'))) { return }
    $old = Join-Path $pkg 'bin-old'
    if (Test-Path $old) { Remove-Item $old -Recurse -Force -ErrorAction SilentlyContinue }
    try { Rename-Item -Path (Join-Path $pkg 'bin') -NewName 'bin-old' -ErrorAction Stop }
    catch { Stop-Install 'TextGen is running. Close the TextGen window and run the installer again.' }
    Rename-Item -Path $orig -NewName 'bin'
    Remove-Item $old -Recurse -Force -ErrorAction SilentlyContinue
    Write-Good "TextGen's own llama.cpp is back (-TextGenLlamaCpp own). Qwen4 runs only through START-qwen4.bat."
}

function Get-LlamaServerArgs($Entry, $Spec) {
    # llama-server flags for a Qwen4 entry. Paths are relative to the .bat file.
    # -ContextSize, -CacheType and -DraftMax apply to the models picked in this run.
    $picked = $profiles -contains $Entry.Profile
    $ctx = if ($picked -and $ContextSize -gt 0) { $ContextSize } else { $Spec.CtxSize }
    if ($Entry.ContextLength -and [long]$Entry.ContextLength -gt 0 -and $ctx -gt [long]$Entry.ContextLength) { $ctx = [int]$Entry.ContextLength }
    $cache = if ($picked -and $CacheType) { $CacheType } else { $Spec.CacheType }
    if ($cache -eq 'fp16') { $cache = 'f16' }
    $depth = if ($picked -and $DraftMax -gt 0) { $DraftMax } else { $Spec.DraftMax }
    $smp = $Spec.Sampling
    $a = @("-m `"%~dp0user_data\models\$($Entry.ModelFile)`"")
    if ($Entry.MmprojFile -and $Entry.MmprojFile -ne 'None') { $a += "--mmproj `"%~dp0user_data\mmproj\$($Entry.MmprojFile)`"" }
    $a += "--alias $($Spec.Alias)"
    $a += "-fa on -c $ctx --parallel 1"
    if ($cache -ne 'f16') { $a += "-ctk $cache -ctv $cache" }
    $a += "--fit on --fit-target $($Spec.FitTarget)"
    $mtp = $Entry.MtpMode -and $Entry.MtpMode -ne 'off'
    if ($mtp) {
        $a += "--spec-type draft-mtp --spec-draft-n-max $depth"
        if ($Entry.DraftFile -and $Entry.DraftFile -ne 'None') { $a += "-md `"%~dp0user_data\models\$($Entry.DraftFile)`"" }
    }
    if ($Spec.BackendSampling) { $a += '-bs' }
    if ($Spec.LogitBias) { $a += "--logit-bias $($Spec.LogitBias)" }
    if ($Spec.ReasoningBudget) { $a += "--reasoning-budget $($Spec.ReasoningBudget) --reasoning-budget-message `"$($Spec.ReasoningMessage)`"" }
    $a += "--jinja --temp $($smp.temperature) --top-p $($smp.top_p) --top-k $($smp.top_k) --min-p $($smp.min_p) --presence-penalty $($smp.presence_penalty)"
    return [pscustomobject]@{ Args = ($a -join ' '); Ctx = $ctx; Cache = $cache; Depth = $(if ($mtp) { $depth } else { 0 }) }
}

# ---------------------------------------------------------------------------
# Hugging Face model selection
# ---------------------------------------------------------------------------
$HfGated = @{}   # repo -> $true when Hugging Face asks you to accept terms first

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

function Request-HfToken([string[]]$Repos, [string]$Terms) {
    # Asks for a Hugging Face access token, for this run only (it is not saved).
    Write-Note 'These downloads need a free Hugging Face account that has accepted the model terms:'
    foreach ($r in $Repos) { Write-Info "  https://huggingface.co/$r" }
    if ($Terms) { Write-Info "Terms of use: $Terms" }
    Write-Info '1. Log in on huggingface.co, open the link above and accept the terms.'
    Write-Info '2. Create a "Read" token at https://huggingface.co/settings/tokens'
    if ($Yes) {
        Stop-Install 'Set the token in HF_TOKEN (for example: setx HF_TOKEN hf_...) and run the installer again.'
    }
    $secure = Read-Host '    3. Paste the token here (hidden; Enter alone cancels)' -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    $plain = "$plain".Trim()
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

function Get-PartialProbe([string]$Repo, $File, [string]$Python, [string]$Helper, [string]$TempDir) {
    # Fetch only the first 32 MB (the GGUF header) to learn whether the file
    # carries the MTP head, before committing to a 20+ GB download.
    $ErrorActionPreference = 'Continue'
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
    if ($ok) { $result = Invoke-Helper $Python $Helper @('probe', $tmp) }
    Remove-Item $tmp -Force -ErrorAction SilentlyContinue
    return $result
}

function Invoke-Helper([string]$Python, [string]$Helper, [string[]]$HelperArgs) {
    $ErrorActionPreference = 'Continue'
    $output = & $Python -I -X utf8 $Helper @HelperArgs 2>&1
    $text = ($output | ForEach-Object { "$_" }) -join "`n"
    $jsonLine = ($text -split "`n" | Where-Object { $_.TrimStart().StartsWith('{') } | Select-Object -Last 1)
    if (-not $jsonLine) { return [pscustomobject]@{ ok = $false; error = $text } }
    return ($jsonLine | ConvertFrom-Json)
}

function Resolve-ProfileModel([string]$Name, $Spec, [string]$Python, [string]$Helper, [string]$TempDir) {
    Write-Step "Finding the best download for: $($Spec.Short)"
    $quants = $Spec.Quants
    if ($Quant) { $quants = @($Quant) }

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

    # Gated repos (accept-the-terms models) only count once this PC may download them.
    $open = @($candidates | Where-Object { Test-HfAccess $_.Repo $_.Parts[0].Path })
    while ($open.Count -eq 0) {
        $locked = @($candidates | ForEach-Object { $_.Repo })
        if (-not (Request-HfToken $locked $Spec.Terms)) { Stop-Install 'No Hugging Face token was given.' }
        $open = @($candidates | Where-Object { Test-HfAccess $_.Repo $_.Parts[0].Path })
        if ($open.Count -eq 0) { Write-Note 'That token cannot download these files yet. Check that the terms are accepted on each page, then try again.' }
    }
    foreach ($c in $candidates) {
        if ($open -notcontains $c) { Write-Info "needs a login and accepted terms, skipped: $($c.Repo)" }
    }
    $candidates = $open

    $bestRank = ($candidates | Measure-Object Rank -Minimum).Minimum
    $top = @($candidates | Where-Object { $_.Rank -eq $bestRank } | Sort-Object RepoIndex)
    $chosen = $null
    if (-not $NoMtp -and $Spec.Mtp) {
        foreach ($c in $top) {
            $probe = Get-PartialProbe $c.Repo $c.Parts[0] $Python $Helper $TempDir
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

function Save-ModelFiles($Candidate, [string]$ModelsDir) {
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

function Get-MtpHead($Spec, [string]$ModelsDir) {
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

function Get-VisionProjector($Entry, $Spec, [long]$ModelEmbd, [string]$Python, [string]$Helper, [string]$TempDir, [string]$MmprojDir) {
    # Qwen and MedGemma read images through a separate vision projector (mmproj).
    # Abliteration only edits the language weights, so the original Qwen projector
    # fits as well.
    # A projector made for another model size would stop the model from loading,
    # so its header is checked against the model before anything is downloaded.
    $repos = @(@($Entry.Repo) + @($Spec.Repos) + @($Spec.VisionRepos) | Where-Object { $_ } | Select-Object -Unique)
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
        $probe = Get-PartialProbe $repo $pick $Python $Helper $TempDir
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
        # A name of our own, so the projectors of different models never collide
        # (Unsloth calls every one of them mmproj-BF16.gguf).
        $destName = "mmproj-$($Spec.VisionTag)-$tag.gguf"
        $dest = Join-Path $MmprojDir $destName
        $fresh = -not ((Test-Path $dest) -and $pick.Size -and ((Get-Item $dest).Length -eq $pick.Size))
        if ($fresh -and $pick.Size) { Test-FreeSpace $MmprojDir ([double]$pick.Size + 1GB) }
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
# Launchers
# ---------------------------------------------------------------------------
function Write-Launchers([string]$TextGenDir, [string]$AppDir, $Installed, [string]$DefaultProfile) {
    $tg = Split-Path $TextGenDir -Leaf
    $app = if ($AppDir -eq $TextGenDir) { $tg } else { "$tg\app" }
    $title = $Catalog[$DefaultProfile].Short
    $openFlag = if ($DoOpenBrowser) { ' --open-browser' } else { '' }
    # lan_gate.py starts TextGen on 127.0.0.1 and serves it, behind the password,
    # on this PC and the local network. Nothing opens by itself: use any browser.
    $gate = "`"%~dp0$app\portable_env\python.exe`" -I -X utf8 `"%~dp0setup\scripts\lan_gate.py`" --config `"%~dp0user_data\lan-gate.json`""
    $run = "$gate --app `"%~dp0$app`"$openFlag -- --user-data-dir `"%~dp0user_data`""

    # Qwen4: the same gate (password, Remember me, open API) in front of the
    # official llama.cpp server instead of TextGen.
    $makeLlamaBat = {
        param($entry)
        $spec = $Catalog[$entry.Profile]
        return @"
@echo off
rem Starts $($spec.Short) on llama.cpp's own server, which is newer than
rem the one inside TextGen. Keep this window open while you use it.
rem Only one model runs at a time: close the TextGen window first.
rem Same addresses and password as TextGen; the chat page is llama.cpp's own.
rem Extra llama-server flags go at the end, e.g.  START-$($entry.Profile).bat -c 65536
title $($spec.Short) - llama.cpp (RTX 5090)
cd /d "%~dp0"
$gate --llama-server "%~dp0llama.cpp\llama-server.exe" --name "$($spec.Short)"$openFlag -- $($entry.ServerArgs) %*
echo.
echo llama.cpp has stopped.
pause
"@
    }

    if (Test-LlamaProfile $DefaultProfile) {
        # No TextGen model is installed: START.bat starts Qwen4.
        $defaultEntry = $Installed | Where-Object { $_.Profile -eq $DefaultProfile } | Select-Object -First 1
        $start = & $makeLlamaBat $defaultEntry
    }
    else {
        $start = @"
@echo off
rem Starts TextGen with $title. Keep this window open while you use it.
rem Then open the address it prints in any browser, on this PC or another device.
rem The window also shows load progress and the speed (tokens/s) of every reply.
title TextGen - $title (RTX 5090)
cd /d "%~dp0"
$run %*
echo.
echo TextGen has stopped.
pause
"@
    }
    Write-Ascii (Join-Path $InstallDir 'START.bat') $start

    # Remove old launchers: START-desktop-app.bat of earlier versions (its window
    # bypassed the password) and those of models that are no longer installed.
    foreach ($old in @(Get-ChildItem -Path $InstallDir -Filter 'START-*.bat' -ErrorAction SilentlyContinue)) {
        Remove-Item $old.FullName -Force -ErrorAction SilentlyContinue
    }

    foreach ($entry in $Installed) {
        if (Test-LlamaProfile $entry.Profile) {
            Write-Ascii (Join-Path $InstallDir "START-$($entry.Profile).bat") (& $makeLlamaBat $entry)
            continue
        }
        if ($entry.Profile -eq $DefaultProfile) { continue }
        $spec = $Catalog[$entry.Profile]
        # This model's own sampling as the API defaults (they come after
        # CMD_FLAGS.txt, so they win). In the web UI pick the preset named below.
        $smp = $spec.Sampling
        $samplingArgs = "--temperature $($smp.temperature) --top-p $($smp.top_p) --top-k $($smp.top_k) --min-p $($smp.min_p) --presence-penalty $($smp.presence_penalty)"
        $alt = @"
@echo off
rem Starts TextGen with $($spec.Short) instead of the default model.
rem Only one model runs at a time: close the other TextGen window first.
rem Sampler preset for the web UI: "$($spec.Preset)" (Parameters tab).
title TextGen - $($spec.Short) (RTX 5090)
cd /d "%~dp0"
$run --model "$($entry.ModelFile)" $samplingArgs %*
echo.
echo TextGen has stopped.
pause
"@
        Write-Ascii (Join-Path $InstallDir "START-$($entry.Profile).bat") $alt
    }

    $password = @"
@echo off
rem Sets the password that browsers need to open TextGen.
rem Works while TextGen runs, and signs out every browser that was remembered.
cd /d "%~dp0"
$gate --set-password
pause
"@
    Write-Ascii (Join-Path $InstallDir 'SET-PASSWORD.bat') $password

    $update = @"
@echo off
rem Updates TextGen (and llama.cpp for Qwen4) to the newest release.
rem Models, chats and settings are kept.
set "HERE=%~dp0"
set "HERE=%HERE:~0,-1%"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%HERE%\setup\scripts\install.ps1" -InstallDir "%HERE%" -Update %*
pause
"@
    Write-Ascii (Join-Path $InstallDir 'UPDATE.bat') $update

    $reinstall = @"
@echo off
rem Re-runs the installer menu (add a model, re-download, change settings).
set "HERE=%~dp0"
set "HERE=%HERE:~0,-1%"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%HERE%\setup\scripts\install.ps1" -InstallDir "%HERE%" %*
pause
"@
    Write-Ascii (Join-Path $InstallDir 'INSTALL-or-change-model.bat') $reinstall

    if (-not $NoShortcut) {
        # One shortcut per model family: the default model gets START.bat, a
        # family that is not the default (e.g. MedGemma next to Qwen) gets its own.
        $links = [ordered]@{}
        $links[$Catalog[$DefaultProfile].Shortcut] = [pscustomobject]@{ Bat = 'START.bat'; Short = $title }
        foreach ($entry in $Installed) {
            $spec = $Catalog[$entry.Profile]
            if (-not $links.Contains($spec.Shortcut)) {
                $links[$spec.Shortcut] = [pscustomobject]@{ Bat = "START-$($entry.Profile).bat"; Short = $spec.Short }
            }
        }
        try {
            $shell = New-Object -ComObject WScript.Shell
            $desktopDir = [Environment]::GetFolderPath('Desktop')
            $icon = Join-Path $TextGenDir 'app\electron\electron.exe'
            foreach ($name in $links.Keys) {
                $lnk = $shell.CreateShortcut((Join-Path $desktopDir "$name.lnk"))
                $lnk.TargetPath = Join-Path $InstallDir $links[$name].Bat
                $lnk.WorkingDirectory = $InstallDir
                $lnk.Description = "$($links[$name].Short), tuned for RTX 5090"
                if (Test-Path $icon) { $lnk.IconLocation = "$icon,0" }
                $lnk.Save()
                Write-Good "Desktop shortcut: `"$name`" ($($links[$name].Bat))"
            }
            # Remove our shortcuts for model families that are no longer installed.
            foreach ($name in @($Catalog.Values | ForEach-Object { $_.Shortcut } | Select-Object -Unique)) {
                if ($links.Contains($name)) { continue }
                $path = Join-Path $desktopDir "$name.lnk"
                if (-not (Test-Path -LiteralPath $path)) { continue }
                $target = $shell.CreateShortcut($path).TargetPath
                if ($target -and $target.StartsWith($InstallDir + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
                    Remove-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
                }
            }
        }
        catch {
            Write-Note "Could not create the desktop shortcut: $($_.Exception.Message)"
        }
    }
}

function Remove-OldVersions([string]$Current) {
    $old = @(Get-ChildItem -Path $InstallDir -Directory -Filter 'textgen-*' -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -ne $Current -and (Test-Path (Join-Path $_.FullName 'textgen.bat')) -and (Get-AppDir $_.FullName) })
    foreach ($dir in $old) {
        # Only the app lives in these folders; models and settings are in user_data.
        Write-Info "Removing the old app folder $($dir.Name)"
        Remove-Item $dir.FullName -Recurse -Force -ErrorAction SilentlyContinue
    }
}

# ---------------------------------------------------------------------------
# MiniMax H3 prompt tab (a TextGen extension)
# ---------------------------------------------------------------------------
$H3GuideBase = 'https://raw.githubusercontent.com/MiniMax-AI/MiniMax-H3/main/skills/h3-prompt-writing/'
$H3GuideFiles = [ordered]@{ 'SKILL.md' = 'SKILL.md'; 'base-en.txt' = 'references/base-en.txt'; 'ref-en.txt' = 'references/ref-en.txt' }

function Install-TemplateCompat([string]$UserData) {
    # A small TextGen extension (user_data\extensions\template_compat) that lets
    # TextGen use newer chat templates: Qwen4's {% generation %} tag and its strict
    # reasoning-effort values. Other models' templates are not changed.
    $src = Join-Path $SetupDir 'extensions\template_compat\script.py'
    $dst = Join-Path $UserData 'extensions\template_compat'
    if (-not (Test-Path $src)) { Write-Note 'The chat-template extension is missing from setup; Qwen4 may not chat in TextGen.'; return $false }
    New-Item -ItemType Directory -Force -Path $dst | Out-Null
    Copy-Item -Path $src -Destination $dst -Force
    return $true
}

function Install-H3Tab([string]$UserData) {
    # Copies the tab into user_data\extensions (TextGen loads it with
    # --extensions h3_prompts) and fetches MiniMax's official prompt guide.
    # Both are optional extras: a failure here never stops the install.
    $src = Join-Path $SetupDir 'extensions\h3_prompts'
    $dst = Join-Path $UserData 'extensions\h3_prompts'
    if (-not (Test-Path (Join-Path $src 'script.py'))) { Write-Note 'The MiniMax H3 tab files are missing from setup; skipping it.'; return $false }
    New-Item -ItemType Directory -Force -Path $dst | Out-Null
    & robocopy.exe $src $dst /E /NFL /NDL /NJH /NJS /NP /XD guide __pycache__ | Out-Null
    if ($LASTEXITCODE -ge 8) { Write-Note "Could not copy the MiniMax H3 tab (robocopy exit code $LASTEXITCODE)."; return $false }

    $guideDir = Join-Path $dst 'guide'
    New-Item -ItemType Directory -Force -Path $guideDir | Out-Null
    $ErrorActionPreference = 'Continue'
    $ok = $true
    foreach ($name in $H3GuideFiles.Keys) {
        $tmp = Join-Path $guideDir "$name.download"
        & curl.exe -L -s --fail --connect-timeout 20 --max-time 120 --max-filesize 1000000 -A $UserAgent -o $tmp ($H3GuideBase + $H3GuideFiles[$name]) 2>$null
        if ($LASTEXITCODE -eq 0 -and (Test-Path $tmp) -and (Get-Item $tmp).Length -gt 0) {
            Move-Item $tmp (Join-Path $guideDir $name) -Force
        }
        else {
            Remove-Item $tmp -Force -ErrorAction SilentlyContinue
            $ok = $false
        }
    }
    if ($ok) { Write-Good "MiniMax H3 tab installed, with MiniMax's official prompt guide" }
    elseif (Test-Path (Join-Path $guideDir 'base-en.txt')) { Write-Good 'MiniMax H3 tab installed (kept the guide downloaded earlier)' }
    else { Write-Note 'MiniMax H3 tab installed, but the official guide could not be downloaded; the tab has a button to fetch it later.' }
    return $true
}

# ---------------------------------------------------------------------------
# Network access
# ---------------------------------------------------------------------------
function Get-SavedSetting([string]$Name) {
    if ($state -and $state.PSObject.Properties[$Name]) { return $state.$Name }
    return $null
}

function Set-FirewallRule([string]$PythonExe, [int]$LocalPort) {
    # Allows inbound connections to the gate only: this python.exe, this port, and
    # only on private and domain networks (never on public Wi-Fi). TextGen, its API
    # and llama-server stay on 127.0.0.1; other devices reach them through the gate.
    $ruleName = 'TextGen5090-LAN'
    $wanted = "$PythonExe|$LocalPort"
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
        "localport=$LocalPort program=`"$PythonExe`" profile=private,domain " +
        "description=`"TextGen web UI behind its password (textgen-5090)`""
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
    Write-Note 'Other devices may not connect until it is: run INSTALL-or-change-model.bat again,'
    Write-Note 'or click "Allow" for Private networks if Windows asks when TextGen starts.'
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
# Main
# ---------------------------------------------------------------------------
Write-Host ''
Write-Host '  ================================================================' -ForegroundColor Magenta
Write-Host '   TextGen + Qwen / MedGemma 2 / Qwen4  |  tuned for RTX 5090 (32 GB)' -ForegroundColor Magenta
Write-Host '  ================================================================' -ForegroundColor Magenta
Write-Host "   Install folder: $InstallDir"

$driveRoot = [System.IO.Path]::GetPathRoot($InstallDir)
if ($driveRoot -and -not (Test-Path -LiteralPath $driveRoot)) {
    Stop-Install "Drive $driveRoot is not available on this PC. Install somewhere else, for example: INSTALL.bat -InstallDir D:\TextGen5090"
}
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
$InstallDir = (Resolve-Path $InstallDir).Path
if ($InstallDir -match '\s') { Write-Note 'The install path contains spaces. That works, but a path without spaces is the most trouble-free.' }
$SetupDir = Join-Path $InstallDir 'setup'
$StatePath = Join-Path $SetupDir 'state.json'

# Earlier versions installed to C:\TextGen5090 by default. Offer to move that
# install here so its models (about 23 GB), chats, settings and password are kept.
# Every launcher uses paths relative to its own folder, so a moved install works as is.
$oldInstall = Join-Path $env:SystemDrive 'TextGen5090'
$runningFromOld = (Resolve-Path $SetupSource).Path.StartsWith($oldInstall + '\', [System.StringComparison]::OrdinalIgnoreCase)
if (-not (Test-Path $StatePath) -and $oldInstall -ne $InstallDir -and -not $runningFromOld -and
    (Test-Path (Join-Path $oldInstall 'setup\state.json'))) {
    Write-Step "Found an earlier install in $oldInstall"
    Write-Info "Moving it to $InstallDir keeps its models, chats, settings and password, so nothing is downloaded again."
    Write-Info 'Close TextGen first if it is running.'
    $move = Read-Choice '  Move it now? (y/n)' @('y', 'n', 'yes', 'no') 'y'
    if ($move -like 'y*') {
        $oldSize = (Get-ChildItem -LiteralPath $oldInstall -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
        Test-FreeSpace $InstallDir ([double]$oldSize + 1GB)
        Write-Info ('Copying {0} ...' -f (Format-Size ([double]$oldSize)))
        # Copy first and delete afterwards. state.json goes last, so an interrupted
        # copy is offered (and resumed) again on the next run.
        $oldState = Join-Path $oldInstall 'setup\state.json'
        & robocopy.exe $oldInstall $InstallDir /E /R:2 /W:2 /NFL /NDL /NJH /NJS /NP /XF $oldState | Out-Null
        if ($LASTEXITCODE -ge 8) { Stop-Install "Copying $oldInstall failed (robocopy exit code $LASTEXITCODE). Nothing was deleted; close TextGen and run INSTALL.bat again." }
        New-Item -ItemType Directory -Force -Path $SetupDir | Out-Null
        Copy-Item -LiteralPath $oldState -Destination $StatePath -Force
        Remove-Item -LiteralPath $oldInstall -Recurse -Force -ErrorAction SilentlyContinue
        if (Test-Path $oldInstall) { Write-Note "Copied, but some files in $oldInstall could not be deleted. Delete that folder yourself." }
        else { Write-Good "Moved to $InstallDir" }
    }
}

$state = $null
if (Test-Path $StatePath) {
    try { $state = Get-Content $StatePath -Raw | ConvertFrom-Json } catch { $state = $null }
}

if ($Update) {
    if (-not $state) { Stop-Install "Nothing to update in $InstallDir yet. Run INSTALL.bat first." }
    $profiles = @($state.installed | ForEach-Object { $_.profile })
    if (-not $PSBoundParameters.ContainsKey('Cuda') -and $state.PSObject.Properties['cuda'] -and $state.cuda) { $Cuda = $state.cuda }
    if (-not $PSBoundParameters.ContainsKey('Quant') -and $state.PSObject.Properties['quant'] -and $state.quant) { $Quant = $state.quant }
}
elseif ($Model -eq 'ask') {
    Write-Host ''
    Write-Host '  Which model?' -ForegroundColor White
    Write-Host "   1) BEST     - $($Catalog.best.Title)"
    Write-Host "                 $($Catalog.best.Speed), 128K context, reads images. Download ~24 GB."
    Write-Host "   2) FAST     - $($Catalog.fast.Title)"
    Write-Host "                 $($Catalog.fast.Speed), 128K context, reads images. Download ~26 GB."
    Write-Host '   3) BOTH     - BEST and FAST; BEST starts by default (~50 GB).'
    Write-Host "   4) MEDGEMMA - $($Catalog.medgemma.Title)"
    Write-Host "                 Medicine: questions, reports, X-rays, skin and pathology images."
    Write-Host "                 $($Catalog.medgemma.Speed), 128K context. Download ~24 GB."
    Write-Host '                 Not standalone medical advice; follows Google''s Health AI terms.'
    Write-Host "   5) QWEN4    - $($Catalog.qwen4.Title)"
    Write-Host "                 $($Catalog.qwen4.Speed), 128K context, reads images."
    Write-Host '                 Own launcher (START-qwen4.bat) on the newest llama.cpp, which TextGen'
    Write-Host '                 gets as well. Download ~37 GB; needs 32 GB of system RAM.'
    Write-Host '   6) ALL      - every model above (~110 GB).'
    $have = @()
    if ($state) { $have = @($state.installed | ForEach-Object { $_.profile }) }
    if ($have.Count -gt 0) {
        Write-Host ("   Installed already: {0}. They are kept whatever you pick." -f (($have | ForEach-Object { $_.ToUpper() }) -join ', '))
    }
    $choice = Read-Choice '  Choose 1-6' @('1', '2', '3', '4', '5', '6') '1'
    $profiles = @{ '1' = @('best'); '2' = @('fast'); '3' = @('best', 'fast'); '4' = @('medgemma'); '5' = @('qwen4'); '6' = @('best', 'fast', 'medgemma', 'qwen4') }[$choice]
}
elseif ($Model -eq 'both') { $profiles = @('best', 'fast') }
elseif ($Model -eq 'all') { $profiles = @('best', 'fast', 'medgemma', 'qwen4') }
else { $profiles = @($Model) }

# Network settings: a value given now wins, then the one saved by the last run.
$WebPort = if ($Port -gt 0) { $Port } elseif (Get-SavedSetting 'port') { [int](Get-SavedSetting 'port') } else { 7860 }
$IsLocalOnly = if ($LocalOnly) { $true } elseif ($Lan) { $false } else { [bool](Get-SavedSetting 'local_only') }
$DoOpenBrowser = if ($OpenBrowser) { $true } elseif ($NoOpenBrowser) { $false } else { [bool](Get-SavedSetting 'open_browser') }
$UseVision = if ($NoVision) { $false } elseif ($Vision) { $true } elseif ($null -ne (Get-SavedSetting 'vision')) { [bool](Get-SavedSetting 'vision') } else { $true }
$UseOpenApi = if ($NoOpenApi) { $false } elseif ($OpenApi) { $true } elseif ($null -ne (Get-SavedSetting 'open_api')) { [bool](Get-SavedSetting 'open_api') } else { $true }
$TextGenLlama = if ($TextGenLlamaCpp) { $TextGenLlamaCpp } elseif (Get-SavedSetting 'textgen_llama_cpp') { [string](Get-SavedSetting 'textgen_llama_cpp') } else { 'new' }
$TextGenApiPort = if ($ApiPort -gt 0) { $ApiPort } elseif (Get-SavedSetting 'api_port') { [int](Get-SavedSetting 'api_port') } else { 5000 }
if ($TextGenApiPort -eq $WebPort -or $TextGenApiPort -eq $WebPort + 1) {
    Stop-Install "The API port $TextGenApiPort clashes with the web UI ports $WebPort and $($WebPort + 1). Pick another with -ApiPort."
}

$gpu = Test-Prerequisites
if ($profiles -contains 'qwen4') {
    # Qwen4 keeps its n-gram table (about 11 GB) in system RAM.
    $ramBytes = [double](Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory
    if ($ramBytes -lt 30GB) {
        Write-Note ("This PC has {0} of RAM. Qwen4 keeps about 11 GB in RAM besides the GPU; 32 GB is the comfortable minimum." -f (Format-Size $ramBytes))
    }
}

# Keep a copy of this setup next to the install so UPDATE.bat works even if
# the downloaded folder is deleted.
if ((Resolve-Path $SetupSource).Path -ne $SetupDir) {
    New-Item -ItemType Directory -Force -Path $SetupDir | Out-Null
    & robocopy.exe $SetupSource $SetupDir /E /NFL /NDL /NJH /NJS /NP /XF state.json last-config.json | Out-Null
    if ($LASTEXITCODE -ge 8) { Stop-Install "Copying the setup files failed (robocopy exit code $LASTEXITCODE)." }
}
$Helper = Join-Path $SetupDir 'scripts\tg5090.py'
$PresetsSrc = Join-Path $SetupDir 'config\presets'

$TextGenDir = Install-TextGen
$AppDir = Get-AppDir $TextGenDir
$Python = Join-Path $AppDir 'portable_env\python.exe'
$UserData = Initialize-UserData $TextGenDir
$ModelsDir = Join-Path $UserData 'models'
$MmprojDir = Join-Path $UserData 'mmproj'
$TempDir = Join-Path $InstallDir 'downloads'
New-Item -ItemType Directory -Force -Path $TempDir | Out-Null

# One earlier version kept Qwen4 in user_data\llama.cpp-models. TextGen loads
# Qwen4 now, so its files go back to models and mmproj (moved, not downloaded).
$oldQwen4Dir = Join-Path $UserData 'llama.cpp-models'
if (Test-Path -LiteralPath $oldQwen4Dir) {
    foreach ($f in @(Get-ChildItem -LiteralPath $oldQwen4Dir -File -ErrorAction SilentlyContinue)) {
        $to = if ($f.Name -like 'mmproj-*') { $MmprojDir } else { $ModelsDir }
        $dest = Join-Path $to $f.Name
        if (Test-Path -LiteralPath $dest) { continue }
        New-Item -ItemType Directory -Force -Path $to | Out-Null
        try { Move-Item -LiteralPath $f.FullName -Destination $dest -ErrorAction Stop }
        catch { Stop-Install "Could not move $($f.Name) to $to. Close TextGen and the Qwen4 window, then run the installer again." }
        Write-Info "moved $($f.Name) to $to"
    }
    if (-not (Get-ChildItem -LiteralPath $oldQwen4Dir -Force -ErrorAction SilentlyContinue)) { Remove-Item -LiteralPath $oldQwen4Dir -Force }
}

# Models from an earlier run, keyed by profile.
$previous = @{}
if ($state) { foreach ($e in @($state.installed)) { $previous[$e.profile] = $e } }

$installedList = @()
foreach ($name in $profiles) {
    $spec = $Catalog[$name]
    $entry = $null

    $reuse = $Update -or $SkipModelDownload
    if ($reuse -and $previous.ContainsKey($name)) {
        $prev = $previous[$name]
        $first = Join-Path $ModelsDir $prev.model_file
        if (Test-Path $first) {
            $files = @($prev.model_parts | ForEach-Object { Join-Path $ModelsDir $_ })
            $entry = [pscustomobject]@{ Profile = $name; ModelFile = $prev.model_file; LocalParts = $files; Repo = $prev.repo; Quant = $prev.quant }
            Write-Step "Keeping the downloaded $($spec.Short) ($($prev.model_file))"
        }
    }
    if (-not $entry) {
        if ($SkipModelDownload) { Stop-Install "-SkipModelDownload was given but no downloaded $($spec.Short) was found in $ModelsDir." }
        $candidate = Resolve-ProfileModel $name $spec $Python $Helper $TempDir
        Write-Step "Downloading $($spec.Short) $($candidate.Quant)"
        $local = @(Save-ModelFiles $candidate $ModelsDir)
        $entry = [pscustomobject]@{
            Profile = $name; ModelFile = (Split-Path $local[0] -Leaf); LocalParts = $local
            Repo = $candidate.Repo; Quant = $candidate.Quant
        }
    }

    # Read the real file to decide how MTP runs.
    $probe = Invoke-Helper $Python $Helper (@('probe') + $entry.LocalParts)
    if (-not $probe.ok) { Stop-Install "Could not read $($entry.ModelFile): $($probe.error)" }
    $mtpMode = 'off'
    $draftFile = 'None'
    if (-not $NoMtp -and $spec.Mtp) {
        if ($probe.has_mtp) {
            $mtpMode = 'built-in'
        }
        else {
            Write-Note 'This GGUF has no MTP head; fetching the separate head file so MTP still works.'
            $head = Get-MtpHead $spec $ModelsDir
            if ($head) { $mtpMode = 'separate head'; $draftFile = $head }
            else { Write-Note 'No separate MTP head was found; running without MTP (about half the speed).' }
        }
    }

    # Vision: keep a projector from an earlier run, otherwise find and download one.
    $mmprojFile = 'None'
    if ($UseVision) {
        $prevProj = $null
        if ($previous.ContainsKey($name) -and $previous[$name].PSObject.Properties['mmproj_file']) { $prevProj = $previous[$name].mmproj_file }
        if ($prevProj -and $prevProj -ne 'None' -and (Test-Path (Join-Path $MmprojDir $prevProj))) {
            $mmprojFile = $prevProj
        }
        elseif (-not $SkipModelDownload) {
            Write-Step "Finding the vision projector for $($spec.Short)"
            $embd = 0L
            if ($probe.embedding_length) { $embd = [long]$probe.embedding_length }
            $found = @(Get-VisionProjector $entry $spec $embd $Python $Helper $TempDir $MmprojDir) | Select-Object -Last 1
            if ($found) { $mmprojFile = $found }
            else { Write-Note "No vision projector was found for $($spec.Short); it runs text-only." }
        }
    }

    $entry | Add-Member -NotePropertyName MtpMode -NotePropertyValue $mtpMode
    $entry | Add-Member -NotePropertyName DraftFile -NotePropertyValue $draftFile
    $entry | Add-Member -NotePropertyName ContextLength -NotePropertyValue $probe.context_length
    $entry | Add-Member -NotePropertyName MmprojFile -NotePropertyValue $mmprojFile
    $visionText = if ($mmprojFile -ne 'None') { 'on' } else { 'off' }
    Write-Good ("{0}: native context {1} tokens, MTP {2}, vision {3}" -f $entry.ModelFile, $probe.context_length, $mtpMode, $visionText)
    $installedList += $entry
}

# Keep profiles installed earlier but not part of this run.
if (-not $Update) {
    foreach ($key in $previous.Keys) {
        if ($profiles -contains $key) { continue }
        $prev = $previous[$key]
        if (Test-Path (Join-Path $ModelsDir $prev.model_file)) {
            $installedList += [pscustomobject]@{
                Profile = $key; ModelFile = $prev.model_file
                LocalParts = @($prev.model_parts | ForEach-Object { Join-Path $ModelsDir $_ })
                Repo = $prev.repo; Quant = $prev.quant; MtpMode = $prev.mtp_mode; DraftFile = $prev.draft_file
                ContextLength = $prev.context_length
                MmprojFile = $(if ($UseVision -and $prev.PSObject.Properties['mmproj_file'] -and $prev.mmproj_file) { $prev.mmproj_file } else { 'None' })
            }
        }
    }
}

# ---------------------------------------------------------------------------
# llama.cpp for Qwen4
# ---------------------------------------------------------------------------
if ($installedList.Count -eq 0) { Stop-Install 'No model is installed yet. Run INSTALL.bat and pick a model.' }
$llamaList = @($installedList | Where-Object { Test-LlamaProfile $_.Profile })
$textgenList = @($installedList | Where-Object { -not (Test-LlamaProfile $_.Profile) })
$LlamaCppTag = $null
$TextGenRunsQwen4 = $false
if ($llamaList.Count -gt 0) {
    $LlamaCppTag = Install-LlamaCpp
    if ($TextGenLlama -eq 'own') { Restore-TextGenLlamaCpp $AppDir }
    else { $TextGenRunsQwen4 = Set-TextGenLlamaCpp $AppDir }
    foreach ($entry in $llamaList) {
        $server = Get-LlamaServerArgs $entry $Catalog[$entry.Profile]
        $entry | Add-Member -NotePropertyName ServerArgs -NotePropertyValue $server.Args -Force
        $entry | Add-Member -NotePropertyName Server -NotePropertyValue $server -Force
    }
}
elseif ($TextGenLlama -eq 'own') { Restore-TextGenLlamaCpp $AppDir }

# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------
Write-Step 'Writing the TextGen settings'
$textgenNames = @($textgenList | ForEach-Object { $_.Profile })
$defaultProfile = @($DefaultOrder | Where-Object { $textgenNames -contains $_ })[0]
if (-not $defaultProfile -and $textgenList.Count -gt 0) { $defaultProfile = $textgenList[0].Profile }
# TextGen's own default model and sampling. With only Qwen4 installed, TextGen
# has no model of its own and START.bat starts Qwen4.
$textgenDefault = $defaultProfile
if (-not $defaultProfile) { $defaultProfile = $llamaList[0].Profile }
$defaultEntry = $installedList | Where-Object { $_.Profile -eq $textgenDefault } | Select-Object -First 1
$defaultSpec = if ($textgenDefault) { $Catalog[$textgenDefault] } else { $Catalog['best'] }

$modelConfigs = @()
$maxCtx = 0
# Tuned Model-tab settings for every model TextGen can load (Qwen4 too once it
# runs the newer llama.cpp). Qwen4's -bs is left out: TextGen can't retry without it.
$tgModelList = if ($TextGenRunsQwen4) { $installedList } else { $textgenList }
foreach ($entry in $tgModelList) {
    $spec = $Catalog[$entry.Profile]
    # -ContextSize, -CacheType and -DraftMax apply to the models picked in this run.
    $picked = $profiles -contains $entry.Profile
    $ctx = if ($picked -and $ContextSize -gt 0) { $ContextSize } else { $spec.CtxSize }
    if ($entry.ContextLength -and [int]$entry.ContextLength -gt 0 -and $ctx -gt [int]$entry.ContextLength) { $ctx = [int]$entry.ContextLength }
    if ($ctx -gt $maxCtx) { $maxCtx = $ctx }
    $cache = if ($picked -and $CacheType) { $CacheType } else { $spec.CacheType }
    $depth = if ($picked -and $DraftMax -gt 0) { $DraftMax } else { $spec.DraftMax }
    $settings = [ordered]@{
        loader      = 'llama.cpp'
        gpu_layers  = -1          # auto: all layers on the GPU when they fit
        fit_target  = $spec.FitTarget
        ctx_size    = $ctx
        cache_type  = $cache
        parallel    = 1           # one chat at full speed; MTP gains vanish with more slots
        batch_size  = 1024
        ubatch_size = 1024
        spec_type   = $(if ($entry.MtpMode -eq 'off') { 'none' } else { 'draft-mtp' })
        model_draft = $entry.DraftFile
        mmproj      = $entry.MmprojFile   # vision projector in user_data\mmproj, or 'None'
    }
    if ($depth -gt 0) { $settings['draft_max'] = $depth }
    if ($spec.TextGenExtraFlags) { $settings['extra_flags'] = $spec.TextGenExtraFlags }
    $modelConfigs += [ordered]@{ file = $entry.ModelFile; settings = $settings }
}

$templateCompat = Install-TemplateCompat $UserData
$h3Tab = Install-H3Tab $UserData

if ($maxCtx -eq 0) { $maxCtx = 131072 }
$cmdFlags = @()
if ($defaultEntry) { $cmdFlags += @("--model $($defaultEntry.ModelFile)", '') }
$cmdFlags += @(
    "# Defaults for API clients that send no sampling settings ($($defaultSpec.Short), preset '$($defaultSpec.Preset)').",
    "# The OpenAI/Anthropic-compatible API: http://127.0.0.1:$TextGenApiPort/v1 on this PC, and /v1 on the web UI",
    '# address for other devices (no password unless the installer ran with -NoOpenApi). START.bat sets the port.',
    "--temperature $($defaultSpec.Sampling.temperature)",
    "--top-p $($defaultSpec.Sampling.top_p)",
    "--top-k $($defaultSpec.Sampling.top_k)",
    "--min-p $($defaultSpec.Sampling.min_p)",
    "--presence-penalty $($defaultSpec.Sampling.presence_penalty)"
)
$extensions = @()
if ($templateCompat) {
    $cmdFlags += @('', '# template_compat (user_data\extensions\template_compat): lets TextGen use Qwen4''s chat template,',
        '# stops Qwen4 ending long replies early and caps its thinking (template_compat-thinking_budget in settings.yaml).')
    $extensions += 'template_compat'
}
if ($h3Tab) {
    $cmdFlags += @('', '# h3_prompts (user_data\extensions\h3_prompts): the MiniMax H3 tab, writes MiniMax H3 video prompts.')
    $extensions += 'h3_prompts'
}
if ($extensions.Count -gt 0) { $cmdFlags += "--extensions $($extensions -join ' ')" }

$uiSettings = [ordered]@{
    mode                = 'instruct'
    preset              = $defaultSpec.Preset
    enable_thinking     = $true
    auto_max_new_tokens = $true
    max_new_tokens      = 32768
    max_new_tokens_max  = [math]::Max(131072, $maxCtx)
    truncation_length   = $maxCtx
}
foreach ($k in $defaultSpec.Sampling.Keys) { $uiSettings[$k] = $defaultSpec.Sampling[$k] }
# Most tokens Qwen4 may think in TextGen before template_compat closes the
# thinking (0 = no cap). Only added when missing, so a changed value stays.
if ($templateCompat) { $uiSettings['template_compat-thinking_budget'] = 16384 }

$config = [ordered]@{
    user_data_dir  = $UserData
    presets_src    = $PresetsSrc
    models         = $modelConfigs
    cmd_flags      = $cmdFlags
    settings       = $uiSettings
    reset_settings = [bool]$ResetSettings
    # On -Update keep loader values the user changed in the UI; a normal run re-applies the tuned values.
    model_settings_mode = $(if ($Update) { 'fill' } else { 'overwrite' })
}
$configPath = Join-Path $SetupDir 'last-config.json'
Write-Utf8NoBom $configPath ($config | ConvertTo-Json -Depth 10)
$result = Invoke-Helper $Python $Helper @('configure', $configPath)
if (-not $result.ok) { Stop-Install "Writing the settings failed: $($result.error)" }
foreach ($line in $result.report) { Write-Good $line }

Write-Step $(if ($IsLocalOnly) { 'Password (this PC only)' } else { 'Network access and password' })
$Gate = Join-Path $SetupDir 'scripts\lan_gate.py'
$GateConfig = Join-Path $UserData 'lan-gate.json'
$listenHost = if ($IsLocalOnly) { '127.0.0.1' } else { '0.0.0.0' }
$upstreamPort = $WebPort + 1
$openApiFlag = if ($UseOpenApi) { 'on' } else { 'off' }
& $Python -I -X utf8 $Gate --config $GateConfig --init --listen-host $listenHost --listen-port $WebPort --upstream-port $upstreamPort --api-port $TextGenApiPort --open-api $openApiFlag
if ($LASTEXITCODE -ne 0) { Stop-Install "Could not write $GateConfig." }
if ($UseOpenApi) { Write-Good 'API open without the password (loading/unloading models still needs it). -NoOpenApi closes it.' }
else { Write-Good 'API behind the password (-OpenApi opens it for apps on other devices).' }

$GeneratedPassword = $null
& $Python -I -X utf8 $Gate --config $GateConfig --has-password
if ($LASTEXITCODE -eq 0 -and -not $ChangePassword) {
    Write-Good 'A password is set (SET-PASSWORD.bat changes it)'
}
elseif ($Yes -and -not $ChangePassword) {
    $generated = @(& $Python -I -X utf8 $Gate --config $GateConfig --generate-password)
    if ($LASTEXITCODE -ne 0) { Stop-Install 'Could not set the password.' }
    $GeneratedPassword = (($generated -match 'Generated password:') | Select-Object -First 1) -replace '^.*Generated password:\s*', ''
    Write-Good "Generated password: $GeneratedPassword  (change it with SET-PASSWORD.bat)"
}
else {
    & $Python -I -X utf8 $Gate --config $GateConfig --set-password
    if ($LASTEXITCODE -ne 0) { Stop-Install 'No password was set. Run the installer again to choose one.' }
}

$firewallRule = Get-SavedSetting 'firewall_rule'
if ($IsLocalOnly) {
    Write-Good "Local only: http://127.0.0.1:$WebPort works on this PC; other devices cannot connect."
}
else {
    if ($NoFirewallRule) { Write-Note 'Skipping the firewall rule (-NoFirewallRule).' }
    else { $firewallRule = Set-FirewallRule $Python $WebPort }
    Test-NetworkProfile
}

# Remember what was installed, for UPDATE.bat and later runs.
$stateOut = [ordered]@{
    script_version = $ScriptVersion
    textgen_dir    = (Split-Path $TextGenDir -Leaf)
    cuda           = $Cuda
    quant          = $Quant
    port           = $WebPort
    local_only     = $IsLocalOnly
    open_browser   = $DoOpenBrowser
    vision         = $UseVision
    open_api       = $UseOpenApi
    textgen_llama_cpp = $TextGenLlama
    api_port       = $TextGenApiPort
    llama_cpp      = $LlamaCppTag
    firewall_rule  = $firewallRule
    installed      = @()
}
foreach ($e in $installedList) {
    $partNames = @()
    foreach ($partPath in @($e.LocalParts)) { $partNames += (Split-Path $partPath -Leaf) }
    $stateOut.installed += , ([ordered]@{
            profile        = $e.Profile
            model_file     = $e.ModelFile
            model_parts    = $partNames
            repo           = $e.Repo
            quant          = $e.Quant
            mtp_mode       = $e.MtpMode
            draft_file     = $e.DraftFile
            context_length = $e.ContextLength
            mmproj_file    = $e.MmprojFile
        })
}
Write-Utf8NoBom $StatePath ($stateOut | ConvertTo-Json -Depth 10)

Write-Step 'Creating launchers'
Write-Launchers $TextGenDir $AppDir $installedList $defaultProfile
Remove-OldVersions $TextGenDir

# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------
Write-Host ''
Write-Host '  ================================================================' -ForegroundColor Green
Write-Host '   Done.' -ForegroundColor Green
Write-Host '  ================================================================' -ForegroundColor Green
foreach ($entry in $llamaList) {
    $spec = $Catalog[$entry.Profile]
    $srv = $entry.Server
    Write-Host ("   {0,-8} {1}" -f $entry.Profile.ToUpper(), $entry.ModelFile)
    $mtpText = if ($srv.Depth -gt 0) { "MTP $($entry.MtpMode) (depth $($srv.Depth))" } else { 'MTP off' }
    Write-Host ("            llama.cpp {0}, context {1:N0} tokens, KV cache {2}, {3}, expected {4}" -f $LlamaCppTag, $srv.Ctx, $srv.Cache, $mtpText, $spec.Speed)
    if ($entry.MmprojFile -ne 'None') { Write-Host "            vision on: attach images in the chat ($($entry.MmprojFile))" }
    else { Write-Host '            vision off (text only)' }
    Write-Host "            start it with START-$($entry.Profile).bat; its chat page is llama.cpp's own"
    if ($TextGenRunsQwen4) { Write-Host "            or load $($entry.ModelFile) in TextGen's Model tab (settings already tuned)" }
}
foreach ($entry in $textgenList) {
    $spec = $Catalog[$entry.Profile]
    $cfg = ($modelConfigs | Where-Object { $_.file -eq $entry.ModelFile } | Select-Object -First 1).settings
    Write-Host ("   {0,-8} {1}" -f $entry.Profile.ToUpper(), $entry.ModelFile)
    $mtpText = if ($entry.MtpMode -ne 'off') { "MTP $($entry.MtpMode) (depth $($cfg.draft_max))" } elseif ($spec.Mtp) { 'MTP off' } else { 'no MTP (none for this model)' }
    Write-Host ("            context {0:N0} tokens, KV cache {1}, {2}, expected {3}" -f $cfg.ctx_size, $cfg.cache_type, $mtpText, $spec.Speed)
    if ($entry.MmprojFile -ne 'None') { Write-Host "            vision on: attach images in the chat ($($entry.MmprojFile))" }
    else { Write-Host '            vision off (text only)' }
    Write-Host "            sampler preset: $($spec.Preset)"
    if ($spec.Terms) {
        Write-Host '            For research and development: check its answers, it is not a doctor.' -ForegroundColor Yellow
        Write-Host "            Terms of use: $($spec.Terms)"
    }
}
Write-Host ''
Write-Host "   Start:    $InstallDir\START.bat  (or the desktop shortcut). Keep its window open."
foreach ($entry in $installedList) {
    if ($entry.Profile -ne $defaultProfile -or (Test-LlamaProfile $entry.Profile)) { Write-Host "             START-$($entry.Profile).bat starts $($Catalog[$entry.Profile].Short) (one model at a time)." }
}
Write-Host '   Then open it in any browser (nothing opens by itself):'
& $Python -I -X utf8 $Gate --config $GateConfig --print-urls
Write-Host "   Password: asked once per browser; tick 'Remember me' to skip it after that."
if ($GeneratedPassword) { Write-Host "             Yours is: $GeneratedPassword" -ForegroundColor Yellow }
Write-Host "             SET-PASSWORD.bat changes it. Sign a browser out: <address>/__tg5090/logout"
Write-Host "   Update:   $InstallDir\UPDATE.bat"
if ($UseOpenApi) {
    Write-Host '   API:      the "API, no password" address above works from any device on your network'
    Write-Host "             (any API key is accepted). On this PC TextGen also answers on http://127.0.0.1:$TextGenApiPort/v1"
}
else {
    Write-Host "   API:      http://127.0.0.1:$TextGenApiPort/v1 on this PC; other devices need the password (-OpenApi opens it)."
}
if ($h3Tab) { Write-Host '   H3 tab:   the "MiniMax H3" tab writes MiniMax H3 video prompts with the loaded model.' }
Write-Host ''
Write-Host '   For full speed, set NVIDIA Control Panel > Manage 3D settings >' -ForegroundColor Yellow
Write-Host '   "CUDA - Sysmem Fallback Policy" to "Prefer No Sysmem Fallback" (see README).' -ForegroundColor Yellow
Write-Host ''

if (-not $Yes) {
    $go = Read-Choice '  Start it now? (y/n)' @('y', 'n', 'yes', 'no') 'y'
    if ($go -like 'y*') { Start-Process -FilePath (Join-Path $InstallDir 'START.bat') -WorkingDirectory $InstallDir }
}

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ServerDir = Split-Path -Parent $ScriptDir
$BridgeScript = Join-Path $ServerDir "latex_bridge.py"

$PythonBin = $null
if (Get-Command python -ErrorAction SilentlyContinue) {
    $PythonBin = "python"
} elseif (Get-Command python3 -ErrorAction SilentlyContinue) {
    $PythonBin = "python3"
} elseif (Get-Command py -ErrorAction SilentlyContinue) {
    $PythonBin = "py"
} else {
    Write-Host "Erro: Python 3 nao encontrado no PATH." -ForegroundColor Red
    Write-Host "Instale via winget: winget install --id Python.Python.3.13"
    exit 1
}

$FoundEngine = $false
foreach ($tool in @("pdflatex", "xelatex", "lualatex", "latexmk", "tectonic")) {
    if (Get-Command $tool -ErrorAction SilentlyContinue) {
        $FoundEngine = $true
    }
}

if (-not $FoundEngine) {
    Write-Host "Aviso: nenhum compilador TeX encontrado no PATH." -ForegroundColor Yellow
    Write-Host "Instale MiKTeX, TeX Live ou Tectonic."
    Write-Host ""
}

foreach ($tool in @("bibtex", "biber", "synctex")) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        Write-Host "Info: $tool nao encontrado (opcional)."
    }
}

$Port = if ($env:LATEX_BRIDGE_PORT) { $env:LATEX_BRIDGE_PORT } else { "8766" }
Write-Host "Iniciando servidor PaperDash LaTeX Bridge na porta $Port..."
& $PythonBin $BridgeScript

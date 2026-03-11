$ErrorActionPreference = "Stop"
$filesDir = Join-Path $PSScriptRoot ".." "files"
$outputPath = Join-Path $PSScriptRoot "output" "vocab_inserts.sql"

$wordMap = @{}

function Add-Word($word, $definition, $difficulty, $source) {
    $word = $word.ToLower().Trim()
    if (-not $word -or -not $definition -or $word.Length -lt 2) { return }
    if ($wordMap.ContainsKey($word)) {
        if ($definition.Length -gt $wordMap[$word].definition.Length) {
            $wordMap[$word].definition = $definition
        }
    } else {
        $wordMap[$word] = @{ definition = $definition; difficulty_tier = $difficulty; source = $source }
    }
}

function Parse-PipeFile($path, $difficulty, $source) {
    $lines = Get-Content $path -Encoding UTF8
    foreach ($line in $lines) {
        $t = $line.Trim()
        if (-not $t -or $t.StartsWith('#') -or $t.StartsWith('=') -or $t.StartsWith('-') -or $t.StartsWith('Source:') -or $t.StartsWith('NOTE:') -or $t.StartsWith('Format:')) { continue }
        if ($t -notmatch '\|') { continue }
        $parts = $t -split '\|', 2
        $w = $parts[0].Trim(); $d = $parts[1].Trim()
        if (-not $w -or -not $d) { continue }
        if ($w -match '^\d+\.') { continue }
        if ($w -cmatch '^[A-Z\s]{10,}$') { continue }
        Add-Word $w $d $difficulty $source
    }
}

# 1. Barron's
Parse-PipeFile (Join-Path $filesDir "barrons_333_words.txt") "common" "barrons_333"

# 2. Manhattan Essential
Parse-PipeFile (Join-Path $filesDir "manhattan_500_essential_words.txt") "common" "manhattan_essential"

# 3. Manhattan Advanced
Parse-PipeFile (Join-Path $filesDir "manhattan_500_advanced_words.txt") "advanced" "manhattan_advanced"

# 4. Magoosh - section-aware
$magooshLines = Get-Content (Join-Path $filesDir "magoosh_gre_vocabulary.txt") -Encoding UTF8
$section = $null
foreach ($line in $magooshLines) {
    $t = $line.Trim()
    if ($t -match 'BASIC\s+WORDS') { $section = 'basic'; continue }
    if ($t -match 'COMMON.*WORDS') { $section = 'common'; continue }
    if ($t -match 'ADVANCED\s+WORDS') { $section = 'advanced'; continue }
    if (-not $t -or $t.StartsWith('=') -or $t.StartsWith('#') -or $t.StartsWith('Source:') -or $t.StartsWith('Organized') -or $t.StartsWith('Format:')) { continue }
    if ($t -notmatch '\|') { continue }
    $parts = $t -split '\|', 2
    $w = $parts[0].Trim(); $d = $parts[1].Trim()
    if (-not $w -or -not $d) { continue }
    $diff = if ($section) { $section } else { 'common' }
    Add-Word $w $d $diff "magoosh"
}

# 5. GregMAT - group-aware
$gregLines = Get-Content (Join-Path $filesDir "gregmat_vocabulary.txt") -Encoding UTF8
$gregGroup = 0; $inMeaning = $false
foreach ($line in $gregLines) {
    $t = $line.Trim()
    if ($t -match '^##\s+MEANING\s+GROUP' -or $t -match '^#\s+PART\s+2') { $inMeaning = $true; continue }
    if ($inMeaning) { continue }
    if ($t -match '^##\s+GROUP\s+(\d+)') { $gregGroup = [int]$Matches[1]; continue }
    if (-not $t -or $t.StartsWith('#') -or $t.StartsWith('=')) { continue }
    if ($t -notmatch '\|') { continue }
    $parts = $t -split '\|', 2
    $w = $parts[0].Trim(); $d = $parts[1].Trim()
    if (-not $w -or -not $d) { continue }
    $diff = if ($gregGroup -le 15) { 'common' } else { 'advanced' }
    Add-Word $w $d $diff "gregmat"
}

# 6. Manhattan Review - mixed formats
$manRevLines = Get-Content (Join-Path $filesDir "manhattan_review_flashcards.txt") -Encoding UTF8
foreach ($line in $manRevLines) {
    $t = $line.Trim()
    if (-not $t) { continue }
    if ($t.StartsWith('=') -or $t.StartsWith('-') -or $t.StartsWith('Source:') -or $t.StartsWith('NOTE:') -or $t.StartsWith('The ') -or $t.StartsWith('Each ') -or $t.StartsWith('To ') -or $t.StartsWith('https:')) { continue }
    if ($t -cmatch '^[A-Z\s]{10,}$') { continue }
    if ($t -match '^(BASIC|MEDIUM|TRICKY|ADDITIONAL|COMMON)\s') { continue }
    # Numbered: "1. Word - definition"
    if ($t -match '^\d+\.\s+([A-Za-z]+(?:\s[a-z]+)?)\s+-\s+(.+)$') {
        Add-Word $Matches[1] $Matches[2] "common" "manhattan_review"
        continue
    }
    # "Word - definition"
    if ($t -match '^([A-Z][a-z]+(?:\s[a-z]+)?)\s+-\s+(.+)$') {
        Add-Word $Matches[1] $Matches[2] "common" "manhattan_review"
        continue
    }
}

# Generate SQL
$sorted = $wordMap.GetEnumerator() | Sort-Object Name
$total = $sorted.Count

$sb = [System.Text.StringBuilder]::new()
[void]$sb.AppendLine("-- AXIOM Vocabulary INSERT statements")
[void]$sb.AppendLine("-- Auto-generated from 6 GRE vocabulary source files")
[void]$sb.AppendLine("-- Total unique words: $total")
[void]$sb.AppendLine("-- Generated: $(Get-Date -Format 'yyyy-MM-ddTHH:mm:ss')")
[void]$sb.AppendLine("")

$batchSize = 100
$items = @($sorted)
for ($i = 0; $i -lt $items.Count; $i += $batchSize) {
    $end = [Math]::Min($i + $batchSize, $items.Count)
    [void]$sb.AppendLine("INSERT INTO vocabulary (word, definition, difficulty_tier, source) VALUES")
    for ($j = $i; $j -lt $end; $j++) {
        $entry = $items[$j]
        $w = $entry.Name -replace "'", "''"
        $d = $entry.Value.definition -replace "'", "''"
        $tier = $entry.Value.difficulty_tier
        $src = $entry.Value.source
        $comma = if ($j -lt $end - 1) { "," } else { "" }
        [void]$sb.AppendLine("  ('$w', '$d', '$tier', '$src')$comma")
    }
    [void]$sb.AppendLine("ON CONFLICT (word) DO NOTHING;")
    [void]$sb.AppendLine("")
}

[void]$sb.AppendLine("SELECT COUNT(*) as total_vocab FROM vocabulary;")

[System.IO.File]::WriteAllText($outputPath, $sb.ToString(), [System.Text.Encoding]::UTF8)

# Stats
$tierCounts = @{}; $sourceCounts = @{}
foreach ($entry in $wordMap.GetEnumerator()) {
    $t = $entry.Value.difficulty_tier; $s = $entry.Value.source
    $tierCounts[$t] = ($tierCounts[$t] ?? 0) + 1
    $sourceCounts[$s] = ($sourceCounts[$s] ?? 0) + 1
}
Write-Host "Total unique words: $total"
Write-Host "By tier:"
$tierCounts.GetEnumerator() | Sort-Object Name | ForEach-Object { Write-Host "  $($_.Name): $($_.Value)" }
Write-Host "By source:"
$sourceCounts.GetEnumerator() | Sort-Object Value -Descending | ForEach-Object { Write-Host "  $($_.Name): $($_.Value)" }
Write-Host "Output: $outputPath"

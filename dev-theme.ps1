<#
本地开发入口：每次基于「线上已发布主题」复制一份临时开发主题，再 shopify theme dev 到这份副本上。

为什么不直接 shopify theme dev --theme <固定ID>：
  固定 ID 的主题一旦交给运营验收，theme dev 启动时的全量同步会把本地
  settings_data / templates JSON 覆盖到运营在编辑器里改过的配置上。

流程：
  1. 删除当前分支上一次留下的临时主题（名称 dev-tmp-<分支>，仅限 unpublished）
     —— 店铺主题数量接近上限，必须一用一清
  2. 查线上（role=live）主题 → shopify theme duplicate 出 dev-tmp-<分支>
  3. 等副本处理完成后 shopify theme dev --theme <副本ID>
     - 忽略 config/settings_data.json、header/footer-group.json（保留线上运营配置，与 push-theme.ps1 一致）
     - --nodelete：不删除副本里本地没有的文件
     - templates/*.json 仍按本地同步（新 section 需要），只影响这份临时副本

用法：
  .\dev-theme.ps1                    # 默认端口 9292
  .\dev-theme.ps1 -Port 9393
  .\dev-theme.ps1 -Reuse             # 不重新复制，直接复用当前分支已有的临时主题
  .\dev-theme.ps1 -Clean             # 只删除当前分支的临时主题，不启动 dev
#>

param(
    [string]$Store = "moody-tiger-athletics.myshopify.com",
    [int]$Port = 9292,
    [switch]$Reuse,
    [switch]$Clean
)

# 不用 Stop：PS 5.1 会把 shopify CLI 写到 stderr 的诊断信息当成异常；失败靠 $LASTEXITCODE + throw
$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$Prefix = "dev-tmp-"

function Get-StoreThemes {
    $raw = & shopify theme list --store $Store --json --no-color 2>$null
    if ($LASTEXITCODE -ne 0) { throw "shopify theme list 失败" }
    return ((($raw -join "`n") | ConvertFrom-Json).themes)
}

$branch = (& git branch --show-current).Trim()
if (-not $branch) { throw "无法获取当前 git 分支" }
$themeName = $Prefix + ($branch -replace '[^A-Za-z0-9_-]', '-')
if ($themeName.Length -gt 50) { $themeName = $themeName.Substring(0, 50) }

Write-Host "分支: $branch  →  临时主题名: $themeName"

$themes = Get-StoreThemes
$existing = @($themes | Where-Object { $_.name -eq $themeName -and $_.role -eq "unpublished" })

if ($Reuse -and -not $Clean -and $existing.Count -gt 0) {
    $devThemeId = $existing[0].id
    Write-Host "复用已有临时主题 $devThemeId"
}
else {
    foreach ($t in $existing) {
        Write-Host "删除上一次的临时主题 $($t.id) ($($t.name))"
        & shopify theme delete --store $Store --theme $t.id --force --no-color
        if ($LASTEXITCODE -ne 0) { throw "删除主题 $($t.id) 失败" }
    }

    if ($Clean) { Write-Host "已清理，未启动 dev。"; return }

    $live = @($themes | Where-Object { $_.role -eq "live" })
    if ($live.Count -ne 1) { throw "没有找到唯一的线上主题" }
    Write-Host "线上主题: $($live[0].id) ($($live[0].name))，开始复制…"

    $dupRaw = & shopify theme duplicate --store $Store --theme $live[0].id --name $themeName --force --json --no-color 2>$null
    if ($LASTEXITCODE -ne 0) { throw "shopify theme duplicate 失败（店铺主题数量可能已达上限）" }
    $dup = ($dupRaw -join "`n") | ConvertFrom-Json
    if ($dup.environments) { $dup = $dup.environments[0].result }
    elseif ($dup.result) { $dup = $dup.result }
    $devThemeId = $dup.theme.id
    if (-not $devThemeId) { throw "未能从 duplicate 输出中解析出新主题 ID：$dupRaw" }
    Write-Host "已复制为临时主题 $devThemeId"

    # 复制是异步的，等 processing 结束再起 dev
    for ($i = 0; $i -lt 60; $i++) {
        $t = Get-StoreThemes | Where-Object { $_.id -eq $devThemeId }
        if ($t -and -not $t.processing) { break }
        Start-Sleep -Seconds 5
    }
}

Write-Host "启动 shopify theme dev --theme $devThemeId --port $Port"
& shopify theme dev --store $Store --theme $devThemeId --port $Port --nodelete `
    --ignore "config/settings_data.json" `
    --ignore "sections/header-group.json" `
    --ignore "sections/footer-group.json"

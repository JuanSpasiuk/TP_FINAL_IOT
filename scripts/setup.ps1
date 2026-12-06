$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$envPath = Join-Path $root '.env'
if (Test-Path -LiteralPath $envPath) { throw '.env ya existe; no se sobrescribió. Revísalo manualmente antes de continuar.' }
$docker = Get-Command docker -ErrorAction SilentlyContinue
if (-not $docker) { throw 'Docker CLI no está disponible.' }
& docker info --format '{{.ServerVersion}}' *> $null
if ($LASTEXITCODE -ne 0) { throw 'Docker Engine no responde. Inicia Docker Desktop y vuelve a ejecutar este script.' }

function New-UrlSafeSecret([int]$byteCount = 48) {
    $bytes = [byte[]]::new($byteCount)
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    } finally {
        $rng.Dispose()
    }
    [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
}

$image = 'gestor-pedidos-nodered:5.0.10-24'
Write-Host 'Construyendo la imagen fijada de Node-RED para generar el hash del editor...'
& docker build --tag $image --file (Join-Path $root 'nodered\Dockerfile') (Join-Path $root 'nodered')
if ($LASTEXITCODE -ne 0) { throw 'Falló la construcción de Node-RED; no se creó .env.' }

$adminPassword = New-UrlSafeSecret 24
$hash = $adminPassword | & docker run --rm -i --entrypoint node $image /opt/gestor-deps/hash-password.cjs
if ($LASTEXITCODE -ne 0 -or -not $hash -or $hash -notmatch '^\$2[aby]\$12\$') { throw 'No se pudo generar el hash bcrypt; .env no fue creado.' }

$values = [ordered]@{
    COMPOSE_PROJECT_NAME = 'gestor-pedidos-whatsapp'
    TZ = 'America/Argentina/Cordoba'
    DOMAIN = 'localhost'
    CADDYFILE_PATH = './caddy/Caddyfile.local'
    PUBLIC_BIND_ADDRESS = '127.0.0.1'
    HTTP_PORT = '8080'
    HTTPS_PORT = '8443'
    NODE_RED_PORT = '1880'
    EVOLUTION_PORT = '8081'
    EVOLUTION_SERVER_URL = 'http://localhost:8081'
    SESSION_COOKIE_SECURE = 'false'
    POSTGRES_USER = 'postgres'
    POSTGRES_PASSWORD = (New-UrlSafeSecret)
    BUSINESS_APP_PASSWORD = (New-UrlSafeSecret)
    BUSINESS_MIGRATOR_PASSWORD = (New-UrlSafeSecret)
    EVOLUTION_DB_PASSWORD = (New-UrlSafeSecret)
    REDIS_PASSWORD = (New-UrlSafeSecret)
    EVOLUTION_API_KEY = (New-UrlSafeSecret)
    EVOLUTION_WEBHOOK_TOKEN = (New-UrlSafeSecret)
    EVOLUTION_INSTANCE_NAME = 'gestor-pedidos'
    EVOLUTION_SEND_ENABLED = 'false'
    NODE_RED_CREDENTIAL_SECRET = (New-UrlSafeSecret 64)
    NODE_RED_ADMIN_USER = 'admin'
    NODE_RED_ADMIN_PASSWORD_HASH = $hash.Trim()
}
$body = ($values.GetEnumerator() | ForEach-Object {
    if ($_.Key -eq 'NODE_RED_ADMIN_PASSWORD_HASH') { "{0}='{1}'" -f $_.Key, $_.Value }
    else { '{0}={1}' -f $_.Key, $_.Value }
}) -join "`n"
$encoding = [System.Text.UTF8Encoding]::new($false)
[System.IO.File]::WriteAllText($envPath, $body + "`n", $encoding)
try {
    $acl = Get-Acl -LiteralPath $envPath
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($sidText in @([System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value, 'S-1-5-18', 'S-1-5-32-544')) {
        $sid = [System.Security.Principal.SecurityIdentifier]::new($sidText)
        $account = $sid.Translate([System.Security.Principal.NTAccount])
        $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($account, 'FullControl', 'Allow')
        $acl.SetAccessRule($rule)
    }
    Set-Acl -LiteralPath $envPath -AclObject $acl
} catch {
    Remove-Item -LiteralPath $envPath -Force
    throw "No se pudieron restringir permisos de .env; se eliminó el archivo nuevo. $($_.Exception.Message)"
}
Write-Host ''
Write-Host 'Configuración creada en .env con permisos restringidos.'
Write-Host 'Usuario del editor Node-RED: admin'
Write-Host "Contraseña inicial del editor (guárdala ahora): $adminPassword"
Write-Host 'No compartas ni subas .env. Evolution API queda limitada a localhost y la red interna.'

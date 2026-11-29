# Create a new private directory, or verify the ACL of existing state without changing it.
$ErrorActionPreference = 'Stop'
$path = $env:PROSEMAP_PRIVATE_DIRECTORY
$user = [Security.Principal.WindowsIdentity]::GetCurrent().User
$allowed = @($user.Value, 'S-1-5-18', 'S-1-5-32-544') | Select-Object -Unique
if (-not [IO.Directory]::Exists($path)) {
    $acl = New-Object Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($sid in $allowed) {
        $identity = [Security.Principal.SecurityIdentifier]::new($sid)
        $rule = [Security.AccessControl.FileSystemAccessRule]::new($identity, 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow')
        $acl.AddAccessRule($rule)
    }
    [IO.Directory]::CreateDirectory($path, $acl) | Out-Null
}
foreach ($item in @($path, "$path\rooms.sqlite", "$path\rooms.sqlite-wal", "$path\rooms.sqlite-shm", "$path\create.key")) {
    if (-not (Test-Path -LiteralPath $item)) { continue }
    if ((Get-Item -Force -LiteralPath $item).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw 'Private server state must use regular directories and files.'
    }
    $acl = Get-Acl -LiteralPath $item
    $rules = $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])
    if ($allowed -notcontains $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -or -not $rules.Count) {
        throw 'Check ownership and permissions on the private server state.'
    }
    foreach ($rule in $rules) {
        if ($rule.AccessControlType -eq 'Allow' -and $allowed -notcontains $rule.IdentityReference.Value) {
            throw 'Private server state may grant access only to the service account, SYSTEM and Administrators.'
        }
    }
}

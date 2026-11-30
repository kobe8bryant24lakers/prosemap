# Create a new private directory, or verify the ACL of existing state without changing it.
$ErrorActionPreference = 'Stop'
$path = $env:PROSEMAP_PRIVATE_DIRECTORY
$user = [Security.Principal.WindowsIdentity]::GetCurrent().User
$allowed = [Collections.Generic.HashSet[string]]::new()
foreach ($sid in @($user.Value, 'S-1-5-18', 'S-1-5-32-544')) { [void]$allowed.Add($sid) }
# Use Windows PowerShell's .NET Framework ACL APIs directly. Loading command
# modules in a freshly launched desktop helper can delay its first response.
if (-not [IO.Directory]::Exists($path)) {
    $acl = [Security.AccessControl.DirectorySecurity]::new()
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($sid in $allowed) {
        $identity = [Security.Principal.SecurityIdentifier]::new($sid)
        $rule = [Security.AccessControl.FileSystemAccessRule]::new($identity, 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow')
        $acl.AddAccessRule($rule)
    }
    [void][IO.Directory]::CreateDirectory($path, $acl)
}
foreach ($item in @($path, "$path\rooms.sqlite", "$path\rooms.sqlite-wal", "$path\rooms.sqlite-shm", "$path\create.key")) {
    try { $attributes = [IO.File]::GetAttributes($item) }
    catch {
        $cause = $_.Exception.GetBaseException()
        if ($item -ne $path -and ($cause -is [IO.FileNotFoundException] -or $cause -is [IO.DirectoryNotFoundException])) { continue }
        throw
    }
    $isDirectory = [bool]($attributes -band [IO.FileAttributes]::Directory)
    if (($attributes -band [IO.FileAttributes]::ReparsePoint) -or $isDirectory -ne ($item -eq $path)) {
        throw 'Private server state must use regular directories and files.'
    }
    $acl = if ($isDirectory) { [IO.Directory]::GetAccessControl($item) } else { [IO.File]::GetAccessControl($item) }
    $rules = $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])
    if (-not $allowed.Contains($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value) -or -not $rules.Count) {
        throw 'Check ownership and permissions on the private server state.'
    }
    foreach ($rule in $rules) {
        if ($rule.AccessControlType -eq 'Allow' -and -not $allowed.Contains($rule.IdentityReference.Value)) {
            throw 'Private server state may grant access only to the service account, SYSTEM and Administrators.'
        }
    }
}

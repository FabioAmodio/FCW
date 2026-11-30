param([string]$Server = 'localhost')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$destination = Join-Path $root 'local-data'
$connection = New-Object System.Data.SqlClient.SqlConnection
$builder = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
$builder['Data Source'] = $Server
$builder['Initial Catalog'] = 'FCCommon'
$builder['Integrated Security'] = $true
$builder['Application Name'] = 'FCW read-only export'
$builder['Connect Timeout'] = 10
$connection.ConnectionString = $builder.ConnectionString
# Only SELECTs on historical tables; never call SetCurrentSeason or restore a backup.
$query = @'
SELECT 1 AS schemaVersion,
  CONVERT(varchar(33), SYSUTCDATETIME(), 127) + 'Z' AS generatedAt,
  JSON_QUERY((
    SELECT 'fc-' + s.idSeason AS id, s.Name AS label,
      CASE WHEN LEFT(s.idSeason, 2) >= '80' THEN 1900 ELSE 2000 END + CONVERT(int, LEFT(s.idSeason, 2)) AS startYear,
      'fc' AS source,
      JSON_QUERY((
        SELECT LOWER(LTRIM(RTRIM(q.Nome))) AS id, LTRIM(RTRIM(q.Nome)) AS name, -ISNULL(q.Penalizzazione, 0) AS penalty
        FROM dbo.SeasonSqrs q WHERE q.idSeason = s.idSeason ORDER BY q.Nome FOR JSON PATH
      )) AS teams,
      JSON_QUERY((
        SELECT p.Gior AS number, p.Gioc AS Giocata,
          JSON_QUERY((
            SELECT CONCAT(d.Gior, ':', LOWER(LTRIM(RTRIM(d.Casa))), ':', LOWER(LTRIM(RTRIM(d.Tras)))) AS id,
              LOWER(LTRIM(RTRIM(d.Casa))) AS home, LOWER(LTRIM(RTRIM(d.Tras))) AS away,
              d.Casa_F AS homeGoals, d.Tras_F AS awayGoals
            FROM dbo.SeasonPartDets d
            WHERE d.idSeason = p.idSeason AND d.Gior = p.Gior
            ORDER BY d.Casa, d.Tras FOR JSON PATH
          )) AS matches
        FROM dbo.SeasonParts p WHERE p.idSeason = s.idSeason ORDER BY p.Gior FOR JSON PATH
      )) AS matchdays
    FROM dbo.Seasons s ORDER BY s.[Order] FOR JSON PATH
  )) AS seasons
FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
'@
try {
  $connection.Open()
  $command = $connection.CreateCommand()
  $command.CommandText = $query
  $command.CommandTimeout = 30
  $reader = $command.ExecuteReader()
  $json = New-Object System.Text.StringBuilder
  while ($reader.Read()) { [void]$json.Append($reader.GetString(0)) }
  $reader.Dispose()
  [void](New-Item -ItemType Directory -Force -Path $destination)
  $file = Join-Path $destination 'fc-history.json'
  [System.IO.File]::WriteAllText($file, $json.ToString(), (New-Object System.Text.UTF8Encoding($false)))
  Write-Output 'Esportazione completata in local-data\fc-history.json (esclusa da Git). Importare nel browser per validarla.'
} finally {
  $connection.Dispose()
}

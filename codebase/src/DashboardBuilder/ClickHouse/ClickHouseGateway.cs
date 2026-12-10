using System.Globalization;
using System.Net;
using System.Text;
using ClickHouse.Client;
using ClickHouse.Client.ADO;
using ClickHouse.Client.Utility; // AddParameter extension
using DashboardBuilder.ClickHouse.Calc;
using Microsoft.Extensions.Caching.Memory;

namespace DashboardBuilder.ClickHouse;

/// <summary>
/// The one place SQL is run against ClickHouse. Everything here is <strong>read-only</strong>
/// (validate / introspect / bounded aggregate and join queries) — there is deliberately no DDL/DML path
/// (CLAUDE.md golden rule 1). Covers connection validation, schema introspection, distinct values and
/// the worksheet's aggregate queries.
/// </summary>
public sealed partial class ClickHouseGateway
{
    private readonly ILogger<ClickHouseGateway> _logger;

    private readonly IMemoryCache? _cache;
    public ClickHouseGateway(ILogger<ClickHouseGateway> logger, IMemoryCache? cache = null) { _logger = logger; _cache = cache; }

    /// <summary>How long a worksheet result is reused for the same server + user + request.</summary>
    internal static readonly TimeSpan CacheTtl = TimeSpan.FromSeconds(60);
    internal const double SampleFraction = 0.1;

    /// <summary>The cache key: server identity (never the password) + the request (minus Fresh) + the row cap.</summary>
    internal static string CacheKey(ClickHouseConnectionInfo info, QueryRequest req, int maxLimit) =>
        $"q|{info.Host}|{info.Port}|{info.User}|{info.Secure}|{maxLimit}|" + System.Text.Json.JsonSerializer.Serialize(req with { Fresh = null });

    /// <summary>
    /// Build the ADO.NET connection string. Contains the password, so the result is a secret:
    /// never log it or return it. TLS is selected with the HTTPS protocol (secure port 8443 —
    /// decision D10).
    /// </summary>
    internal static string BuildConnectionString(ClickHouseConnectionInfo info)
    {
        var builder = new ClickHouseConnectionStringBuilder
        {
            Host = info.Host,
            Port = (ushort)info.Port,
            Username = info.User,
            Password = info.Password,
            Protocol = info.Secure ? "https" : "http",
        };
        var connectionString = builder.ToString();
        // Database-level guards, sent with every query (`set_` keys become ClickHouse settings):
        //  readonly=2 — the server itself refuses DDL/DML, so golden rule 1 doesn't rest on our SQL
        //    builders alone (2, not 1, so the driver's own settings such as compression still apply);
        //  max_execution_time — a runaway query is stopped server-side before the HTTP timeout;
        //  cancel_http_readonly_queries_on_client_close — a superseded/aborted request kills its query;
        //  join_use_nulls — an outer join's unmatched side reads as NULL, as in MySQL and SQL generally (ClickHouse's default is the type's zero / ''). The app's own joins
        //    also say so in a SETTINGS clause; this covers a LEFT JOIN written inside a card's Edit SQL, which the app never sees. Inner joins are not affected.
        // A server that refuses a setting gets fewer (see NextGuards).
        return info.Guards switch
        {
            QueryGuards.Full => connectionString
                + ";set_readonly=2"
                + $";set_max_execution_time={MaxExecutionSeconds}"
                + ";set_cancel_http_readonly_queries_on_client_close=1"
                + ";set_join_use_nulls=1",
            QueryGuards.NoTimeLimit => connectionString
                + ";set_readonly=2"
                + ";set_cancel_http_readonly_queries_on_client_close=1"
                + ";set_join_use_nulls=1",
            QueryGuards.ReadOnly => connectionString + ";set_readonly=2",
            _ => connectionString,
        };
    }

    /// <summary>Server-side limit for any one query, in seconds. Shorter than
    /// <see cref="HttpTimeoutSeconds"/> so ClickHouse stops the query (with a clean error) first.</summary>
    public const int MaxExecutionSeconds = 12;

    /// <summary>How long the HTTP client waits for ClickHouse before giving up.</summary>
    public const int HttpTimeoutSeconds = 15;

    /// <summary>The HTTP client gave up waiting (<see cref="HttpTimeoutSeconds"/>) — as opposed to
    /// the caller cancelling, which surfaces as a bare <see cref="OperationCanceledException"/>.</summary>
    internal static bool IsHttpTimeout(Exception ex) => ex is TaskCanceledException { InnerException: TimeoutException };

    /// <summary>
    /// The guard level to retry with after the server refused <paramref name="current"/>, or
    /// <c>null</c> when <paramref name="ex"/> isn't a settings refusal (or nothing is left to drop).
    /// Code 164 (READONLY): the account is already read-only on the server, so <c>readonly=2</c> itself is refused —
    /// send nothing; the server guards it. Code 452 (SETTING_CONSTRAINT_VIOLATION): a profile constraint — drop the
    /// time limit first, then everything but <c>readonly=2</c>, and never that: a refusal at <see cref="QueryGuards.ReadOnly"/>
    /// fails the connect (<see cref="DescribeConnectFailure"/>), so an account that may write always runs read-only.
    /// </summary>
    internal static QueryGuards? NextGuards(QueryGuards current, Exception ex) =>
        (current, ex) switch
        {
            (QueryGuards.Full or QueryGuards.NoTimeLimit or QueryGuards.ReadOnly, ClickHouseServerException { ErrorCode: 164 }) => QueryGuards.None,
            (QueryGuards.Full, ClickHouseServerException { ErrorCode: 452 }) => QueryGuards.NoTimeLimit,
            (QueryGuards.NoTimeLimit, ClickHouseServerException { ErrorCode: 452 }) => QueryGuards.ReadOnly,
            _ => null,
        };

    /// <summary>Whether a query may carry its own SETTINGS (join_use_nulls, max_threads, the profile's backstops): only while the server
    /// accepted the connection's extra settings. At <see cref="QueryGuards.ReadOnly"/> one of them was refused, so none is sent.</summary>
    internal static bool TakesQuerySettings(QueryGuards guards) => guards is QueryGuards.Full or QueryGuards.NoTimeLimit;

    /// <summary>
    /// Whether this connection bypasses TLS certificate validation. Safe by default
    /// (decision D11): only true when the connection is <em>both</em> secure and the
    /// user explicitly opted in to trusting an invalid/self-signed certificate. A plain (non-TLS)
    /// connection can never bypass validation, since there is no certificate to validate.
    /// </summary>
    public static bool BypassesCertificateValidation(ClickHouseConnectionInfo info)
        => info.Secure && info.AllowInvalidCertificate;

    /// <summary>
    /// The HttpClient ClickHouse.Client uses for the HTTP(S) interface. By default a secure
    /// connection validates the server certificate against the host's trust store; only when the
    /// user explicitly opted in (<see cref="BypassesCertificateValidation"/>) is the certificate
    /// accepted without validation — the escape hatch for internal servers presenting a
    /// self-signed cert (decision D11). The proper fix remains trusting the server's CA.
    /// </summary>
    private static HttpClient SharedClient(ClickHouseConnectionInfo info) => SharedHttpClients.For(info, HttpTimeoutSeconds);

    /// <summary>
    /// A one-off client for the connect check only: its certificate callback records whether the server's certificate was the
    /// reason for a failure (<see cref="CertProbe"/>), which is per-call state, so it cannot be shared. The caller disposes it.
    /// </summary>
    private static HttpClient CreateProbeClient(ClickHouseConnectionInfo info, CertProbe probe)
    {
        var handler = new HttpClientHandler { AutomaticDecompression = DecompressionMethods.All };
        if (BypassesCertificateValidation(info))
            handler.ServerCertificateCustomValidationCallback =
                HttpClientHandler.DangerousAcceptAnyServerCertificateValidator;
        else if (info.Secure)
            // Only called when the server actually presented a certificate, so a rejection here is language-independent proof
            // that the certificate (not the TLS setting) is the problem.
            handler.ServerCertificateCustomValidationCallback = (_, _, _, errors) =>
            {
                if (errors != System.Net.Security.SslPolicyErrors.None) probe.Rejected = true;
                return errors == System.Net.Security.SslPolicyErrors.None;
            };
        return new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(HttpTimeoutSeconds) };
    }

    /// <summary>
    /// Validate a connection by opening it and running <c>SELECT 1</c>. If the server refuses a guard
    /// setting (code 164 or 452), the connection steps down to fewer settings (<see cref="NextGuards"/>)
    /// and is re-validated, so a locked-down account can still connect.
    /// </summary>
    /// <returns>A safe, credential-free error message (or <c>null</c> on success) and the connection
    /// info to store — carrying the guard level the server accepted.</returns>
    public async Task<(ConnectFailure? Failure, ClickHouseConnectionInfo Info)> ValidateAsync(
        ClickHouseConnectionInfo info, CancellationToken ct)
    {
        try
        {
            while (true)
            {
                try
                {
                    var error = await SelectOneAsync(info, ct);
                    return (error is null ? null : new ConnectFailure(StatusCodes.Status502BadGateway, error), info);
                }
                catch (Exception ex) when (NextGuards(info.Guards, ex) is { } next)
                {
                    _logger.LogInformation("ClickHouse refused guard settings {Guards}; retrying with {Next}", info.Guards, next);
                    info = info with { Guards = next };
                }
            }
        }
        catch (OperationCanceledException ex) when (!IsHttpTimeout(ex))
        {
            throw;
        }
        catch (Exception ex)
        {
            // Log the failure TYPE only. Exception messages/URIs can carry host or credential
            // material, so neither the message nor the connection string is ever logged.
            _logger.LogWarning("ClickHouse connection validation failed: {ErrorType}", ex.GetType().Name);
            return (DescribeConnectFailure(ex, info), info);
        }
    }

    /// <summary>
    /// Which thing is wrong, in plain words: the user or password (401, on the password field), a host/port that does not answer
    /// (on the host field), a TLS setting that does not match the port, or a certificate the server presents that is not trusted.
    /// Built from the failure's kind only — never from its message — so no host or credential text leaks.
    /// </summary>
    internal static ConnectFailure DescribeConnectFailure(Exception ex, ClickHouseConnectionInfo info)
    {
        var chain = new List<Exception>();
        for (var e = ex; e is not null; e = e.InnerException) chain.Add(e);
        var host = info.Host.Contains(':') && !info.Host.StartsWith('[') ? $"[{info.Host}]" : info.Host;
        var where = $"{host}:{info.Port}";

        if (chain.OfType<ClickHouseServerException>().FirstOrDefault() is { ErrorCode: 516 or 192 or 193 })
            return new(StatusCodes.Status401Unauthorized, "Wrong user name or password.", "password");
        if (chain.OfType<ClickHouseServerException>().FirstOrDefault() is { ErrorCode: 452 } && info.Guards == QueryGuards.ReadOnly)
            return new(StatusCodes.Status502BadGateway, "This account's settings profile refuses read-only mode (readonly=2), so it can't be used here. Connect with an account limited to reading.", "user");
        if (IsHttpTimeout(ex) || chain.OfType<System.Net.Sockets.SocketException>().Any(s => s.SocketErrorCode is System.Net.Sockets.SocketError.TimedOut))
            return new(StatusCodes.Status502BadGateway, $"No answer from {where}. Check the host and port.", "host");
        if (chain.OfType<CertificateRejectedException>().Any())
            return new(StatusCodes.Status502BadGateway, "The server's certificate is not trusted. Switch on Trust invalid / self-signed certificate if you know this server.");
        if (chain.OfType<System.Security.Authentication.AuthenticationException>().Any())
            return new(StatusCodes.Status502BadGateway, "The server did not answer as secure HTTPS. Turn Secure (TLS) off for an HTTP port such as 8123.");
        if (chain.OfType<System.Net.Sockets.SocketException>().Any())
            return new(StatusCodes.Status502BadGateway, $"Can't reach {where}. Check the host and port, and that the server is running.", "host");
        if (!info.Secure && chain.Any(e => e is HttpRequestException or IOException))
            return new(StatusCodes.Status502BadGateway, "The server did not answer as plain HTTP. Turn Secure (TLS) on for a port such as 8443.");
        return new(StatusCodes.Status502BadGateway, "Could not connect to ClickHouse. Check the host, port, user, password, and TLS (secure) setting.");
    }

    /// <summary>Set by the certificate callback when the server's certificate was refused.</summary>
    private sealed class CertProbe { public bool Rejected; }
    internal sealed class CertificateRejectedException(Exception inner) : Exception("certificate rejected", inner);

    private static async Task<string?> SelectOneAsync(ClickHouseConnectionInfo info, CancellationToken ct)
    {
        var probe = new CertProbe();
        try { return await SelectOneCoreAsync(info, probe, ct); }
        catch (Exception ex) when (probe.Rejected && ex is not OperationCanceledException) { throw new CertificateRejectedException(ex); }
    }

    private static async Task<string?> SelectOneCoreAsync(ClickHouseConnectionInfo info, CertProbe probe, CancellationToken ct)
    {
        using var httpClient = CreateProbeClient(info, probe);
        await using var conn = new ClickHouseConnection(BuildConnectionString(info), httpClient);
        await conn.OpenAsync(ct);

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT 1";
        var scalar = await cmd.ExecuteScalarAsync(ct);

        return Convert.ToInt64(scalar) == 1
            ? null
            : "Connected, but the server returned an unexpected response.";
    }

    /// <summary>List databases: <c>SHOW DATABASES</c>.</summary>
    public Task<IReadOnlyList<string>> ListDatabasesAsync(ClickHouseConnectionInfo info, CancellationToken ct)
        => QueryStringColumnAsync(info, "SHOW DATABASES", ct);

    /// <summary>
    /// List tables in a database: <c>SHOW TABLES FROM `db`</c>. The database name is interpolated
    /// (identifiers can't be bound as parameters), so it is first confirmed to exist in the live
    /// catalog and then backtick-quoted (CLAUDE.md golden rule 2 / decision D6).
    /// </summary>
    /// <exception cref="UnknownIdentifierException">No such database for this connection.</exception>
    public async Task<IReadOnlyList<string>> ListTablesAsync(
        ClickHouseConnectionInfo info, string database, CancellationToken ct)
    {
        var databases = await ListDatabasesAsync(info, ct);
        if (!databases.Contains(database, StringComparer.Ordinal))
            throw new UnknownIdentifierException("Unknown database.");

        var sql = $"SHOW TABLES FROM {Identifier.Quote(database)}";
        return await QueryStringColumnAsync(info, sql, ct);
    }

    /// <summary>
    /// Column names + types for a table: <c>DESCRIBE TABLE `db`.`table`</c>, each type reduced to a
    /// display category. Both identifiers are catalog-validated and quoted (rule 2 / D6).
    /// </summary>
    /// <exception cref="UnknownIdentifierException">No such database or table for this connection.</exception>
    public async Task<IReadOnlyList<ColumnInfo>> DescribeColumnsAsync(
        ClickHouseConnectionInfo info, string database, string table, CancellationToken ct)
    {
        await EnsureTableExistsAsync(info, database, table, ct);
        var sql = $"DESCRIBE TABLE {Identifier.QualifiedName(database, table)}";

        var httpClient = SharedClient(info);
        await using var conn = new ClickHouseConnection(BuildConnectionString(info), httpClient);
        await conn.OpenAsync(ct);

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        var columns = new List<ColumnInfo>();
        while (await reader.ReadAsync(ct))
        {
            var name = reader.GetValue(0)?.ToString() ?? string.Empty; // DESCRIBE col 0 = name
            var type = reader.GetValue(1)?.ToString() ?? string.Empty; // col 1 = type
            columns.Add(new ColumnInfo(name, type, ClickHouseType.Categorize(type)));
        }
        return columns;
    }

    /// <summary>
    /// What a single-table read (rows, profile, histogram, a join-preview end) reads: the table's columns and the text that follows <c>FROM</c>.
    /// Without a <paramref name="source"/> that is the catalog table (<see cref="DescribeColumnsAsync"/>, validated and quoted). With a custom SQL
    /// <paramref name="source"/> (kind sql, for this very table, D105) it is the query's own columns (<c>DESCRIBE</c> of the checked text) and
    /// <c>(&lt;checked sql&gt;)</c>, the derived table a worksheet query reads. The text is never built from identifiers; callers still validate every
    /// column they name against <c>Columns</c> and quote it with <see cref="Identifier"/>.
    /// </summary>
    /// <exception cref="RequestValidationException">A source that is not custom SQL, names another table, or whose query the guard / ClickHouse refuses.</exception>
    internal async Task<(IReadOnlyList<ColumnInfo> Columns, string From)> ReadableAsync(
        ClickHouseConnectionInfo info, string database, string table, QuerySource? source, CancellationToken ct)
    {
        if (source is null) return (await DescribeColumnsAsync(info, database, table, ct), Identifier.QualifiedName(database, table)); // validates db + table
        RequestRules.ValidateSqlSource(source, database, table);
        var built = SourceSql.Build(source, await DescribeSourceAsync(info, source, ct));
        return (built.Columns, $"({built.Sql})");
    }

    /// <summary>
    /// Distinct values of one column, for a filter dropdown: <c>SELECT DISTINCT col FROM db.table
    /// ORDER BY col LIMIT n</c>. The column is catalog-validated and quoted; the row count is clamped
    /// (<see cref="ClampDistinct"/>) so a high-cardinality column can't flood the client. Read-only.
    /// </summary>
    /// <exception cref="UnknownIdentifierException">No such database/table/column for this connection.</exception>
    public async Task<IReadOnlyList<string?>> DistinctValuesAsync(
        ClickHouseConnectionInfo info, string database, string table, string column, int? limit, CancellationToken ct)
    {
        var columns = await DescribeColumnsAsync(info, database, table, ct); // validates db + table
        if (!columns.Any(c => string.Equals(c.Name, column, StringComparison.Ordinal)))
            throw UnknownIdentifierException.Column(column, database, table);

        var n = ClampDistinct(limit);
        var sql = $"SELECT DISTINCT {Identifier.Quote(column)} AS v FROM {Identifier.QualifiedName(database, table)} " +
                  $"WHERE v IS NOT NULL ORDER BY v LIMIT {n}";

        var httpClient = SharedClient(info);
        await using var conn = new ClickHouseConnection(BuildConnectionString(info), httpClient);
        await conn.OpenAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        var values = new List<string?>();
        while (await reader.ReadAsync(ct))
            values.Add(reader.IsDBNull(0) ? null : FormatKey(reader.GetValue(0)));
        return values;
    }

    /// <summary>The result column of a plain measure (lower-case aggregate name): <c>count</c>, <c>sum amount</c>,
    /// <c>distinct region</c>, <c>non-null status</c> — the labels the client shows, so JSON, CSV and compare agree.</summary>
    internal static string MeasureName(string agg, string column, double? fraction = null) => agg switch
    {
        "count" => "count",
        "percentile" => $"p{PercentLabel(fraction ?? 0)} {column}",
        "countdistinct" => $"distinct {column}",
        "countnonnull" => $"non-null {column}",
        "stddevpop" => $"stddev (pop.) {column}",
        "variancepop" => $"variance (pop.) {column}",
        _ => $"{agg} {column}",
    };

    /// <summary>A fraction as the percent in a label: <c>0.9</c> → <c>90</c>, <c>0.995</c> → <c>99.5</c> (at most six decimals,
    /// no exponent; the client's <c>percentLabel</c> writes the same text).</summary>
    internal static string PercentLabel(double fraction) => (fraction * 100).ToString("0.######", CultureInfo.InvariantCulture);

    /// <summary>Binds a plain percentile's fraction as a <c>Float64</c> parameter and returns its placeholder; the value is
    /// re-checked here (finite, 0..1) so no path can reach SQL with a bad one.</summary>
    internal static string BindFraction(double? p, string name, string field, List<(string Name, string Type, object Value)> parameters)
    {
        if (p is not { } v || !double.IsFinite(v) || v < 0 || v > 1) throw new RequestValidationException(RequestRules.PercentileMessage, field);
        parameters.Add((name, "Float64", v));
        return $"{{{name}:Float64}}";
    }

    /// <summary>
    /// The one place an aggregate call is written. <paramref name="agg"/> is a lowercase whitelisted name
    /// (<c>sum|avg|min|max|count|countnonnull|countdistinct</c>); <paramref name="expr"/> is already validated
    /// and quoted SQL. <c>count</c> counts all rows (no argument); <c>countnonnull</c> counts non-NULL values.
    /// <c>median</c>/<c>percentile</c> are exact and interpolate linearly like Excel PERCENTILE.INC (<c>quantileExactInclusive</c>; <paramref name="fraction"/> is the
    /// already-bound <c>{name:Float64}</c> placeholder, never a literal); <c>stddev</c>/<c>variance</c> are the sample
    /// statistics, NULL for fewer than two values; <c>stddevpop</c>/<c>variancepop</c> are the population statistics (0 for one value, NULL for none);
    /// <c>attr</c> is the value when the group has exactly one distinct
    /// non-NULL value, else NULL. None of these six is scaled on a sampled table (they estimate from the sample).
    /// When <paramref name="sampled"/>, counts and sums are scaled back by <c>t0._sample_factor</c>;
    /// <paramref name="approximate"/> estimates distinct counts with <c>uniq</c>.
    /// </summary>
    internal static string AggregateSql(string agg, string expr, bool sampled, bool approximate, string? fraction = null) => agg switch
    {
        "sum" => sampled ? $"sum({expr} * t0._sample_factor)" : $"sum({expr})",
        "count" => sampled ? "sum(t0._sample_factor)" : "count()",
        "countnonnull" => sampled ? $"sum(if(isNotNull({expr}), t0._sample_factor, 0))" : $"count({expr})",
        "avg" or "min" or "max" => $"{agg}({expr})",
        "countdistinct" => approximate ? $"uniq({expr})" : $"uniqExact({expr})",
        "median" => $"quantileExactInclusive(0.5)({expr})",
        "percentile" => fraction is null ? throw new InvalidOperationException("percentile needs a bound fraction.") : $"quantileExactInclusive({fraction})({expr})",
        "stddev" => $"if(count({expr}) < 2, NULL, stddevSamp({expr}))",
        "variance" => $"if(count({expr}) < 2, NULL, varSamp({expr}))",
        "stddevpop" => $"if(count({expr}) = 0, NULL, stddevPop({expr}))",
        "variancepop" => $"if(count({expr}) = 0, NULL, varPop({expr}))",
        "attr" => $"if(uniqExact({expr}) = 1, min({expr}), NULL)",
        _ => throw new InvalidOperationException($"Unknown aggregate '{agg}'."),
    };

    // "countdistinct" counts unique values — mapped to ClickHouse uniqExact() in the SELECT builders.
    // "countnonnull" counts non-NULL values of the column; "count" counts rows.
    internal static readonly HashSet<string> Aggregations =
        new(StringComparer.OrdinalIgnoreCase) { "count", "sum", "avg", "min", "max", "countdistinct", "countnonnull", "median", "stddev", "variance", "stddevpop", "variancepop", "attr", "percentile" };

    /// <summary>A plain Top-N rank aggregate over an already-quoted column (lowercase whitelisted <paramref name="agg"/>,
    /// not <c>count</c>). Exact and unscaled: only the order matters.</summary>
    internal static string PlainRankSql(string agg, string expr, string? fraction = null) => agg switch
    {
        "countdistinct" => $"uniqExact({expr})",
        "countnonnull" => $"count({expr})",
        "avg" or "min" or "max" => $"{agg}({expr})",
        _ => AggregateSql(agg, expr, false, false, fraction),
    };

    /// <summary>The parameters whose <c>{name:</c> placeholder appears in <paramref name="sql"/> — for a statement
    /// that reuses only part of the request (the auto date-grain probe), so it never carries parameters it lacks.</summary>
    internal static List<(string Name, string Type, object Value)> ParametersUsedBy(
        string sql, List<(string Name, string Type, object Value)> parameters) =>
        parameters.Where(p => sql.Contains("{" + p.Name + ":", StringComparison.Ordinal)).ToList();

    /// <summary>Top-N condition: <paramref name="expr"/>'s members ranked by <paramref name="rank"/> under the other filters.</summary>
    private static string TopCondition(string expr, string from, string others, string rank, QueryFilter f)
    {
        var n = int.Parse(f.Value!, CultureInfo.InvariantCulture);
        return $"{expr} IN (SELECT {expr}{from}{others} GROUP BY {expr} ORDER BY {rank} {(f.Bottom == true ? "ASC" : "DESC")} LIMIT {n})";
    }

    /// <summary>A ranking filter's condition: top-N (the members ranked by <paramref name="rank"/>) or by-field (the members whose aggregate compares true with the bound number).</summary>
    internal static string RankedCondition(string expr, string from, string others, string rank, QueryFilter f, int i, List<(string Name, string Type, object Value)> parameters)
    {
        if (!string.Equals(f.Op, "condition", StringComparison.OrdinalIgnoreCase)) return TopCondition(expr, from, others, rank, f);
        if (f.Cmp is null || !Operators.TryGetValue(f.Cmp, out var sqlOp) || !RequestRules.ConditionOps.Contains(f.Cmp)) throw new UnknownIdentifierException("Unknown operator.");
        parameters.Add(($"cv{i}", "Float64", double.Parse(f.Value!, NumberStyles.Float, CultureInfo.InvariantCulture)));
        return $"{expr} IN (SELECT {expr}{from}{others} GROUP BY {expr} HAVING {rank} {sqlOp} {{cv{i}:Float64}})";
    }

    /// <summary>The HAVING clause (with its leading space; empty for none): each condition compares one SELECT measure alias
    /// (<c>v{n}</c>, built here from a validated index — never client text) with Float64 values bound as <c>h{i}</c> / <c>h{i}a</c> / <c>h{i}b</c>.
    /// Operators come from <see cref="BuildCondition"/>'s whitelist narrowed by <see cref="RequestRules.HavingOps"/>.</summary>
    internal static string BuildHaving(IReadOnlyList<HavingFilter>? having, int measureSlots, List<(string Name, string Type, object Value)> parameters)
    {
        if (having is not { Count: > 0 }) return "";
        RequestRules.ValidateHaving(having.ToArray(), measureSlots);
        var parts = having.Select((h, i) => BuildCondition(h.Op, $"h{i}", $"v{h.Measure}", ClickHouseType.Numeric, "measure", $"having[{i}]", h.Value, h.Values, parameters));
        return " HAVING " + string.Join(" AND ", parts.Select(p => $"({p})"));
    }

    /// <summary>The "Other" statement: group count + each measure (the same SQL as the main query, so the same
    /// parameters) over everything past the shown groups. <paramref name="limit"/> is the probe limit. The group
    /// count adds one for a NULL group (uniqExact skips NULL — e.g. a calculation's <c>nullIf</c> division key).</summary>
    internal static string OtherSql(string dimExpr, IReadOnlyList<string> measExprs, string from, string where,
        string ordered, int limit, string extraSettings)
    {
        var shown = $"SELECT k0 FROM ({ordered} LIMIT {limit - 1})";
        return $"SELECT uniqExact({dimExpr}) + max(isNull({dimExpr})) AS n, "
            + string.Join(", ", measExprs.Select((m, i) => $"{m} AS v{i}")) + from
            + (where.Length > 0 ? where + " AND " : " WHERE ") + $"{dimExpr} NOT IN ({shown})"
            + " SETTINGS transform_null_in = 1" + extraSettings;
    }

    // A sort target must be one of the SELECT aliases we generate: k{n} (dimension, n < dimCount) or
    // v{n} (measure, n < measureCount). Anything else is ignored (never interpolated blindly).
    internal static bool IsValidSortAlias(string? alias, int dimCount, int measureCount)
    {
        if (string.IsNullOrEmpty(alias) || (alias[0] != 'k' && alias[0] != 'v')) return false;
        if (!int.TryParse(alias.AsSpan(1), out var idx) || idx < 0) return false;
        return alias[0] == 'k' ? idx < dimCount : idx < measureCount;
    }
    private static readonly Dictionary<string, string> Operators = new()
    {
        ["="] = "=", ["!="] = "!=", [">"] = ">", [">="] = ">=", ["<"] = "<", ["<="] = "<=",
    };

    /// <summary>How many histogram bins to allow — clamped so a bucketing query can never explode
    /// into an unbounded number of groups. Default 20 when unset.</summary>
    internal static int ClampBuckets(int? buckets) => Math.Clamp(buckets ?? 20, 1, ApiLimits.MaxBuckets);

    /// <summary>How many distinct values a filter dropdown may pull — bounded so it can never
    /// stream a high-cardinality column into the browser. Default 200 when unset.</summary>
    internal static int ClampDistinct(int? limit) => Math.Clamp(limit ?? 200, 1, ApiLimits.MaxDistinct);

    /// <summary>The SQL <c>LIMIT</c> for a bounded grouped query: the requested limit (default 50,
    /// clamped 1..ApiLimits.MaxRowLimit) plus one probe row, so the server can tell whether more rows exist.</summary>
    internal static int ProbeLimit(int? requested, int max = ApiLimits.MaxRowLimit) => Math.Clamp(requested ?? 50, 1, max) + 1;

    /// <summary>The most buckets "auto" date grouping aims for (and the distinct-value count below which
    /// it leaves the dimension exact).</summary>
    internal const int AutoBucketTarget = 400;

    /// <summary>The whitelisted truncation for a calendar grain over an already-quoted expression.</summary>
    /// <summary>The whitelisted expression for a dimension's date part, or null for auto / exact.
    /// Truncations reuse <see cref="BucketExpression"/>; discrete parts return a number.</summary>
    internal static string? DatePartExpression(string? part, string expr, bool dateOnly) => part switch
    {
        null or "auto" or "exact" => null,
        "hour" when dateOnly => BucketExpression("day", expr),
        "year" or "quarter" or "month" or "week" or "day" or "hour" => BucketExpression(part, expr),
        "quarterOfYear" => $"toQuarter({expr})",
        "monthOfYear" => $"toMonth({expr})",
        "dayOfWeek" => $"toDayOfWeek({expr})",
        "hourOfDay" => dateOnly ? throw new RequestValidationException("Hour of day needs a date-time column.", "datePart") : $"toHour({expr})",
        _ => throw new RequestValidationException("Unknown date part.", "datePart"),
    };

    internal static string BucketExpression(string grain, string expr) => grain switch
    {
        "hour" => $"toStartOfHour({expr})",
        "day" => $"toDate({expr})",
        "week" => $"toMonday({expr})",
        "month" => $"toStartOfMonth({expr})",
        "quarter" => $"toStartOfQuarter({expr})",
        "year" => $"toStartOfYear({expr})",
        _ => throw new RequestValidationException("Unknown date grouping.", "dateBucket"),
    };

    /// <summary>The finest grain that keeps a span within <see cref="AutoBucketTarget"/> buckets, or null
    /// (stay exact) when the values are already few.</summary>
    internal static string? PickGrain(long distinct, DateTime min, DateTime max, bool dateOnly)
    {
        if (distinct <= AutoBucketTarget) return null;
        var span = max - min;
        if (!dateOnly && span.TotalHours <= AutoBucketTarget) return "hour";
        if (span.TotalDays <= AutoBucketTarget) return "day";
        if (span.TotalDays / 7 <= AutoBucketTarget) return "week";
        if (span.TotalDays / 30.44 <= AutoBucketTarget) return "month";
        if (span.TotalDays / 91.31 <= AutoBucketTarget) return "quarter";
        return "year";
    }

    /// <summary>Drop the probe row if the result reached it. Returns whether the result was truncated.</summary>
    internal static bool TrimProbeRow<T>(List<T> rows, int probeLimit)
    {
        if (rows.Count < probeLimit) return false;
        rows.RemoveRange(probeLimit - 1, rows.Count - (probeLimit - 1));
        return true;
    }


    /// <summary>
    /// Build one filter condition for an already-qualified, quoted <paramref name="expr"/>, appending
    /// bound parameters. Pure + testable. Handles the scalar operators plus <c>in</c> (binds an
    /// <c>Array(String|Float64)</c>) and <c>between</c> (binds two bounds). Values are always bound as
    /// parameters — never interpolated. Values are coerced to the column's category; a value that
    /// doesn't fit, an empty <c>in</c>, or a half/inverted <c>between</c> throws <see cref="RequestValidationException"/>.
    /// </summary>
    internal static string BuildCondition(
        string? op, string paramBase, string expr, string category, string column, string field,
        string? value, IReadOnlyList<string>? values, List<(string Name, string Type, object Value)> parameters,
        bool dateOnly = false, string? part = null)
    {
        (int Lo, int Hi)? partRange = null;
        if (part is not null)
        {
            // A discrete date part (Tableau's Discrete dates): the whitelisted function of the column, compared with whole numbers of that part's range.
            if (!string.Equals(op, "in", StringComparison.OrdinalIgnoreCase) && !string.Equals(op, "notin", StringComparison.OrdinalIgnoreCase))
                throw new RequestValidationException("A date part goes with 'in' or 'not in' only.", field);
            if (category != ClickHouseType.Temporal) throw new RequestValidationException($"A date part needs a date column — {column} isn't one.", field);
            if (!RequestRules.FilterParts.TryGetValue(part, out var range)) throw new RequestValidationException("Unknown date part.", field);
            expr = part == "year" ? $"toYear({expr})" : DatePartExpression(part, expr, dateOnly)!;
            category = ClickHouseType.Numeric; partRange = range;
        }
        switch ((op ?? string.Empty).ToLowerInvariant())
        {
            // A test for the missing value: no parameter, and the shape rule has refused any value sent with it.
            case "isnull": return $"isNull({expr})";
            case "notnull": return $"isNotNull({expr})";
            // Text match: case-insensitive, the text bound as a String — no LIKE pattern to escape.
            case "contains" or "startswith" or "endswith":
            {
                if (category != ClickHouseType.Text)
                    throw new RequestValidationException($"Text matching needs a text column — {column} isn't one.", field);
                parameters.Add((paramBase, "String", value ?? ""));
                return (op ?? "").ToLowerInvariant() switch
                {
                    "contains" => $"positionCaseInsensitiveUTF8({expr}, {{{paramBase}:String}}) > 0",
                    "startswith" => $"startsWith(lowerUTF8({expr}), lowerUTF8({{{paramBase}:String}}))",
                    _ => $"endsWith(lowerUTF8({expr}), lowerUTF8({{{paramBase}:String}}))",
                };
            }
            case "top" or "condition":
                throw new RequestValidationException("Top-N and by-field filters apply to the worksheet query only.", field);
            case "in" or "notin":
            {
                var negate = string.Equals(op, "notin", StringComparison.OrdinalIgnoreCase);
                var typed = (values ?? []).Select(v => FilterValues.Coerce(category, column, v ?? "", field, dateOnly)).ToList();
                if (typed.Count == 0) throw new RequestValidationException("Pick at least one value.", field);
                if (partRange is { } pr && typed.Any(t => t.Value is not double d || d != Math.Floor(d) || d < pr.Lo || d > pr.Hi))
                    throw new RequestValidationException($"A {part} is a whole number from {pr.Lo} to {pr.Hi}.", field);
                var type = typed[0].Type;
                object arr = type switch
                {
                    "Float64" => typed.Select(t => (double)t.Value).ToArray(),
                    "UInt8" => typed.Select(t => (byte)t.Value).ToArray(),
                    _ => typed.Select(t => (string)t.Value).ToArray(),
                };
                parameters.Add((paramBase, $"Array({type})", arr));
                // Exclude keeps NULL rows: a bare NOT IN is NULL (so dropped) for them in SQL three-valued logic.
                return negate ? $"({expr} NOT IN {{{paramBase}:Array({type})}} OR isNull({expr}))" : $"{expr} IN {{{paramBase}:Array({type})}}";
            }
            case "between":
            {
                if (values is not { Count: 2 }) throw new RequestValidationException("A range filter needs both From and To.", field);
                var lo = FilterValues.Coerce(category, column, values[0] ?? "", field, dateOnly);
                var hi = FilterValues.Coerce(category, column, values[1] ?? "", field, dateOnly);
                if (FilterValues.Compare(category, lo.Value, hi.Value) > 0)
                    throw new RequestValidationException($"From must be less than or equal to To for column {column}.", field);
                var (na, nb) = ($"{paramBase}a", $"{paramBase}b");
                parameters.Add((na, lo.Type, lo.Value));
                parameters.Add((nb, hi.Type, hi.Value));
                return $"{expr} >= {{{na}:{lo.Type}}} AND {expr} <= {{{nb}:{hi.Type}}}";
            }
            default:
            {
                if (!Operators.TryGetValue(op ?? string.Empty, out var sqlOp)) throw new UnknownIdentifierException("Unknown operator.");
                var (type, typedValue) = FilterValues.Coerce(category, column, value ?? "", field, dateOnly);
                parameters.Add((paramBase, type, typedValue));
                return $"{expr} {sqlOp} {{{paramBase}:{type}}}";
            }
        }
    }

    /// <summary>
    /// Build a bound-parameter WHERE clause for a <em>single</em> table (no join alias) from a filter
    /// list, appending typed parameters to <paramref name="parameters"/>. Pure + testable: each column
    /// is looked up in <paramref name="byName"/> (unknown → 400), each operator whitelisted, and each
    /// value bound (numeric columns as Float64 when the value parses, else String) — never interpolated.
    /// Returns the clause **including** a leading <c>" WHERE "</c>, or an empty string when there are no
    /// conditions. The filter count is validated upstream by <see cref="RequestRules"/>.
    /// </summary>
    internal static string BuildSingleTableFilters(
        IReadOnlyList<StatFilter> filters,
        IReadOnlyDictionary<string, ColumnInfo> byName,
        List<(string Name, string Type, object Value)> parameters,
        string? database = null, string? table = null)
    {
        var conditions = new List<string>();
        for (var i = 0; i < filters.Count; i++)
        {
            var f = filters[i];
            if (f.Calc is { } calc)
            {
                // A row-level calculation over this one table: its fields resolve against the catalog already read, unqualified.
                if (database is null || table is null) throw new UnknownIdentifierException("A calculated filter needs its table.");
                var refs = new Dictionary<(string, string, string), (string Sql, string Category)>();
                foreach (var fn in CalcSql.CalcFields(calc))
                {
                    if (fn.Db != database || fn.Table != table) throw new UnknownIdentifierException("Field references a table not in the query.");
                    if (byName.TryGetValue(fn.Column, out var fc)) refs[(fn.Db, fn.Table, fn.Column)] = (Identifier.Quote(fn.Column), fc.Category);
                }
                var (calcExpr, calcCategory) = CalcSql.CalcFilterSql(CalcSql.CompileCalc(calc, $"filters[{i}]", refs, parameters, $"c{i}", false, false), $"filters[{i}]");
                conditions.Add(BuildCondition(f.Op, $"p{i}", calcExpr, calcCategory, CalcSql.CalcLabel(f.Column), $"filters[{i}]", f.Value, f.Values, parameters));
                continue;
            }
            if (string.IsNullOrEmpty(f.Column) || !byName.TryGetValue(f.Column, out var ci)) throw UnknownIdentifierException.Column(f.Column);
            conditions.Add(BuildCondition(f.Op, $"p{i}", Identifier.Quote(f.Column), ci.Category, f.Column, $"filters[{i}]", f.Value, f.Values, parameters, ClickHouseType.IsDateOnly(ci.Type)));
        }
        return conditions.Count > 0 ? " WHERE " + string.Join(" AND ", conditions) : string.Empty;
    }

    /// <summary>One more than the row limit (default 100): the probe row that tells the client more exist.</summary>
    internal static int RowsProbeLimit(int? requested) => (requested ?? ApiLimits.DefaultRowsLimit) + 1;

    /// <summary>The columns a row read returns: the requested ones (each must be in the catalog; order kept), else the
    /// table's first <see cref="ApiLimits.MaxRowsColumns"/>. The flag says the default set was cut.</summary>
    internal static (IReadOnlyList<ColumnInfo> Columns, bool Truncated) PickRowColumns(IReadOnlyList<ColumnInfo> all, string[]? requested)
    {
        if (requested is { Length: > 0 })
        {
            var byName = all.ToDictionary(c => c.Name, c => c, StringComparer.Ordinal);
            return (requested.Select(n => byName.TryGetValue(n, out var c) ? c : throw UnknownIdentifierException.Column(n)).ToList(), false);
        }
        return (all.Take(ApiLimits.MaxRowsColumns).ToList(), all.Count > ApiLimits.MaxRowsColumns);
    }

    /// <summary>The row-read statement. Every name is quoted; <paramref name="where"/> is empty or " WHERE …" with bound
    /// parameters; there is no ORDER BY (the first rows in storage order) and a hard LIMIT.</summary>
    internal static string BuildRowsSql(string database, string table, IReadOnlyList<string> columns, string where, int probeLimit, string? from = null, string page = "")
        => $"SELECT {string.Join(", ", columns.Select(RowSelectExpr))} FROM {from ?? Identifier.QualifiedName(database, table)}{where} LIMIT {probeLimit}{page}";

    /// <summary>
    /// The tail of a paged row read (the Data Source preview's pages): <c> OFFSET n</c> (validated 0..MaxRowsOffset upstream, an int, so
    /// nothing to quote), and on a stored table <c> SETTINGS max_threads = 1</c>. A read with no ORDER BY returns its rows in whatever
    /// order the threads finish; one thread reads a table's parts in order, so page 2 starts where page 1 ended (while the table
    /// doesn't change). A card's custom SQL is read as written (its own ORDER BY orders its pages), and a server that takes no
    /// settings (<see cref="QueryGuards.None"/>) gets no SETTINGS clause. No offset (every other caller): both empty. The SETTINGS part
    /// always ends the whole statement (never inside a subquery).
    /// </summary>
    internal static (string Skip, string Settings) PageClause(int? offset, bool storedTable, QueryGuards guards)
    {
        if (offset is not { } n) return ("", "");
        return (n > 0 ? $" OFFSET {n}" : "", storedTable && TakesQuerySettings(guards) ? " SETTINGS max_threads = 1" : "");
    }

    /// <summary>One selected column, cut INSIDE ClickHouse so a huge value never leaves it: NULL stays NULL, anything
    /// else is its text (<c>toString</c>: arrays, tuples, maps, dates render as ClickHouse prints them) cut to
    /// <see cref="ApiLimits.MaxCellLength"/> + 1 characters (the extra one tells <see cref="RowCell"/> it was cut).</summary>
    internal static string RowSelectExpr(string column)
    {
        var q = Identifier.Quote(column);
        return $"if(isNull({q}), NULL, left(toString({q}), {ApiLimits.MaxCellLength + 1}))";
    }

    /// <summary>A cell as JSON: null for SQL NULL, else display text cut at <see cref="ApiLimits.MaxCellLength"/> characters.</summary>
    internal static string? RowCell(object? raw)
    {
        if (raw is null or DBNull) return null;
        var text = FormatCell(raw);
        return text.Length > ApiLimits.MaxCellLength ? string.Concat(text.AsSpan(0, ApiLimits.MaxCellLength), "…") : text;
    }

    /// <summary>
    /// The first rows of one table (raw-record preview / "view data"): <c>SELECT cols FROM db.table [WHERE …] LIMIT n+1</c>.
    /// Database, table, columns and filter columns are catalog-validated and quoted; filter values are bound with the
    /// worksheet's typed rules; the limit is validated upstream and a probe row flags truncation. Read-only.
    /// </summary>
    /// <exception cref="UnknownIdentifierException">Unknown database, table, column or filter column.</exception>
    public async Task<RowsResult> RowsAsync(ClickHouseConnectionInfo info, RowsRequest req, CancellationToken ct)
    {
        var (all, from) = await ReadableAsync(info, req.Db, req.Table, req.Source, ct); // validates db + table (or describes the custom SQL)
        var (columns, colsTruncated) = PickRowColumns(all, req.Columns);
        var byName = all.ToDictionary(c => c.Name, c => c, StringComparer.Ordinal);
        var parameters = new List<(string Name, string Type, object Value)>();
        var where = BuildSingleTableFilters(req.Filters ?? [], byName, parameters, req.Db, req.Table);
        var limit = req.Limit ?? ApiLimits.DefaultRowsLimit;
        RequestRules.ValidateRowCells(limit, columns.Count, "limit");
        var probe = RowsProbeLimit(req.Limit);
        var (skip, settings) = PageClause(req.Offset, req.Source is null, info.Guards);
        var sql = BuildRowsSql(req.Db, req.Table, columns.Select(c => c.Name).ToList(), where, probe, from, skip + settings);

        var httpClient = SharedClient(info);
        await using var conn = new ClickHouseConnection(BuildConnectionString(info), httpClient);
        await conn.OpenAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        foreach (var (name, type, value) in parameters) cmd.AddParameter(name, type, value);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        var rows = new List<IReadOnlyList<string?>>();
        while (await reader.ReadAsync(ct))
        {
            var row = new string?[columns.Count];
            for (var i = 0; i < row.Length; i++) row[i] = reader.IsDBNull(i) ? null : RowCell(reader.GetValue(i));
            rows.Add(row);
        }
        var truncated = TrimProbeRow(rows, probe);
        return new RowsResult(columns.Select(c => new RowColumn(c.Name, c.Type)).ToList(), rows, truncated, limit, colsTruncated);
    }

    /// <summary>The columns a union returns: the requested ones, else those every table has by name. Each must exist in
    /// every table with the same kind (text / number / date …) so the stacked values are comparable. Order follows the
    /// request, else the first table. The column types shown are the first table's.</summary>
    internal static (IReadOnlyList<ColumnInfo> Columns, bool Truncated) PickUnionColumns(IReadOnlyList<IReadOnlyList<ColumnInfo>> tables, string[]? requested)
    {
        var maps = tables.Select(t => t.ToDictionary(c => c.Name, c => c, StringComparer.Ordinal)).ToList();
        bool Shared(string name) => maps.All(m => m.TryGetValue(name, out var c) && c.Category == maps[0][name].Category);
        if (requested is { Length: > 0 })
        {
            var picked = new List<ColumnInfo>();
            for (var i = 0; i < requested.Length; i++)
            {
                if (maps.Any(m => !m.ContainsKey(requested[i]))) throw UnknownIdentifierException.Column(requested[i]);
                if (!Shared(requested[i])) throw new RequestValidationException($"'{requested[i]}' has a different kind of values in the tables, so they can't be stacked.", $"columns[{i}]");
                picked.Add(maps[0][requested[i]]);
            }
            return (picked, false);
        }
        var all = tables[0].Where(c => Shared(c.Name)).ToList();
        var shared = all.Take(ApiLimits.MaxRowsColumns).ToList();
        if (shared.Count == 0) throw new RequestValidationException("These tables share no column with the same name and kind of values.", "tables");
        return (shared, all.Count > ApiLimits.MaxRowsColumns);
    }

    /// <summary>Each table's share of a union's rows: the limit split evenly, rounded up, so every table shows.</summary>
    internal static int UnionShare(int limit, int tables) => (limit + tables - 1) / tables;

    /// <summary>A prefix for the helper aliases of a statement that no real column name starts with. ClickHouse resolves a
    /// select alias ahead of a column of the same name, so an alias like <c>k0</c> would silently replace a source column
    /// <c>k0</c> in a later expression; a prefix that is no column's prefix cannot collide (grown with <c>_</c> until free).</summary>
    internal static string FreeAliasPrefix(string seed, IEnumerable<string> columnNames)
    {
        var names = columnNames.ToList();
        var prefix = seed;
        while (names.Any(n => n.StartsWith(prefix, StringComparison.Ordinal))) prefix += "_";
        return prefix;
    }

    /// <summary>The union statement: each branch quoted, its source table bound as <c>{s#:String}</c>, its cells cut in
    /// SQL, and cut to its own probe limit (its share + 1) so no branch reads more than it must and none starves another.
    /// No ORDER BY.</summary>
    internal static string BuildUnionSql(string database, IReadOnlyList<string> tables, IReadOnlyList<string> columns, int branchProbe, IEnumerable<string>? tableColumns = null)
    {
        var p = FreeAliasPrefix("__u", tableColumns ?? columns);
        var cells = string.Join(", ", columns.Select((c, i) => $"{RowSelectExpr(c)} AS `{p}c{i}`"));
        var branches = tables.Select((t, i) => $"(SELECT {{s{i}:String}} AS `{p}src`, {cells} FROM {Identifier.QualifiedName(database, t)} LIMIT {branchProbe})");
        return $"SELECT * FROM ({string.Join(" UNION ALL ", branches)})";
    }

    /// <summary>
    /// The first rows of 2..5 tables stacked (<c>UNION ALL</c>) over their shared columns, the source table first.
    /// Database, tables and columns are catalog-validated and quoted; the table names shown are bound. Read-only.
    /// </summary>
    /// <exception cref="UnknownIdentifierException">Unknown database, table or column.</exception>
    public async Task<RowsResult> UnionAsync(ClickHouseConnectionInfo info, UnionRequest req, CancellationToken ct)
    {
        var described = new List<IReadOnlyList<ColumnInfo>>();
        foreach (var t in req.Tables) described.Add(await DescribeColumnsAsync(info, req.Db, t, ct)); // validates db + table
        var (columns, colsTruncated) = PickUnionColumns(described, req.Columns);
        var limit = req.Limit ?? ApiLimits.DefaultRowsLimit;
        RequestRules.ValidateRowCells(limit, columns.Count + 1, "limit");
        var share = UnionShare(limit, req.Tables.Length);
        var sql = BuildUnionSql(req.Db, req.Tables, columns.Select(c => c.Name).ToList(), share + 1, described.SelectMany(t => t.Select(c => c.Name)));

        var httpClient = SharedClient(info);
        await using var conn = new ClickHouseConnection(BuildConnectionString(info), httpClient);
        await conn.OpenAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        for (var i = 0; i < req.Tables.Length; i++) cmd.AddParameter($"s{i}", "String", req.Tables[i]);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        var rows = new List<IReadOnlyList<string?>>();
        var perSource = new Dictionary<string, int>(StringComparer.Ordinal);
        var truncated = false;
        while (await reader.ReadAsync(ct))
        {
            var row = new string?[columns.Count + 1];
            for (var i = 0; i < row.Length; i++) row[i] = reader.IsDBNull(i) ? null : RowCell(reader.GetValue(i));
            var n = perSource.GetValueOrDefault(row[0]!) + 1;
            perSource[row[0]!] = n;
            if (n > share) { truncated = true; continue; } // a table's probe row: more exist
            rows.Add(row);
        }
        if (rows.Count > limit) { rows.RemoveRange(limit, rows.Count - limit); truncated = true; }
        var shown = new List<RowColumn> { new("Source table", "String") };
        shown.AddRange(columns.Select(c => new RowColumn(c.Name, c.Type)));
        return new RowsResult(shown, rows, truncated, limit, colsTruncated);
    }

    /// <summary>The columns a union / unpivot source exposes (worksheet fields), and whether a wide union was cut to
    /// <see cref="ApiLimits.MaxRowsColumns"/>. Tables and columns are catalog-validated; nothing is read from them. Read-only.</summary>
    /// <exception cref="UnknownIdentifierException">Unknown database, table or column.</exception>
    public async Task<(IReadOnlyList<ColumnInfo> Columns, bool Truncated, IReadOnlyList<string> Lossy)> SourceColumnsAsync(ClickHouseConnectionInfo info, QuerySource src, CancellationToken ct)
    {
        var built = SourceSql.Build(src, await DescribeSourceAsync(info, src, ct));
        return (built.Columns, built.ColumnsTruncated, built.Lossy);
    }

    /// <summary>What <see cref="SourceSql.Build"/> expects described: each real table's columns (catalog-validated), or for a custom SQL source
    /// the one list of columns its query returns.</summary>
    private async Task<List<IReadOnlyList<ColumnInfo>>> DescribeSourceAsync(ClickHouseConnectionInfo info, QuerySource src, CancellationToken ct)
    {
        var described = new List<IReadOnlyList<ColumnInfo>>();
        if (src.Kind == SourceSql.Sql) described.Add(await DescribeQueryAsync(info, CustomSql.Clean(src.Sql), ct));
        else foreach (var t in SourceSql.TablesOf(src)) described.Add(await DescribeColumnsAsync(info, src.Db, t, ct)); // validates db + tables
        return described;
    }

    /// <summary>The columns a user's SELECT returns: <c>DESCRIBE (query)</c> reads no rows. The text has passed <see cref="CustomSql.Clean"/> (D105).
    /// A ClickHouse refusal that explains the query itself (syntax, unknown column / table, wrong types, no access) is returned to the user
    /// as a 400 in ClickHouse's own words, trimmed of version and stack details; anything else stays a generic upstream failure.</summary>
    internal async Task<IReadOnlyList<ColumnInfo>> DescribeQueryAsync(ClickHouseConnectionInfo info, string cleanSql, CancellationToken ct)
    {
        try
        {
            var httpClient = SharedClient(info);
            await using var conn = new ClickHouseConnection(BuildConnectionString(info), httpClient);
            await conn.OpenAsync(ct);
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = $"DESCRIBE TABLE (\n{cleanSql}\n)";
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            var columns = new List<ColumnInfo>();
            while (await reader.ReadAsync(ct))
            {
                var name = reader.GetValue(0)?.ToString() ?? string.Empty;
                var type = reader.GetValue(1)?.ToString() ?? string.Empty;
                columns.Add(new ColumnInfo(name, type, ClickHouseType.Categorize(type)));
            }
            return columns;
        }
        catch (ClickHouseServerException ex) when (QueryProblemCodes.Contains(ex.ErrorCode))
        {
            throw new RequestValidationException(QueryProblem(ex.Message), "source.sql");
        }
    }

    /// <summary>What ClickHouse itself makes of a custom SELECT: <c>EXPLAIN SYNTAX</c> returns the query as the server reads it (functions as calls, names resolved, layout gone),
    /// so two texts that print the same mean the same. Reads no rows; the browser compares two of these to tell whether a MySQL round trip kept a query's meaning.
    /// The text has passed <see cref="CustomSql.Clean"/>; errors are reported like <see cref="DescribeQueryAsync"/>'s.</summary>
    internal async Task<string> ExplainSyntaxAsync(ClickHouseConnectionInfo info, string cleanSql, CancellationToken ct)
    {
        try
        {
            var httpClient = SharedClient(info);
            await using var conn = new ClickHouseConnection(BuildConnectionString(info), httpClient);
            await conn.OpenAsync(ct);
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = $"EXPLAIN SYNTAX\n{cleanSql}";
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            var lines = new List<string>();
            while (await reader.ReadAsync(ct)) lines.Add(reader.GetValue(0)?.ToString() ?? string.Empty);
            var text = string.Join("\n", lines);
            return text.Length > 100_000 ? text[..100_000] : text;
        }
        catch (ClickHouseServerException ex) when (QueryProblemCodes.Contains(ex.ErrorCode))
        {
            throw new RequestValidationException(QueryProblem(ex.Message), "source.sql");
        }
    }

    /// <summary>The syntax text of a custom SQL source (<see cref="ExplainSyntaxAsync"/>), after the same request checks as its columns.</summary>
    public async Task<string> SourceSyntaxAsync(ClickHouseConnectionInfo info, QuerySource src, CancellationToken ct)
        => await ExplainSyntaxAsync(info, CustomSql.Clean(src.Sql), ct);

    // ClickHouse codes that describe the user's query rather than the server: syntax, unknown identifier / table / database / function (63: an unknown aggregate or window function), type and argument errors, access.
    internal static readonly HashSet<int> QueryProblemCodes = [27, 36, 42, 43, 44, 46, 47, 48, 53, 60, 62, 63, 81, 215, 386, 497];

    /// <summary>The readable part of a ClickHouse error message: after "DB::Exception:", before the version / stack trace, one line, at most 400 characters.</summary>
    internal static string QueryProblem(string message)
    {
        var at = message.IndexOf("DB::Exception:", StringComparison.Ordinal);
        var text = at >= 0 ? message[(at + "DB::Exception:".Length)..] : message;
        foreach (var cut in new[] { " (version ", "Stack trace", "\n" })
        {
            var i = text.IndexOf(cut, StringComparison.Ordinal);
            if (i >= 0) text = text[..i];
        }
        text = System.Text.RegularExpressions.Regex.Replace(text, @"\s+", " ").Trim();
        if (text.Length > 400) text = text[..400].TrimEnd() + "…";
        return text.Length == 0 ? "ClickHouse could not read the query." : text;
    }

    /// <summary>The unpivoted columns must exist and share one kind (text / number / date …) so the Value column is
    /// comparable; the kept columns must exist. Throws the 400 / unknown-identifier errors the endpoint answers with.</summary>
    internal static void CheckUnpivot(IReadOnlyList<ColumnInfo> described, string[] columns, string[] keep)
    {
        var byName = described.ToDictionary(c => c.Name, c => c, StringComparer.Ordinal);
        foreach (var k in keep) if (!byName.ContainsKey(k)) throw UnknownIdentifierException.Column(k);
        foreach (var c in columns) if (!byName.ContainsKey(c)) throw UnknownIdentifierException.Column(c);
        var kind = byName[columns[0]].Category;
        for (var i = 1; i < columns.Length; i++)
            if (byName[columns[i]].Category != kind) throw new RequestValidationException($"'{columns[i]}' has a different kind of values from '{columns[0]}', so they can't share one Value column.", $"columns[{i}]");
    }

    /// <summary>The unpivot statement: kept and unpivoted cells cut in SQL, each field name bound as <c>{n#:String}</c>,
    /// the result cut to <paramref name="probe"/> rows. ClickHouse applies a SELECT's LIMIT after its <c>arrayJoin</c>, so the one inner
    /// LIMIT bounds the unpivoted rows (verified live), not the source rows. No ORDER BY.</summary>
    internal static string BuildUnpivotSql(string database, string table, IReadOnlyList<string> keep, IReadOnlyList<string> columns, int probe, IEnumerable<string>? tableColumns = null, string skip = "", string settings = "")
    {
        var p = FreeAliasPrefix("__u", tableColumns ?? keep.Concat(columns));
        var keepCells = keep.Select((c, i) => $"{RowSelectExpr(c)} AS `{p}k{i}`");
        var pairs = string.Join(", ", columns.Select((c, i) => $"({{n{i}:String}}, {RowSelectExpr(c)})"));
        var inner = string.Join(", ", keepCells.Append($"arrayJoin([{pairs}]) AS `{p}p`"));
        var outer = string.Join(", ", keep.Select((_, i) => $"`{p}k{i}`").Concat([$"tupleElement(`{p}p`, 1) AS `{p}n`", $"tupleElement(`{p}p`, 2) AS `{p}v`"]));
        return $"SELECT {outer} FROM (SELECT {inner} FROM {Identifier.QualifiedName(database, table)} LIMIT {probe}{skip}){settings}";
    }

    /// <summary>
    /// The first rows of one table unpivoted: each source row becomes one row per chosen column (its name, its value), beside the
    /// kept columns. Database, table and columns are catalog-validated and quoted; the field names shown are bound. Read-only.
    /// </summary>
    /// <exception cref="UnknownIdentifierException">Unknown database, table or column.</exception>
    public async Task<RowsResult> UnpivotAsync(ClickHouseConnectionInfo info, UnpivotRequest req, CancellationToken ct)
    {
        var described = await DescribeColumnsAsync(info, req.Db, req.Table, ct); // validates db + table
        var keep = req.Keep ?? [];
        CheckUnpivot(described, req.Columns, keep);
        var limit = req.Limit ?? ApiLimits.DefaultRowsLimit;
        var probe = limit + 1;
        var (skip, settings) = PageClause(req.Offset, true, info.Guards);
        var sql = BuildUnpivotSql(req.Db, req.Table, keep, req.Columns, probe, described.Select(c => c.Name), skip, settings);

        var httpClient = SharedClient(info);
        await using var conn = new ClickHouseConnection(BuildConnectionString(info), httpClient);
        await conn.OpenAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        for (var i = 0; i < req.Columns.Length; i++) cmd.AddParameter($"n{i}", "String", req.Columns[i]);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        var rows = new List<IReadOnlyList<string?>>();
        while (await reader.ReadAsync(ct))
        {
            var row = new string?[keep.Length + 2];
            for (var i = 0; i < row.Length; i++) row[i] = reader.IsDBNull(i) ? null : RowCell(reader.GetValue(i));
            rows.Add(row);
        }
        var truncated = TrimProbeRow(rows, probe);
        var byName = described.ToDictionary(c => c.Name, c => c, StringComparer.Ordinal);
        var shown = keep.Select(k => new RowColumn(k, byName[k].Type)).ToList();
        // Value is the cell text whatever the source kind; a kept column already named Field / Value gets a trailing "_" on ours.
        var field = "Field"; while (keep.Contains(field)) field += "_";
        var value = "Value"; while (keep.Contains(value)) value += "_";
        shown.Add(new RowColumn(field, "String"));
        shown.Add(new RowColumn(value, "String"));
        return new RowsResult(shown, rows, truncated, limit, false);
    }

    /// <summary>
    /// A histogram: bucket a single numeric column into equal-width bins over its live [min,max]
    /// and count rows per bin — <c>SELECT floor((col-lo)/w) AS bin, count() … GROUP BY bin</c>, with
    /// <c>lo</c>/<c>hi</c>/width computed from scalar subqueries so it is a single bounded statement.
    /// The column is catalog-validated, quoted, and must be numeric; the bucket count is clamped;
    /// filter values are bound (and reused by name across the subqueries).
    /// </summary>
    /// <exception cref="UnknownIdentifierException">Unknown/non-numeric column, or unknown filter column/op.</exception>
    public async Task<HistogramResult> HistogramAsync(
        ClickHouseConnectionInfo info, string database, string table, HistogramRequest req, CancellationToken ct)
    {
        var (columns, qualified) = await ReadableAsync(info, database, table, req.Source, ct); // validates db + table (or describes the custom SQL, read as a derived table)
        var byName = columns.ToDictionary(c => c.Name, c => c, StringComparer.Ordinal);
        if (string.IsNullOrEmpty(req.Column) || !byName.TryGetValue(req.Column, out var col))
            throw UnknownIdentifierException.Column(req.Column, database, table);
        if (col.Category != ClickHouseType.Numeric)
            throw new UnknownIdentifierException("Histogram needs a numeric column.");

        var bins = ClampBuckets(req.Buckets);
        var qname = Identifier.Quote(req.Column);

        var parameters = new List<(string Name, string Type, object Value)>();
        var where = BuildSingleTableFilters(req.Filters ?? [], byName, parameters, database, table);

        // lo/hi from the same filtered set; width guards against a zero span (all-equal column).
        // `bin` is clamped to the last bucket so the maximum value lands inside, not in an extra bin.
        var whole = ClickHouseType.IsWholeNumber(col.Type);
        var sql = BuildHistogramSql(qname, qualified, where, bins, whole);

        var httpClient = SharedClient(info);
        await using var conn = new ClickHouseConnection(BuildConnectionString(info), httpClient);
        await conn.OpenAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        foreach (var (name, type, value) in parameters) cmd.AddParameter(name, type, value);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        var doub = (int i) => reader.IsDBNull(i) ? double.NaN : Convert.ToDouble(reader.GetValue(i), CultureInfo.InvariantCulture);
        var binsOut = new List<HistogramBin>();
        while (await reader.ReadAsync(ct))
        {
            double x0 = doub(1), x1 = doub(2);
            if (!double.IsFinite(x0) || !double.IsFinite(x1)) continue; // defensive: JSON can't carry NaN/∞
            binsOut.Add(new HistogramBin(x0, x1,
                reader.IsDBNull(3) ? 0L : Convert.ToInt64(reader.GetValue(3), CultureInfo.InvariantCulture)));
        }
        return new HistogramResult(binsOut, whole);
    }

    /// <summary>The bucketing query. NULLs are excluded (a NULL value has no bin); <paramref name="where"/> is
    /// empty or " WHERE …" from the user filters, which the guard is combined with.</summary>
    internal static string BuildHistogramSql(string qname, string qualified, string where, int bins, bool whole = false)
    {
        var w = where.Length == 0 ? $" WHERE {qname} IS NOT NULL" : $"{where} AND {qname} IS NOT NULL";
        return
            $"WITH (SELECT min({qname}) FROM {qualified}{w}) AS lo, " +
            $"(SELECT max({qname}) FROM {qualified}{w}) AS hi, " +
            (whole // a whole-number column bins on whole-number widths (never 1–1.4), so a bin holds integers only
                ? $"if(hi > lo, greatest(1, ceil((hi - lo + 1) / {bins})), 1) AS width "
                : $"if(hi > lo, (hi - lo) / {bins}, 1) AS width ") +
            $"SELECT least(toUInt32(floor(({qname} - lo) / width)), {bins - 1}) AS bin, " +
            $"lo + bin * width AS x0, lo + (bin + 1) * width AS x1, count() AS c " +
            $"FROM {qualified}{w} GROUP BY bin, x0, x1 ORDER BY bin";
    }

    /// <summary>
    /// A box plot: the five-number summary (min, Q1, median, Q3, max) of a numeric measure,
    /// optionally grouped by a dimension — <c>SELECT dim, min(m), quantile(0.25)(m), … GROUP BY dim</c>.
    /// The measure must be numeric; identifiers are validated + quoted; the group count is bounded.
    /// </summary>
    /// <exception cref="UnknownIdentifierException">Unknown/non-numeric measure, unknown dimension, or unknown filter column/op.</exception>
    public async Task<BoxPlotResult> BoxPlotAsync(
        ClickHouseConnectionInfo info, string database, string table, BoxPlotRequest req, CancellationToken ct)
    {
        var columns = await DescribeColumnsAsync(info, database, table, ct); // validates db + table
        var byName = columns.ToDictionary(c => c.Name, c => c, StringComparer.Ordinal);
        if (string.IsNullOrEmpty(req.Measure) || !byName.TryGetValue(req.Measure, out var measure))
            throw UnknownIdentifierException.Column(req.Measure, database, table);
        if (measure.Category != ClickHouseType.Numeric)
            throw new UnknownIdentifierException("Box plot needs a numeric measure.");

        var hasDim = !string.IsNullOrEmpty(req.Dimension);
        if (hasDim && !byName.ContainsKey(req.Dimension!)) throw UnknownIdentifierException.Column(req.Dimension, database, table);

        var qm = Identifier.Quote(req.Measure);
        var qualified = Identifier.QualifiedName(database, table);
        var qdim = hasDim ? Identifier.Quote(req.Dimension!) : null;
        var parameters = new List<(string Name, string Type, object Value)>();
        var where = BuildSingleTableFilters(req.Filters ?? [], byName, parameters, database, table);
        return await RunBoxAsync(info, qm, qualified, qdim, where, parameters, req.Limit, "", ct);
    }

    /// <summary>
    /// A box plot over the worksheet's own FROM / joins / WHERE: the request's one row dimension is the value (a numeric column
    /// or a row-level numeric calculation), its optional column dimension the group. The same compilation as <see cref="QueryAsync"/>
    /// (joins, filters, calculations, casts, date parts, a union / unpivot source), so every identifier is catalog-validated and quoted
    /// there and every value bound; only the aggregation differs.
    /// </summary>
    public async Task<BoxPlotResult> BoxPlotAsync(ClickHouseConnectionInfo info, QueryRequest req, CancellationToken ct)
    {
        var parts = new BoxParts();
        await QueryCoreAsync(info, req, ct, ApiLimits.MaxRowLimit, sample: false, parts);
        return await RunBoxAsync(info, parts.Value, parts.From, parts.Group, parts.Where, parts.Parameters, req.Limit, parts.Settings, ct);
    }

    /// <summary>The pieces of a worksheet query a box plot reuses: the value and group SQL, the FROM (after the keyword) with joins,
    /// the WHERE, the bound parameters, and the join-nulls setting.</summary>
    private sealed class BoxParts
    {
        public string Value = "", From = "", Where = "", Settings = "";
        public string? Group;
        public List<(string Name, string Type, object Value)> Parameters = [];
    }

    private async Task<BoxPlotResult> RunBoxAsync(ClickHouseConnectionInfo info, string qm, string qualified, string? qdim, string where,
        List<(string Name, string Type, object Value)> parameters, int? requestedLimit, string settings, CancellationToken ct)
    {
        var hasDim = qdim is not null;
        var sql = new StringBuilder("SELECT ");
        if (hasDim) sql.Append($"{qdim} AS __bx_label, ");
        sql.Append($"min({qm}) AS lo, quantile(0.25)({qm}) AS q1, quantile(0.5)({qm}) AS med, ")
           .Append($"quantile(0.75)({qm}) AS q3, max({qm}) AS hi FROM ")
           .Append(qualified);
        sql.Append(where);
        if (hasDim) sql.Append(" GROUP BY __bx_label ORDER BY __bx_label ASC");
        var limit = ProbeLimit(requestedLimit);
        sql.Append(" LIMIT ").Append(limit).Append(settings);

        var httpClient = SharedClient(info);
        await using var conn = new ClickHouseConnection(BuildConnectionString(info), httpClient);
        await conn.OpenAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql.ToString();
        foreach (var (name, type, value) in parameters) cmd.AddParameter(name, type, value);

        var stats = new List<(string? Label, double Lo, double Q1, double Med, double Q3, double Hi)?>(); // null = a no-row group
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            var b = hasDim ? 1 : 0; // column offset for the stats when a label column is present
            var doub = (int i) => reader.IsDBNull(i) ? double.NaN : Convert.ToDouble(reader.GetValue(i), CultureInfo.InvariantCulture);
            while (await reader.ReadAsync(ct))
            {
                var label = hasDim ? (reader.IsDBNull(0) ? null : FormatKey(reader.GetValue(0))) : null;
                double lo = doub(b), q1 = doub(b + 1), med = doub(b + 2), q3 = doub(b + 3), hi = doub(b + 4);
                stats.Add(new[] { lo, q1, med, q3, hi }.All(double.IsFinite) ? (label, lo, q1, med, q3, hi) : null);
            }
        }
        var truncated = TrimProbeRow(stats, limit);
        var kept = stats.OfType<(string? Label, double Lo, double Q1, double Med, double Q3, double Hi)>().ToList();

        // Tukey whiskers + outlier points: two more bounded SELECTs over the same filtered rows.
        var whiskers = new Dictionary<string, (double Lo, double Hi)>(StringComparer.Ordinal); // keyed by BoxKey: NULL and "" never collide
        await using (var wcmd = conn.CreateCommand())
        {
            wcmd.CommandText = BuildBoxWhiskerSql(qm, qualified, qdim, where, limit) + settings;
            foreach (var (name, type, value) in parameters) wcmd.AddParameter(name, type, value);
            await using var wr = await wcmd.ExecuteReaderAsync(ct);
            var b = hasDim ? 1 : 0;
            while (await wr.ReadAsync(ct))
            {
                if (wr.IsDBNull(b) || wr.IsDBNull(b + 1)) continue;
                var label = hasDim && !wr.IsDBNull(0) ? FormatKey(wr.GetValue(0)) : null;
                whiskers[BoxKey(label)] = (Convert.ToDouble(wr.GetValue(b), CultureInfo.InvariantCulture), Convert.ToDouble(wr.GetValue(b + 1), CultureInfo.InvariantCulture));
            }
        }
        var outliers = new List<BoxPlotOutlier>();
        var outlierProbe = ApiLimits.MaxBoxOutliers + 1;
        await using (var ocmd = conn.CreateCommand())
        {
            ocmd.CommandText = BuildBoxOutlierSql(qm, qualified, qdim, where, limit, outlierProbe) + settings;
            foreach (var (name, type, value) in parameters) ocmd.AddParameter(name, type, value);
            await using var or = await ocmd.ExecuteReaderAsync(ct);
            var b = hasDim ? 1 : 0;
            while (await or.ReadAsync(ct))
            {
                if (or.IsDBNull(b)) continue;
                var label = hasDim && !or.IsDBNull(0) ? FormatKey(or.GetValue(0)) : null;
                outliers.Add(new BoxPlotOutlier(label, Convert.ToDouble(or.GetValue(b), CultureInfo.InvariantCulture)));
            }
        }
        // Drop the hidden probe group's points first, so they can neither use the cap nor set the flag.
        var shownKeys = kept.Select(k => BoxKey(k.Label)).ToHashSet(StringComparer.Ordinal);
        outliers.RemoveAll(o => !shownKeys.Contains(BoxKey(o.Label)));
        var outliersTruncated = TrimProbeRow(outliers, outlierProbe);

        var groups = kept.Select(k =>
        {
            var w = whiskers.TryGetValue(BoxKey(k.Label), out var ww) ? ww : (k.Lo, k.Hi);
            return new BoxPlotGroup(k.Label, k.Lo, k.Q1, k.Med, k.Q3, k.Hi, w.Item1, w.Item2);
        }).ToList();
        return new BoxPlotResult(groups, truncated, outliers, outliersTruncated);
    }

    private const string BoxLowFence = "s.__bx_q1 - 1.5 * (s.__bx_q3 - s.__bx_q1)", BoxHighFence = "s.__bx_q3 + 1.5 * (s.__bx_q3 - s.__bx_q1)";

    /// <summary>A null-safe dictionary key for a group label (NULL is not the empty string).</summary>
    private static string BoxKey(string? label) => label is null ? "N" : "S" + label;

    /// <summary>The d (values) joined to s (per-group Q1/Q3, at most <paramref name="groupLimit"/> groups) FROM clause
    /// of the Tukey-fence queries. <paramref name="qdim"/> null = one ungrouped box (scalar fence, CROSS JOIN).
    /// Every alias is <c>__bx_*</c> so a user column in <paramref name="where"/> (e.g. one named v or label) can
    /// never resolve to an alias. Groups join on (text form, is-NULL) because ClickHouse never matches NULL keys.</summary>
    private static string BoxFenceFrom(string qm, string qualified, string? qdim, string where, int groupLimit)
        => qdim is null
            ? $" FROM (SELECT {qm} AS __bx_v FROM {qualified}{where}) AS d CROSS JOIN " +
              $"(SELECT quantile(0.25)({qm}) AS __bx_q1, quantile(0.75)({qm}) AS __bx_q3 FROM {qualified}{where}) AS s"
            : $" FROM (SELECT {qdim} AS __bx_label, ifNull(toString(__bx_label), '') AS __bx_k, isNull(__bx_label) AS __bx_n, {qm} AS __bx_v FROM {qualified}{where}) AS d INNER JOIN " +
              $"(SELECT {qdim} AS __bx_label, ifNull(toString(__bx_label), '') AS __bx_k, isNull(__bx_label) AS __bx_n, quantile(0.25)({qm}) AS __bx_q1, quantile(0.75)({qm}) AS __bx_q3 FROM {qualified}{where} " +
              $"GROUP BY __bx_label ORDER BY __bx_label ASC LIMIT {groupLimit}) AS s ON d.__bx_k = s.__bx_k AND d.__bx_n = s.__bx_n";

    /// <summary>Per group, the extreme values inside the Tukey fences (the whisker ends). Pure + testable; every
    /// identifier arrives quoted, <paramref name="where"/> carries bound parameters only.</summary>
    internal static string BuildBoxWhiskerSql(string qm, string qualified, string? qdim, string where, int groupLimit)
    {
        var inside = $"d.__bx_v >= {BoxLowFence} AND d.__bx_v <= {BoxHighFence}";
        var head = qdim is null ? "SELECT " : "SELECT d.__bx_label AS __bx_label, ";
        return head + $"minIf(d.__bx_v, {inside}) AS wlo, maxIf(d.__bx_v, {inside}) AS whi" + BoxFenceFrom(qm, qualified, qdim, where, groupLimit)
            + (qdim is null ? "" : $" GROUP BY d.__bx_label ORDER BY d.__bx_label ASC LIMIT {groupLimit}");
    }

    /// <summary>The values beyond the Tukey fences, at most <paramref name="outlierLimit"/> rows.</summary>
    internal static string BuildBoxOutlierSql(string qm, string qualified, string? qdim, string where, int groupLimit, int outlierLimit)
    {
        var head = qdim is null ? "SELECT d.__bx_v AS v" : "SELECT d.__bx_label AS label, d.__bx_v AS v";
        return head + BoxFenceFrom(qm, qualified, qdim, where, groupLimit)
            + $" WHERE d.__bx_v < {BoxLowFence} OR d.__bx_v > {BoxHighFence} ORDER BY " + (qdim is null ? "d.__bx_v" : "d.__bx_label ASC, d.__bx_v") + $" ASC LIMIT {outlierLimit}";
    }

    /// <summary>
    /// Run a worksheet query that may join several related tables (the Tableau-style shelves). The
    /// FROM chains the base table + each join edge (join on the relationship's keys, aliased
    /// t0, t1, …). Dimensions arrive split by shelf — <see cref="QueryRequest.RowDimensions"/> then
    /// <see cref="QueryRequest.ColumnDimensions"/> — and are grouped in that order, so each row's keys
    /// are <c>[rowDim…, colDim…]</c> (selected k0, k1, …); measures are aggregated as v0, v1, …. When
    /// no measures are given an implicit <c>count()</c> is added. When there are column dimensions the
    /// result is ordered by the dimension keys (stable crosstab layout); otherwise by the first
    /// measure (descending), preserving the chart/flat-table behaviour. All identifiers are catalog-
    /// validated and quoted, aggregations/operators whitelisted, and filter values bound.
    /// </summary>
    /// <exception cref="UnknownIdentifierException">An identifier/agg/op is unknown or references a table not in the query.</exception>
    public async Task<QueryResult> QueryAsync(ClickHouseConnectionInfo info, QueryRequest req, CancellationToken ct, int maxLimit = ApiLimits.MaxRowLimit)
    {
        // Result cache: the same request on the same server + user within a minute is answered from
        // memory (logged); Fresh (Refresh) skips the lookup and replaces the entry.
        var key = _cache is null ? null : CacheKey(info, req, maxLimit);
        if (key is not null && req.Fresh != true && _cache!.TryGetValue(key, out QueryResult? hit) && hit is not null)
        {
            _logger.LogInformation("Worksheet query served from the result cache.");
            return hit with { Cached = true };
        }
        QueryResult result;
        try { result = await QueryCoreAsync(info, req, ct, maxLimit, sample: req.Approximate == true); }
        catch (ClickHouseServerException ex) when (req.Approximate == true && ex.ErrorCode != 159)
        {
            // A sampled query the server refuses (e.g. SAMPLE syntax / key) runs once more unsampled.
            _logger.LogWarning("Sampled query failed ({Code}); running it without the sample.", ex.ErrorCode);
            result = await QueryCoreAsync(info, req, ct, maxLimit, sample: false);
        }
        if (key is not null)
            _cache!.Set(key, result, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = CacheTtl, Size = 1 + result.Rows.Count / 500 });
        return result;
    }

    private async Task<QueryResult> QueryCoreAsync(ClickHouseConnectionInfo info, QueryRequest req, CancellationToken ct, int maxLimit, bool sample, BoxParts? box = null)
    {
        var aliases = new Dictionary<string, string>();                 // "db\0table" -> alias
        var categories = new Dictionary<string, Dictionary<string, string>>(); // "db\0table" -> col -> category
        var rawTypes = new Dictionary<string, Dictionary<string, string>>();   // same shape, raw ClickHouse type
        static string Key(string db, string table) => $"{db}\0{table}";

        async Task<Dictionary<string, string>> ColumnsOf(string db, string table)
        {
            var key = Key(db, table);
            if (!categories.TryGetValue(key, out var map))
            {
                var cols = await DescribeColumnsAsync(info, db, table, ct); // validates db + table
                map = cols.ToDictionary(c => c.Name, c => c.Category, StringComparer.Ordinal);
                categories[key] = map;
                rawTypes[key] = cols.ToDictionary(c => c.Name, c => c.Type, StringComparer.Ordinal);
            }
            return map;
        }
        async Task<string> QualifyAsync(string db, string table, string column)
        {
            var cols = await ColumnsOf(db, table);
            if (!cols.ContainsKey(column)) throw UnknownIdentifierException.Column(column, db, table);
            if (!aliases.TryGetValue(Key(db, table), out var alias))
                throw new UnknownIdentifierException("Field references a table not in the query.");
            return $"{alias}.{Identifier.Quote(column)}";
        }

        // A cast column's expression and the category/date-only it then has (the column's own with no cast).
        async Task<string> CastedAsync(string db, string table, string column, string? cast, string field)
        {
            var expr = await QualifyAsync(db, table, column);
            return TypeCast.Apply(cast, expr, categories[Key(db, table)][column], column, field);
        }
        string CategoryOfRef(string db, string table, string column, string? cast) =>
            TypeCast.EffectiveCategory(categories[Key(db, table)][column], cast);
        bool DateOnlyOfRef(string db, string table, string column, string? cast) =>
            TypeCast.DateOnly(cast, ClickHouseType.IsDateOnly(rawTypes[Key(db, table)][column]));

        // Every bound value of the request — filter values, calculation literals and a source's table labels / field names — goes in
        // this one list, which every statement below (page, total, Other) is sent with; each calculation is compiled ONCE with its own prefix c{n}.
        var parameters = new List<(string Name, string Type, object Value)>();

        // A union / unpivot source stands in for the base table: its derived table is read as t0 and its columns are known up front
        // (no catalog table of that name is described), so every field reference below resolves against them. No joins, no sample.
        SourceBuild? source = null;
        if (req.Source is { } src)
        {
            source = SourceSql.Build(src, await DescribeSourceAsync(info, src, ct)); // validates db + tables (or describes the custom SQL)
            categories[Key(src.Db, src.Name)] = source.Columns.ToDictionary(c => c.Name, c => c.Category, StringComparer.Ordinal);
            rawTypes[Key(src.Db, src.Name)] = source.Columns.ToDictionary(c => c.Name, c => c.Type, StringComparer.Ordinal);
            parameters.AddRange(source.Parameters);
        }

        // Custom SQL cards (D105): each stands in for the catalog table of its name wherever the query reads it, so its columns are the query's own.
        var derived = new Dictionary<string, string>(StringComparer.Ordinal); // "db\0table" -> "(SELECT …)"
        foreach (var cs in req.Sources ?? [])
        {
            var built = SourceSql.Build(cs, await DescribeSourceAsync(info, cs, ct));
            categories[Key(cs.Db, cs.Name)] = built.Columns.ToDictionary(c => c.Name, c => c.Category, StringComparer.Ordinal);
            rawTypes[Key(cs.Db, cs.Name)] = built.Columns.ToDictionary(c => c.Name, c => c.Type, StringComparer.Ordinal);
            derived[Key(cs.Db, cs.Name)] = $"({built.Sql})";
        }
        string TableExpr(string db, string table) => derived.TryGetValue(Key(db, table), out var d) ? d : Identifier.QualifiedName(db, table);

        // Base table = t0.
        await ColumnsOf(req.From.Db, req.From.Table);
        aliases[Key(req.From.Db, req.From.Table)] = "t0";
        var from = new StringBuilder(" FROM ")
            .Append(source is null ? TableExpr(req.From.Db, req.From.Table) : $"({source.Sql})").Append(" AS t0");
        // In approximate mode a base table with a sampling key is read as a 10% sample; counts and sums
        // are scaled back by its _sample_factor below.
        // A right or full join can produce rows with no base-table row, which a base sample + its scale factor
        // can't represent — those views are read exactly (the result's approx note then reports no sample).
        var joinTypes = (req.Joins ?? []).Select(j => j.Type).ToList();
        var anyBeyondInner = joinTypes.Any(IsOuter);
        if (NullsUnavailable(joinTypes, info))
            throw new RequestValidationException("Right and full joins need the server to accept the join_use_nulls setting — this connection's profile refuses settings.", "joins");
        var sampled = source is null && !derived.ContainsKey(Key(req.From.Db, req.From.Table)) && sample && req.Disaggregate != true && req.Joins?.Any(j => j.Aggregate == true) != true && CanSample(joinTypes) && await HasSamplingKeyAsync(info, req.From.Db, req.From.Table, ct);
        if (sampled) from.Append(" SAMPLE ").Append(SampleFraction.ToString(CultureInfo.InvariantCulture));

        var next = 1;
        AggregateJoin? aggJ = null; // aggregate-before-join: the two tables become grouped subqueries (see AggregateJoin)
        string aggJoin = "", aggOn = "";
        var anyLeft = anyBeyondInner; // any outer join asks the server for NULLs (join_use_nulls)
        foreach (var j in req.Joins ?? [])
        {
            if (!aliases.ContainsKey(Key(j.Left.Db, j.Left.Table)))
                throw new UnknownIdentifierException("Join references a table not yet in the query.");
            var leftExpr = await QualifyAsync(j.Left.Db, j.Left.Table, j.Left.Column);
            var extraLeft = new List<(string Left, string Right)>();
            foreach (var pair in j.Pairs ?? [])
            {
                extraLeft.Add((await QualifyAsync(j.Left.Db, j.Left.Table, pair.Left), pair.Right));
                await ColumnsOf(j.Right.Db, j.Right.Table);
                if (!categories[Key(j.Right.Db, j.Right.Table)].ContainsKey(pair.Right)) throw UnknownIdentifierException.Column(pair.Right, j.Right.Db, j.Right.Table);
            }

            var rightKey = Key(j.Right.Db, j.Right.Table);
            await ColumnsOf(j.Right.Db, j.Right.Table);
            var rightCols = categories[rightKey];
            if (!rightCols.ContainsKey(j.Right.Column)) throw UnknownIdentifierException.Column(j.Right.Column, j.Right.Db, j.Right.Table);
            if (!aliases.TryGetValue(rightKey, out var rightAlias))
            {
                rightAlias = $"t{next++}";
                aliases[rightKey] = rightAlias;
                if (j.Aggregate == true)
                {
                    if (source is not null) throw new RequestValidationException("A union or unpivot can't be joined.", "joins");
                    aggJ = new AggregateJoin(j.FilterDirection != "single");
                    aggJ.AddSide("t0", TableExpr(req.From.Db, req.From.Table));
                    aggJ.AddSide(rightAlias, TableExpr(j.Right.Db, j.Right.Table));
                    aggJ.Keys([(Identifier.Quote(j.Left.Column), Identifier.Quote(j.Right.Column)),
                        .. (j.Pairs ?? []).Select(p => (Identifier.Quote(p.Left), Identifier.Quote(p.Right)))]);
                    aggJoin = JoinKeyword(j.Type);
                    aggOn = JoinOn(leftExpr, rightAlias, j.Right.Column, extraLeft);
                }
                else
                    from.Append(JoinKeyword(j.Type)).Append(TableExpr(j.Right.Db, j.Right.Table))
                        .Append(" AS ").Append(rightAlias)
                        .Append(JoinOn(leftExpr, rightAlias, j.Right.Column, extraLeft));
            }
            else if (j.Aggregate == true)
                throw new RequestValidationException("Aggregating before the join needs two different tables.", "joins");
        }

        // Dimensions → group-by columns, selected k0, k1, …, ordered row dimensions first (left stub
        // of the crosstab) then column dimensions (top header). Each row's keys follow this order.
        var dimExprs = new List<string>();
        var rowDimNames = new List<string>();
        var colDimNames = new List<string>();
        var dimRefs = new List<ColumnRef>();
        var approximate = req.Approximate == true;
        var calcCount = 0;
        async Task<CompiledCalc> CompileCalcAsync(ExprNode calc, string field)
        {
            // Each field goes through QualifyAsync (catalog check + quote; a table not in the query is the usual error).
            // A column the catalog doesn't know is left out, so the validator names it with its path.
            var refs = await CalcSql.ResolveCalcRefsAsync(CalcSql.CalcFields(calc), (db, table) => aliases.ContainsKey(Key(db, table)), ColumnsOf, QualifyAsync);
            return CalcSql.CompileCalc(calc, field, refs, parameters, $"c{calcCount++}", sampled, approximate);
        }
        async Task<string> BoxValueAsync(ColumnRef d, string field)
        {
            if (d.Calc is { } calc)
            {
                var c = await CompileCalcAsync(calc, field);
                if (c.Info.IsAggregate) throw new RequestValidationException("A box plot reads one value per row — a calculation with an aggregate has none.", field + ".calc");
                if (c.Info.Type != CalcType.Number) throw new RequestValidationException("A box plot needs a numeric value — this calculation isn't a number.", field + ".calc");
                return c.Sql;
            }
            var expr = await CastedAsync(d.Db, d.Table, d.Column, d.Cast, field);
            if (CategoryOfRef(d.Db, d.Table, d.Column, d.Cast) != ClickHouseType.Numeric)
                throw new RequestValidationException($"A box plot needs a numeric value — {d.Column} isn't one.", field);
            return expr;
        }
        var rowIndex = 0;
        foreach (var d in req.RowDimensions ?? [])
        {
            var field = $"rowDimensions[{rowIndex++}]";
            if (box is not null) { dimExprs.Add(await BoxValueAsync(d, field)); dimRefs.Add(d); continue; } // a box plot's value: one numeric expression per row
            dimExprs.Add(d.Calc is { } calc ? CalcSql.CalcDimensionSql(await CompileCalcAsync(calc, field), field) : await CastedAsync(d.Db, d.Table, d.Column, d.Cast, field));
            rowDimNames.Add(d.Calc is null ? $"{d.Table}.{d.Column}" : CalcSql.CalcLabel(d.Column));
            dimRefs.Add(d);
        }
        var colIndex = 0;
        foreach (var d in req.ColumnDimensions ?? [])
        {
            var field = $"columnDimensions[{colIndex++}]";
            dimExprs.Add(d.Calc is { } calc ? CalcSql.CalcDimensionSql(await CompileCalcAsync(calc, field), field) : await CastedAsync(d.Db, d.Table, d.Column, d.Cast, field));
            colDimNames.Add(d.Calc is null ? $"{d.Table}.{d.Column}" : CalcSql.CalcLabel(d.Column));
            dimRefs.Add(d);
        }

        // Aggregate-before-join: each table's subquery reads the join key and every field the view groups by raw (the dimension expressions above sit on those columns).
        if (aggJ is not null)
            foreach (var d in dimRefs) aggJ.Need(aliases[Key(d.Db, d.Table)], Identifier.Quote(d.Column));
        string AliasOf(string db, string table) => aliases.GetValueOrDefault(Key(db, table), "t0");

        // Measures → aggregated columns, selected as v0, v1, … (in request order). No measures →
        // an implicit count() so every view (bar/line/KPI) has a value to plot.
        var measExprs = new List<string>();
        var measNames = new List<string>();
        var measNumeric = new List<bool>();
        var measIndex = 0;
        foreach (var m in req.Measures ?? [])
        {
            var mIdx = measIndex++;
            if (req.Disaggregate == true)
            {
                // Aggregate Measures off: the raw value of each source row (the aggregation is ignored); numbers only, like a scatter's axes.
                if (m.Calc is { } rawCalc)
                {
                    measExprs.Add(CalcSql.CalcRowSql(await CompileCalcAsync(rawCalc, $"measures[{mIdx}]"), $"measures[{mIdx}]"));
                    measNames.Add(CalcSql.CalcLabel(m.Column));
                }
                else
                {
                    if (!(await ColumnsOf(m.Db, m.Table)).ContainsKey(m.Column)) throw UnknownIdentifierException.Column(m.Column, m.Db, m.Table);
                    if (TypeCast.EffectiveCategory((await ColumnsOf(m.Db, m.Table))[m.Column], m.Cast) != ClickHouseType.Numeric)
                        throw new RequestValidationException($"Aggregate Measures off needs a numeric measure — {m.Column} is not.", $"measures[{mIdx}]");
                    measExprs.Add(await CastedAsync(m.Db, m.Table, m.Column, m.Cast, $"measures[{mIdx}]"));
                    measNames.Add(m.Column);
                }
                measNumeric.Add(true);
                continue;
            }
            if (m.Calc is { } mCalc)
            {
                // An aggregate tree as is; a row-level tree aggregated by the pill. No "count" default here.
                var (calcSql, calcNumeric) = CalcSql.CalcMeasureSql(m.Agg, await CompileCalcAsync(mCalc, $"measures[{mIdx}]"), $"measures[{mIdx}]", sampled, approximate);
                measExprs.Add(calcSql);
                measNames.Add(CalcSql.CalcLabel(m.Column));
                measNumeric.Add(calcNumeric);
                continue;
            }
            var mAgg = (m.Agg ?? "count").ToLowerInvariant();
            if (!Aggregations.Contains(mAgg)) throw new UnknownIdentifierException("Unknown aggregation.");
            if (mAgg != "count" && !(await ColumnsOf(m.Db, m.Table)).ContainsKey(m.Column))
                throw UnknownIdentifierException.Column(m.Column, m.Db, m.Table);
            var category = mAgg == "count" ? ClickHouseType.Numeric : TypeCast.EffectiveCategory((await ColumnsOf(m.Db, m.Table)).GetValueOrDefault(m.Column, ClickHouseType.Other), m.Cast);
            if (mAgg is "sum" or "avg" or "median" or "percentile" or "stddev" or "variance" or "stddevpop" or "variancepop" && category != ClickHouseType.Numeric)
                throw new RequestValidationException($"{char.ToUpperInvariant(mAgg[0])}{mAgg[1..]} needs a numeric column — {m.Column} is {category}.", $"measures[{mIdx}]");
            if (mAgg == "attr" && category is ClickHouseType.Compound or ClickHouseType.Other)
                throw new RequestValidationException($"Attr can't summarise {m.Column} — it is a compound column.", $"measures[{mIdx}]");
            measNumeric.Add(mAgg is "count" or "countdistinct" or "countnonnull" or "sum" or "avg" or "median" or "percentile" or "stddev" or "variance" or "stddevpop" or "variancepop" || category == ClickHouseType.Numeric);
            // One aggregate writer for plain and calculated measures; sampled sums/counts are scaled back,
            // approximate mode estimates distinct counts (uniq).
            // A percentile's fraction is a bound Float64 parameter (mp{n}), never text.
            var mFraction = mAgg == "percentile" ? BindFraction(m.P, $"mp{mIdx}", $"measures[{mIdx}].p", parameters) : null;
            var mExpr = mAgg == "count" ? "" : await CastedAsync(m.Db, m.Table, m.Column, m.Cast, $"measures[{mIdx}]");
            measExprs.Add(aggJ is null ? AggregateSql(mAgg, mExpr, sampled, approximate, mFraction) : aggJ.Measure(mAgg, AliasOf(m.Db, m.Table), mExpr, $"measures[{mIdx}]"));
            measNames.Add(MeasureName(mAgg, m.Column, m.P));
        }
        if (measExprs.Count == 0)
        {
            measExprs.Add(aggJ is null ? AggregateSql("count", "", sampled, approximate) : aggJ.Measure("count", "t0", "", "measures"));
            measNames.Add("count");
            measNumeric.Add(true);
        }

        var conditions = new List<string>();
        // With aggregate-before-join a filter is applied inside its own table's subquery (and, filtering both ways, limits the other table's keys).
        void AddCondition(QueryFilter f, string condition)
        {
            if (aggJ is null) conditions.Add(condition);
            else aggJ.Where(AliasOf(f.Db, f.Table), condition);
        }
        var filters = req.Filters ?? [];
        var tops = new List<(QueryFilter F, int Index)>();
        for (var i = 0; i < filters.Length; i++)
        {
            var f = filters[i];
            if (RequestRules.IsRanking(f.Op)) { tops.Add((f, i)); continue; } // after the others
            if (f.Calc is { } fCalc)
            {
                // Row-level calculation → WHERE, with its own literals (prefix c{n}) and the compared values bound as p{i}.
                var (calcExpr, calcCategory) = CalcSql.CalcFilterSql(await CompileCalcAsync(fCalc, $"filters[{i}]"), $"filters[{i}]");
                AddCondition(f, BuildCondition(f.Op, $"p{i}", calcExpr, calcCategory, CalcSql.CalcLabel(f.Column), $"filters[{i}]", f.Value, f.Values, parameters));
                continue;
            }
            var expr = await CastedAsync(f.Db, f.Table, f.Column, f.Cast, $"filters[{i}]"); // validates + quotes the column; cast
            AddCondition(f, BuildCondition(f.Op, $"p{i}", expr, CategoryOfRef(f.Db, f.Table, f.Column, f.Cast), f.Column, $"filters[{i}]", f.Value, f.Values, parameters,
                DateOnlyOfRef(f.Db, f.Table, f.Column, f.Cast), f.Part));
        }
        // Top-N filters: the column's members ranked by an aggregate over the same joins and the other
        // filters — `col IN (SELECT col … GROUP BY col ORDER BY agg DESC LIMIT n)`. Column and measure are
        // catalog-validated, the aggregation whitelisted, n a validated integer.
        var others = conditions.Count > 0 ? " WHERE " + string.Join(" AND ", conditions) : "";
        foreach (var (f, i) in tops)
        {
            var expr = await CastedAsync(f.Db, f.Table, f.Column, f.Cast, $"filters[{i}]");
            var by = f.TopBy!;
            string rank;
            if (by.Calc is { } byCalc)
            {
                // Compiled once; its literals join `parameters`, which the page and total statements carry.
                rank = CalcSql.CalcMeasureSql(by.Agg, await CompileCalcAsync(byCalc, $"filters[{i}].topBy"), $"filters[{i}].topBy", sampled, approximate).Sql;
                conditions.Add(RankedCondition(expr, from.ToString(), others, rank, f, i, parameters));
                continue;
            }
            var agg = (by.Agg ?? "sum").ToLowerInvariant();
            if (!Aggregations.Contains(agg)) throw new UnknownIdentifierException("Unknown aggregation.");
            if (agg == "count") rank = "count()";
            else
            {
                var byCols = await ColumnsOf(by.Db, by.Table);
                if (!byCols.TryGetValue(by.Column, out var byCat)) throw UnknownIdentifierException.Column(by.Column, by.Db, by.Table);
                byCat = TypeCast.EffectiveCategory(byCat, by.Cast);
                if (agg == "attr" && byCat is ClickHouseType.Compound or ClickHouseType.Other)
                    throw new RequestValidationException($"Top-N can't rank by attr of {by.Column} — it is a compound column.", $"filters[{i}].topBy");
                if (agg is "sum" or "avg" or "median" or "percentile" or "stddev" or "variance" or "stddevpop" or "variancepop" && byCat != ClickHouseType.Numeric)
                    throw new RequestValidationException($"Top-N can't rank by {agg} of {by.Column} — it isn't numeric.", $"filters[{i}].topBy");
                var byExpr = await CastedAsync(by.Db, by.Table, by.Column, by.Cast, $"filters[{i}].topBy");
                rank = PlainRankSql(agg, byExpr, agg == "percentile" ? BindFraction(by.P, $"tp{i}", $"filters[{i}].topBy.p", parameters) : null);
            }
            conditions.Add(RankedCondition(expr, from.ToString(), others, rank, f, i, parameters));
        }
        var where = conditions.Count > 0 ? " WHERE " + string.Join(" AND ", conditions) : "";
        if (aggJ is not null) from.Clear().Append(aggJ.FromSql(aggJoin, aggOn));

        // Date grouping: the first date/time dimension is truncated to a calendar grain (whitelisted
        // function over the already-quoted column), so a long time axis returns months, not millions
        // of timestamps. "auto" asks ClickHouse for the range first.
        // A dimension's own date part comes first (whitelisted function); only a date dimension left on
        // "auto" (or unset) takes part in the chart-wide grouping below.
        for (var i = 0; i < dimRefs.Count; i++)
        {
            var d = dimRefs[i];
            if (d.Calc is not null || d.DatePart is null or "auto" or "exact") continue; // a calculation is never date-grouped
            if (CategoryOfRef(d.Db, d.Table, d.Column, d.Cast) != ClickHouseType.Temporal)
                throw new RequestValidationException($"A date part needs a date column — {d.Column} isn't one.", "datePart");
            dimExprs[i] = DatePartExpression(d.DatePart, dimExprs[i], DateOnlyOfRef(d.Db, d.Table, d.Column, d.Cast))!;
        }

        if (box is not null)
        {
            // A box plot takes the FROM, WHERE and bound values compiled above and runs its own quantile statements.
            box.Value = dimExprs[0]; box.Group = dimExprs.Count > 1 ? dimExprs[1] : null;
            box.From = from.ToString()[" FROM ".Length..]; box.Where = where; box.Parameters = parameters; box.Settings = Settings(anyLeft, info);
            return null!;
        }

        DateBucketApplied? bucket = null;
        if (req.DateBucket is { } wanted)
        {
            var bi = dimRefs.FindIndex(d => d.Calc is null && d.DatePart is null or "auto" && CategoryOfRef(d.Db, d.Table, d.Column, d.Cast) == ClickHouseType.Temporal);
            if (bi >= 0)
            {
                var dateOnly = DateOnlyOfRef(dimRefs[bi].Db, dimRefs[bi].Table, dimRefs[bi].Column, dimRefs[bi].Cast);
                var grain = wanted == "auto"
                    ? await AutoGrainAsync(info, dimExprs[bi], from.ToString(), where + Settings(anyLeft, info),
                        ParametersUsedBy(dimExprs[bi] + from + where, parameters), dateOnly, ct)
                    : wanted;
                if (grain == "hour" && dateOnly) grain = "day";
                if (grain is not null)
                {
                    dimExprs[bi] = BucketExpression(grain, dimExprs[bi]);
                    bucket = new DateBucketApplied(bi, grain);
                }
            }
        }

        var selects = new List<string>();
        for (var i = 0; i < dimExprs.Count; i++) selects.Add($"{dimExprs[i]} AS k{i}");
        for (var i = 0; i < measExprs.Count; i++) selects.Add($"{measExprs[i]} AS v{i}");
        var groupBy = dimExprs.Count > 0 && req.Disaggregate != true
            ? " GROUP BY " + string.Join(", ", Enumerable.Range(0, dimExprs.Count).Select(i => $"k{i}"))
            : "";
        var grouped = "SELECT " + string.Join(", ", selects) + from + where + groupBy + BuildHaving(req.Having, measExprs.Count, parameters);

        // ORDER BY: the requested sort column (a generated k{n}/v{n} alias, validated against the
        // dimension/measure counts) in the chosen direction, defaulting to ascending by the first
        // dimension (or first measure if there are none). The remaining dimension keys are always
        // appended ascending so the crosstab's nested layout stays stable regardless of the sort —
        // and so paging with OFFSET is deterministic (group keys are unique).
        var sortCol = dimExprs.Count > 0 ? "k0" : "v0";
        var sortDesc = false;
        if (req.Sort is { } srt && IsValidSortAlias(srt.Column, dimExprs.Count, measExprs.Count))
        {
            sortCol = srt.Column;
            sortDesc = srt.Desc;
        }
        var orderParts = new List<string> { $"{sortCol} {(sortDesc ? "DESC" : "ASC")}" };
        for (var i = 0; i < dimExprs.Count; i++)
        {
            var a = $"k{i}";
            if (a != sortCol) orderParts.Add($"{a} ASC");
        }
        // Per-row marks have no unique key: order by every column, so a page boundary (LIMIT / OFFSET) falls in the same place on every request.
        if (req.Disaggregate == true)
            for (var i = 0; i < measExprs.Count; i++)
            {
                var a = $"v{i}";
                if (a != sortCol) orderParts.Add($"{a} ASC");
            }
        var ordered = grouped + " ORDER BY " + string.Join(", ", orderParts);
        var limit = ProbeLimit(req.Limit, maxLimit);
        var offset = req.Offset is > 0 ? $" OFFSET {req.Offset.Value}" : "";

        // The group count runs alongside the page (its own connection), only when asked.
        var totalTask = req.WithTotal == true
            ? (dimExprs.Count == 0 && req.Having is not { Length: > 0 } && req.Disaggregate != true ? Task.FromResult<long?>(1) : CountGroupsAsync(info, grouped, parameters, ct, Settings(anyLeft, info)))
            : Task.FromResult<long?>(null);

        var rows = new List<QueryResultRow>();
        await using (var conn = await OpenAsync(info, ct))
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = ordered + $" LIMIT {limit}" + offset + Settings(anyLeft, info);
            foreach (var (name, type, value) in parameters) cmd.AddParameter(name, type, value);

            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                var keys = new string?[dimExprs.Count];
                for (var i = 0; i < dimExprs.Count; i++)
                    keys[i] = reader.IsDBNull(i) ? null : FormatKey(reader.GetValue(i));
                var values = new object?[measExprs.Count];
                for (var i = 0; i < measExprs.Count; i++)
                {
                    var idx = dimExprs.Count + i;
                    values[i] = reader.IsDBNull(idx) ? null : ToResultValue(reader.GetValue(idx), measNumeric[i]);
                }
                rows.Add(new QueryResultRow(keys, values));
            }
        }
        var truncated = TrimProbeRow(rows, limit);

        // "Other": everything past this page's groups, aggregated by the same measures. Only for one
        // dimension (a single category axis) — the shown keys are the same ordered query, so the two
        // agree exactly. NULL keys match in IN (transform_null_in) so a shown NULL group isn't recounted.
        OtherGroup? other = null;
        if (req.OtherBucket == true && truncated && dimExprs.Count == 1 && req.Offset is null or 0)
        {
            // Reuses the compiled dimension and measure SQL, so it is sent with the same `parameters` as the page.
            var otherSql = OtherSql(dimExprs[0], measExprs, from.ToString(), where, ordered, limit,
                anyLeft && TakesQuerySettings(info.Guards) ? ", join_use_nulls = 1" : "");
            try { other = await OtherAsync(info, otherSql, parameters, measNumeric, ct); }
            catch (ClickHouseServerException ex)
            {
                // A server that refuses the setting (e.g. a readonly=1 profile) still gets its chart — just
                // without the "Other" bar. The main result above is unaffected.
                _logger.LogWarning("Other-bucket query failed ({Code}); returning the chart without it.", ex.ErrorCode);
            }
        }

        var approx = req.Approximate == true && req.Disaggregate != true
            ? new ApproxApplied(CalcSql.UsesDistinctCount(req.Measures ?? []), sampled ? SampleFraction : null)
            : null;
        return new QueryResult(rowDimNames, colDimNames, measNames, rows, truncated, await totalTask, other, bucket, false, approx);
    }

    /// <summary>An open connection. The HttpClient it rides on is shared (<see cref="SharedHttpClients"/>) and outlives it.</summary>
    private sealed class OpenConnection(ClickHouseConnection conn) : IAsyncDisposable
    {
        public ClickHouseCommand CreateCommand() => conn.CreateCommand();
        public async ValueTask DisposeAsync() => await conn.DisposeAsync();
    }

    private async Task<OpenConnection> OpenAsync(ClickHouseConnectionInfo info, CancellationToken ct)
    {
        var conn = new ClickHouseConnection(BuildConnectionString(info), SharedClient(info));
        try { await conn.OpenAsync(ct); }
        catch { await conn.DisposeAsync(); throw; }
        return new OpenConnection(conn);
    }

    /// <summary>The ON clause of a join: <c>left = right</c>, ANDed with every extra pair (compound key). Left expressions arrive
    /// qualified and quoted by <c>QualifyAsync</c>; right columns are catalog-validated here and quoted by <see cref="Identifier"/>.</summary>
    internal static string JoinOn(string leftExpr, string rightAlias, string rightColumn, IEnumerable<(string Left, string Right)> extra)
    {
        var on = new StringBuilder(" ON ").Append(leftExpr).Append(" = ").Append(rightAlias).Append('.').Append(Identifier.Quote(rightColumn));
        foreach (var (l, r) in extra) on.Append(" AND ").Append(l).Append(" = ").Append(rightAlias).Append('.').Append(Identifier.Quote(r));
        return on.ToString();
    }

    /// <summary>The whitelisted JOIN keyword for a validated join type (null/inner/left/right/full) — never user text.</summary>
    internal static string JoinKeyword(string? type) => type switch
    {
        "left" => " LEFT JOIN ", "right" => " RIGHT JOIN ", "full" => " FULL JOIN ", _ => " INNER JOIN ",
    };
    /// <summary>A join that can leave one side unmatched (left, right, full).</summary>
    internal static bool IsOuter(string? type) => type is "left" or "right" or "full";
    /// <summary>Only inner and left joins keep every result row tied to a base-table row, which sampling needs.</summary>
    internal static bool CanSample(IEnumerable<string?> types) => !types.Any(t => t is "right" or "full");
    /// <summary>Right/full joins give wrong keys without join_use_nulls (unmatched sides read as 0 / ''), so they need the setting.</summary>
    internal static bool NullsUnavailable(IEnumerable<string?> types, ClickHouseConnectionInfo info) =>
        !TakesQuerySettings(info.Guards) && types.Any(t => t is "right" or "full");

    /// <summary>A left join's unmatched side reads as NULL (ClickHouse's default is the type's zero / ""),
    /// unless the server refuses settings (then the defaults show).</summary>
    internal static string Settings(bool anyLeft, ClickHouseConnectionInfo info) =>
        anyLeft && TakesQuerySettings(info.Guards) ? " SETTINGS join_use_nulls = 1" : "";

    /// <summary>Whether a table declares a sampling key (only then can it be read with SAMPLE).</summary>
    private async Task<bool> HasSamplingKeyAsync(ClickHouseConnectionInfo info, string db, string table, CancellationToken ct)
    {
        await using var conn = await OpenAsync(info, ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT sampling_key FROM system.tables WHERE database = {db:String} AND name = {t:String}";
        cmd.AddParameter("db", "String", db);
        cmd.AddParameter("t", "String", table);
        var v = await cmd.ExecuteScalarAsync(ct);
        return v is string key && key.Length > 0;
    }

    /// <summary>The "Other" row: group count + each measure over everything past the shown groups.</summary>
    private async Task<OtherGroup?> OtherAsync(ClickHouseConnectionInfo info, string sql,
        List<(string Name, string Type, object Value)> parameters, List<bool> measNumeric, CancellationToken ct)
    {
        await using var conn = await OpenAsync(info, ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        foreach (var (name, type, value) in parameters) cmd.AddParameter(name, type, value);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        var n = reader.IsDBNull(0) ? 0L : Convert.ToInt64(reader.GetValue(0), CultureInfo.InvariantCulture);
        var values = new object?[measNumeric.Count];
        for (var i = 0; i < measNumeric.Count; i++)
            values[i] = reader.IsDBNull(i + 1) ? null : ToResultValue(reader.GetValue(i + 1), measNumeric[i]);
        return n > 0 ? new OtherGroup(n, values) : null;
    }

    /// <summary>How many groups a grouped query returns (the table's "of N rows").</summary>
    private async Task<long?> CountGroupsAsync(ClickHouseConnectionInfo info, string grouped,
        List<(string Name, string Type, object Value)> parameters, CancellationToken ct, string settings = "")
    {
        await using var conn = await OpenAsync(info, ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = $"SELECT count() FROM ({grouped}){settings}";
        foreach (var (name, type, value) in parameters) cmd.AddParameter(name, type, value);
        var n = await cmd.ExecuteScalarAsync(ct);
        return n is null or DBNull ? 0 : Convert.ToInt64(n, CultureInfo.InvariantCulture);
    }

    /// <summary>"auto" date grouping: read the dimension's distinct count and range under the view's
    /// filters, then <see cref="PickGrain"/>.</summary>
    private async Task<string?> AutoGrainAsync(ClickHouseConnectionInfo info, string expr, string from, string where,
        List<(string Name, string Type, object Value)> parameters, bool dateOnly, CancellationToken ct)
    {
        await using var conn = await OpenAsync(info, ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = $"SELECT uniq({expr}), min({expr}), max({expr}){from}{where}";
        foreach (var (name, type, value) in parameters) cmd.AddParameter(name, type, value);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct) || reader.IsDBNull(1) || reader.IsDBNull(2)) return null;
        var distinct = Convert.ToInt64(reader.GetValue(0), CultureInfo.InvariantCulture);
        static DateTime AsDate(object v) => v switch { DateTimeOffset o => o.UtcDateTime, DateTime d => d, _ => Convert.ToDateTime(v, CultureInfo.InvariantCulture) };
        return PickGrain(distinct, AsDate(reader.GetValue(1)), AsDate(reader.GetValue(2)), dateOnly);
    }

    /// <summary>A measure cell for JSON: finite double, display string for non-numeric min/max, or null
    /// (SQL NULL, or NaN/∞ from an aggregate over no rows — System.Text.Json can't write those).</summary>
    internal static object? ToResultValue(object? raw, bool numeric)
    {
        if (raw is null or DBNull) return null;
        if (!numeric) return FormatCell(raw);
        var d = Convert.ToDouble(raw, CultureInfo.InvariantCulture);
        return double.IsFinite(d) ? d : null;
    }

    /// <summary>Confirm a table exists in a database for this connection (validates the db too).</summary>
    private async Task EnsureTableExistsAsync(
        ClickHouseConnectionInfo info, string database, string table, CancellationToken ct)
    {
        var tables = await ListTablesAsync(info, database, ct); // throws for an unknown database
        if (!tables.Contains(table, StringComparer.Ordinal))
            throw new UnknownIdentifierException("Unknown table.");
    }

    /// <summary>A group-key / distinct-value label: dates render as ISO (so they round-trip as filter values), everything else as before.</summary>
    internal static string? FormatKey(object? value) => value switch
    {
        null => null,
        DateTime or DateTimeOffset => FormatCell(value),
        _ => value.ToString(),
    };

    // Reduce a cell value to a display string. Numbers use the invariant culture; arrays/tuples/maps
    // render compactly; byte blobs become hex. Nulls are handled by the caller (kept as JSON null).
    internal static string FormatCell(object value) => value switch
    {
        string s => s,
        bool b => b ? "true" : "false",
        byte[] bytes => Convert.ToHexString(bytes),
        System.Collections.IEnumerable items and not string =>
            "[" + string.Join(", ", items.Cast<object?>().Select(x => x?.ToString() ?? "NULL")) + "]",
        DateTime dt => dt.ToString(dt.TimeOfDay == TimeSpan.Zero ? "yyyy-MM-dd" : "yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
        DateTimeOffset dto => dto.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
        IFormattable f => f.ToString(null, System.Globalization.CultureInfo.InvariantCulture),
        _ => value.ToString() ?? string.Empty,
    };

    /// <summary>Open a short-lived connection, run a read-only query, and collect its first column.</summary>
    private async Task<IReadOnlyList<string>> QueryStringColumnAsync(
        ClickHouseConnectionInfo info, string sql, CancellationToken ct)
    {
        var httpClient = SharedClient(info);
        await using var conn = new ClickHouseConnection(BuildConnectionString(info), httpClient);
        await conn.OpenAsync(ct);

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        var values = new List<string>();
        while (await reader.ReadAsync(ct))
            values.Add(reader.IsDBNull(0) ? string.Empty : reader.GetValue(0)?.ToString() ?? string.Empty);
        return values;
    }
}

/// <summary>Thrown when a client-supplied identifier isn't present in the live catalog.</summary>
public sealed class UnknownIdentifierException(string message) : Exception(message)
{
    /// <summary>"Unknown column." naming the column (and its table when known). The name is the caller's text, so control
    /// characters are dropped and it is cut at 64 characters; it is only ever echoed in the message, never used in SQL.</summary>
    public static UnknownIdentifierException Column(string? column, string? database = null, string? table = null)
    {
        var name = Strip(column ?? "");
        if (name.Length > 64) name = name[..64] + "…";
        var where = string.IsNullOrEmpty(database) || string.IsNullOrEmpty(table) ? "" : $" in {Clean(database)}.{Clean(table)}";
        return new UnknownIdentifierException(name.Length == 0 ? "Unknown column." : $"Unknown column \"{name}\"{where}.");
    }

    private static string Strip(string s) => new(s.Where(ch => !char.IsControl(ch) && ch != '\u2028' && ch != '\u2029').ToArray());
    private static string Clean(string s) { s = Strip(s); return s.Length > 64 ? s[..64] + "…" : s; }
}

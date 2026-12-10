using DashboardBuilder.ClickHouse;
using Xunit;

namespace DashboardBuilder.Tests;

/// <summary>Filter modes taken from Tableau's filter dialog: null tests (Special), discrete date parts (Date parts) and the by-field condition (Condition).</summary>
public class FilterModesTests
{
    private static string Cond(string op, string expr = "t0.`d`", string category = ClickHouseType.Temporal, string? value = null, string[]? values = null, string? part = null,
        List<(string Name, string Type, object Value)>? ps = null, bool dateOnly = false)
        => ClickHouseGateway.BuildCondition(op, "p0", expr, category, "d", "filters[0]", value, values, ps ?? [], dateOnly, part);
    private static QueryRequest Q(params QueryFilter[] f) => new(new TableRef("db", "t"), null, null, null, null, f, null, null);
    private static string? FieldOf(QueryRequest r) => Assert.Throws<RequestValidationException>(() => RequestRules.ValidateQuery(r)).Field;

    // --- null tests -----------------------------------------------------------
    [Theory] [InlineData("isnull", "isNull(t0.`d`)")] [InlineData("notnull", "isNotNull(t0.`d`)")]
    public void A_null_test_has_no_parameter(string op, string sql)
    {
        var ps = new List<(string, string, object)>();
        Assert.Equal(sql, ClickHouseGateway.BuildCondition(op, "p0", "t0.`d`", ClickHouseType.Numeric, "d", "filters[0]", null, null, ps));
        Assert.Empty(ps);
    }
    [Fact] public void A_null_test_is_valid_with_no_value() { RequestRules.ValidateQuery(Q(new QueryFilter("db", "t", "c", "isnull", ""))); RequestRules.ValidateQuery(Q(new QueryFilter("db", "t", "c", "notnull", null))); }
    [Theory] [InlineData("isnull")] [InlineData("notnull")]
    public void A_value_sent_with_a_null_test_is_refused_not_ignored(string op)
    {
        Assert.Equal("filters[0].value", FieldOf(Q(new QueryFilter("db", "t", "c", op, "5"))));
        Assert.Equal("filters[0].value", FieldOf(Q(new QueryFilter("db", "t", "c", op, "", ["1"]))));
    }

    // --- discrete date parts --------------------------------------------------
    [Fact] public void A_month_part_tests_the_month_number_with_a_bound_array()
    {
        var ps = new List<(string, string, object)>();
        Assert.Equal("toMonth(t0.`d`) IN {p0:Array(Float64)}", Cond("in", values: ["1", "12"], part: "monthOfYear", ps: ps));
        Assert.Equal("Array(Float64)", ps[0].Item2);
    }
    [Fact] public void Not_in_a_part_keeps_nulls() => Assert.Equal("(toDayOfWeek(t0.`d`) NOT IN {p0:Array(Float64)} OR isNull(toDayOfWeek(t0.`d`)))", Cond("notin", values: ["6", "7"], part: "dayOfWeek"));
    [Fact] public void A_year_part_uses_toYear() => Assert.StartsWith("toYear(t0.`d`) IN", Cond("in", values: ["2024"], part: "year"));
    [Theory] [InlineData("monthOfYear", "0")] [InlineData("monthOfYear", "13")] [InlineData("quarterOfYear", "5")] [InlineData("dayOfWeek", "0")] [InlineData("hourOfDay", "24")] [InlineData("monthOfYear", "1.5")] [InlineData("monthOfYear", "x")]
    public void A_part_value_outside_its_range_is_refused(string part, string v) => Assert.Throws<RequestValidationException>(() => Cond("in", values: [v], part: part));
    [Fact] public void An_hour_of_day_needs_a_date_time_column() => Assert.Throws<RequestValidationException>(() => Cond("in", values: ["3"], part: "hourOfDay", dateOnly: true));
    [Fact] public void A_part_needs_a_date_column() => Assert.Throws<RequestValidationException>(() => Cond("in", "t0.`n`", ClickHouseType.Text, values: ["1"], part: "monthOfYear"));
    [Fact] public void A_part_goes_with_in_and_not_in_only() => Assert.Throws<RequestValidationException>(() => Cond("=", value: "1", part: "monthOfYear"));
    [Fact] public void An_unknown_or_truncating_part_is_refused() { Assert.Throws<RequestValidationException>(() => Cond("in", values: ["1"], part: "month")); Assert.Throws<RequestValidationException>(() => Cond("in", values: ["1"], part: "x; DROP")); }
    [Fact] public void The_query_refuses_a_bad_part_before_any_sql()
    {
        Assert.Equal("filters[0].part", FieldOf(Q(new QueryFilter("db", "t", "d", "in", null, ["1"], Part: "month"))));
        Assert.Equal("filters[0].part", FieldOf(Q(new QueryFilter("db", "t", "d", "between", null, ["1", "2"], Part: "monthOfYear"))));
        RequestRules.ValidateQuery(Q(new QueryFilter("db", "t", "d", "in", null, ["1"], Part: "monthOfYear")));
    }

    // --- by-field condition ---------------------------------------------------
    private static QueryFilter By(string cmp = ">", string value = "100", MeasureRef? by = null) => new("db", "t", "c", "condition", value, null, by ?? new MeasureRef("db", "t", "x", "sum"), Cmp: cmp);
    [Fact] public void A_good_condition_passes() => RequestRules.ValidateQuery(Q(By()));
    [Fact] public void A_condition_needs_a_measure() => Assert.Equal("filters[0].topBy", FieldOf(Q(By() with { TopBy = null })));
    [Theory] [InlineData("between")] [InlineData("in")] [InlineData("")] [InlineData("; DROP")]
    public void A_condition_compares_with_the_six_operators_only(string cmp) => Assert.Equal("filters[0].cmp", FieldOf(Q(By(cmp))));
    [Theory] [InlineData("")] [InlineData("abc")] [InlineData("NaN")] [InlineData("Infinity")]
    public void A_condition_value_is_a_finite_number(string v) => Assert.Equal("filters[0].value", FieldOf(Q(By(value: v))));
    [Theory] [InlineData("right")] [InlineData("full")]
    public void A_condition_is_refused_on_right_and_full_joins(string type)
    {
        var q = Q(By()) with { Joins = [new JoinRef(new ColumnRef("db", "t", "id"), new ColumnRef("db", "u", "id"), type)] };
        Assert.Equal("filters[0]", FieldOf(q));
    }
    [Fact] public void Stat_queries_refuse_a_condition() => Assert.Throws<RequestValidationException>(() => RequestRules.ValidateHistogram(new HistogramRequest("c", null, [new StatFilter("c", "condition", "5")])));
    [Fact] public void A_condition_is_never_built_as_a_plain_condition() => Assert.Throws<RequestValidationException>(() => Cond("condition", value: "5"));
    [Theory] [InlineData(">", ">")] [InlineData("<=", "<=")] [InlineData("!=", "!=")]
    public void A_condition_binds_its_number_and_names_a_whitelisted_operator(string cmp, string sqlOp)
    {
        var ps = new List<(string Name, string Type, object Value)>();
        var sql = ClickHouseGateway.RankedCondition("t0.`c`", " FROM `db`.`t` AS t0", " WHERE x", "sum(t0.`x`)", By(cmp, "12.5"), 2, ps);
        Assert.Equal($"t0.`c` IN (SELECT t0.`c` FROM `db`.`t` AS t0 WHERE x GROUP BY t0.`c` HAVING sum(t0.`x`) {sqlOp} {{cv2:Float64}})", sql);
        Assert.Equal(("cv2", "Float64", (object)12.5), ps[0]);
    }
}

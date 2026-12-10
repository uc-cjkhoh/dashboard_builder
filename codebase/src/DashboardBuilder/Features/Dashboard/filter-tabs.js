// The words and symbols the filters share (D196, D197; the tabbed dialog itself is gone, D200) — pure, DOM-free (tests/js/filter-tabs.test.mjs): comparison symbols, operator words, the date parts.
/** The comparison symbols a by-field condition and a pill show. */
export const CMP_SYMBOLS = Object.freeze({ "=": "=", "!=": "≠", ">": ">", ">=": "≥", "<": "<", "<=": "≤" });
/** Words for an operator inside a tab that offers several (the At Least / At Most / Range of dates tabs). */
export const OP_WORDS = Object.freeze({
  "=": "equals", "!=": "is not", ">": "is greater than", ">=": "is at least", "<": "is less than", "<=": "is at most", between: "is between",
  in: "is one of", notin: "is none of", contains: "contains", startsWith: "starts with", endsWith: "ends with", isnull: "Null values", notnull: "Non-null values",
});
/** The same words for a date field: "from … to", "starting", "ending". */
export const DATE_OP_WORDS = Object.freeze({ between: "From and to", ">=": "Starting date", ">": "After", "<=": "Ending date", "<": "Before" });

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const two = (n) => String(n).padStart(2, "0");
/** The date parts the dialog offers, each with its label and the fixed values it lists (`year` has none: the years are typed). */
export const DATE_PARTS = Object.freeze([
  { id: "monthOfYear", label: "Month", values: MONTHS.map((l, i) => ({ v: String(i + 1), label: l })) },
  { id: "dayOfWeek", label: "Day of week", values: DAYS.map((l, i) => ({ v: String(i + 1), label: l })) },
  { id: "quarterOfYear", label: "Quarter", values: [1, 2, 3, 4].map((q) => ({ v: String(q), label: `Q${q}` })) },
  { id: "hourOfDay", label: "Hour of day", values: Array.from({ length: 24 }, (_, h) => ({ v: String(h), label: `${two(h)}:00` })) },
  { id: "year", label: "Year", values: null },
]);
/** A part's value in words ("3" of monthOfYear → "March"); an unknown value as it is. */
export function partWord(part, v) {
  const p = DATE_PARTS.find((x) => x.id === part);
  return p?.values?.find((x) => x.v === String(v))?.label ?? String(v);
}

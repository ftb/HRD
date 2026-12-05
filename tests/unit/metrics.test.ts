import { describe, expect, it } from "vitest";
import { formatMetrics } from "@/lib/metrics";

describe("formatMetrics", () => {
  it("writes HELP, TYPE and one line per value, with labels", () => {
    const text = formatMetrics([
      { name: "a_total", help: "A", type: "gauge", values: [{ value: 3 }] },
      { name: "b", help: "B", type: "gauge", values: [{ labels: { state: "x" }, value: 1 }, { labels: { state: "y" }, value: 2 }] },
    ]);
    expect(text).toBe(['# HELP a_total A', '# TYPE a_total gauge', 'a_total 3', '# HELP b B', '# TYPE b gauge', 'b{state="x"} 1', 'b{state="y"} 2', ""].join("\n"));
  });

  it("escapes label values and never prints NaN", () => {
    const text = formatMetrics([{ name: "c", help: "C", type: "gauge", values: [{ labels: { k: 'a"b\\c\nd' }, value: NaN }] }]);
    expect(text).toContain('c{k="a\\"b\\\\c\\nd"} 0');
  });
});

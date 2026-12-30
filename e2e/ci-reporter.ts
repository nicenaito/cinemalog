import { mkdir, writeFile } from "node:fs/promises";
import type { FullResult, Reporter, TestCase, TestResult } from "@playwright/test/reporter";

export default class CiReporter implements Reporter {
  private readonly tests: { name: string; status: string; durationMs: number }[] = [];

  onTestEnd(test: TestCase, result: TestResult) {
    this.tests.push({ name: test.title, status: result.status, durationMs: result.duration });
  }

  async onEnd(result: FullResult) {
    if (result.status === "passed") return;

    // Only record static test names and outcomes, without browser state or error payloads.
    await mkdir("playwright-report", { recursive: true });
    await writeFile("playwright-report/summary.json", JSON.stringify({
      status: result.status,
      durationMs: result.duration,
      tests: this.tests,
    }, null, 2) + "\n");
  }
}

// CI: computes the expected results of the shared-core check in Node (see src/core-check.ts).
import { writeFileSync } from "node:fs";
import { runCoreChecks } from "../src/core-check";
writeFileSync(new URL("../src/core-expected.json", import.meta.url), JSON.stringify(runCoreChecks(), null, 1) + "\n");
console.log("core-expected.json written");

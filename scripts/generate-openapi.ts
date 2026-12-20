import { mkdirSync, writeFileSync } from "node:fs";
import { getV1OpenApiDocument } from "../src/server/v1/app";

const directory = new URL("../docs/api/", import.meta.url);
mkdirSync(directory, { recursive: true });
writeFileSync(new URL("openapi.json", directory), JSON.stringify(getV1OpenApiDocument(), null, 2) + "\n");

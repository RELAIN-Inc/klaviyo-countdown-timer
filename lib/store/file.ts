import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { StoreBackend } from "./backend";

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

/** Stores every record as a JSON file. Meant for local use. */
export function fileBackend(root: string): StoreBackend {
  const fileOf = (key: string) => {
    const file = path.resolve(root, key);
    if (!file.startsWith(path.resolve(root) + path.sep)) throw new Error("Invalid key");
    return file;
  };
  return {
    async read(key) {
      try {
        return JSON.parse(await readFile(fileOf(key), "utf8"));
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
    },
    async write(key, value) {
      const file = fileOf(key);
      await mkdir(path.dirname(file), { recursive: true });
      // Write to a second file first, so readers never see half a record.
      const temporary = `${file}.${randomUUID()}.tmp`;
      await writeFile(temporary, JSON.stringify(value, null, 2));
      await rename(temporary, file);
    },
    async remove(key) {
      await rm(fileOf(key), { force: true });
    },
    async list(prefix) {
      try {
        const names = await readdir(fileOf(prefix));
        return names.filter((name) => name.endsWith(".json")).map((name) => prefix + name);
      } catch (error) {
        if (isMissing(error)) return [];
        throw error;
      }
    },
  };
}

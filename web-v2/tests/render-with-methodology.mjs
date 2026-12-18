import { readFile, writeFile } from "node:fs/promises";
import ts from "typescript";

// The isolated React render tests import the same About link as the app.
export async function renderModule(directory, filename, source) {
  const compile = text => ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const link = await readFile(new URL("../app/methodology-link.tsx", import.meta.url), "utf8");
  await writeFile(`${directory}/methodology-link.mjs`, compile(link));
  await writeFile(`${directory}/${filename}.mjs`, compile(source.replace('"./methodology-link"', '"./methodology-link.mjs"')));
  return import(`${directory}/${filename}.mjs`);
}

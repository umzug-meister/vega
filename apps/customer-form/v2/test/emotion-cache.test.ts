import assert from "node:assert/strict";
import test from "node:test";
import { compile, middleware, serialize, stringify } from "stylis";
import { raiseSpecificity } from "../src/emotionCache.js";

const render = (css: string) => serialize(compile(css), middleware([raiseSpecificity, stringify]));

test("form styles outrank WordPress theme button selectors such as [type=button]:hover", () => {
  assert.equal(
    render(".vcf-abc{color:red;}.vcf-abc:hover{color:blue;}.vcf-abc .MuiIcon{color:green;}"),
    ".vcf-abc.vcf-abc{color:red;}.vcf-abc.vcf-abc:hover{color:blue;}.vcf-abc.vcf-abc .MuiIcon{color:green;}",
  );
});

test("selectors without a form class stay unchanged and rules nested in media queries are raised once", () => {
  assert.equal(
    render("body{margin:0;}@media (hover:hover){.vcf-abc:hover{color:blue;}}"),
    "body{margin:0;}@media (hover:hover){.vcf-abc.vcf-abc:hover{color:blue;}}",
  );
});

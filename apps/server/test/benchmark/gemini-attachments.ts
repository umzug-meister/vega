import { strToU8, zipSync } from "fflate";
import PDFDocument from "pdfkit";
import sharp from "sharp";

export interface BenchmarkAttachment {
  filename: string;
  contentType: string;
  content: () => Promise<Buffer>;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function xlsxAttachment(
  filename: string,
  rows: Array<Array<string | number>>,
): BenchmarkAttachment {
  const sheetRows = rows
    .map((cells, rowIndex) => {
      const xml = cells
        .map((cell, columnIndex) => {
          const ref = `${String.fromCharCode(65 + columnIndex)}${rowIndex + 1}`;
          return typeof cell === "number"
            ? `<c r="${ref}"><v>${cell}</v></c>`
            : `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(cell)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowIndex + 1}">${xml}</row>`;
    })
    .join("");
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const relationships =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  return {
    filename,
    contentType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    content: async () =>
      Buffer.from(
        zipSync({
          "[Content_Types].xml": strToU8(
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>',
          ),
          "xl/workbook.xml": strToU8(
            `<workbook xmlns="${main}" xmlns:r="${relationships}"><sheets><sheet name="Umzugsgut" sheetId="1" r:id="rId1"/></sheets></workbook>`,
          ),
          "xl/_rels/workbook.xml.rels": strToU8(
            `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${relationships}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="styles" Type="${relationships}/styles" Target="styles.xml"/><Relationship Id="strings" Type="${relationships}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
          ),
          "xl/styles.xml": strToU8(
            `<styleSheet xmlns="${main}"><cellXfs count="1"><xf numFmtId="0"/></cellXfs></styleSheet>`,
          ),
          "xl/sharedStrings.xml": strToU8(`<sst xmlns="${main}"></sst>`),
          "xl/worksheets/sheet1.xml": strToU8(
            `<worksheet xmlns="${main}"><sheetData>${sheetRows}</sheetData></worksheet>`,
          ),
        }),
      ),
  };
}

export function pdfAttachment(
  filename: string,
  title: string,
  lines: string[],
): BenchmarkAttachment {
  return {
    filename,
    contentType: "application/pdf",
    content: () =>
      new Promise<Buffer>((resolve, reject) => {
        const document = new PDFDocument({ size: "A4", margin: 56 });
        const chunks: Buffer[] = [];
        document.on("data", (chunk: Buffer) => chunks.push(chunk));
        document.on("end", () => resolve(Buffer.concat(chunks)));
        document.on("error", reject);
        document.fontSize(16).text(title).moveDown();
        document.fontSize(11);
        for (const line of lines) document.text(line);
        document.end();
      }),
  };
}

/** Schräg "abfotografierte" Liste auf verrauschtem Untergrund. */
export function photoAttachment(
  filename: string,
  lines: string[],
): BenchmarkAttachment {
  return {
    filename,
    contentType: "image/jpeg",
    content: async () => {
      const width = 1200;
      const height = 1500;
      const text = lines
        .map(
          (line, index) =>
            `<text x="230" y="${330 + index * 82}" font-family="Bradley Hand, Comic Sans MS, sans-serif" font-size="46" fill="#24324f">${escapeXml(line)}</text>`,
        )
        .join("");
      const page = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><g transform="rotate(-4 600 750)"><rect x="160" y="170" width="880" height="1160" fill="#f3efe2"/>${text}</g></svg>`,
      );
      return sharp({
        create: {
          width,
          height,
          channels: 3,
          background: "#7a6651",
          noise: { type: "gaussian", mean: 110, sigma: 18 },
        },
      })
        .composite([{ input: page }])
        .blur(0.8)
        .jpeg({ quality: 78 })
        .toBuffer();
    },
  };
}

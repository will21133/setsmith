// Files for the researcher: report in Word, all tables in Excel, an R script, the configuration table as a picture.
import { APP_VERSION, FILE_EXT, UserError, type Analysis, type Project } from '../core/model.ts';
import { ncaRows, robustness, run, waiting, type Run } from '../core/analysis.ts';
import { bottleneckTable, calibrationTable, configTable, necessityTable, ncaTable, outcomeName, reportText, robustTable, rScript, SIGN, solutionsTable, truthTableOf, type Table } from '../core/report.ts';
import { membership } from '../core/qca.ts';
import { configSvg } from '../core/figure.ts';
import { escapeXml } from '../core/xml.ts';
import { zip } from './zip.ts';

type Lang = 'en' | 'zh';
const L = (lang: Lang, en: string, zh: string) => (lang === 'zh' ? zh : en);

// ---------- Excel ----------

export type CellValue = string | number | null;
export interface Sheet {
  name: string;
  rows: CellValue[][];
  /** Rows (0-based) to make bold, besides the first. */
  bold?: number[];
  widths?: number[];
}

function colName(i: number): string {
  let s = '';
  let n = i;
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

export function writeXlsx(sheets: Sheet[]): Buffer {
  const used = new Set<string>();
  const names = sheets.map((s) => {
    let n = (s.name.replace(/[\\/?*[\]:]/g, ' ').trim() || 'Sheet').slice(0, 31);
    for (let k = 2; used.has(n.toLowerCase()); k++) n = `${n.slice(0, 27)} (${k})`;
    used.add(n.toLowerCase());
    return n;
  });
  const sheetXml = (s: Sheet) => {
    const bold = new Set([0, ...(s.bold ?? [])]);
    const rows = s.rows.map((r, ri) => {
      const cells = r
        .map((v, ci) => {
          if (v === null || v === '') return '';
          const ref = `${colName(ci)}${ri + 1}`;
          const st = bold.has(ri) ? ' s="1"' : ' s="2"';
          if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${bold.has(ri) ? ' s="1"' : ''}><v>${v}</v></c>`;
          return `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${escapeXml(String(v).slice(0, 32000))}</t></is></c>`;
        })
        .join('');
      return `<row r="${ri + 1}">${cells}</row>`;
    });
    const ncol = Math.max(1, ...s.rows.map((r) => r.length));
    const widths = Array.from({ length: ncol }, (_, i) => {
      const w = s.widths?.[i] ?? Math.min(60, Math.max(8, ...s.rows.slice(0, 200).map((r) => String(r[i] ?? '').length + 2)));
      return `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`;
    });
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.join('')}</cols><sheetData>${rows.join('')}</sheetData></worksheet>`;
  };
  const files: { name: string; data: string }[] = [
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    },
    {
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${escapeXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    {
      name: 'xl/styles.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
  ];
  return zip(files);
}

// ---------- Word ----------

export type Block =
  | { kind: 'title' | 'h1' | 'h2' | 'p' | 'note'; text: string }
  | { kind: 'quote'; text: string; source: string }
  | { kind: 'table'; rows: string[][]; signs?: boolean }
  | { kind: 'image'; data: Buffer; w: number; h: number };

/** Size tells core from peripheral conditions, as in published configuration tables */
const F = '<w:rFonts w:ascii="Segoe UI Symbol" w:hAnsi="Segoe UI Symbol" w:eastAsia="Segoe UI Symbol"/>';
const SIGNS: Record<string, [string, string]> = { [SIGN.P]: ['●', `${F}<w:sz w:val="28"/>`], [SIGN.A]: ['⊗', `${F}<w:sz w:val="28"/>`], [SIGN.p]: ['●', `${F}<w:sz w:val="14"/>`], [SIGN.a]: ['⊗', `${F}<w:sz w:val="14"/>`] };

export function writeDocx(blocks: Block[], lang: Lang): Buffer {
  const images: Buffer[] = [];
  const run = (t: string, props = '') =>
    t
      .split('\n')
      .map((line, i) => `${i ? '<w:r><w:br/></w:r>' : ''}<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r>`)
      .join('');
  const para = (style: string, inner: string) => `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${inner}</w:p>`;
  const body = blocks
    .map((b) => {
      if (b.kind === 'title') return para('Title', run(b.text));
      if (b.kind === 'h1') return para('Heading1', run(b.text));
      if (b.kind === 'h2') return para('Heading2', run(b.text));
      if (b.kind === 'note') return para('Note', run(b.text));
      if (b.kind === 'p') return para('Normal', run(b.text));
      if (b.kind === 'quote') return para('Quote', run(b.text)) + para('Source', run(b.source));
      if (b.kind === 'image') {
        // At most the text width (16 cm)
        const k = Math.min(1, 16 / ((b.w * 2.54) / 96));
        const cx = Math.round(b.w * k * 9525);
        const cy = Math.round(b.h * k * 9525);
        images.push(b.data);
        const id = images.length;
        return `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Diagram ${id}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="diagram${id}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
      }
      if (b.kind !== 'table') return '';
      // Three-line table
      const cols = Math.max(1, ...b.rows.map((r) => r.length));
      const chars = (t: string) => [...t].reduce((n, ch) => n + (ch > '\u2fff' ? 2 : 1), 0);
      const col = Array.from({ length: cols }, (_, c) => b.rows.map((r) => r[c] ?? ''));
      const full = col.map((v, c) => b.signs && c ? 950 : Math.max(3, ...v.map((t) => Math.min(34, chars(t)))) * 100 + 150);
      // No number or word may break: the longest piece without a space sets the least width
      const least = col.map((v, c) => Math.min(full[c], Math.max(3, ...v.flatMap((t) => t.split(/[ \u2009]/).map((x) => Math.min(26, chars(x))))) * 98 + 130));
      const sum = (v: number[]) => v.reduce((x, y) => x + y, 0);
      const PAGE = 9070;
      const room = PAGE - sum(least);
      const tight = sum(full) > PAGE && room < 0;
      const w = (sum(full) <= PAGE ? full.map((n) => n * Math.min(1.5, PAGE / sum(full))) : tight ? least.map((n) => (n * PAGE) / sum(least)) : least.map((n, c) => n + ((full[c] - n) * room) / (sum(full) - sum(least)))).map(Math.round);
      // Very wide tables in smaller type
      const size = tight ? Math.max(11, Math.round((17 * PAGE) / sum(least))) : 17;
      const line = (side: string) => `<w:${side} w:val="single" w:sz="8" w:space="0" w:color="222222"/>`;
      const isNum = Array.from({ length: cols }, (_, c) => c > 0 && b.rows.slice(1).every((r) => !r[c] || /^[−<>.\d[\s–]/.test(r[c])));
      return `<w:tbl><w:tblPr><w:tblW w:w="${w.reduce((x, y) => x + y, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="50" w:type="dxa"/><w:right w:w="50" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${w.map((x) => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid>${b.rows
        .map(
          (r, ri) =>
            `<w:tr><w:trPr><w:cantSplit/>${ri === 0 ? '<w:tblHeader/>' : ''}</w:trPr>${w
              .map((x, ci) => `<w:tc><w:tcPr><w:tcW w:w="${x}" w:type="dxa"/><w:tcBorders>${ri === 0 ? line('top') + line('bottom') : ri === b.rows.length - 1 ? line('bottom') : ''}</w:tcBorders>${b.signs ? '<w:vAlign w:val="center"/>' : ''}</w:tcPr><w:p><w:pPr><w:spacing w:before="20" w:after="20" w:line="240" w:lineRule="auto"/>${b.signs && ci ? '<w:jc w:val="center"/>' : isNum[ci] ? '<w:jc w:val="right"/>' : ''}</w:pPr>${b.signs && ci && SIGNS[r[ci]] ? run(...SIGNS[r[ci]]) : run(r[ci] ?? '', `${ri === 0 ? '<w:b/>' : ''}<w:sz w:val="${size}"/>`)}</w:p></w:tc>`)
              .join('')}</w:tr>`,
        )
        .join('')}</w:tbl><w:p><w:pPr><w:spacing w:after="60"/></w:pPr></w:p>`;
    })
    .join('');
  const font = lang === 'zh' ? '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="PingFang SC"/>' : '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei"/>';
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>${font}<w:sz w:val="22"/><w:lang w:val="${lang === 'zh' ? 'zh-CN' : 'en-GB'}" w:eastAsia="zh-CN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="25"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:ind w:left="567"/><w:spacing w:after="40"/></w:pPr><w:rPr><w:i/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Source"><w:name w:val="Quote source"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="567"/><w:spacing w:after="200"/></w:pPr><w:rPr><w:color w:val="666666"/><w:sz w:val="18"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Note"><w:name w:val="Note"/><w:basedOn w:val="Normal"/><w:rPr><w:color w:val="555555"/><w:sz w:val="20"/></w:rPr></w:style>
<w:style w:type="table" w:styleId="Grid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="BFBFBF"/><w:left w:val="single" w:sz="4" w:color="BFBFBF"/><w:bottom w:val="single" w:sz="4" w:color="BFBFBF"/><w:right w:val="single" w:sz="4" w:color="BFBFBF"/><w:insideH w:val="single" w:sz="4" w:color="BFBFBF"/><w:insideV w:val="single" w:sz="4" w:color="BFBFBF"/></w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
</w:styles>`;
  return zip([
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    },
    {
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    },
    {
      name: 'word/_rels/document.xml.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${images.map((_, i) => `<Relationship Id="rIdImg${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/diagram${i + 1}.png"/>`).join('')}</Relationships>`,
    },
    ...images.map((data, i) => ({ name: `word/media/diagram${i + 1}.png`, data })),
    { name: 'word/styles.xml', data: styles },
    {
      name: 'word/document.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    },
  ]);
}

// ---------- One entry point for the interface and the MCP server ----------

export type ExportKind = 'docx' | 'xlsx' | 'report-txt' | 'r' | 'svg' | 'memberships' | 'project';
export const EXPORT_KINDS: ExportKind[] = ['docx', 'xlsx', 'report-txt', 'r', 'svg', 'memberships', 'project'];
export interface ExportInput { lang: Lang; /** Plots for the Word file */ pictures?: { title: string; data: Buffer; w: number; h: number }[] }

/** Local date, not UTC */
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const cell = (s: string): CellValue => {
  // Numbers go to Excel as numbers, with the typographic minus and dropped zero undone
  const t = s.replace('−', '-').replace(/^(-?)\./, '$10.');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : s;
};
export function allTables(p: Project, a: Analysis, r: Run, lang: Lang): Table[] {
  const nca = ncaRows(p, a, 'yes'), none = ncaRows(p, a, 'no'), out: (Table | null)[] = [calibrationTable(p, r, lang), necessityTable(r, lang), ncaTable(nca, r.outcome, p.options.permutations, lang), bottleneckTable(nca, r.outcome, lang), { ...ncaTable(none, `~${r.outcome}`, p.options.permutations, lang), sheet: 'NCA ~' }, configTable(r, lang)];
  for (const s of ['yes', 'no'] as const) out.push(truthTableOf(r, r[s], lang), solutionsTable(r, r[s], lang), r[s].paths.length ? (({ sheet, ...t }) => ({ ...t, sheet: s === 'yes' ? sheet : `${sheet} ~` }))(robustTable(r, r[s], robustness(p, a, s), lang)) : null);
  return out.filter((t): t is Table => t !== null);
}
const wordNote = (lang: Lang) => L(lang, 'Large signs: core conditions; small signs: peripheral conditions. ● present, ⊗ absent. Blank: the condition does not matter.', '大圆为核心条件，小圆为边缘条件；● 表示存在，⊗ 表示缺失，空白表示该条件可有可无。');

export function makeExport(p: Project, a: Analysis, kind: ExportKind, o: ExportInput): { fileName: string; data: Buffer | string } {
  const { lang } = o, base = p.analyses.length > 1 ? `${p.name} ${a.name}` : p.name, stamp = L(lang, `Setsmith ${APP_VERSION}, ${today()}`, `Setsmith ${APP_VERSION}，${today()}`);
  if (kind === 'project') return { fileName: `${p.name}${FILE_EXT}`, data: JSON.stringify(p) };
  const w = waiting(p, a);
  if (w) throw new UserError(w.en, w.zh);
  const r = run(p, a);
  switch (kind) {
    case 'docx': {
      const blocks: Block[] = [{ kind: 'title', text: `${p.name}: ${a.name}` }, { kind: 'note', text: stamp }, ...reportText(p, r, lang).split('\n\n').map((text) => ({ kind: 'p' as const, text }))];
      const notes = [...r.notes, ...r.yes.notes, ...r.no.notes].filter((n) => n.level !== 'info');
      if (notes.length) blocks.push({ kind: 'h2', text: L(lang, 'To check', '需要留意') }, ...notes.map((n) => ({ kind: 'note' as const, text: L(lang, n.en, n.zh) })));
      for (const t of allTables(p, a, r, lang)) {
        blocks.push({ kind: 'h2', text: t.title }, { kind: 'table', rows: t.rows, signs: t.signs });
        if (t.note) blocks.push({ kind: 'note', text: t.signs ? wordNote(lang) : t.note });
      }
      for (const x of o.pictures ?? []) blocks.push({ kind: 'h2', text: x.title }, { kind: 'image', data: x.data, w: x.w, h: x.h });
      return { fileName: `${base} ${L(lang, 'results', '结果')}.docx`, data: writeDocx(blocks, lang) };
    }
    case 'xlsx':
      return { fileName: `${base} ${L(lang, 'results', '结果')}.xlsx`, data: writeXlsx([
        ...allTables(p, a, r, lang).map((t) => ({ name: t.sheet, rows: [...t.rows.map((q, i) => (i ? q.map(cell) : q)), ...(t.note ? [[], [t.note]] : [])] })),
        members(r, lang),
        { name: L(lang, 'Report', '报告'), rows: [[L(lang, 'Report text', '报告文字')], [reportText(p, r, lang)], [], [stamp]], widths: [110] },
      ]) };
    case 'memberships':
      return { fileName: `${base} ${L(lang, 'memberships', '隶属度')}.csv`, data: '\ufeff' + members(r, lang).rows.map((q) => q.map((v) => (typeof v === 'string' && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : (v ?? ''))).join(',')).join('\r\n') + '\r\n' };
    case 'report-txt':
      return { fileName: `${base} ${L(lang, 'report', '报告')}.txt`, data: `${reportText(p, r, lang)}\n` };
    case 'r':
      return { fileName: `${base}.R`, data: rScript(p, r) };
    case 'svg': {
      const s = configSvg(r, lang);
      if (!s) throw new UserError('There is no solution to draw.', '没有解，无法画组态表。');
      return { fileName: `${base} ${L(lang, 'configurations', '组态表')}.svg`, data: s };
    }
  }
}
/** Memberships of every case in the sets and in the paths */
function members(r: Run, lang: Lang): Sheet {
  const paths = [r.yes, r.no].flatMap((s) => s.paths.map((q) => ({ h: `${outcomeName(r, s.side)}: ${L(lang, 'path', '路径')} ${q.label}`, t: q.part.term }))), v = (x: number) => Number(x.toFixed(4));
  return { name: L(lang, 'Memberships', '隶属度'), rows: [[L(lang, 'Case', '案例'), ...r.names, r.outcome, ...paths.map((q) => q.h)], ...r.cases.map((c, i) => [c, ...r.data.map((x) => v(x[i])), v(r.y[i]), ...paths.map((q) => v(membership(q.t, r.data)[i]))])] };
}

// Which democracies survived between the world wars? The best-known example of QCA, with its published anchors.
import { emptyProject, type Project } from './model.ts';
const CASES = 'Austria Belgium Czechoslovakia Estonia Finland France Germany Greece Hungary Ireland Italy Netherlands Poland Portugal Romania Spain Sweden UK'.split(' ');
const ZH = '奥地利 比利时 捷克斯洛伐克 爱沙尼亚 芬兰 法国 德国 希腊 匈牙利 爱尔兰 意大利 荷兰 波兰 葡萄牙 罗马尼亚 西班牙 瑞典 英国'.split(' ');
// Development (GNP per head), urban population (%), literacy (%), industrial labour force (%), government instability, survival of democracy
const V: Record<string, number[]> = {
  DEV: [720, 1098, 586, 468, 590, 983, 795, 390, 424, 662, 517, 1008, 350, 320, 331, 367, 897, 1038],
  URB: [33.4, 60.5, 69, 28.5, 22, 21.2, 56.5, 31.1, 36.3, 25, 31.4, 78.8, 37, 15.3, 21.9, 43, 34, 74],
  LIT: [98, 94.4, 95.9, 95, 99.1, 96.2, 98, 59.2, 85, 95, 72.1, 99.9, 76.9, 38, 61.8, 55.6, 99.9, 99.9],
  IND: [33.4, 48.9, 37.4, 14, 22, 34.8, 40.4, 28.1, 21.6, 14.5, 29.6, 39.3, 11.2, 23.1, 12.2, 25.5, 32.3, 49.9],
  STB: [10, 4, 6, 6, 9, 5, 11, 10, 13, 5, 9, 2, 21, 19, 7, 12, 6, 4],
  SURV: [-9, 10, 7, -6, 4, 10, -9, -8, -1, 8, -9, 10, -6, -9, -4, -8, 10, 10],
};
const A: [string, [string, string], [string, string], number, number, number][] = [
  ['DEV', ['GNP per head', '人均国民生产总值'], ['Wealthy', '经济发达'], 900, 550, 400],
  ['URB', ['Urban population (%)', '城市人口（%）'], ['Urban', '城市化'], 65, 50, 25],
  ['LIT', ['Literacy (%)', '识字率（%）'], ['Literate', '识字普及'], 90, 75, 50],
  ['IND', ['Industrial workers (%)', '工业劳动力（%）'], ['Industrial', '工业化'], 40, 30, 20],
  ['STB', ['Changes of government', '政府更替次数'], ['Stable', '政府稳定'], 5, 9.5, 15],
  ['SURV', ['Democracy score', '民主得分'], ['Democracy survived', '民主存续'], 10, 0, -9],
];
export function exampleProject(lang: 'en' | 'zh' = 'en'): Project {
  const z = lang === 'zh' ? 1 : 0, p = emptyProject(z ? '示例：两次世界大战之间的民主国家' : 'Example: democracies between the wars', z ? '民主为何存续' : 'Why democracy survived');
  p.data = { source: z ? '示例数据' : 'Example data', caseColumn: z ? '国家' : 'Country', missingCodes: [], columns: [{ name: z ? '国家' : 'Country', values: z ? ZH : CASES }, ...A.map(([k, n]) => ({ name: n[z], values: V[k] }))] };
  p.sets = A.map(([k, n, s, full, cross, out]) => ({ id: k, name: s[z], from: [n[z]], how: 'direct', anchors: { full, cross, out } }));
  Object.assign(p.analyses[0], { id: 'survival', outcome: 'SURV', conditions: ['DEV', 'URB', 'LIT', 'IND', 'STB'], expect: Object.fromEntries(['DEV', 'URB', 'LIT', 'IND', 'STB'].map((c) => [c, 'present'])) });
  p.notes = z ? '18 个欧洲国家在两次世界大战之间的情况：哪些条件组合让民主得以存续？这是定性比较分析最有名的教学例子，数据和校准锚点来自 Rihoux 与 Ragin（2009），R 软件包 QCA 也收录了它。' : 'Eighteen European countries between the world wars: which combinations of conditions let democracy survive? The best-known teaching example of qualitative comparative analysis. Data and anchors: Rihoux and Ragin (2009), also in the R package QCA.';
  return p;
}

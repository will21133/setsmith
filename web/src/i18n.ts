// Interface strings. English and Simplified Chinese.
import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'zh';

const en = {
  aiExample1: '"Create a Setsmith project from ~/Downloads/firms.xlsx. The outcome is growth; the conditions are digital capability (D1–D4), financing and policy support. Calibrate at 95, 50 and 5 percent."',
  aiExample2: '"Which combinations lead to high growth? Check how robust they are and write the results section."',
  aiIntro: 'Setsmith includes an MCP server, so AI assistants such as Claude can import your data, calibrate, test necessity, build truth tables, find configurations, check their robustness and write up results, using this same calculation engine. Everything they do appears here for you to check.',
  aiPrivacy: 'The assistant sees variable names, case names, summary statistics and results, not the raw values of your data.',
  aiTitle: 'Connect an AI assistant',
  auto: 'Auto',
  cancel: 'Cancel',
  claudeCode: 'Claude Code',
  claudeDesktop: 'Claude Desktop',
  claudeDesktopHint: 'Settings → Developer → Edit Config, add this to claude_desktop_config.json, and restart Claude.',
  close: 'Close',
  color: 'Colour',
  confirm: 'Confirm',
  copied: 'Copied',
  copy: 'Copy',
  copyFailed: 'Could not copy; select the text and copy it instead.',
  delete: 'Delete',
  hexColor: 'Hex',
  saveFailed: 'Not saved',
  savedTo: 'Saved to {name}',
  showInFolder: 'Show in folder',
  tryAsking: 'Then try asking',
  undoHint: 'You can undo this.',
};

type Dict = typeof en;
export type Key = keyof Dict;

const zh: Dict = {
  aiExample1: '“用 ~/Downloads/企业数据.xlsx 建一个 Setsmith 项目。结果是企业成长，条件是数字化能力（D1–D4）、融资和政策支持，按 95%、50%、5% 校准。”',
  aiExample2: '“哪些条件组合会带来高成长？检查结果稳不稳健，并写出结果部分。”',
  aiIntro: 'Setsmith 自带 MCP 服务器。Claude 等 AI 助手可以导入数据、校准、做必要性分析、建真值表、求组态、做稳健性检验并写出结果，用的是同一套计算引擎。它们做的一切都会显示在这里，由你核对。',
  aiPrivacy: 'AI 助手能看到变量名、案例名、汇总统计和结果，看不到数据里的原始数值。',
  aiTitle: '连接 AI 助手',
  auto: '自动',
  cancel: '取消',
  claudeCode: 'Claude Code',
  claudeDesktop: 'Claude Desktop',
  claudeDesktopHint: '设置 → 开发者 → 编辑配置，把下面内容加入 claude_desktop_config.json，然后重启 Claude。',
  close: '关闭',
  color: '颜色',
  confirm: '确定',
  copied: '已复制',
  copy: '复制',
  copyFailed: '复制失败，请选中文字后手动复制。',
  delete: '删除',
  hexColor: '十六进制',
  saveFailed: '未保存',
  savedTo: '已保存到 {name}',
  showInFolder: '在文件夹中显示',
  tryAsking: '然后可以这样问',
  undoHint: '这一步可以撤销。',
};

if (import.meta.env?.MODE === 'online') {
  const [e, z] = [en, zh] as unknown as Record<string, string>[];
  e.savedTo = e.savedTo.replace('Saved to', 'Downloaded');
  z.savedTo = z.savedTo.replace('已保存到', '已下载');
  if ('deleteProjectBody' in e) {
    e.deleteProjectBody = 'It is deleted from this browser and cannot be brought back.';
    z.deleteProjectBody = '会从这个浏览器里删除，找不回来。';
  }
}

const dicts: Record<Lang, Dict> = { en, zh };

function initial(): Lang {
  // The address decides first: links from a Chinese page open in Chinese
  const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('lang');
  if (asked === 'en' || asked === 'zh') return asked;
  try {
    const saved = localStorage.getItem('setsmith.lang');
    if (saved === 'en' || saved === 'zh') return saved;
  } catch {
    /* storage may be unavailable */
  }
  return typeof navigator !== 'undefined' && /^zh/i.test(navigator.language) ? 'zh' : 'en';
}

let current: Lang = initial();
const listeners = new Set<() => void>();

export function setLang(l: Lang) {
  current = l;
  try {
    localStorage.setItem('setsmith.lang', l);
  } catch {
    /* ignore */
  }
  document.documentElement.lang = l === 'zh' ? 'zh-CN' : 'en';
  listeners.forEach((f) => f());
}

export function getLang(): Lang {
  return current;
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => current,
  );
}

export function t(key: Key, vars?: Record<string, string | number>): string {
  let s = dicts[current][key] ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Message of an error from the service or core, in the current language. */
export function errText(e: unknown): string {
  const x = e as { zh?: string; message?: string };
  return (current === 'zh' ? x?.zh : undefined) ?? x?.message ?? String(e);
}

/** A {en, zh} message in the current language. */
export function loc(m: { en: string; zh: string }): string {
  return current === 'zh' ? m.zh : m.en;
}

/** Text written next to where it is used, in both languages. */
export const L = (en: string, zh: string): string => (current === 'zh' ? zh : en);

/** Dates follow the language of the interface, not of the computer. */
export const fmtDate = (d: string | number, time = false): string => new Date(d).toLocaleString(current === 'zh' ? 'zh-CN' : 'en-GB', time ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' });

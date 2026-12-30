// Self-test of an installed app (CI): example project, calculation in the worker, files.
import { api } from './api.ts';
import { ask } from './calc.ts';

export async function runSelftest() {
  const out: Record<string, unknown> = {};
  try {
    const { id } = await api.example('en');
    const { project } = await api.get(id), a = project.analyses[0];
    const r = await ask('run', project, a).answer, n = await ask('nca', project, a).answer;
    out.paths = r.yes.paths.length;
    out.consistency = r.yes.model?.all.consistency;
    out.coverage = r.yes.model?.all.coverage;
    out.nca = n.length;
    const png = document.createElement('canvas').toDataURL('image/png').split(',')[1];
    out.docx = (await api.export(id, { kind: 'docx', lang: 'en', analysis: a.id, pictures: [{ title: 'Plot', data: png, w: 300, h: 150 }] })).name;
    out.xlsx = (await api.export(id, { kind: 'xlsx', lang: 'zh', analysis: a.id })).name;
    out.ok = out.paths === 2 && Math.abs(Number(out.consistency) - 0.867) < 0.001 && Math.abs(Number(out.coverage) - 0.661) < 0.001 && out.nca === 5;
    out.step = 'done';
  } catch (e) {
    out.ok = false;
    out.step = 'error';
    out.error = String((e as Error)?.message ?? e);
  }
  await api.selftest(out).catch(() => {});
}

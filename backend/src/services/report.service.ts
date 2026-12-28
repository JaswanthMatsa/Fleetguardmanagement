import PDFDocument from 'pdfkit';
import type { Response } from 'express';
import type { Diagnosis } from '../routes/ai.routes';

type Doc = PDFKit.PDFDocument;
const INK = '#0f172a', MUTED = '#64748b', LINE = '#cbd5e1';
const M = 48;

const when = (d?: Date | null) =>
  d ? d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '-';
const name = (s?: string | null) => (s || '').replace(/\s*\(.*?\)\s*$/, '') || '-';
const words = (s: string) => (s.charAt(0) + s.slice(1).toLowerCase()).replace(/_/g, ' ');

const begin = (res: Response, filename: string, title: string, subtitle: string): Doc => {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  const doc = new PDFDocument({ size: 'A4', margin: M, info: { Title: title } });
  doc.pipe(res);
  doc.font('Helvetica-Bold').fontSize(18).fillColor(INK).text(title);
  doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(subtitle).moveDown(1.2);
  return doc;
};

const heading = (doc: Doc, text: string) => {
  if (doc.y > doc.page.height - 130) doc.addPage();
  doc.moveDown(0.8).font('Helvetica-Bold').fontSize(12).fillColor(INK).text(text, M).moveDown(0.4);
};

const facts = (doc: Doc, items: [string, string | number][]) => {
  const w = (doc.page.width - 2 * M) / 4;
  const top = doc.y;
  items.forEach(([label, value], i) => {
    const x = M + (i % 4) * w, y = top + Math.floor(i / 4) * 40;
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(label, x, y, { width: w - 8 });
    doc.font('Helvetica-Bold').fontSize(13).fillColor(INK).text(String(value), x, y + 11, { width: w - 8, height: 16, ellipsis: true });
  });
  doc.x = M;
  doc.y = top + Math.ceil(items.length / 4) * 40;
};

const table = (doc: Doc, columns: [string, number][], rows: string[][]) => {
  const total = columns.reduce((n, c) => n + c[1], 0), width = doc.page.width - 2 * M;
  const widths = columns.map((c) => (c[1] / total) * width);
  const row = (cells: string[], bold: boolean) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
    const h = Math.max(...cells.map((c, i) => doc.heightOfString(c, { width: widths[i] - 8 }))) + 8;
    if (doc.y + h > doc.page.height - M) {
      doc.addPage();
      if (!bold) row(columns.map((c) => c[0]), true);
    }
    const y = doc.y;
    let x = M;
    cells.forEach((c, i) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor(bold ? MUTED : INK).text(c, x, y + 4, { width: widths[i] - 8 });
      x += widths[i];
    });
    doc.moveTo(M, y + h).lineTo(M + width, y + h).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.x = M;
    doc.y = y + h;
  };
  if (rows.length === 0) return void doc.font('Helvetica').fontSize(10).fillColor(MUTED).text('None');
  row(columns.map((c) => c[0]), true);
  rows.forEach((r) => row(r, false));
};

const EVENT_COLUMNS: [string, number][] = [['Time', 23], ['Event', 15], ['Severity', 11], ['Vehicle', 20], ['Driver', 18], ['Status', 12], ['Notes', 22]];
const eventRow = (e: any) => [when(e.createdAt), words(e.eventType), words(e.severity), e.vehicle?.plateNumber ?? '-', name(e.driver?.user?.name), e.status === 'ACKNOWLEDGED' ? 'Seen' : words(e.status), e.notes ?? ''];

export const sendSafetyReport = (res: Response, days: number, events: any[]) => {
  const doc = begin(res, `safety-report-${days}d.pdf`, 'Fleet safety report', `Last ${days} days, generated ${when(new Date())}`);
  const n = (f: (e: any) => boolean) => events.filter(f).length;
  facts(doc, [['Incidents', events.length], ['Critical', n((e) => e.severity === 'CRITICAL')], ['Resolved', n((e) => e.status === 'RESOLVED')], ['Still open', n((e) => e.status === 'OPEN')]]);
  const drivers = new Map<string, any[]>();
  for (const e of events) drivers.set(name(e.driver?.user?.name), [...(drivers.get(name(e.driver?.user?.name)) ?? []), e]);
  heading(doc, 'By driver');
  table(doc, [['Driver', 40], ['Incidents', 20], ['Critical', 20], ['Open', 20]],
    [...drivers].sort((a, b) => b[1].length - a[1].length).map(([d, list]) => [d === '-' ? 'No driver' : d, String(list.length), String(list.filter((e) => e.severity === 'CRITICAL').length), String(list.filter((e) => e.status === 'OPEN').length)]));
  heading(doc, 'Incidents');
  table(doc, EVENT_COLUMNS, events.map(eventRow));
  doc.end();
};

export const sendTripReport = (res: Response, trip: any, speed: { avg: number | null; max: number | null }) => {
  const doc = begin(res, `trip-${trip.vehicle?.plateNumber ?? 'report'}.pdf`, `${name(trip.origin)} to ${name(trip.destination)}`, `Trip report, generated ${when(new Date())}`);
  const kmh = (v: number | null) => (v === null ? '-' : `${Math.round(v)} km/h`);
  facts(doc, [
    ['Vehicle', trip.vehicle?.plateNumber ?? '-'], ['Driver', name(trip.driver?.user?.name)], ['Planned distance', `${Math.round(trip.distance)} km`], ['Status', words(trip.status)],
    ['Average speed', kmh(speed.avg)], ['Top speed', kmh(speed.max)], ['Incidents', trip.driverSafetyEvents.length], ['Critical', trip.driverSafetyEvents.filter((e: any) => e.severity === 'CRITICAL').length]
  ]);
  heading(doc, 'Times');
  table(doc, [['Started', 50], ['Finished', 50]], [[when(trip.startedAt), when(trip.completedAt)]]);
  heading(doc, 'Incidents');
  table(doc, EVENT_COLUMNS, trip.driverSafetyEvents.map((e: any) => eventRow({ ...e, vehicle: trip.vehicle, driver: trip.driver })));
  doc.end();
};

export const sendDiagnosticReport = (res: Response, d: Diagnosis, advice: any) => {
  const doc = begin(res, `diagnostics-${d.vehicle.plateNumber}.pdf`, `Diagnostic report: ${d.vehicle.plateNumber}`, `${d.vehicle.manufacturer} ${d.vehicle.model}, generated ${when(new Date())}`);
  const para = (t: string) => doc.font('Helvetica').fontSize(10).fillColor(INK).text(t, M, undefined, { width: doc.page.width - 2 * M }).moveDown(0.4);
  const r = d.readings, k = d.driverRisk, m = d.maintenance;
  const signed = (v: number) => `${v >= 0 ? '+' : '-'}${Math.abs(v).toFixed(2)}`;
  facts(doc, [
    ['Speed', r ? `${Math.round(r.speed)} km/h` : '-'], ['Engine temperature', r ? `${Math.round(r.engineTemp)} °C` : '-'], ['Battery', r ? `${r.batteryVoltage.toFixed(1)} V` : '-'], ['Fuel', r ? `${Math.round(r.fuelLevel)} %` : '-'],
    ['Driver risk score', k ? `${Math.round(k.riskScorePct)} / 100` : '-'], ['Driver risk level', k ? words(k.riskLevel) : '-'], ['Driver headroom', d.headroom ? `${Math.round(d.headroom.index * 100)} %` : '-'], ['Recorded health', `${d.vehicle.healthScore} %`]
  ]);
  heading(doc, 'What drives the driver risk score');
  table(doc, [['Factor', 60], [k?.source === 'model' ? 'SHAP, log-odds' : 'Share of score', 25]], (k?.featureContributions ?? []).map((c) => [c.factor, signed(c.impact)]));
  doc.moveDown(0.5);
  para('The driver risk model was trained on simulated labels. Treat the score as an indicator, not as the chance of a crash.');
  heading(doc, 'Air pressure system, failure prediction');
  if (m.available) {
    para(`${m.alarm ? 'Alarm: book a workshop check.' : 'No alarm.'} Model score ${m.failure_score.toPrecision(2)}, alarm at ${m.alarm_threshold.toPrecision(2)}. ${m.replay.note}`);
    table(doc, [['Sensor feature', 60], ['SHAP, log-odds', 25]], m.contributions.map((c: any) => [c.label, signed(c.impact)]));
  } else para(m.reason);
  heading(doc, 'Advice');
  const a = advice.answer;
  [a.summary, a.root_cause, a.risk_alert].filter(Boolean).forEach(para);
  a.actions.forEach((s: string) => para(`- ${s}`));
  heading(doc, 'Sources');
  table(doc, [['No.', 6], ['Source', 44], ['Where it comes from', 50]], advice.citations.map((c: any) => [String(c.n), `${c.title}: ${c.section}`, c.provenance]));
  doc.moveDown(0.5);
  para(`Advice written by ${advice.generator.mode === 'llm' ? `${advice.generator.model} (${advice.generator.provider})` : 'the built-in template'}, from the sources above.`);
  doc.end();
};

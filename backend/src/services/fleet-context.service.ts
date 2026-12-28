import { prisma } from '../lib/prisma';
import { InterventionEngine } from './intervention.engine';
import { TelemetrySimulator } from './telemetry.simulator';

export interface ContextDoc { title: string; section: string; type: 'telemetry' | 'incident' | 'prediction'; provenance: string; text: string }

const words = (s: string) => s.toLowerCase().replace(/_/g, ' ');
const when = (d: Date) => d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

/**
 * The fleet's own records as short documents the copilot can cite. They may be sent to an outside LLM, so they name
 * vehicles but never people: no driver names, e-mail addresses, positions or heart rate.
 */
export const fleetContext = async (vehicleId?: string): Promise<ContextDoc[]> => {
  const where = vehicleId ? { id: vehicleId } : {};
  const vehicles = await prisma.vehicle.findMany({
    where, take: 15, orderBy: { updatedAt: 'desc' },
    include: { driver: { select: { user: { select: { name: true } } } }, telemetry: { orderBy: { timestamp: 'desc' }, take: 30 } }
  });
  const events = await prisma.driverSafetyEvent.findMany({
    where: vehicleId ? { vehicleId } : {}, orderBy: { createdAt: 'desc' }, take: 20, include: { vehicle: { select: { plateNumber: true } }, driver: { select: { user: { select: { name: true } } } } }
  });
  const docs: ContextDoc[] = [];
  if (!vehicleId && vehicles.length) {
    const rows = vehicles.map((v) => {
      const a = InterventionEngine.latest(v.id), driving = TelemetrySimulator.getVehicleState(v.id)?.status === 'RUNNING';
      const open = events.filter((e) => e.vehicleId === v.id && e.status === 'OPEN');
      const h = driving ? a?.cognitiveHeadroom.cognitiveHeadroomIndex : undefined;
      // Tired drivers first, then critical incidents nobody has taken, then other open ones.
      const urgency = (h !== undefined && h < 0.45 ? 100 : 0) + open.filter((e) => e.severity === 'CRITICAL').length * 10 + open.length + (h === undefined ? 0 : 1 - h);
      return { urgency, text: `${v.plateNumber} is ${driving ? 'driving' : 'not driving'}${h !== undefined ? ` with driver alertness at ${Math.round(h * 100)} percent` : ''} and has ${open.length} open incident${open.length === 1 ? '' : 's'}` };
    }).sort((a, b) => b.urgency - a.urgency);
    docs.push({
      title: 'Fleet right now', section: 'Which vehicle needs attention first', type: 'prediction', provenance: 'Ranked by FleetGuard from live readings and open incidents.',
      text: `${rows[0].text}, so it needs attention first. ${rows.slice(1).map((x) => `${x.text}.`).join(' ')} Vehicles are ranked by driver alertness under 45 percent, then critical incidents, then other open incidents.`
    });
  }
  for (const v of vehicles) {
    const s = TelemetrySimulator.getVehicleState(v.id), a = InterventionEngine.latest(v.id);
    const real = !!s?.liveUntilMs && s.liveUntilMs > Date.now();
    const provenance = real ? 'Live readings from this vehicle.' : 'Simulated telemetry from the FleetGuard demo loop.';
    if (s) docs.push({
      title: `${v.plateNumber} current readings`, section: v.model, type: 'telemetry', provenance,
      text: `Vehicle ${v.plateNumber} (${v.model}) is ${words(s.status ?? 'idle')}. Speed ${Math.round(s.speed)} km/h, engine ${Math.round(s.rpm / 50) * 50} rpm, engine temperature ${Math.round(s.engineTemp)} °C, battery ${s.batteryVoltage.toFixed(1)} V, fuel ${Math.round(s.fuelLevel)} percent. Recorded health score ${v.healthScore} percent.`
    });
    if (a) {
      const h = a.cognitiveHeadroom, r = a.mlRisk;
      docs.push({
        title: `${v.plateNumber} driver state and risk`, section: 'Live assessment', type: 'prediction', provenance: `${provenance} Risk model trained on simulated labels.`,
        text: `Driver alertness for ${v.plateNumber} is ${Math.round(h.cognitiveHeadroomIndex * 100)} percent (${words(h.headroomLevel)});${a.blinks && a.blinks.state !== 'learning' ? ` Blinks are ${a.blinks.state === 'slow' ? 'slower than this driver’s usual' : 'as usual'}.` : ''} current alert ${words(h.recommendedIntervention)}. Risk score ${Math.round(r.riskScorePct / 5) * 5} of 100, level ${words(r.riskLevel)}. Strongest factors: ${r.featureContributions.slice(0, 3).map((c) => `${c.factor.toLowerCase()} ${c.impact >= 0 ? 'raises' : 'lowers'} it`).join(', ')}.`
      });
    }
    if (v.telemetry.length >= 5) {
      const col = (k: 'engineTemp' | 'speed' | 'batteryVoltage' | 'fuelLevel') => v.telemetry.map((t) => t[k]);
      const range = (x: number[], d = 0) => `${Math.min(...x).toFixed(d)} to ${Math.max(...x).toFixed(d)}`;
      docs.push({
        title: `${v.plateNumber} recent telemetry`, section: `Last ${v.telemetry.length} saved readings`, type: 'telemetry', provenance,
        text: `Telemetry history for ${v.plateNumber}, ${when(v.telemetry[v.telemetry.length - 1].timestamp)} to ${when(v.telemetry[0].timestamp)}: engine temperature ${range(col('engineTemp'))} °C, speed ${range(col('speed'))} km/h, battery voltage ${range(col('batteryVoltage'), 1)} V, fuel ${range(col('fuelLevel'))} percent.`
      });
    }
  }
  for (const e of events) {
    const hide = [...vehicles.map((v) => v.driver?.user.name), e.driver?.user.name].filter(Boolean).flatMap((n) => { const full = n!.replace(/\s*\(.*?\)\s*$/, ''); return [full, ...full.split(' ').filter((p) => p.length > 2)]; });
    const notes = hide.reduce((t, n) => t.split(n).join('the driver'), e.notes ?? '').slice(0, 400);
    docs.push({
      title: `${e.vehicle?.plateNumber ?? 'Unknown vehicle'} incident`, section: `${words(e.eventType)}, ${when(e.createdAt)}`, type: 'incident', provenance: 'Incident log of this fleet.',
      text: `${words(e.eventType)} incident on ${e.vehicle?.plateNumber ?? 'an unknown vehicle'}, ${when(e.createdAt)}. Severity ${words(e.severity)}, stage ${e.stage}, status ${words(e.status)}.${e.earValue ? ` Eye openness ${e.earValue.toFixed(2)}.` : ''}${e.closureDuration ? ` Eyes closed for ${e.closureDuration.toFixed(1)} seconds.` : ''}${notes ? ` Notes: ${notes}` : ''}`
    });
  }
  return docs;
};

import { useCallback, useEffect, useState } from 'react';
import api from '../services/api';

export interface Alarm { level: string; options: { id: string; perHour: number }[] }
/** How often the fatigue watch may disturb an alert driver. */
export const useAlarm = () => {
  const [alarm, setAlarm] = useState<Alarm | null>(null);
  useEffect(() => { api.get<Alarm>('/settings/alarm').then((r) => setAlarm(r.data)).catch(() => {}); }, []);
  const choose = useCallback(async (level: string) => { setAlarm((await api.put<Alarm>('/settings/alarm', { level })).data); }, []);
  return { alarm, choose, current: alarm?.options.find((o) => o.id === alarm.level)?.perHour };
};

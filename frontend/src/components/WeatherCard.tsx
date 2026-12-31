import { Card, Segmented, Select } from './ui';
import { t } from '../lib/i18n';
import { SKIES, SKY_NAME, setDayNight, setIntensity, setMode, setSky, skyNow, useWeather, type Intensity, type Mode, type Sky } from '../lib/weather';

/** The weather controls, built from the same pieces as the rest of Settings. Off is the default. */
export const WeatherCard = () => {
  const s = useWeather();
  const now = skyNow(s);
  const r = s.reading;

  return (
    <Card title="Weather">
      <p className="text-ink-2">{t('Let the dashboard follow the sky. Guard Buddy dresses for it.')}</p>
      <div className="mt-4 space-y-4">
        <div className="space-y-1.5">
          <span className="text-sm text-ink-2">{t('Weather mode')}</span>
          <div>
            <Segmented<Mode>
              label="Weather mode"
              value={s.mode}
              onChange={setMode}
              options={[{ value: 'off', label: 'Off' }, { value: 'live', label: 'Live' }, { value: 'sim', label: 'Choose' }]}
            />
          </div>
        </div>

        {s.mode === 'sim' && (
          <Select label="Condition" value={s.pick} onChange={(e) => setSky(e.target.value as Sky)}>
            {SKIES.map((k) => <option key={k} value={k}>{t(SKY_NAME[k])}</option>)}
          </Select>
        )}

        {s.mode !== 'off' && (
          <>
            <div className="space-y-1.5">
              <span className="text-sm text-ink-2">{t('Effect strength')}</span>
              <div>
                <Segmented<Intensity>
                  label="Effect strength"
                  value={s.intensity}
                  onChange={setIntensity}
                  options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }]}
                />
              </div>
            </div>
            <label className="flex items-center gap-3">
              <input type="checkbox" checked={s.dayNight} onChange={(e) => setDayNight(e.target.checked)} className="size-4 accent-[var(--accent)]" />
              <span className="text-sm text-ink-2">{t('Follow the time of day')}</span>
            </label>
          </>
        )}

        {s.mode === 'live' && (
          <p className="text-sm text-muted" aria-live="polite">
            {s.loading && !r ? t('Checking the sky…')
              : r ? `${t(SKY_NAME[now?.sky ?? r.sky])}${r.temperature !== null ? ` · ${Math.round(r.temperature)}°C` : ''} · ${r.place}${r.source === 'last known' ? ` · ${t('last known')}` : ''}`
              : t('No reading yet. Choose a condition instead if this keeps happening.')}
          </p>
        )}
        {s.mode === 'live' && (
          <p className="text-xs text-muted">
            {t('Weather data by')}{' '}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer noopener" className="underline">Open-Meteo.com</a>{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer noopener" className="underline">CC BY 4.0</a>
          </p>
        )}
      </div>
    </Card>
  );
};

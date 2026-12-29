import { useState } from 'react';
import { findWeather } from './archive';
import { STATIONS } from './stations';

const NAMES = new Map(STATIONS.map(({ id, name }) => [id, name]));

/** All radars by state. It can also ask the storage where it rains at this moment. */
export function StationPicker({ station, onPick }: { station: string; onPick: (id: string) => void }) {
  const [weather, setWeather] = useState<{ station: string; size: number }[]>();
  const [looking, setLooking] = useState(false);

  async function look() {
    setLooking(true);
    const found = await findWeather().catch(() => []);
    setLooking(false);
    if (!found.length) return;
    setWeather(found.slice(0, 12));
    onPick(found[0].station);
  }

  return (
    <>
      <select value={station} aria-label="Live radar" onChange={event => onPick(event.target.value)}>
        <option value="" disabled>Live radar: choose a station</option>
        {weather && (
          <optgroup label="Most weather now">
            {weather.map(({ station: id }) => <option key={`now ${id}`} value={id}>{NAMES.get(id)} ({id})</option>)}
          </optgroup>
        )}
        <optgroup label="All radars">
          {STATIONS.filter(({ airport }) => !airport).map(({ id, name }) => <option key={id} value={id}>{name} ({id})</option>)}
        </optgroup>
        <optgroup label="Smaller radars at airports">
          {STATIONS.filter(({ airport }) => airport).map(({ id, name }) => <option key={id} value={id}>{name} ({id})</option>)}
        </optgroup>
      </select>
      <button onClick={look} disabled={looking}>{looking ? 'Asking 160 radars' : 'Where is weather now?'}</button>
    </>
  );
}

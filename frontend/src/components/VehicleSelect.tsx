import { useEffect, useState } from 'react';
import api from '../services/api';
import { Select } from './ui';

export interface VehicleOption { id: string; plateNumber: string; model: string; driverId?: string | null }

/** Loads the fleet and picks the first vehicle when nothing valid is chosen. */
export const useVehicles = () => {
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  useEffect(() => {
    api.get('/vehicles').then((r) => setVehicles(r.data)).catch(() => {});
  }, []);
  return vehicles;
};

export const VehicleSelect = ({ vehicles, value, onChange }: { vehicles: VehicleOption[]; value: string; onChange: (plate: string) => void }) => (
  <Select label="Vehicle" hideLabel value={value} onChange={(e) => onChange(e.target.value)} className="w-44">
    {vehicles.map((v) => <option key={v.id} value={v.plateNumber}>{v.plateNumber}</option>)}
  </Select>
);

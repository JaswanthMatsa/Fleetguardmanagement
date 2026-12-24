import { useState } from 'react';
import { useVehicleLive } from '../lib/live';
import { useVehicles, VehicleSelect } from '../components/VehicleSelect';
import { HeadroomCard, ResponseCard, RiskCard } from '../components/Safety';
import { Page } from '../components/ui';

const RiskIntelligence = () => {
  const vehicles = useVehicles();
  const [picked, setPicked] = useState('');
  const plate = picked || (vehicles.find((v) => v.driverId) ?? vehicles[0])?.plateNumber || '';
  const { safety } = useVehicleLive(plate);
  return (
    <Page title="Risk" actions={<VehicleSelect vehicles={vehicles} value={plate} onChange={setPicked} />}>
      <div className="grid gap-4 lg:grid-cols-3">
        <RiskCard score={safety?.mlRisk.riskScorePct} level={safety?.mlRisk.riskLevel} factors={safety?.mlRisk.featureContributions} />
        <HeadroomCard data={safety?.cognitiveHeadroom} />
        <ResponseCard key={plate} data={safety} />
      </div>
    </Page>
  );
};
export default RiskIntelligence;

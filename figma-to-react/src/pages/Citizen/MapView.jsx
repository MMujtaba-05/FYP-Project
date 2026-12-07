import { Plus } from 'lucide-react';
import LiveMapPage from '../../components/map/LiveMapPage';

// Citizen map wrapper — thin config layer over shared LiveMapPage
// Citizen ke liye live map show karne wala container/wrapper component
export default function MapView() {
  return (
    <LiveMapPage
      mode="citizen"
      backPath="/citizen"
      badgeLabel="Live Map Console"
      title="Mirpur Area Reports"
      subtitle="Every citizen votes how serious each problem is — Minor, Moderate, Urgent or Critical. Your votes decide which repairs come first. Violet pins are yours."
      footerLabel="Report a Problem"
      footerPath="/citizen/report"
      footerIcon={Plus}
      listFilter={() => true}
    />
  );
}

import LiveMapPage from '../../components/map/LiveMapPage';

// Admin map — highlights new unassigned citizen submissions in violet
// Admin ke liye map view jahan dispatch queue aur incidents track kiye jate hain
export default function AdminMapView() {
  return (
    <LiveMapPage
      mode="admin"
      backPath="/admin"
      badgeLabel="Admin Live Map"
      title="Incidents Queue"
      subtitle="All citizen reports across Mirpur, coloured by citizen-voted priority. Jobs that workers have requested show a REQUESTS badge — review them in Assignments."
      footerLabel="Open Assignment Console"
      footerPath="/admin/assignments"
      listFilter={() => true}
    />
  );
}

import LiveMapPage from '../../components/map/LiveMapPage';

// Worker map — green pins are claimable unassigned reports
// Worker ke liye map console jahan claimable tickets aur current tasks show hote hain
export default function WorkerMapView() {
  return (
    <LiveMapPage
      mode="worker"
      backPath="/worker"
      badgeLabel="Operations Map"
      title="Field Map View"
      subtitle="Green pins are open jobs: tap one and choose Request this job — administration approves it and it becomes yours (violet). Blue pins are requests awaiting approval."
      footerLabel="View Task List"
      footerPath="/worker/tasks"
      listFilter={() => true}
    />
  );
}

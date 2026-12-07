import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Marker } from 'react-leaflet';
import MirpurMap, { FlyTo, createPickerIcon } from '../../components/map/MirpurMap';
import {
  zoneForLatLng,
  reverseGeocode,
  searchMirpur,
  isInsideMirpur,
  getDevicePosition,
  distanceMeters,
  toLatLng,
  OUTSIDE_CITY_MESSAGE,
} from '../../utils/geo';
import useTickets from '../../hooks/useTickets';
import {
  Camera,
  MapPin,
  AlertTriangle,
  CheckCircle,
  Info,
  Trash2,
  Shield,
  Clock,
  BookOpen,
  Lightbulb,
  Check,
  X,
  Layers,
  ArrowLeft,
  Search
} from 'lucide-react';
import ReportConfirmation from './ReportConfirmation';
import { addTicket, getPrivacyPrefs, voteTicket } from '../../utils/ticketState';
import Modal from '../../components/common/Modal';
import { prepareImageForUpload, ACCEPT_ATTR } from '../../utils/imageUpload';
import McmLogo from '../../components/common/McmLogo';
import { SEVERITY_LEVELS } from '../../config/priority';

// Default pin: Chowk Shaheedan, Sector A1 — the centre of Mirpur, AJK
const DEFAULT_PIN = {
  address: 'Chowk Shaheedan, Sector A1, Mirpur',
  zone: 'Zone 04 - Mirpur Central',
  lat: '33.14903',
  lng: '73.74856',
};

// Extract repeated CSS classes to variables
const STAT_BOX_CLASS = 'bg-brand-lightBlue/20 rounded-xl border border-brand-lightBlue/40 p-3.5 flex gap-3 items-center';
const STAT_ICON_BG = 'p-2 bg-brand-lightBlue/60 text-brand-blue rounded-lg shrink-0';

// Helper component for multi-step indicator circle icons to reduce code duplication
// Step completed hone ya active hone par appropriate style show karta hai
const StepIcon = ({ done, stepNum }) => {
  if (done) {
    return (
      <div className="w-8 h-8 rounded-full bg-green-500 text-white flex items-center justify-center font-bold text-sm shadow-md border-2 border-white shrink-0">
        <Check size={16} strokeWidth={3.5} />
      </div>
    );
  }
  return (
    <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm shadow-md shrink-0 ${stepNum === 1 ? 'bg-brand-blue text-white' : 'bg-brand-lightBlue text-brand-blue'}`}>
      {stepNum}
    </div>
  );
};

// 3-step citizen report wizard: photo → location → category + description
// Citizen dashboard se problem report form open karne par multi-step input handle karta hai
export default function ReportProblem() {
  const navigate = useNavigate();
  const { user } = useAuth();

  // Step 1: Upload image state
  const [photo, setPhoto] = useState(null);
  // Actual File object uploaded to the server (photo holds the preview URL)
  const [photoFile, setPhotoFile] = useState(null);

  // Step 2: Address label text
  const [location, setLocation] = useState('Fetching exact location...');

  // Step 3: Selected category ID
  const [category, setCategory] = useState(null);

  // Step 3: how serious the reporter thinks it is (their first severity vote)
  const [severity, setSeverity] = useState('moderate');

  // Step 3: Issue details text description
  const [description, setDescription] = useState('');

  // Submit button loader spinner toggle
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Server found a likely duplicate nearby: { duplicate: {id,title,status,distanceM,upvotes,mine}, canOverride }
  const [duplicateHit, setDuplicateHit] = useState(null);
  const [isVotingInstead, setIsVotingInstead] = useState(false);

  // GPS Coordinates state
  const [coordinates, setCoordinates] = useState({ lat: DEFAULT_PIN.lat, lng: DEFAULT_PIN.lng });

  // Mirpur Municipal zone detail state
  const [municipalZone, setMunicipalZone] = useState('Zone 04 - Mirpur Central');

  // GPS verification state
  const [isLocationSelected, setIsLocationSelected] = useState(false);

  // Location selector full map modal state
  const [showLocationModal, setShowLocationModal] = useState(false);

  // Submission success screen view toggle state
  const [showConfirmation, setShowConfirmation] = useState(false);

  // Server se response me mili unique ticket ID state
  const [trackingId, setTrackingId] = useState('');

  // Confirmation screen ke liye final form details payload
  const [submittedData, setSubmittedData] = useState(null);

  // Modal map layer type toggler state (vector vs satellite)
  // Location picker map style: 'hybrid' (satellite + street names, default) | 'satellite' | 'street' (detailed)
  const [mapLayer, setMapLayer] = useState('hybrid');

  // Modal search address input text state
  const [searchQuery, setSearchQuery] = useState('');

  // Map click temporary location pinning detail state
  const [tempPin, setTempPin] = useState(DEFAULT_PIN);
  const [isSearching, setIsSearching] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const pickerIcon = useMemo(() => createPickerIcon(), []);

  // Problem categories schema list config
  const categories = [
    { id: 'SEWERAGE', label: 'SEWERAGE', icon: AlertTriangle, color: 'text-red-500 bg-red-50 border-red-200' },
    { id: 'GARBAGE', label: 'GARBAGE', icon: Trash2, color: 'text-amber-500 bg-amber-50 border-amber-200' },
    { id: 'STREET LIGHT', label: 'STREET LIGHT', icon: Lightbulb, color: 'text-blue-500 bg-blue-50 border-blue-200' },
    { id: 'ROAD REPAIR', label: 'ROAD REPAIR', icon: Camera, color: 'text-green-500 bg-green-50 border-green-200' }
  ];

  // Auto-location: 'locating' | 'auto' (GPS pinned) | 'outside' | 'denied' | 'unavailable' | 'manual'
  const [locateState, setLocateState] = useState('locating');
  const [pinError, setPinError] = useState('');
  const [markerKey, setMarkerKey] = useState(0); // remounts the draggable marker to undo an invalid drag
  const allTickets = useTickets();

  // Confirms a point as the report location (used by GPS auto-detect and the map modal)
  const commitLocation = (lat, lng, address) => {
    const latStr = lat.toFixed(5);
    const lngStr = lng.toFixed(5);
    const zone = zoneForLatLng(lat, lng);
    setTempPin({ lat: latStr, lng: lngStr, zone, address });
    setLocation(`${address} (Lat: ${latStr}, Lng: ${lngStr})`);
    setCoordinates({ lat: latStr, lng: lngStr });
    setMunicipalZone(zone);
    setIsLocationSelected(true);
  };

  // Each auto-locate run gets an id; a manual pin (or a form reset) bumps it so a slow GPS fix
  // or address lookup that finishes later can't overwrite the location the citizen chose.
  const locateRunRef = useRef(0);

  // First step: try to pin the citizen's own position automatically (only inside Mirpur city)
  const autoLocate = async () => {
    const run = ++locateRunRef.current;
    setLocateState('locating');
    try {
      const fix = await getDevicePosition();
      if (run !== locateRunRef.current) return;
      if (!fix.inside) {
        setLocateState('outside');
        return;
      }
      commitLocation(fix.lat, fix.lng, 'Locating address…');
      setLocateState('auto');
      const address = await reverseGeocode(fix.lat, fix.lng);
      if (run !== locateRunRef.current) return;
      commitLocation(fix.lat, fix.lng, address);
    } catch (e) {
      if (run !== locateRunRef.current) return;
      setLocateState(e.code === 'denied' ? 'denied' : 'unavailable');
    }
  };

  // GPS auto-pin only when the citizen allows it (Settings → Privacy → "Auto-detect my location")
  const startLocating = () => {
    if (getPrivacyPrefs().shareLocation === false) {
      locateRunRef.current += 1;
      setLocateState('off');
      return;
    }
    setLocation('Detecting your location…');
    autoLocate();
  };

  useEffect(() => {
    startLocating();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isStep1Done = !!photo;
  const isStep2Done = isLocationSelected;
  const isStep3Done = !!category;

  // Preview object URL — revoked whenever it is replaced or the page unmounts
  const previewUrlRef = useRef(null);
  const setPreview = (url) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = url && url.startsWith('blob:') ? url : null;
    setPhoto(url);
  };
  useEffect(() => () => previewUrlRef.current && URL.revokeObjectURL(previewUrlRef.current), []);

  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Validates + downsizes the photo (large phone pictures exceed the 5MB server limit)
  const acceptPhoto = async (file) => {
    if (!file) return;
    setIsProcessingPhoto(true);
    const result = await prepareImageForUpload(file);
    setIsProcessingPhoto(false);
    if (result.error) {
      alert(result.error);
      return;
    }
    setPhotoFile(result.file);
    setPreview(URL.createObjectURL(result.file));
  };

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file after removing it
    acceptPhoto(file);
  };

  const handlePhotoDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    acceptPhoto(e.dataTransfer.files?.[0]);
  };

  const clearPhoto = () => {
    setPreview(null);
    setPhotoFile(null);
  };


  // Drops the pin at a real coordinate, then looks up the street address (OpenStreetMap).
  // Points outside Mirpur city are refused and the pin stays where it was.
  const placePin = async (lat, lng, knownAddress) => {
    if (!isInsideMirpur(lat, lng)) {
      setPinError(OUTSIDE_CITY_MESSAGE);
      setMarkerKey((k) => k + 1);
      return;
    }
    setPinError('');
    const latStr = lat.toFixed(5);
    const lngStr = lng.toFixed(5);
    const zone = zoneForLatLng(lat, lng);
    setTempPin({ lat: latStr, lng: lngStr, zone, address: knownAddress || 'Locating address…' });
    if (knownAddress) return;
    const address = await reverseGeocode(lat, lng);
    // Ignore stale lookups if the pin moved again meanwhile
    setTempPin((prev) => (prev.lat === latStr && prev.lng === lngStr ? { ...prev, address } : prev));
  };

  const handleMapPick = ({ lat, lng }) => placePin(lat, lng);

  // Address search limited to Mirpur, AJK
  const handleSearchSubmit = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    const hit = await searchMirpur(searchQuery);
    setIsSearching(false);
    if (!hit) {
      setPinError('No matching place found inside Mirpur city. Try a sector (e.g. "Sector F-1") or a road name, or click the map.');
      return;
    }
    placePin(hit.lat, hit.lng);
  };

  // Browser GPS — only accepted when the device is inside Mirpur city
  const handleUseMyLocation = async () => {
    setIsLocating(true);
    try {
      const fix = await getDevicePosition();
      if (!fix.inside) setPinError('Your current location is outside Mirpur city. Please pin the issue on the map instead.');
      else placePin(fix.lat, fix.lng);
    } catch (e) {
      setPinError(`${e.message} Please pin the issue on the map instead.`);
    } finally {
      setIsLocating(false);
    }
  };

  // Location selector coordinate locking trigger
  const handleConfirmLocation = () => {
    const lat = parseFloat(tempPin.lat);
    const lng = parseFloat(tempPin.lng);
    if (!isInsideMirpur(lat, lng)) {
      setPinError(OUTSIDE_CITY_MESSAGE);
      return;
    }
    locateRunRef.current += 1; // cancel any auto-locate still in flight
    commitLocation(lat, lng, tempPin.address);
    setLocateState('manual');
    setShowLocationModal(false);
  };

  const openLocationModal = () => {
    setPinError('');
    if (!isLocationSelected) setTempPin(DEFAULT_PIN);
    setShowLocationModal(true);
  };

  // Latest activity in the same municipal zone as the pin (real audit-trail entries)
  const nearbyActivity = allTickets
    .filter((t) => t.municipalZone === municipalZone)
    .flatMap((t) => (t.updates || []).slice(0, 1).map((u) => ({ ...u, ticket: t })))
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .slice(0, 3);
  const nearbyAgo = (v) => {
    const s = Math.max(0, Math.floor((Date.now() - new Date(v)) / 1000));
    return s < 3600 ? `${Math.max(1, Math.floor(s / 60))} min ago` : s < 86400 ? `${Math.floor(s / 3600)} hours ago` : `${Math.floor(s / 86400)} days ago`;
  };
  // Open reports very close to the pin (possible duplicates)
  const pinPoint = { lat: parseFloat(coordinates.lat), lng: parseFloat(coordinates.lng) };
  const duplicates = isLocationSelected
    ? allTickets.filter((t) => {
        if (t.status === 'RESOLVED') return false;
        const [lat, lng] = toLatLng(t.coordinates);
        return distanceMeters(pinPoint, { lat, lng }) < 150 && (!category || t.category === category);
      })
    : [];

  // Ticket creation handler database sync and dispatch confirmation UI trigger
  const handleSubmit = (e) => {
    e.preventDefault();
    submitReport(false);
  };

  // confirmDifferent: the citizen confirmed a nearby report of the same category is a different problem
  const submitReport = async (confirmDifferent) => {
    if (!photo) {
      alert('Please add a photo of the issue first.');
      return;
    }
    if (!description.trim()) {
      alert('Please describe the issue so the field team knows what to fix.');
      return;
    }
    if (!isLocationSelected || !isInsideMirpur(parseFloat(coordinates.lat), parseFloat(coordinates.lng))) {
      alert(OUTSIDE_CITY_MESSAGE);
      return;
    }
    const address = location.includes(' (Lat:') ? location.split(' (Lat:')[0] : location;
    if (address === 'Locating address…') {
      alert('Still looking up the street address for your pin — please wait a moment and submit again.');
      return;
    }
    setIsSubmitting(true);

    // POST /api/tickets (multipart) — the server generates the tracking ID
    const created = await addTicket({
      title: `${category} - ${address}`,
      description: description.trim(),
      category,
      location: address,
      coordinates,
      municipalZone,
      severity,
      photoFile,
      confirmDifferent,
    });
    setIsSubmitting(false);
    if (!created) return; // error toast already shown
    if (created.duplicate) {
      setDuplicateHit(created);
      return;
    }
    setDuplicateHit(null);

    const generatedId = created.id;

    const reportTimestamp = new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    const filedReport = {
      trackingId: generatedId,
      photo,
      location,
      category,
      description,
      coordinates,
      municipalZone,
      timestamp: reportTimestamp
    };

    setTrackingId(generatedId);
    setSubmittedData(filedReport);
    setShowConfirmation(true);
  };

  // Support the existing report with this citizen's severity vote instead of filing a duplicate
  const handleVoteInstead = async () => {
    const dup = duplicateHit?.duplicate;
    if (!dup) return;
    setIsVotingInstead(true);
    const res = await voteTicket(dup.id, severity);
    setIsVotingInstead(false);
    if (!res) return; // error toast already shown
    setDuplicateHit(null);
    navigate(`/citizen/track?id=${encodeURIComponent(dup.id)}`);
  };

  // Reporting suspended after repeated fake / spam reports (the server enforces it; this explains it up front)
  const suspendedUntil = user?.reporting?.suspendedUntil ? new Date(user.reporting.suspendedUntil) : null;
  const isSuspended = Boolean(suspendedUntil && suspendedUntil.getTime() > Date.now());

  // Form parameters reset to clean values
  const handleResetForm = () => {
    clearPhoto();
    setCoordinates({ lat: DEFAULT_PIN.lat, lng: DEFAULT_PIN.lng });
    setMunicipalZone(DEFAULT_PIN.zone);
    setTempPin(DEFAULT_PIN);
    setCategory(null);
    setSeverity('moderate');
    setDescription('');
    setIsLocationSelected(false);
    setShowConfirmation(false);
    setSubmittedData(null);
    startLocating();
  };

  const locateMessage = {
    off: 'Location auto-detect is turned off in your settings.',
    locating: 'Detecting your location…',
    outside: 'Your device is outside Mirpur city, so it cannot be used for this report.',
    denied: 'Location permission was denied.',
    unavailable: 'Your location could not be determined.',
  }[locateState];

  if (showConfirmation && submittedData) {
    return (
      <ReportConfirmation
        trackingId={trackingId}
        submittedData={submittedData}
        categories={categories}
        onReset={handleResetForm}
      />
    );
  }

  return (
    <div className="flex-1 w-full bg-brand-bg min-h-full overflow-y-auto px-4 py-6 sm:px-6 sm:py-10 relative">
      {duplicateHit?.duplicate && (
        <Modal
          title={duplicateHit.duplicate.mine ? 'You already reported this' : 'This problem may already be reported'}
          subtitle={`${duplicateHit.duplicate.id} · ${duplicateHit.duplicate.distanceM} m from your pin · ${duplicateHit.duplicate.status}`}
          icon={Info}
          onClose={() => setDuplicateHit(null)}
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-ui-border/30 bg-ui-inputBg/30 p-3">
              <p className="text-sm font-black text-brand-dark">{duplicateHit.duplicate.title}</p>
              <p className="text-[11px] font-semibold text-ui-placeholder mt-0.5">
                {duplicateHit.duplicate.upvotes || 0} citizen vote{duplicateHit.duplicate.upvotes === 1 ? '' : 's'} so far
              </p>
            </div>
            <p className="text-xs text-ui-text leading-relaxed">
              {duplicateHit.duplicate.mine
                ? 'You already have an open report for this spot. Follow its progress instead of filing it again.'
                : 'Adding your vote raises its priority just like a new report would, and keeps the team from visiting the same spot twice.'}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              {duplicateHit.duplicate.mine ? (
                <button
                  type="button"
                  onClick={() => navigate(`/citizen/track?id=${encodeURIComponent(duplicateHit.duplicate.id)}`)}
                  className="flex-1 bg-brand-blue hover:bg-blue-800 text-white text-xs font-black px-4 py-2.5 rounded-xl"
                >
                  Track my report
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleVoteInstead}
                  disabled={isVotingInstead}
                  className="flex-1 bg-brand-blue hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-black px-4 py-2.5 rounded-xl"
                >
                  {isVotingInstead ? 'Adding your vote…' : `Add my vote (${severity}) instead`}
                </button>
              )}
              {duplicateHit.canOverride && (
                <button
                  type="button"
                  onClick={() => submitReport(true)}
                  disabled={isSubmitting}
                  className="flex-1 bg-white border border-ui-border/40 hover:bg-ui-inputBg/40 disabled:opacity-60 text-brand-dark text-xs font-black px-4 py-2.5 rounded-xl"
                >
                  {isSubmitting ? 'Submitting…' : "It's a different problem — submit"}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
      <div className="max-w-[1300px] mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 space-y-6">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-brand-dark tracking-tight mb-2">Report a Problem</h1>
              <p className="text-ui-text text-sm leading-relaxed max-w-2xl">
                Help us maintain Mirpur by reporting civic issues directly to the municipal council.
              </p>
            </div>

            {isSuspended && (
              <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 flex gap-3 items-start">
                <AlertTriangle size={18} className="text-red-600 shrink-0 mt-0.5" />
                <p className="text-xs font-bold text-red-800 leading-relaxed">
                  Reporting is suspended until {suspendedUntil.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} because
                  several of your reports were removed as fake or spam. You can still track and vote on reports. Contact support if you think this is a mistake.
                </p>
              </div>
            )}
            
            <div className="bg-white rounded-2xl border border-ui-border/20 p-4 sm:p-5 grid grid-cols-3 sm:flex sm:flex-nowrap items-center justify-between gap-2 sm:gap-4 shadow-sm select-none">
              <div className="flex flex-col sm:flex-row items-center gap-1.5 sm:gap-3">
                <StepIcon done={isStep1Done} stepNum={1} />
                <span className={`text-[10px] sm:text-xs font-bold tracking-wider ${isStep1Done ? 'text-green-600' : 'text-brand-blue'}`}>EVIDENCE</span>
              </div>
              <div className={`hidden sm:block flex-1 h-[2px] mx-4 transition-all duration-300 ${isStep1Done ? 'bg-green-300' : 'bg-ui-border/30'}`} />
              <div className="flex flex-col sm:flex-row items-center gap-1.5 sm:gap-3">
                <StepIcon done={isStep2Done} stepNum={2} />
                <span className={`text-[10px] sm:text-xs font-bold tracking-wider ${isStep2Done ? 'text-green-600' : 'text-ui-placeholder'}`}>LOCATION</span>
              </div>
              <div className={`hidden sm:block flex-1 h-[2px] mx-4 transition-all duration-300 ${isStep2Done ? 'bg-green-300' : 'bg-ui-border/30'}`} />
              <div className="flex flex-col sm:flex-row items-center gap-1.5 sm:gap-3">
                <StepIcon done={isStep3Done} stepNum={3} />
                <span className={`text-[10px] sm:text-xs font-bold tracking-wider ${isStep3Done ? 'text-green-600' : 'text-ui-placeholder'}`}>CATEGORY</span>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white rounded-2xl border border-ui-border/20 p-6 shadow-sm flex flex-col justify-between min-h-[280px]">
                  <div>
                    <h3 className="text-sm font-bold text-brand-dark tracking-wide uppercase mb-1">Upload Photo (Before)</h3>
                    <p className="text-xs text-ui-text mb-4">Capture the issue clearly. High-quality images help our teams respond faster.</p>
                  </div>
                  {photo ? (
                    <div className="relative rounded-xl overflow-hidden h-40 group border border-ui-border/20 shadow-inner">
                      <img src={photo} className="w-full h-full object-cover" alt="Evidence" />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all">
                        <button 
                          type="button" 
                          onClick={clearPhoto}
                          className="bg-red-500 hover:bg-red-600 text-white p-2.5 rounded-full transition-transform hover:scale-110 shadow-lg"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label
                      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={handlePhotoDrop}
                      className={`flex-1 border-2 border-dashed hover:border-brand-blue hover:bg-brand-lightBlue/10 rounded-xl flex flex-col items-center justify-center gap-2 cursor-pointer transition-all p-4 group select-none min-h-[160px] ${isDragging ? 'border-brand-blue bg-brand-lightBlue/20' : 'border-ui-border'}`}
                    >
                      <input type="file" accept={ACCEPT_ATTR} className="hidden" onChange={handlePhotoUpload} disabled={isProcessingPhoto} />
                      <div className="w-12 h-12 bg-brand-lightBlue text-brand-blue rounded-full flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                        <Camera size={22} className="stroke-[2.5]" />
                      </div>
                      <div className="text-center">
                        <span className="text-xs font-bold text-brand-dark block mb-0.5">{isProcessingPhoto ? 'Preparing photo…' : 'Click to Upload Photo'}</span>
                        <span className="text-[10px] text-ui-placeholder font-medium">or drag and drop file (JPG, PNG, WEBP)</span>
                      </div>
                    </label>
                  )}
                </div>

                <div className="bg-white rounded-2xl border border-ui-border/20 p-6 shadow-sm flex flex-col min-h-[280px]">
                  <div className="flex justify-between items-start mb-2">
                    <div className="flex-1 min-w-0 pr-2">
                      <h3 className="text-sm font-bold text-brand-dark tracking-wide uppercase mb-0.5">Incident Location</h3>
                      <p className="text-xs font-bold text-brand-blue uppercase truncate">{isLocationSelected ? location : locateMessage}</p>
                    </div>
                    <button
                      type="button"
                      onClick={openLocationModal}
                      className="text-xs bg-brand-lightBlue/60 hover:bg-brand-lightBlue text-brand-blue font-bold px-3 py-1.5 rounded-lg transition-colors shrink-0"
                    >
                      {isLocationSelected ? 'Change' : 'Select on map'}
                    </button>
                  </div>
                  {!isLocationSelected && locateState !== 'locating' && (
                    <div className="mt-2 rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2">
                      <p className="text-[11px] font-bold text-amber-900">
                        {locateMessage} Please select the exact spot of the problem on the map (inside Mirpur city).
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={openLocationModal} className="text-[10px] font-black bg-brand-blue text-white px-3 py-1.5 rounded-lg flex items-center gap-1">
                          <MapPin size={11} /> Select location on map
                        </button>
                        <button type="button" onClick={autoLocate} className="text-[10px] font-black bg-white text-brand-blue border border-brand-blue/20 px-3 py-1.5 rounded-lg">
                          Try my location again
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="flex-1 min-h-[160px] rounded-xl relative overflow-hidden border border-ui-border/20 mt-2 shadow-inner">
                    <MirpurMap className="absolute inset-0" layer="hybrid" center={[parseFloat(coordinates.lat), parseFloat(coordinates.lng)]} zoom={16} zoomControlPosition="bottomright">
                      <FlyTo position={[parseFloat(coordinates.lat), parseFloat(coordinates.lng)]} />
                      {isLocationSelected && <Marker position={[parseFloat(coordinates.lat), parseFloat(coordinates.lng)]} icon={pickerIcon} />}
                    </MirpurMap>
                    <div className={`absolute bottom-3 left-3 z-10 backdrop-blur-sm text-white px-2.5 py-1 rounded-lg text-[10px] font-bold tracking-wider flex items-center gap-1 shadow-sm pointer-events-none ${isLocationSelected ? 'bg-green-500/90 border border-green-400/20' : locateState === 'locating' ? 'bg-brand-blue/90' : 'bg-amber-500/90'}`}>
                      <CheckCircle size={10} className="fill-white/10 stroke-[3]" />
                      <span>
                        {isLocationSelected
                          ? locateState === 'auto'
                            ? 'AUTO-DETECTED (GPS)'
                            : 'PINNED ON MAP'
                          : locateState === 'locating'
                            ? 'DETECTING…'
                            : 'SELECT LOCATION'}
                      </span>
                    </div>
                  </div>
                  {duplicates.length > 0 && (
                    <p className="mt-2 text-[10px] font-bold text-brand-blue bg-brand-lightBlue/40 rounded-lg px-2.5 py-1.5">
                      {duplicates.length} open report{duplicates.length > 1 ? 's' : ''} within 150 m ({duplicates.map((d) => d.id).join(', ')}) — consider supporting it instead of filing a duplicate.
                    </p>
                  )}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-ui-border/20 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-brand-dark tracking-wide uppercase">Problem Category</h3>
                  {!category && (
                    <span className="text-[10px] font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 uppercase">Selection Required</span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {categories.map((cat) => {
                    const IconComp = cat.icon;
                    const isActive = category === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategory(cat.id)}
                        className={`p-4 rounded-xl border-2 flex flex-col items-center justify-center gap-2.5 transition-all text-center select-none ${
                          isActive 
                            ? 'bg-brand-blue border-brand-blue text-white shadow-md active:scale-95' 
                            : 'bg-ui-inputBg/40 border-transparent text-ui-text hover:bg-ui-inputHover hover:text-brand-dark'
                        }`}
                      >
                        <div className={`p-2.5 rounded-lg transition-colors ${isActive ? 'bg-white/10 text-white' : 'bg-white text-brand-blue shadow-sm'}`}>
                          <IconComp size={18} className="stroke-[2.5]" />
                        </div>
                        <span className="text-xs font-bold tracking-wide">{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* The reporter's severity is the first vote; other citizens vote on the map, and the average sets the priority */}
              <div className="bg-white rounded-2xl border border-ui-border/20 p-6 shadow-sm">
                <h3 className="text-sm font-bold text-brand-dark tracking-wide uppercase mb-1">How serious is it?</h3>
                <p className="text-xs text-ui-text mb-4">
                  Your choice is the first vote. Other citizens can vote too — together your votes decide how quickly the municipality responds.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" role="radiogroup" aria-label="Severity">
                  {SEVERITY_LEVELS.map((l) => {
                    const active = severity === l.value;
                    return (
                      <button
                        key={l.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setSeverity(l.value)}
                        className={`p-3 rounded-xl border-2 text-left transition-all ${active ? `${l.solid} border-transparent shadow-md` : `${l.chip} border-transparent hover:brightness-95`}`}
                      >
                        <span className="text-xs font-black block">{l.label}</span>
                        <span className={`text-[10px] font-semibold leading-snug block mt-0.5 ${active ? 'opacity-90' : 'opacity-80'}`}>{l.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-ui-border/20 p-6 shadow-sm">
                <label className="block text-sm font-bold text-brand-dark tracking-wide uppercase mb-2">Detailed Description</label>
                <textarea
                  value={description}
                  maxLength={2000}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Please provide specific details about the issue (e.g. size of road pothole, exact location cues, time since first notice)..."
                  rows="4"
                  className="w-full bg-ui-inputBg/30 border border-ui-border/10 focus:border-brand-blue focus:bg-white rounded-xl px-4 py-3.5 text-brand-dark outline-none transition-all placeholder:text-ui-placeholder font-medium resize-none"
                />
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-white/50 rounded-2xl border border-ui-border/10 p-5 shrink-0">
                <p className="text-xs text-ui-text text-center sm:text-left max-w-sm font-medium">
                  By submitting, you agree to the <span className="text-brand-blue font-semibold hover:underline">MCM Public Responsibility Guidelines</span>.
                </p>
                <button
                  type="submit"
                  disabled={isSubmitting || isProcessingPhoto || isSuspended || !isStep1Done || !isStep2Done || !isStep3Done}
                  className={`w-full sm:w-auto font-bold px-8 py-4 rounded-xl shadow-md flex items-center justify-center gap-2 transition-all active:scale-[0.98] shrink-0 ${
                    (!isStep1Done || !isStep2Done || !isStep3Done)
                      ? 'bg-ui-border text-ui-placeholder cursor-not-allowed shadow-none'
                      : 'bg-brand-blue hover:bg-blue-800 text-white shadow-[0_4px_14px_rgba(0,49,120,0.25)]'
                  }`}
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Submitting Report...</span>
                    </>
                  ) : (
                    <span>Submit Official Report</span>
                  )}
                </button>
              </div>
            </form>
          </div>

          <div className="lg:col-span-4 space-y-6">
            <div className="bg-white rounded-2xl border border-ui-border/20 p-6 shadow-sm">
              <h4 className="text-[10px] font-bold text-ui-placeholder tracking-widest mb-4 uppercase">WHY REPORT?</h4>
              <div className="space-y-4">
                <div className="flex gap-4 items-start">
                  <div className="p-2 bg-blue-50 text-brand-blue rounded-xl border border-blue-100 shrink-0">
                    <Shield size={18} className="stroke-[2.5]" />
                  </div>
                  <div>
                    <h5 className="text-xs font-bold text-brand-dark mb-0.5">Verified Action</h5>
                    <p className="text-xs text-ui-text leading-relaxed">
                      Reports are tracked in real-time by the administrative portal.
                    </p>
                  </div>
                </div>
                <div className="flex gap-4 items-start">
                  <div className="p-2 bg-blue-50 text-brand-blue rounded-xl border border-blue-100 shrink-0">
                    <Clock size={18} className="stroke-[2.5]" />
                  </div>
                  <div>
                    <h5 className="text-xs font-bold text-brand-dark mb-0.5">24h Response Goal</h5>
                    <p className="text-xs text-ui-text leading-relaxed">
                      We aim to acknowledge and categorize all reports within one day.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-gradient-to-br from-brand-blue to-[#002254] text-white rounded-2xl p-6 shadow-md relative overflow-hidden">
              <div className="absolute right-[-10px] bottom-[-10px] opacity-10">
                <BookOpen size={100} />
              </div>
              <h4 className="text-base font-bold text-brand-lightBlue mb-3 flex items-center gap-2">
                <Lightbulb size={18} />
                <span>Photo Tips</span>
              </h4>
              <ul className="space-y-2.5">
                {[
                  'Use natural daylight for clarity.',
                  'Capture nearby landmarks if possible.',
                  'Keep a safe distance from hazards.'
                ].map((tip, idx) => (
                  <li key={idx} className="flex gap-2.5 items-start text-xs font-medium text-brand-midBlue">
                    <Check size={14} className="stroke-[3] text-brand-lightBlue shrink-0 mt-0.5" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-white rounded-2xl border border-ui-border/20 p-6 shadow-sm">
              <h4 className="text-[10px] font-bold text-ui-placeholder tracking-widest mb-1 uppercase">RECENT ACTIVITY NEARBY</h4>
              <p className="text-[10px] text-ui-placeholder font-semibold mb-4">{municipalZone}</p>
              <div className="space-y-4">
                {nearbyActivity.length === 0 && <p className="text-[11px] text-ui-placeholder">No recent activity in this zone.</p>}
                {nearbyActivity.map((a) => (
                  <button
                    key={a.ticket.id}
                    type="button"
                    onClick={() => navigate('/citizen/track', { state: { trackingId: a.ticket.id } })}
                    className="w-full flex items-center gap-3 text-left hover:bg-ui-inputBg/40 rounded-lg -mx-1 px-1 py-0.5"
                  >
                    <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${a.ticket.status === 'RESOLVED' ? 'bg-green-500' : a.type === 'worker' ? 'bg-blue-500' : 'bg-amber-500'}`} />
                    <div className="flex-1 min-w-0">
                      <h5 className="text-xs font-bold text-brand-dark truncate">{a.title} — {a.ticket.category.toLowerCase()}</h5>
                      <p className="text-[10px] text-ui-placeholder truncate">{nearbyAgo(a.timestamp)} • {a.ticket.location.split(',')[0]}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {showLocationModal && (
        <div className="fixed inset-0 z-50 bg-brand-dark/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#F3FAFF] rounded-3xl w-full max-w-[1200px] h-[90vh] md:h-[85vh] shadow-2xl border border-white/20 overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200">
            <div className="bg-brand-bg border-b border-ui-border/20 px-6 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <button 
                  onClick={() => setShowLocationModal(false)}
                  className="p-2 hover:bg-ui-inputHover text-brand-blue rounded-xl transition-all"
                  title="Go Back"
                >
                  <ArrowLeft size={20} />
                </button>
                <McmLogo className="h-9 w-9" />
                <div className="flex flex-col">
                  <span className="text-lg font-black text-brand-blue tracking-tight">MCM Mirpur</span>
                  <span className="text-[10px] text-ui-placeholder font-bold uppercase tracking-wider">Geo-Location Console</span>
                </div>
              </div>
              <div className="hidden md:flex items-center gap-6 text-sm font-bold text-ui-text">
                <button type="button" onClick={() => navigate('/citizen')} className="hover:text-brand-blue">Dashboard</button>
                <button type="button" onClick={() => navigate('/citizen/map')} className="text-brand-blue font-extrabold border-b-2 border-brand-blue pb-0.5">Map View</button>
                <button type="button" onClick={() => navigate('/citizen/reports')} className="hover:text-brand-blue">Reports</button>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-brand-lightBlue text-brand-blue rounded-xl flex items-center justify-center font-bold text-xs border border-brand-blue/10" title={user?.name}>
                  {user?.initials || 'C'}
                </div>
                <button 
                  onClick={() => setShowLocationModal(false)}
                  className="p-1.5 bg-brand-lightBlue/30 text-ui-placeholder hover:text-brand-dark hover:bg-brand-lightBlue/60 rounded-lg transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
              <div className="lg:w-[65%] h-[55%] lg:h-full bg-slate-200 relative overflow-hidden flex flex-col border-b lg:border-b-0 lg:border-r border-ui-border/25">
                <MirpurMap
                  className="absolute inset-0"
                  layer={mapLayer}
                  center={[parseFloat(tempPin.lat), parseFloat(tempPin.lng)]}
                  zoom={16}
                  zoomControlPosition="bottomleft"
                  onClick={handleMapPick}
                >
                  <FlyTo position={[parseFloat(tempPin.lat), parseFloat(tempPin.lng)]} />
                  <Marker
                    key={markerKey}
                    position={[parseFloat(tempPin.lat), parseFloat(tempPin.lng)]}
                    icon={pickerIcon}
                    draggable
                    eventHandlers={{
                      dragend: (e) => {
                        const { lat, lng } = e.target.getLatLng();
                        placePin(lat, lng);
                      },
                    }}
                  />
                </MirpurMap>
                <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-10 max-w-[90%] bg-[#071E27] text-white px-3.5 py-2 rounded-xl text-[11px] font-extrabold tracking-wide flex items-center gap-1.5 shadow-xl border border-white/10 pointer-events-none">
                  <MapPin size={12} className="text-red-500 fill-red-500/10 shrink-0" />
                  <span className="truncate">{tempPin.address}</span>
                </div>

                <form 
                  onSubmit={handleSearchSubmit}
                  className="absolute top-4 left-4 right-4 sm:right-auto z-10 w-auto sm:w-[380px]"
                >
                  <div className="bg-white rounded-xl shadow-lg border border-ui-border/20 p-2 flex items-center gap-2">
                    <Search size={16} className="text-ui-placeholder shrink-0 ml-2" />
                    <input 
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search Mirpur, e.g. Sector F-1, Mian Muhammad Road..."
                      className="flex-1 text-xs outline-none font-semibold text-brand-dark py-1.5 placeholder:text-ui-placeholder"
                    />
                    <button 
                      type="submit"
                      className="bg-brand-blue hover:bg-blue-800 text-white font-bold text-[10px] px-3.5 py-1.5 rounded-lg transition-colors"
                    >
                      {isSearching ? 'Searching…' : 'Find'}
                    </button>
                  </div>
                </form>
                <button
                  type="button"
                  onClick={handleUseMyLocation}
                  disabled={isLocating}
                  className="absolute top-4 right-4 z-10 bg-white/95 hover:bg-white backdrop-blur-md px-3.5 py-2 rounded-xl text-[10px] font-extrabold text-brand-blue tracking-wider flex items-center gap-2 shadow-md border border-ui-border/10 disabled:opacity-60"
                >
                  <span className={`w-2 h-2 rounded-full ${isLocating ? 'bg-amber-500 animate-ping' : 'bg-green-500'}`} />
                  <span>{isLocating ? 'LOCATING…' : 'USE MY LOCATION'}</span>
                </button>
                {/* Map style switcher — satellite (with street names) is the default */}
                <div className="absolute top-16 right-4 z-10 bg-white/95 backdrop-blur-md rounded-xl shadow-lg border border-ui-border/10 p-1 flex flex-col gap-0.5" role="radiogroup" aria-label="Map style">
                  <span className="flex items-center gap-1.5 px-2 pt-1 pb-0.5 text-[9px] font-black text-ui-placeholder tracking-wider uppercase">
                    <Layers size={11} /> Map style
                  </span>
                  {[
                    { id: 'hybrid', label: 'Satellite' },
                    { id: 'satellite', label: 'Satellite (photo only)' },
                    { id: 'street', label: 'Detailed streets' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={mapLayer === opt.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMapLayer(opt.id);
                      }}
                      className={`text-left text-[10px] font-black tracking-wide px-3 py-1.5 rounded-lg transition-colors ${
                        mapLayer === opt.id ? 'bg-brand-blue text-white' : 'text-brand-dark hover:bg-ui-inputBg'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 bg-brand-dark/85 backdrop-blur-sm text-white px-3 py-1.5 rounded-lg text-[9px] font-bold tracking-wide pointer-events-none whitespace-nowrap">
                  💡 CLICK INSIDE THE DASHED CITY LIMIT OR DRAG THE PIN
                </div>
                {pinError && (
                  <div role="alert" className="absolute top-20 left-4 right-4 sm:right-auto sm:max-w-[380px] z-20 bg-red-600 text-white text-[11px] font-bold px-3.5 py-2.5 rounded-xl shadow-xl flex items-start gap-2">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                    <span className="flex-1">{pinError}</span>
                    <button type="button" onClick={() => setPinError('')} aria-label="Dismiss">×</button>
                  </div>
                )}
              </div>

              <div className="lg:w-[35%] h-[45%] lg:h-full bg-white flex flex-col justify-between p-6 overflow-y-auto">
                <div className="space-y-6">
                  <div className="bg-brand-lightBlue/60 text-brand-blue font-extrabold text-[10px] tracking-widest px-3 py-1 rounded-full uppercase w-max">
                    STEP 2/3: GPS LOCATION
                  </div>
                  <div>
                    <h3 className="text-xl font-extrabold text-brand-dark leading-tight">Pin the Problem</h3>
                    <p className="text-ui-text text-[11px] leading-relaxed font-semibold mt-1">
                      Drag or click the map to place the marker exactly where the civic issue is. Precise coordinates help field repair crews resolve reports faster.
                    </p>
                  </div>
                  <div className="space-y-3">
                    <div className={STAT_BOX_CLASS}>
                      <div className={STAT_ICON_BG}>
                        <Shield size={16} className="stroke-[2.5]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="text-[9px] font-bold text-ui-placeholder block uppercase tracking-wider">MUNICIPAL ZONE</span>
                        <span className="text-xs font-black text-brand-dark truncate block mt-0.5">{tempPin.zone}</span>
                      </div>
                    </div>
                    <div className={STAT_BOX_CLASS}>
                      <div className={STAT_ICON_BG}>
                        <MapPin size={16} className="stroke-[2.5]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="text-[9px] font-bold text-ui-placeholder block uppercase tracking-wider">GPS COORDINATES</span>
                        <span className="text-xs font-extrabold text-brand-blue font-mono truncate block mt-0.5">
                          {tempPin.lat}° N, {tempPin.lng}° E
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="bg-amber-50 rounded-xl border border-amber-200/50 p-4 flex gap-3 items-start">
                    <Info size={16} className="text-amber-600 shrink-0 mt-0.5" />
                    <p className="text-[10px] text-amber-900 leading-relaxed font-semibold">
                      Large issues (like main road repairs) may affect a wider area. Please pin the center-most point or the section causing the main hazard.
                    </p>
                  </div>
                </div>
                <div className="pt-4 border-t border-ui-border/20 space-y-2 shrink-0">
                  <button
                    onClick={handleConfirmLocation}
                    disabled={tempPin.address === 'Locating address…'}
                    className="w-full bg-brand-blue hover:bg-blue-800 disabled:opacity-60 text-white font-bold py-3.5 rounded-xl shadow-[0_4px_12px_rgba(0,49,120,0.2)] flex items-center justify-center gap-1.5 transition-all text-xs"
                  >
                    <Check size={14} className="stroke-[3]" />
                    <span>Confirm Location</span>
                  </button>
                  <button
                    onClick={() => setShowLocationModal(false)}
                    className="w-full hover:bg-ui-inputHover text-brand-dark font-bold py-3.5 rounded-xl transition-all text-xs"
                  >
                    Cancel Selection
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

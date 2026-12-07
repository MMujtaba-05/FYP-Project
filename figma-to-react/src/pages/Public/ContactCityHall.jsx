import { useMemo } from 'react';
import { Marker, Popup } from 'react-leaflet';
import { Building2, Clock, Mail, MapPin, Phone } from 'lucide-react';
import PublicLayout from '../../components/layout/PublicLayout';
import SupportForm from '../../components/common/SupportForm';
import MirpurMap, { createPickerIcon } from '../../components/map/MirpurMap';
import CITY_HALL from '../../config/contact';

export default function ContactCityHall() {
  const icon = useMemo(() => createPickerIcon(), []);
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${CITY_HALL.location[0]},${CITY_HALL.location[1]}`;

  return (
    <PublicLayout
      title="Contact City Hall"
      subtitle="Reach the Municipal Corporation Mirpur offices. For faster service on a specific issue, file it online and keep your tracking ID."
    >
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
        <section className="lg:col-span-2 space-y-4">
          <div className="bg-white border border-ui-border/20 rounded-2xl shadow-sm p-6 space-y-4">
            <div className="flex items-start gap-3">
              <Building2 size={18} className="text-brand-blue mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-black text-brand-dark">{CITY_HALL.name}</p>
                <p className="text-sm text-ui-text">{CITY_HALL.address}</p>
              </div>
            </div>
            {CITY_HALL.phone && (
              <a href={`tel:${CITY_HALL.phone.replace(/\s+/g, '')}`} className="flex items-center gap-3 text-sm font-bold text-brand-blue hover:underline">
                <Phone size={16} /> {CITY_HALL.phone}
              </a>
            )}
            {CITY_HALL.email && (
              <a href={`mailto:${CITY_HALL.email}`} className="flex items-center gap-3 text-sm font-bold text-brand-blue hover:underline">
                <Mail size={16} /> {CITY_HALL.email}
              </a>
            )}
            <a href={mapsUrl} target="_blank" rel="noreferrer" className="flex items-center gap-3 text-sm font-bold text-brand-blue hover:underline">
              <MapPin size={16} /> Get directions
            </a>
          </div>

          <div className="bg-white border border-ui-border/20 rounded-2xl shadow-sm p-6">
            <div className="flex items-center gap-2 mb-3">
              <Clock size={16} className="text-brand-blue" />
              <h2 className="text-xs font-black text-ui-placeholder uppercase tracking-wider">Office hours</h2>
            </div>
            <ul className="space-y-2">
              {CITY_HALL.officeHours.map((h) => (
                <li key={h.days} className="flex justify-between gap-4 text-sm">
                  <span className="font-bold text-brand-dark">{h.days}</span>
                  <span className="text-ui-text text-right">{h.hours}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="h-64 rounded-2xl overflow-hidden border border-ui-border/20 shadow-sm relative">
            <MirpurMap className="absolute inset-0" layer="street" center={CITY_HALL.location} zoom={15} zoomControlPosition="bottomright">
              <Marker position={CITY_HALL.location} icon={icon}>
                <Popup>
                  <strong>{CITY_HALL.name}</strong>
                  <br />
                  {CITY_HALL.locationLabel}
                </Popup>
              </Marker>
            </MirpurMap>
          </div>
        </section>

        <section className="lg:col-span-3 bg-white border border-ui-border/20 rounded-2xl shadow-sm p-6">
          <h2 className="text-base font-black text-brand-dark mb-1">Write to City Hall</h2>
          <p className="text-xs text-ui-text mb-5">Messages go to the municipal administration and are answered in order of receipt.</p>
          <SupportForm defaults={{ category: 'city_hall' }} />
        </section>
      </div>
    </PublicLayout>
  );
}

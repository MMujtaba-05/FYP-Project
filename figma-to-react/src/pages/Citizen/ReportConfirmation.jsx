import { CheckCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

// Post-submit success screen — shown inline after ReportProblem finishes
// Report successfully submit hone ke baad confirmation message aur tracking summary dikhata hai
export default function ReportConfirmation({ trackingId, submittedData, categories, onReset }) {
  const navigate = useNavigate();
  const SelectedCat = categories.find(cat => cat.id === submittedData.category) || categories[0];
  const CatIcon = SelectedCat.icon;

  return (
    <div className="flex-1 w-full bg-brand-bg min-h-full overflow-y-auto px-4 py-8 sm:px-6 sm:py-12">
      <div className="max-w-[800px] mx-auto bg-white rounded-3xl border border-ui-border/20 shadow-[0_15px_40px_-15px_rgba(0,49,120,0.15)] overflow-hidden">
        <div className="bg-gradient-to-r from-brand-blue to-blue-900 px-6 py-10 text-center relative text-white">
          <div className="absolute inset-0 bg-[#000]/10" />
          <div className="relative z-10 flex flex-col items-center">
            <div className="w-16 h-16 bg-green-500 text-white rounded-full flex items-center justify-center shadow-lg border-4 border-white/20 mb-4 animate-bounce">
              <CheckCircle size={36} className="stroke-[2.5]" />
            </div>
            <h2 className="text-2xl sm:text-2xl sm:text-3xl font-extrabold tracking-tight mb-1">Report Submitted</h2>
            <p className="text-brand-midBlue text-sm font-semibold tracking-wide uppercase">Your civic request is recorded</p>
            <div className="mt-4 bg-white/10 backdrop-blur-md rounded-xl px-4 py-2 border border-white/10 flex items-center gap-2">
              <span className="text-xs text-brand-midBlue font-bold">TRACKING ID:</span>
              <span className="text-sm font-extrabold text-white tracking-widest">{trackingId}</span>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-7 space-y-4">
              <h3 className="text-sm font-bold text-brand-dark tracking-wider uppercase border-b border-ui-border/20 pb-2">Report Summary</h3>
              <div className="space-y-3.5">
                <div>
                  <span className="text-[10px] font-bold text-ui-placeholder block uppercase tracking-wider">Problem Category</span>
                  <div className="flex items-center gap-2 mt-1">
                    <div className={`p-1.5 rounded-lg ${SelectedCat.color} border`}>
                      <CatIcon size={14} className="stroke-[2.5]" />
                    </div>
                    <span className="text-xs font-extrabold text-brand-dark uppercase tracking-wide">{SelectedCat.label}</span>
                  </div>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-ui-placeholder block uppercase tracking-wider">Municipal Authority</span>
                  <span className="text-xs font-bold text-brand-dark block mt-0.5">{submittedData.municipalZone}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-ui-placeholder block uppercase tracking-wider">Exact Location</span>
                  <span className="text-xs font-semibold text-brand-dark block leading-relaxed mt-0.5">{submittedData.location}</span>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="text-[10px] font-bold text-ui-placeholder block uppercase tracking-wider">Latitude</span>
                    <code className="text-xs text-brand-blue font-bold block mt-0.5 bg-brand-lightBlue/30 px-2 py-0.5 rounded w-max">{submittedData.coordinates.lat}° N</code>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-ui-placeholder block uppercase tracking-wider">Longitude</span>
                    <code className="text-xs text-brand-blue font-bold block mt-0.5 bg-brand-lightBlue/30 px-2 py-0.5 rounded w-max">{submittedData.coordinates.lng}° E</code>
                  </div>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-ui-placeholder block uppercase tracking-wider">Detailed Description</span>
                  <p className="text-xs text-ui-text font-medium leading-relaxed bg-ui-inputHover/30 p-3 rounded-xl border border-ui-border/10 mt-1 whitespace-pre-wrap">
                    {submittedData.description || 'No description provided.'}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-ui-placeholder block uppercase tracking-wider">Submitted At</span>
                  <div className="flex items-center gap-1.5 mt-0.5 text-xs font-semibold text-ui-text">
                    <span>{submittedData.timestamp}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="md:col-span-5 space-y-4">
              <h3 className="text-sm font-bold text-brand-dark tracking-wider uppercase border-b border-ui-border/20 pb-2">Evidence</h3>
              {submittedData.photo ? (
                <div className="rounded-2xl overflow-hidden border border-ui-border/20 shadow-sm">
                  <img src={submittedData.photo} className="w-full h-44 object-cover" alt="Evidence" />
                  <div className="bg-ui-inputHover/40 px-3 py-2 border-t border-ui-border/15 text-center">
                    <span className="text-[10px] font-bold text-brand-blue uppercase tracking-wide">Image Verified</span>
                  </div>
                </div>
              ) : (
                <div className="h-44 rounded-2xl bg-ui-inputHover/20 border border-dashed border-ui-border/40 flex flex-col items-center justify-center text-ui-placeholder p-4 text-center">
                  <span className="text-xs font-bold">No Image Evidence</span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row gap-3 items-center justify-between border-t border-ui-border/20 p-4">
          <button
            onClick={onReset}
            className="w-full sm:w-auto border-2 border-brand-blue text-brand-blue hover:bg-brand-lightBlue/10 font-bold px-6 py-3 rounded-xl transition-all active:scale-[0.98]"
          >
            Submit Another Report
          </button>
          <div className="w-full sm:w-auto flex flex-col sm:flex-row gap-2.5">
            <button
              onClick={() => navigate('/citizen/reports')}
              className="w-full sm:w-auto bg-ui-inputBg hover:bg-ui-inputHover text-brand-blue font-bold px-5 py-3 rounded-xl transition-all active:scale-[0.98]"
            >
              View My Reports
            </button>
            <button
              onClick={() => navigate('/citizen')}
              className="w-full sm:w-auto bg-ui-inputBg hover:bg-ui-inputHover text-brand-blue font-bold px-5 py-3 rounded-xl transition-all active:scale-[0.98]"
            >
              Back to Dashboard
            </button>
            <button
              onClick={() => navigate(`/citizen/track?id=${encodeURIComponent(trackingId)}`, { state: { trackingId } })}
              className="w-full sm:w-auto bg-brand-blue hover:bg-blue-800 text-white font-bold px-6 py-3 rounded-xl shadow-[0_4px_12px_rgba(0,49,120,0.18)] transition-all active:scale-[0.98]"
            >
              Track This Report
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
